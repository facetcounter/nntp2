/**
 * The user's own items: posts, offers, events, replies, edits, reactions, answers, acknowledgements, trust marks and removals.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { ACKNOWLEDGEMENT_TYPE, acknowledgementBody, isAcknowledgement } from "../acknowledgement.ts";
import { ANSWER_TYPE, type AnswerWord, countingAnswers, isAnswer } from "../answer.ts";
import { EVENTS_FEED, eventTitleProblem, isAnyEvent, isLater, peopleOfEvent } from "../events.ts";
import { latestOf } from "../feed.ts";
import { exists } from "../files.ts";
import { everSent, inUnsent, isRepository } from "../git.ts";
import {
  cleanImage,
  filesIn,
  ImageError,
  imageMarkdown,
  imageSize,
  isFileName,
  MAX_IMAGES,
  sealImage,
  SEALED_NAME,
} from "../image.ts";
import {
  canHaveTags,
  isEmoji,
  isReaction,
  type Item,
  type ItemKey,
  type NewItem,
  REACTION_TYPE,
  reactionEmoji,
  writeItem,
} from "../item.ts";
import type { Bytes, Identity } from "../keys.ts";
import { isMessage, type Member } from "../message.ts";
import { isOffer, OFFERS_FEED, offerTitleProblem } from "../offers.ts";
import type { Reader } from "../private.ts";
import { ID, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { captionProblem, isPhoto, MAX_PHOTO_SIDE, PHOTOS_FEED } from "../photos.ts";
import { tagsIn } from "../tags.ts";
import { readTree, spareFiles } from "../tree.ts";
import { isTrustmark, markedHash, textHash, TRUSTMARK_TYPE } from "../trustmark.ts";
import { keepOwnBytes } from "./bytes.ts";
import { choicesOf } from "./choice.ts";
import { changing } from "./lock.ts";
import { readOwnProfile } from "./profile.ts";
import { scaleImage } from "./scale.ts";
import { replaceFile } from "./write.ts";

/**
 * Signs a new item and writes it into the user's tree, at its key with
 * `.txt` added. Never writes over a file that is already there. Throws if
 * the user has no profile, so that readers have a name to show.
 */
export async function writeOwnItem(meDir: string, identity: Identity, item: NewItem): Promise<ItemKey> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    if ((await readOwnProfile(meDir, identity.publicKey)) === undefined) {
      throw new Error(`you have no profile yet. Run "nntp2 identity set --handle <h>" first.`);
    }
    const { raw, key } = await writeItem(identity, item);
    const file = path.join(meDir, key.author, key.id, `${key.version}.txt`);
    await writeNew(file, raw);
    return key;
  });
}

/**
 * Writes a file that is not there yet, and makes its directory. If anything
 * fails, deletes what it made: an item that is cut short would stop every publish.
 */
async function writeNew(file: string, bytes: Uint8Array): Promise<void> {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true });
  let made = false;
  try {
    // "wx" fails if the file is there: an item is never rewritten.
    const handle = await fs.open(file, "wx");
    made = true;
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (e) {
    if (made) await fs.rm(file, { force: true });
    // Fails, as it should, when another version is in it.
    await fs.rmdir(dir).catch(() => undefined);
    throw e;
  }
}

/** An image to put in a post, as the user's file has it. */
export interface NewImage {
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** What the image shows, for someone who cannot see it. */
  readonly alt: string;
}

/**
 * Signs a new post with images after its text, and writes the images just
 * before it. Each image is cleaned first, as `src/image.ts` says, so there is
 * no way to post one with what the camera wrote in it. An image of a private
 * post is then sealed, and one that is over the user's limit for those is made
 * smaller first. If anything fails, nothing is left behind that this call
 * wrote. Throws `ImageError` for an image that cannot be used.
 *
 * `again` is for a post that depends on something else in `me/`: it runs once
 * the images are cleaned and no other change can come between, and gives the
 * title or throws.
 */
export async function writeOwnPost(
  meDir: string,
  identity: Identity,
  post: {
    readonly title?: string;
    readonly text: string;
    readonly images?: readonly NewImage[];
    /** Makes it private, as in `NewItem`. */
    readonly readers?: readonly Reader[];
    /** Where the author and each reader publish. Give it for a private event, and only for that. */
    readonly members?: readonly Member[];
    /** Makes it an offer of this kind, which may have a last moment. See "Offers" in docs/format.md. */
    readonly offer?: { readonly kind: string; readonly until?: string };
    /** Makes it an event, with its start and maybe its end. See "Events" in docs/format.md. */
    readonly event?: {
      readonly when: string;
      readonly ends?: string;
      /** Attaches it to this offer, which has to be one of the user's own to teach. */
      readonly offer?: Ref;
    };
  },
  again?: () => Promise<string>,
): Promise<ItemKey> {
  const images = post.images ?? [];
  if (post.offer !== undefined) {
    const problem = offerTitleProblem(post.title ?? "");
    if (problem !== undefined) throw new Error(problem);
  }
  if (post.event !== undefined) {
    const problem = eventTitleProblem(post.title ?? "");
    if (problem !== undefined) throw new Error(problem);
  }
  if (images.length > MAX_IMAGES) throw new ImageError(`a post can have at most ${MAX_IMAGES} images`);
  const cleaned = new Map<string, Uint8Array>();
  const fileKeys = new Map<string, string>();
  const shown: string[] = [];
  const limit =
    post.readers === undefined || images.length === 0
      ? undefined
      : (await choicesOf(meDir, identity)).privateImageBytes;
  for (const [i, image] of images.entries()) {
    try {
      let made: { readonly name: string; readonly bytes: Uint8Array };
      if (limit === undefined) made = await cleanImage(image.bytes);
      else {
        // Cleaned first, so that one that is over the limit only by what the camera wrote keeps its pixels and motion.
        const clean = (await cleanImage(image.bytes, Infinity)).bytes;
        const small = clean.length > limit ? await scaleImage(clean, limit) : clean;
        const sealed = await sealImage(small, limit);
        fileKeys.set(sealed.name, sealed.key);
        made = sealed;
      }
      const { name, bytes } = made;
      cleaned.set(name, bytes);
      shown.push(imageMarkdown(name, image.alt));
    } catch (e) {
      if (e instanceof ImageError && images.length > 1) throw new ImageError(`image ${i + 1}: ${e.message}`);
      throw e;
    }
  }
  const body =
    shown.length === 0 ? post.text : [post.text.trimEnd(), ...shown].filter((t) => t !== "").join("\n\n") + "\n";
  const item = {
    ...(post.title === undefined ? {} : { title: post.title }),
    tags: tagsIn(body),
    files: [...cleaned.keys()],
    ...(fileKeys.size === 0 ? {} : { fileKeys }),
    ...(post.readers === undefined ? {} : { readers: post.readers }),
    ...(post.members === undefined ? {} : { members: post.members }),
    ...(post.offer === undefined ? {} : { feed: OFFERS_FEED, offer: post.offer.kind }),
    ...(post.offer?.until === undefined ? {} : { until: post.offer.until }),
    ...(post.event === undefined ? {} : eventOf(post.event)),
    body: new TextEncoder().encode(body),
  };
  return changing(meDir, async () =>
    writeWithImages(meDir, identity, cleaned, again === undefined ? item : { ...item, title: await again() }),
  );
}

/** The headers of a new event. An event of an offer names it as what it answers and as its thread, with no version. */
function eventOf({
  when,
  ends,
  offer,
}: {
  readonly when: string;
  readonly ends?: string;
  readonly offer?: Ref;
}): Pick<NewItem, "feed" | "when" | "ends" | "refs" | "thread"> {
  const thread = offer && { author: offer.author, id: offer.id };
  return {
    feed: EVENTS_FEED,
    when,
    ...(ends === undefined ? {} : { ends }),
    ...(thread === undefined ? {} : { refs: [thread], thread }),
  };
}

/**
 * Signs a new photo: one square picture, then its caption. The picture is
 * cleaned as that of a post is, and is not cut or changed: it has to be
 * square and no larger than `MAX_PHOTO_SIDE` already. See "Photos" in
 * docs/format.md. Throws `ImageError` for a picture or a caption that
 * cannot be used.
 */
export async function writeOwnPhoto(
  meDir: string,
  identity: Identity,
  photo: { readonly image: NewImage; readonly caption: string },
): Promise<ItemKey> {
  const problem = captionProblem(photo.caption);
  if (problem !== undefined) throw new ImageError(problem);
  const { width, height } = imageSize(photo.image.bytes);
  if (width !== height) throw new ImageError(`a photo is square, and this picture is ${width} by ${height} pixels`);
  if (width > MAX_PHOTO_SIDE) {
    throw new ImageError(`a photo is at most ${MAX_PHOTO_SIDE} pixels on a side, and this picture is ${width}`);
  }
  const { name, bytes } = await cleanImage(photo.image.bytes);
  const caption = photo.caption.trim();
  const picture = imageMarkdown(name, photo.image.alt);
  const body = caption === "" ? `${picture}\n` : `${picture}\n\n${caption}\n`;
  return writeWithImages(meDir, identity, new Map([[name, bytes]]), {
    feed: PHOTOS_FEED,
    tags: tagsIn(caption),
    files: [name],
    body: new TextEncoder().encode(body),
  });
}

/**
 * Writes cleaned images, or sealed ones, each under its name, just before the
 * item that names them. If anything fails, nothing is left behind that this
 * call wrote.
 */
async function writeWithImages(
  meDir: string,
  identity: Identity,
  cleaned: ReadonlyMap<string, Uint8Array>,
  item: NewItem,
): Promise<ItemKey> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const dir = path.join(meDir, identity.publicKey, "files");
    const written: string[] = [];
    try {
      if (cleaned.size > 0) await fs.mkdir(dir, { recursive: true });
      for (const [name, bytes] of cleaned) {
        const file = path.join(dir, name);
        // The name is the hash of the bytes, so a file already there is this one.
        if (!(await exists(file))) written.push(file);
        await replaceFile(meDir, file, bytes);
      }
      return await writeOwnItem(meDir, identity, item);
    } catch (e) {
      for (const file of written) await fs.rm(file, { force: true });
      throw e;
    }
  });
}

/**
 * Runs `remove`, which deletes versions of the user's own content, then
 * deletes the files those versions named that are spare now, as `spareFiles`
 * says. So a version that cannot be read, such as one in a newer format, keeps
 * what it may use. Reads the tree with the user's encryption key, because only
 * a private item that is open says which sealed files it uses.
 */
async function removingFiles(meDir: string, identity: Identity, remove: () => Promise<void>): Promise<void> {
  const { publicKey } = identity;
  const encryption = await encryptionOf(identity);
  const read = () => readTree(meDir, publicKey, { encryption });
  const named = new Set((await read()).items.flatMap((item) => item.files));
  await remove();
  if (named.size === 0) return;
  for (const name of spareFiles(await read())) {
    if (named.has(name)) await fs.rm(path.join(meDir, publicKey, "files", name), { force: true });
  }
}

/**
 * Deletes one piece of content, every version of it, from the user's own
 * tree, and its images that nothing else there uses. Deletes nothing outside
 * `<meDir>/<public key>/`. Copies other
 * people fetched, and the repository's git history, are not touched.
 * Returns whether there was anything to delete.
 */
export async function removeOwnItem(meDir: string, identity: Identity, id: string): Promise<boolean> {
  const { publicKey } = identity;
  return changing(meDir, async () => {
    if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
    await keepOwnBytes(meDir, publicKey);
    const dir = path.join(meDir, publicKey, id);
    if (!(await exists(dir))) return false;
    await removingFiles(meDir, identity, () => fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }));
    return true;
  });
}

/**
 * Deletes one version of one piece of content from the user's own tree, and
 * the content id's directory when no file is left in it. Images that only
 * this version used go too. Returns whether the
 * version was there.
 */
export async function removeOwnVersion(
  meDir: string,
  identity: Identity,
  id: string,
  version: number,
): Promise<boolean> {
  const { publicKey } = identity;
  return changing(meDir, async () => {
    if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
    if (!Number.isSafeInteger(version) || version < 1) throw new Error(`bad version ${version}`);
    await keepOwnBytes(meDir, publicKey);
    const dir = path.join(meDir, publicKey, id);
    const file = path.join(dir, `${version}.txt`);
    if (!(await exists(file))) return false;
    await removingFiles(meDir, identity, () => fs.rm(file));
    if ((await fs.readdir(dir)).length === 0) await fs.rmdir(dir);
    return true;
  });
}

/**
 * Deletes one image or sealed file from the user's own tree, when no item
 * there uses it. A post that was cut short while it was saved can leave one.
 * Returns whether it was there. Throws when an item uses it, or could.
 */
export async function removeOwnFile(meDir: string, identity: Identity, name: string): Promise<boolean> {
  if (!isFileName(name)) throw new Error(`bad file name ${JSON.stringify(name)}`);
  const { publicKey } = identity;
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, publicKey);
    const file = path.join(meDir, publicKey, "files", name);
    if (!(await exists(file))) return false;
    const tree = await readTree(meDir, publicKey, { encryption: await encryptionOf(identity) });
    if (!spareFiles(tree).includes(name)) {
      if (SEALED_NAME.test(name) && tree.items.some((item) => item.partly === true)) {
        throw new Error(
          "something of yours uses that file, or a message with a part that needs a newer nntp2 could. Update nntp2.",
        );
      }
      throw new Error(
        `a post of yours uses that ${SEALED_NAME.test(name) ? "file" : "image"}, or one that cannot be read could use it. ` +
          'Remove the post first, with "nntp2 item remove".',
      );
    }
    await fs.rm(file);
    return true;
  });
}

export interface ItemChange {
  /** The version that was changed. It is refused when there is a newer one by now. Omit to change the latest. */
  readonly from?: number | undefined;
  /** The new title. Omit to keep the title; `null` removes it. */
  readonly title?: string | null;
  readonly body: Uint8Array<ArrayBuffer>;
  /** When an event is over. `null` takes it off. Omit to keep it, and on anything but an event. */
  readonly ends?: string | null;
  /** Who can read the new version, besides the user. Give it for private content, and only for that. */
  readonly readers?: readonly Reader[];
  /** Where each of its people publishes now. Give it for a message and for a private event, and only for those. */
  readonly members?: readonly Member[];
}

/**
 * Signs the next version of one piece of the user's own content, keeping its
 * `type`, every `ref` and its `thread`, and keeping earlier versions. What is private stays
 * private, and what is public stays public. Throws if the user
 * has no content with that id, or if it is a reaction. An image stays in the
 * new version if the new text still shows it, and the tags are those of the new text.
 * An offer stays an offer of its kind, as available as it was and with its last day.
 * An event keeps its start, and stays cancelled if it was, and an event of an offer stays one.
 * A private event keeps its people.
 */
export async function editOwnItem(meDir: string, identity: Identity, id: string, change: ItemChange): Promise<ItemKey> {
  return changing(meDir, async () => {
    if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
    await keepOwnBytes(meDir, identity.publicKey);
    const tree = await readTree(meDir, identity.publicKey, { encryption: await encryptionOf(identity) });
    if (tree.sealed.some((item) => item.key.id === id))
      throw new Error("your key does not open that, so it cannot be edited");
    const versions = tree.items.filter((item) => item.key.id === id);
    if (versions.length === 0) throw new Error(`you have no content ${id}`);
    const latest = versions.reduce((a, b) => (b.key.version > a.key.version ? b : a));
    if (change.from !== undefined && change.from < latest.key.version) {
      throw new Error(
        `that is an edit of version ${change.from}, and there is a version ${latest.key.version} by now. Nothing was ` +
          `saved. Keep a copy of your text, look at version ${latest.key.version}, and edit that one.`,
      );
    }
    if (isReaction(latest)) throw new Error("a reaction cannot be edited. Remove it and react again.");
    if (isAnswer(latest)) throw new Error("an answer cannot be edited. Answer again, or remove it.");
    if (isAcknowledgement(latest))
      throw new Error("an acknowledgement cannot be edited. Remove it and acknowledge again.");
    if (isTrustmark(latest)) throw new Error("a trust mark cannot be edited. Remove it and mark the item again.");
    // An edit could leave a picture that was never checked as a photo's is.
    if (isPhoto(latest)) throw new Error("a photo cannot be edited. Remove it and post it again.");
    if ((latest.to === undefined) !== (change.readers === undefined)) {
      throw new Error("an edit cannot make private content public, or public content private");
    }
    if (latest.groupTitle !== undefined) {
      throw new Error("a change of a group's title cannot be edited. Change the title again, or remove it.");
    }
    // The new version would be without it, for everyone.
    if (latest.partly === true) {
      throw new Error("part of this message needs a newer nntp2, and an edit here would lose it. Update nntp2 first.");
    }
    const isEvent = isAnyEvent(latest, (ref) => latestOf(tree.items, ref));
    if ((isMessage(latest) || (isEvent && latest.to !== undefined)) !== (change.members !== undefined)) {
      throw new Error("a message stays a message, a private event stays one, and nothing else becomes either");
    }
    if (isEvent) refuseOthers(latest, change.readers);
    // A public version names no sealed file, and a private one no other.
    const alike = versions.filter((item) => (item.to === undefined) === (latest.to === undefined));
    const known = new Set(alike.flatMap((item) => item.files));
    /** The same file keeps its key. An edit of what is private then adds no file for an image that it keeps. */
    const fileKeys = new Map([...alike, latest].flatMap((item) => [...(item.fileKeys ?? [])]));
    const text = new TextDecoder().decode(change.body);
    const title = change.title === undefined ? latest.title : (change.title ?? undefined);
    // Another tool made it, and every reader shows it as an ordinary post, which it stays without the header.
    const isMisfiled =
      latest.feed === PHOTOS_FEED ||
      (latest.feed === OFFERS_FEED && !isOffer(latest)) ||
      (latest.feed === EVENTS_FEED && !isEvent);
    const problem = isOffer(latest)
      ? offerTitleProblem(title ?? "")
      : isEvent
        ? eventTitleProblem(title ?? "")
        : undefined;
    if (problem !== undefined) throw new Error(problem);
    if (change.ends !== undefined && !isEvent) throw new Error("only an event has an end");
    const ends = change.ends === undefined ? latest.ends : (change.ends ?? undefined);
    if (isEvent && ends !== undefined && !isLater(ends, latest.when!)) {
      throw new Error("an event ends after it starts");
    }
    return writeOwnItem(meDir, identity, {
      id,
      version: nextVersion(meDir, latest.key),
      type: latest.type,
      refs: latest.refs,
      ...(latest.thread === undefined ? {} : { thread: latest.thread }),
      ...(latest.underEvent === undefined ? {} : { underEvent: latest.underEvent }),
      ...(canHaveTags(latest) ? { tags: tagsIn(text) } : {}),
      files: filesIn(text).filter((name) => known.has(name)),
      ...(fileKeys.size === 0 ? {} : { fileKeys }),
      ...(latest.feed === undefined || isMisfiled ? {} : { feed: latest.feed }),
      ...offerHeaders(latest),
      ...(isEvent ? eventHeaders({ ...latest, ends }) : {}),
      ...(title === undefined ? {} : { title }),
      ...(change.readers === undefined ? {} : { readers: change.readers }),
      ...(change.members === undefined ? {} : { members: change.members }),
      body: change.body,
    });
  });
}

/**
 * The number of the version after `latest`, the newest that the user has. One
 * that was published, or may have been, is not used again after it is removed:
 * replies to it would point at another text. Reads git's history, and no network.
 */
function nextVersion(meDir: string, { author, id, version }: ItemKey): number {
  const dir = `${author}/${id}`;
  const committed = isRepository(meDir) ? [...everSent(meDir, dir), ...inUnsent(meDir, dir)] : [];
  const numbers = committed.map((file) => Number(path.posix.basename(file, ".txt"))).filter(Number.isSafeInteger);
  return numbers.reduce((a, b) => Math.max(a, b), version) + 1;
}

/** The headers of an offer as `latest` has them, to keep in its next version. None on anything else. */
function offerHeaders(latest: Item): Pick<NewItem, "offer" | "available" | "until"> {
  if (!isOffer(latest)) return {};
  return {
    offer: latest.offer!,
    ...(latest.available === false ? { available: false as const } : {}),
    ...(latest.until === undefined ? {} : { until: latest.until }),
  };
}

/** Throws unless `readers` are the people of `event`, but for its author: other people are another event. */
function refuseOthers({ to }: Item, readers: readonly Reader[] | undefined): void {
  const keys = new Set(readers?.map((r) => r.publicKey));
  if (keys.size !== (to?.length ?? 0) || to?.some((key) => !keys.has(key))) {
    throw new Error("every version of a private event has the same people");
  }
}

/** The headers of the event `latest`, to keep in its next version. */
function eventHeaders(
  latest: Omit<Item, "ends"> & { readonly ends?: string | undefined },
): Pick<NewItem, "when" | "ends" | "cancelled"> {
  return {
    when: latest.when!,
    ...(latest.ends === undefined ? {} : { ends: latest.ends }),
    ...(latest.cancelled === true ? { cancelled: true as const } : {}),
  };
}

/** The latest version of the user's own content `id`, and all that they wrote. Throws if there is none. */
async function latestOwn(
  meDir: string,
  identity: Identity,
  id: string,
): Promise<{ latest: Item; items: readonly Item[] }> {
  if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
  await keepOwnBytes(meDir, identity.publicKey);
  const tree = await readTree(meDir, identity.publicKey, { encryption: await encryptionOf(identity) });
  const latest = latestOf(tree.items, { author: identity.publicKey, id });
  if (latest === undefined) throw new Error(`you have no content ${id}`);
  return { latest, items: tree.items };
}

/** What `editOwnOffer` changes. What is left out stays as it was. */
export interface OfferChange {
  /** Whether what is offered can be had now. */
  readonly available?: boolean;
  /** The moment from which the offer has ended. `null` takes it off. */
  readonly until?: string | null;
}

/**
 * Signs the next version of one of the user's own offers with its state
 * changed, and its title, text, images and tags as they were. Throws if the
 * user has no content with that id, or if it is not an offer. See "Offers" in
 * docs/format.md.
 */
export async function editOwnOffer(
  meDir: string,
  identity: Identity,
  id: string,
  change: OfferChange,
): Promise<ItemKey> {
  return changing(meDir, async () => {
    const { latest } = await latestOwn(meDir, identity, id);
    if (!isOffer(latest)) throw new Error("that is not an offer");
    const available = change.available ?? latest.available !== false;
    const until = change.until === undefined ? latest.until : (change.until ?? undefined);
    return writeOwnItem(meDir, identity, {
      id,
      version: nextVersion(meDir, latest.key),
      type: latest.type,
      title: latest.title!,
      tags: latest.tags,
      files: latest.files,
      feed: OFFERS_FEED,
      offer: latest.offer!,
      ...(available ? {} : { available: false as const }),
      ...(until === undefined ? {} : { until }),
      body: latest.body,
    });
  });
}

/**
 * Signs the next version of one of the user's own events with
 * `cancelled: yes`, and everything else as it was. Throws if the user has no
 * content with that id, or if it is not an event. `sealed` is for a private
 * event, and only for that: its people, and where each publishes now. See
 * "Events" in docs/format.md.
 */
export async function cancelOwnEvent(
  meDir: string,
  identity: Identity,
  id: string,
  sealed?: { readonly readers: readonly Reader[]; readonly members: readonly Member[] },
): Promise<ItemKey> {
  return changing(meDir, async () => {
    const { latest, items } = await latestOwn(meDir, identity, id);
    if (!isAnyEvent(latest, (ref) => latestOf(items, ref))) throw new Error("that is not an event");
    if ((latest.to === undefined) !== (sealed === undefined)) {
      throw new Error("a private event stays private, and a public one public");
    }
    refuseOthers(latest, sealed?.readers);
    return writeOwnItem(meDir, identity, {
      id,
      version: nextVersion(meDir, latest.key),
      type: latest.type,
      title: latest.title!,
      tags: latest.tags,
      files: latest.files,
      refs: latest.refs,
      ...(latest.thread === undefined ? {} : { thread: latest.thread }),
      ...(latest.fileKeys === undefined ? {} : { fileKeys: latest.fileKeys }),
      feed: EVENTS_FEED,
      ...eventHeaders(latest),
      cancelled: true,
      ...sealed,
      body: latest.body,
    });
  });
}

/** What to say after an edit. See "Published is permanent" in the content skill. */
export function edited(version: number): string {
  return `Signed and saved as version ${version}. Earlier versions stay in your repository, and anyone who fetched them may keep them.`;
}

/** The user's reactions with `emoji` to the content `ref` names, whichever version. */
async function ownReactions(meDir: string, identity: Identity, ref: Ref, emoji: string): Promise<Item[]> {
  const { items } = await readTree(meDir, identity.publicKey, { encryption: await encryptionOf(identity) });
  return items.filter(
    (item) =>
      isReaction(item) &&
      item.refs[0]!.author === ref.author &&
      item.refs[0]!.id === ref.id &&
      reactionEmoji(item) === emoji,
  );
}

/**
 * Adds the user's reaction `emoji` to the content `ref` names. If they already
 * have that emoji on that content, in any version, writes nothing and returns
 * undefined. With `readers` in `sealed`, it is private, as in `NewItem`. See "Reactions" in docs/format.md.
 */
export async function react(
  meDir: string,
  identity: Identity,
  ref: Ref,
  emoji: string,
  sealed: Pick<NewItem, "readers" | "underEvent"> = {},
): Promise<ItemKey | undefined> {
  return changing(meDir, async () => {
    if (!isEmoji(emoji)) throw new Error(`${JSON.stringify(emoji)} is not one emoji`);
    await keepOwnBytes(meDir, identity.publicKey);
    if ((await ownReactions(meDir, identity, ref, emoji)).length > 0) return undefined;
    return writeOwnItem(meDir, identity, {
      type: REACTION_TYPE,
      refs: [ref],
      body: new TextEncoder().encode(emoji),
      ...sealed,
    });
  });
}

/**
 * Removes every one of the user's reactions `emoji` to the content `ref`
 * names, from their own tree. Returns the id of each that it removed. Copies may remain.
 */
export async function unreact(meDir: string, identity: Identity, ref: Ref, emoji: string): Promise<string[]> {
  return changing(meDir, async () => {
    if (!isEmoji(emoji)) throw new Error(`${JSON.stringify(emoji)} is not one emoji`);
    await keepOwnBytes(meDir, identity.publicKey);
    const found = await ownReactions(meDir, identity, ref, emoji);
    const ids = new Set(found.map((item) => item.key.id));
    for (const id of ids) await removeOwnItem(meDir, identity, id);
    return [...ids];
  });
}

/** The latest version of each of the user's answers to the content `ref` names. */
async function ownAnswers(meDir: string, identity: Identity, ref: Ref): Promise<Item[]> {
  const { items } = await readTree(meDir, identity.publicKey, { encryption: await encryptionOf(identity) });
  const latest = new Map<string, Item>();
  for (const item of items) {
    if (!isAnswer(item) || item.refs[0]!.author !== ref.author || item.refs[0]!.id !== ref.id) continue;
    if (item.key.version > (latest.get(item.key.id)?.key.version ?? 0)) latest.set(item.key.id, item);
  }
  return [...latest.values()];
}

/**
 * Gives the user's answer `word` to the content `ref` names: a new item, or
 * the next version of the answer they have to it already, which is the one
 * that readers count. `takes` has the words that the content can be answered
 * with. `event` is for a private event, and only for that: the answer is then
 * private, for `readers`. See "Answers" in docs/format.md.
 */
export async function answer(
  meDir: string,
  identity: Identity,
  ref: Ref,
  word: AnswerWord,
  takes: readonly AnswerWord[],
  event?: { readonly key: ItemKey; readonly to: readonly string[]; readonly readers: readonly Reader[] },
): Promise<ItemKey> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const to = { author: ref.author, id: ref.id };
    const people = event && new Set(peopleOfEvent(event));
    const mine = countingAnswers(
      await ownAnswers(meDir, identity, to),
      () => takes,
      () => people,
    );
    const counting = [...mine.values()][0]?.get(identity.publicKey);
    return writeOwnItem(meDir, identity, {
      ...(counting === undefined ? {} : { id: counting.key.id, version: nextVersion(meDir, counting.key) }),
      type: ANSWER_TYPE,
      refs: [to],
      body: new TextEncoder().encode(word),
      ...(event === undefined ? {} : { readers: event.readers }),
    });
  });
}

/**
 * Removes every one of the user's answers to the content `ref` names, from
 * their own tree. Returns the id of each that it removed. Copies may remain.
 */
export async function unanswer(meDir: string, identity: Identity, ref: Ref): Promise<string[]> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const ids = (await ownAnswers(meDir, identity, ref)).map((item) => item.key.id);
    for (const id of ids) await removeOwnItem(meDir, identity, id);
    return ids;
  });
}

/** The user's acknowledgements and confirmations of the content `ref` names: of its version, or of any without one. */
export async function ownAcknowledgements(meDir: string, identity: Identity, ref: Ref): Promise<Item[]> {
  const { items } = await readTree(meDir, identity.publicKey, { encryption: await encryptionOf(identity) });
  return items.filter((item) => {
    if (!isAcknowledgement(item)) return false;
    const [to] = item.refs as [Ref];
    return to.author === ref.author && to.id === ref.id && (ref.version === undefined || to.version === ref.version);
  });
}

/**
 * Acknowledges `item`, by someone else, whose file is `raw`, as read from
 * disk: the body is the hash of those exact bytes. When `item` is an
 * acknowledgement of the user's own item, confirms it instead, with a copy
 * of `raw`. If the user already acknowledged or confirmed that version,
 * writes nothing and returns undefined. With `readers`, it is private, as in
 * `NewItem`. See "Acknowledgements" in docs/format.md.
 */
export async function acknowledge(
  meDir: string,
  identity: Identity,
  item: Item,
  raw: Bytes,
  readers?: readonly Reader[],
): Promise<ItemKey | undefined> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    if ((await ownAcknowledgements(meDir, identity, item.key)).length > 0) return undefined;
    return writeOwnItem(meDir, identity, {
      type: ACKNOWLEDGEMENT_TYPE,
      refs: [item.key],
      body: await acknowledgementBody(raw, isAcknowledgement(item)),
      ...(readers === undefined ? {} : { readers }),
    });
  });
}

/**
 * Removes the user's acknowledgements and confirmations of the content `ref`
 * names, of its version or of any without one, from their own tree. Returns
 * the id of each that it removed. Copies may remain, and a confirmation holds one.
 */
export async function unacknowledge(meDir: string, identity: Identity, ref: Ref): Promise<string[]> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const ids = new Set((await ownAcknowledgements(meDir, identity, ref)).map((item) => item.key.id));
    for (const id of ids) await removeOwnItem(meDir, identity, id);
    return [...ids];
  });
}

/** The user's trust marks on the content `ref` names, whichever version. */
async function ownTrustmarks(meDir: string, identity: Identity, ref: Ref): Promise<Item[]> {
  const { items } = await readTree(meDir, identity.publicKey, { encryption: await encryptionOf(identity) });
  return items.filter(
    (item) => isTrustmark(item) && item.refs[0]!.author === ref.author && item.refs[0]!.id === ref.id,
  );
}

/**
 * Marks the text of `item`, by someone else, as trustworthy, and removes the
 * user's marks on any other text of that content. If they already marked this
 * text of this version, writes nothing and returns undefined. With `readers`, it is
 * private, as in `NewItem`. See "Trust marks" in docs/format.md.
 */
export async function markTrustworthy(
  meDir: string,
  identity: Identity,
  item: Item,
  readers?: readonly Reader[],
): Promise<ItemKey | undefined> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const hash = await textHash(item);
    const before = await ownTrustmarks(meDir, identity, item.key);
    if (before.some((mark) => mark.refs[0]!.version === item.key.version && markedHash(mark) === hash))
      return undefined;
    const key = await writeOwnItem(meDir, identity, {
      type: TRUSTMARK_TYPE,
      refs: [item.key],
      body: new TextEncoder().encode(hash),
      ...(readers === undefined ? {} : { readers }),
    });
    // Only once the new one is there, so that a failure never leaves the user with none.
    for (const id of new Set(before.map((mark) => mark.key.id))) await removeOwnItem(meDir, identity, id);
    return key;
  });
}

/**
 * Removes the user's trust marks on the content `ref` names, whichever
 * version, from their own tree. Returns the id of each that it removed. Copies may remain.
 */
export async function unmarkTrustworthy(meDir: string, identity: Identity, ref: Ref): Promise<string[]> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const ids = new Set((await ownTrustmarks(meDir, identity, ref)).map((mark) => mark.key.id));
    for (const id of ids) await removeOwnItem(meDir, identity, id);
    return [...ids];
  });
}
