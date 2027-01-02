/** Items: one version of one piece of content, signed by its author. */
import {
  type Acknowledgement,
  checkAcknowledgement,
  isAcknowledgement,
  sha256Hex,
  withAcknowledgement,
} from "./acknowledgement.ts";
import {
  checkMotion,
  checkResult,
  checkVote,
  isMotion,
  isResult,
  isVote,
  MOTION_TYPE,
  type MotionFields,
  RESULT_TYPE,
  type ResultFields,
  VOTE_TYPE,
  type VoteFields,
  votingHeaders,
} from "./ballot.ts";
import { ANSWER_WORDS, answerProblem, answerWord, isAnswer, knownAnswer } from "./answer.ts";
import { checkEvent, EVENTS_FEED, isLater } from "./events.ts";
import { FILE_NAME, MAX_IMAGES, SEALED_NAME } from "./image.ts";
import { type Bytes, type Identity, toHex } from "./keys.ts";
import {
  checkMembers,
  checkMessage,
  formatMember,
  groupTitleIn,
  groupTitleProblem,
  isMessage,
  type Member,
  MESSAGE_TYPE,
  NOT_ON_A_MESSAGE,
} from "./message.ts";
import { checkOffer, isOfferWord } from "./offers.ts";
import { checkPhoto, isFeed } from "./photos.ts";
import { checkSealed, isSealed, openContent, PRIVATE_TYPE, type Reader, sealContent } from "./private.ts";
import { formatRef, parseRef, type Ref } from "./ref.ts";
import { type Encryption, FILE_KEY } from "./seal.ts";
import {
  type Content,
  type Header,
  InvalidFile,
  now,
  one,
  optional,
  readSigned,
  time,
  values,
  writeSigned,
} from "./signed.ts";
import { isTag, MAX_TAGS, usableTags } from "./tags.ts";
import { checkTrustmark, isTrustmark } from "./trustmark.ts";

/** The full key of one version of an item. */
export interface ItemKey {
  /** The author's public key. */
  readonly author: string;
  readonly id: string;
  readonly version: number;
}

export interface Item {
  readonly key: ItemKey;
  /** When this version was made, as claimed by the author. */
  readonly created: string;
  /** Media type of the body. */
  readonly type: string;
  readonly title?: string;
  /** The items this one responds to. */
  readonly refs: readonly Ref[];
  /**
   * The post at the top of the thread this response is in, as its author
   * claims, with no version. Set only on a public response that is not a
   * reaction, a trust mark, a message, a vote or a result. See "Threads" in docs/format.md.
   */
  readonly thread?: Ref;
  /**
   * The private event that this private reply or reaction is under, as its
   * author claims, with no version: the `thread` sealed inside it. Only
   * `placesIn` in src/underevents.ts uses it, which checks the claim.
   */
  readonly underEvent?: Ref;
  /** The topics its author put it under. Always empty on an item that `canHaveTags` leaves out. See "Tags" in docs/format.md. */
  readonly tags: readonly string[];
  /** The names of the files it uses, in the author's `files/`. Those of a private item are sealed, and no other is. */
  readonly files: readonly string[];
  /**
   * The key that opens each of `files`, by its name. Set only on a private item
   * that was opened and has some. Never put one in a view, an address, a
   * message or a file.
   */
  readonly fileKeys?: ReadonlyMap<string, string>;
  /**
   * The feed its author made it for, such as `photos`. It alone decides
   * nothing: `photoParts` in src/photos.ts says whether the item keeps the
   * rules of that feed, `isOffer` in src/offers.ts does for an offer, and
   * `isEvent` in src/events.ts for an event. See "Photos", "Offers" and
   * "Events" in docs/format.md.
   */
  readonly feed?: string;
  /** The kind of an offer, such as `lend`. It can be a word that this code does not know. */
  readonly offer?: string;
  /** `false` when the latest word of an offer is that it cannot be had now. Never `true`: no header says so. */
  readonly available?: false;
  /** The moment from which an offer has ended. */
  readonly until?: string;
  /** When an event starts. */
  readonly when?: string;
  /** When an event is over: always later than `when`. */
  readonly ends?: string;
  /** `true` when the latest word of an event is that it will not happen. Never `false`: no header says so. */
  readonly cancelled?: true;
  readonly body: Bytes;
  /**
   * Set on a private item that was opened: the public key of each person who
   * can read it but the author, as the author says. It is not proof.
   */
  readonly to?: readonly string[];
  /**
   * Set on a message, and on a private event whose `member` lines are right:
   * where its author and each person in `to` publish, as the author says.
   */
  readonly members?: readonly Member[];
  /** Set on a message that changes the title of its group: the new one. See "The title of a group" in docs/format.md. */
  readonly groupTitle?: string;
  /**
   * Set on a message with a title, a `ref` or a file, which this code does not
   * show. Its `title` and `refs` are then empty. Its `files` has those that this
   * code can read, which need not be all: see `spareFiles` in src/tree.ts.
   */
  readonly partly?: true;
  /** Set on an acknowledgement or a confirmation. See "Acknowledgements" in docs/format.md. */
  readonly acknowledgement?: Acknowledgement;
  /** Set on a motion, a vote and a result: what it says besides what any item says. See "Votes" in docs/format.md. */
  readonly motion?: MotionFields;
  readonly vote?: VoteFields;
  readonly result?: ResultFields;
  /** The format version of its file. The rest is as the newest version has it. */
  readonly format: number;
  /** The SHA-256 of the exact bytes of its file, as 64 lowercase hex characters. */
  readonly hash: string;
}

export interface NewItem {
  /** Omit for new content. Give the existing id to publish an edit. */
  readonly id?: string;
  /** Defaults to 1. An edit uses the previous version plus 1. */
  readonly version?: number;
  /** Defaults to the current time. */
  readonly created?: string;
  /** Defaults to text/markdown. */
  readonly type?: string;
  readonly title?: string;
  readonly refs?: readonly Ref[];
  /** The post at the top of its thread. Only on a public response that is not a reaction or a message. */
  readonly thread?: Ref;
  /** The private event it is under. Only on a private reply or reaction, and sealed inside it. */
  readonly underEvent?: Ref;
  /** The topics to put it under. Only on an item that `canHaveTags`. */
  readonly tags?: readonly string[];
  /** Images on a public item, and sealed files on a private one. */
  readonly files?: readonly string[];
  /** The key of each of `files`, by its name. Only on a private item. */
  readonly fileKeys?: ReadonlyMap<string, string>;
  /** The feed it is for, such as `photos`. Only on a public post in Markdown. */
  readonly feed?: string;
  /** The kind, the switch and the last day of an offer. Only with `feed: offers`. */
  readonly offer?: string;
  readonly available?: false;
  readonly until?: string;
  /** The start and the end of an event, and that it is called off. Only with `feed: events`. */
  readonly when?: string;
  readonly ends?: string;
  readonly cancelled?: true;
  readonly body: Bytes;
  /** Makes it private: only its author and these people can read it. Empty: only its author. */
  readonly readers?: readonly Reader[];
  /**
   * One for the author and one for each reader. With `feed: events` it is a
   * private event. Without, it makes the item a message, which has no `type` of its own.
   */
  readonly members?: readonly Member[];
  /** Makes a message change the title of its group. The body is then this title, and nothing else. */
  readonly groupTitle?: string;
  /** Makes it a motion, a vote or a result, each of which has its own `type`. See "Votes" in docs/format.md. */
  readonly motion?: MotionFields;
  readonly vote?: VoteFields;
  readonly result?: ResultFields;
}

/** The `type` of a reaction. See "Reactions" in docs/format.md. */
export const REACTION_TYPE = "application/x-nntp2-reaction";

/** The most bytes a reaction's emoji may take. */
const MAX_EMOJI_BYTES = 64;

/**
 * Whether `text` is one emoji as the format allows in a reaction: at most
 * 64 bytes of UTF-8, no whitespace or control characters, and a single
 * grapheme cluster.
 */
export function isEmoji(text: string): boolean {
  if (text === "" || new TextEncoder().encode(text).length > MAX_EMOJI_BYTES) return false;
  if (/[\s\p{Cc}]/u.test(text)) return false;
  return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length === 1;
}

/** Whether an item's type is the reaction type, ignoring case and parameters. */
export function isReaction(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === REACTION_TYPE;
}

/**
 * Whether an item can have a trust mark: a post or a reply. A motion cannot,
 * because what it asks is also in headers, which the text hash leaves out.
 */
export function canBeMarked(item: { readonly type: string }): boolean {
  return !(
    isReaction(item) ||
    isAnswer(item) ||
    isAcknowledgement(item) ||
    isTrustmark(item) ||
    isMessage(item) ||
    isMotion(item) ||
    isVote(item) ||
    isResult(item)
  );
}

/** Whether an item is a post or a reply in Markdown. Every other kind of item has a type of its own. */
export function isMarkdown(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === "text/markdown";
}

/** Whether an item can have tags: a post or a reply in Markdown, or a message that does not change the title of its group. */
export function canHaveTags(item: { readonly type: string; readonly groupTitle?: string | undefined }): boolean {
  return isMarkdown(item) || (isMessage(item) && item.groupTitle === undefined);
}

/** The emoji a reaction holds. Only for an item `readItem` accepted. */
export function reactionEmoji(item: Item): string {
  return new TextDecoder().decode(item.body);
}

/**
 * Throws `InvalidFile` unless a reaction has exactly one `ref`, no title, and
 * a body that is one emoji. Items of other types pass.
 */
function checkReaction(item: {
  readonly type: string;
  readonly title?: string | undefined;
  readonly refs: readonly Ref[];
  readonly body: Bytes;
}): void {
  if (!isReaction(item)) return;
  if (item.refs.length !== 1) throw new InvalidFile("a reaction has exactly one ref");
  if (item.title !== undefined) throw new InvalidFile("a reaction has no title");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(item.body);
  } catch {
    throw new InvalidFile("a reaction's body is not UTF-8");
  }
  if (!isEmoji(text)) throw new InvalidFile("a reaction's body is not one emoji");
}

/**
 * Throws unless a motion, a vote or a result about to be signed is one that
 * readers accept, and unless only one of those has their fields. Signing one
 * that readers would leave out would publish nothing they can count.
 */
function checkVoting(key: ItemKey, type: string, item: NewItem, headers: readonly Header[]): void {
  const parts = {
    key,
    to: item.readers?.map((r) => r.publicKey),
    title: item.title,
    refs: item.refs ?? [],
    files: item.files ?? [],
    body: item.body,
    content: { headers, body: item.body },
  };
  const kinds = [
    [isMotion, item.motion, checkMotion],
    [isVote, item.vote, checkVote],
    [isResult, item.result, checkResult],
  ] as const;
  for (const [is, fields, check] of kinds) {
    if (is({ type })) check(parts);
    else if (fields !== undefined)
      throw new Error(`only a ${is === isMotion ? "motion" : is === isVote ? "vote" : "result"} has those fields`);
  }
}

/** Throws `InvalidFile` for an item of the answer type that breaks a rule of an answer. A reader treats it as missing. */
function checkAnswer(item: Parameters<typeof answerProblem>[0]): void {
  const problem = answerProblem(item);
  if (problem !== undefined) throw new InvalidFile(problem);
}

/** A new random content id. */
export function newContentId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

/** Signs one version of an item. Returns the file's bytes and its key. */
export async function writeItem(identity: Identity, item: NewItem): Promise<{ raw: Bytes; key: ItemKey }> {
  const key: ItemKey = {
    author: identity.publicKey,
    id: item.id ?? newContentId(),
    version: item.version ?? 1,
  };
  // Signing a reaction that readers would reject would publish nothing they can show.
  checkReaction({ type: item.type ?? "text/markdown", title: item.title, refs: item.refs ?? [], body: item.body });
  checkAcknowledgement({
    author: key.author,
    type: item.type ?? "",
    title: item.title,
    refs: item.refs ?? [],
    files: item.files ?? [],
    body: item.body,
  });
  checkTrustmark({
    type: item.type ?? "",
    title: item.title,
    refs: item.refs ?? [],
    files: item.files ?? [],
    body: item.body,
  });
  checkAnswer({
    type: item.type ?? "",
    title: item.title,
    refs: item.refs ?? [],
    files: item.files ?? [],
    body: item.body,
  });
  if (isAnswer({ type: item.type ?? "" })) {
    if (item.thread !== undefined) throw new Error("an answer has no thread");
    if (knownAnswer(answerWord(item)) === undefined) throw new Error(`an answer is one of ${ANSWER_WORDS.join(", ")}`);
  }
  if (isAcknowledgement({ type: item.type ?? "" }) && item.thread !== undefined) {
    throw new Error("an acknowledgement has no thread");
  }
  const type =
    item.type ??
    (item.members !== undefined && item.feed !== EVENTS_FEED
      ? MESSAGE_TYPE
      : item.motion !== undefined
        ? MOTION_TYPE
        : item.vote !== undefined
          ? VOTE_TYPE
          : item.result !== undefined
            ? RESULT_TYPE
            : "text/markdown");
  const members = item.members?.map(formatMember) ?? [];
  const to = item.readers?.map((r) => r.publicKey);
  if (isMessage({ type })) {
    checkMessage({
      author: key.author,
      to: item.readers?.map((r) => r.publicKey),
      members,
      body: item.body,
    });
    // A reader would show the message without it, which is not what its author asked for.
    const more = { title: item.title, ref: item.refs?.[0], file: item.files?.[0] };
    for (const name of NOT_ON_A_MESSAGE) if (more[name] !== undefined) throw new Error(`a message has no ${name}`);
  } else if (item.members !== undefined) {
    if (item.feed !== EVENTS_FEED || to === undefined) throw new Error("only a message or a private event has members");
    // A reader would show it as an ordinary private post.
    checkMembers("a private event", key.author, to, members);
  }
  if (item.groupTitle !== undefined) {
    if (!isMessage({ type })) throw new Error("only a message changes the title of a group");
    // A reader would show it as an ordinary message, which is not what its author asked for.
    const problem = groupTitleProblem(item.groupTitle);
    if (problem !== undefined) throw new Error(problem);
    if (new TextDecoder().decode(item.body) !== item.groupTitle) {
      throw new Error("the body of a message that changes a title is that title");
    }
  }
  if (isSealed({ type })) throw new Error("make an item private with its readers, not its type");
  // Parsing the key back catches a bad id or version before anything is signed.
  if (parseRef(formatRef(key))?.version !== key.version) {
    throw new Error(`bad content id or version: ${key.id}/${key.version}`);
  }
  if (item.thread !== undefined) {
    // Each of these would make a reader ignore it, and a private one would show which thread it is in.
    const apart =
      isMessage({ type }) ||
      isReaction({ type }) ||
      isAnswer({ type }) ||
      isTrustmark({ type }) ||
      isVote({ type }) ||
      isResult({ type });
    if (item.readers !== undefined || apart || (item.refs ?? []).length === 0) {
      throw new Error("only a public response that is not a reaction names its thread");
    }
    if (item.thread.version !== undefined) throw new Error("a thread names a post, with no version");
  }
  if (item.underEvent !== undefined) {
    if (item.readers === undefined || (item.refs ?? []).length === 0 || !canBeUnderEvent({ type })) {
      throw new Error("only a private reply or reaction names the private event it is under");
    }
    if (item.underEvent.version !== undefined) throw new Error("a private event is named with no version");
  }
  const tags = item.tags ?? [];
  if (tags.length > 0 && !canHaveTags({ type, groupTitle: item.groupTitle })) {
    throw new Error("only a post or a reply in Markdown, or a message that changes no title, has tags");
  }
  if (tags.length > MAX_TAGS || !tags.every(isTag) || new Set(tags).size !== tags.length) {
    throw new Error(`an item has at most ${MAX_TAGS} tags, each once, of lowercase letters, digits and hyphens`);
  }
  const files = item.files ?? [];
  if (files.length > MAX_IMAGES) throw new Error(`an item names at most ${MAX_IMAGES} files`);
  if (item.readers === undefined) {
    if (files.some((name) => !FILE_NAME.test(name))) {
      throw new Error("a public item names each file as <sha256>.<ext>, and none that is sealed");
    }
    // It would be in the clear, and open the file for everyone.
    if (item.fileKeys !== undefined) throw new Error("a public item has no key of a file");
  } else if (files.length > 0) {
    if (!isMarkdown({ type })) throw new Error("only a private item in Markdown names files");
    // The name of an image is its hash, and the image itself would be in the clear.
    if (files.some((name) => !SEALED_NAME.test(name) || !FILE_KEY.test(item.fileKeys?.get(name) ?? ""))) {
      throw new Error("a private item names only sealed files, each with its key");
    }
  }
  if (item.feed !== undefined) {
    if (!isFeed(item.feed)) throw new Error("a feed is one word of lowercase letters, digits and hyphens");
    if (!isMarkdown({ type })) throw new Error("only a post in Markdown is for a feed");
    // A reader would show it as an ordinary post, which is not what its author asked for.
    checkPhoto({
      type,
      feed: item.feed,
      title: item.title,
      refs: item.refs ?? [],
      thread: item.thread,
      files,
      to: item.readers?.map((r) => r.publicKey),
      body: item.body,
    });
  }
  // The same holds for an offer, and nothing else may have the headers of one.
  checkOffer({
    type,
    feed: item.feed,
    offer: item.offer,
    available: item.available,
    until: item.until,
    title: item.title,
    refs: item.refs ?? [],
    thread: item.thread,
    to: item.readers?.map((r) => r.publicKey),
  });
  if (item.until !== undefined) time(item.until, "until");
  // And for an event.
  if (item.when !== undefined) time(item.when, "when");
  if (item.ends !== undefined) time(item.ends, "ends");
  checkEvent({
    key,
    type,
    feed: item.feed,
    when: item.when,
    ends: item.ends,
    cancelled: item.cancelled,
    title: item.title,
    refs: item.refs ?? [],
    thread: item.thread,
    to,
    members: item.members,
  });
  const outside: Header[] = [
    { key: "id", value: key.id },
    { key: "version", value: String(key.version) },
    { key: "created", value: item.created ?? now({ milliseconds: isMessage({ type }) }) },
  ];
  const headers: Header[] = [{ key: "type", value: type }];
  if (item.title !== undefined) headers.push({ key: "title", value: item.title });
  for (const ref of item.refs ?? []) headers.push({ key: "ref", value: formatRef(ref) });
  // A private item has all of these sealed inside, so nobody else learns which event it is under.
  const thread = item.thread ?? item.underEvent;
  if (thread !== undefined) headers.push({ key: "thread", value: formatRef(thread) });
  for (const tag of tags) headers.push({ key: "tag", value: tag });
  for (const name of files) {
    headers.push({ key: "file", value: item.readers === undefined ? name : `${name} ${item.fileKeys!.get(name)!}` });
  }
  if (item.feed !== undefined) headers.push({ key: "feed", value: item.feed });
  if (item.offer !== undefined) headers.push({ key: "offer", value: item.offer });
  if (item.available === false) headers.push({ key: "available", value: "no" });
  if (item.until !== undefined) headers.push({ key: "until", value: item.until });
  if (item.when !== undefined) headers.push({ key: "when", value: item.when });
  if (item.ends !== undefined) headers.push({ key: "ends", value: item.ends });
  if (item.cancelled === true) headers.push({ key: "cancelled", value: "yes" });
  for (const value of members) headers.push({ key: "member", value });
  if (item.groupTitle !== undefined) headers.push({ key: "group-title", value: item.groupTitle });
  headers.push(...votingHeaders(item));
  checkVoting(key, type, item, headers);
  if (item.readers === undefined) {
    return { raw: await writeSigned(identity, [...outside, ...headers], item.body), key };
  }
  const body = await sealContent(identity, formatRef(key), item.readers, { headers, body: item.body });
  return { raw: await writeSigned(identity, [...outside, { key: "type", value: PRIVATE_TYPE }], body), key };
}

/**
 * Parses and verifies an item file. Throws `InvalidFile` if it is malformed,
 * is not signed by its author, or is not the item `expected`: the key its
 * path says it should have. Throws `NewerFormat` as `readSigned` does.
 *
 * With `encryption`, a private item that its holder can read is opened, and
 * is like any other but for its `to`. Otherwise it is returned sealed: see
 * `isSealed`.
 */
export async function readItem(raw: Bytes, expected?: ItemKey, encryption?: Encryption): Promise<Item> {
  return readOne(raw, expected, encryption, false);
}

/** As `readItem`. `inCopy` is set for the copy in a confirmation. */
async function readOne(
  raw: Bytes,
  expected: ItemKey | undefined,
  encryption: Encryption | undefined,
  inCopy: boolean,
): Promise<Item> {
  const acknowledged = async (item: Item): Promise<Item> =>
    isAcknowledgement(item)
      ? withAcknowledgement(item, inCopy, (copy, key) => readOne(copy, key, encryption, true))
      : item;
  const file = await readSigned(raw, expected?.author);

  const self = parseRef(`${file.author}/${one(file, "id")}/${one(file, "version")}`);
  if (self?.version === undefined) throw new InvalidFile("bad id or version header");
  const key: ItemKey = { author: file.author, id: self.id, version: self.version };
  if (expected !== undefined && formatRef(expected) !== formatRef(key)) {
    throw new InvalidFile(`file is ${formatRef(key)}, not ${formatRef(expected)}`);
  }
  const common = {
    key,
    created: time(one(file, "created"), "created"),
    format: file.format,
    hash: await sha256Hex(raw),
  };
  if (!isSealed({ type: one(file, "type") })) return acknowledged({ ...common, ...contentOf(file, key) });

  checkSealed(file);
  const opened = encryption === undefined ? undefined : await openContent(raw, file, formatRef(key), encryption);
  if (opened === undefined)
    return { ...common, type: PRIVATE_TYPE, refs: [], tags: [], files: [], body: file.before.body };
  return acknowledged({ ...common, ...contentOf(opened, key, opened.to), to: opened.to });
}

/** Whether a private response of this type says which private event it is under: a reply or a reaction. */
const canBeUnderEvent = (item: Pick<Item, "type">): boolean =>
  ![isMessage, isAnswer, isAcknowledgement, isTrustmark, isVote, isResult].some((is) => is(item));

/**
 * The files that an item may show, and the key of each when it is private, for
 * `to`. A value of any other shape is ignored: a private item uses only sealed
 * files, and a public one none.
 */
function filesOf(content: Content, to: readonly string[] | undefined): Pick<Item, "files" | "fileKeys"> {
  const named = values(content, "file");
  // A name this reader does not know may be a kind of file added later.
  if (to === undefined) return { files: named.filter((name) => FILE_NAME.test(name)).slice(0, MAX_IMAGES) };
  const fileKeys = new Map<string, string>();
  for (const value of named) {
    const [name = "", key = "", ...more] = value.split(" ");
    if (!SEALED_NAME.test(name) || !FILE_KEY.test(key) || more.length > 0) continue;
    // One that is named again keeps its first key, so that every reader opens it with the same one.
    if (!fileKeys.has(name) && fileKeys.size < MAX_IMAGES) fileKeys.set(name, key);
  }
  return fileKeys.size === 0 ? { files: [] } : { files: [...fileKeys.keys()], fileKeys };
}

/** Who is where, as a private item among the events says. Undefined when a line is wrong: it is then an ordinary post. */
function invitedIn(content: Content, author: string, to: readonly string[]): readonly Member[] | undefined {
  try {
    return checkMembers("a private event", author, to, values(content, "member"));
  } catch {
    return undefined;
  }
}

/** Whether a header value is a time, as `time` checks it. */
function isTime(value: string): boolean {
  try {
    time(value, "");
    return true;
  } catch {
    return false;
  }
}

/** What an item says, wherever it says it: in its file, or sealed in it for `to`. */
function contentOf(
  content: Content,
  key: ItemKey,
  to?: readonly string[],
): Pick<
  Item,
  | "type"
  | "title"
  | "refs"
  | "thread"
  | "tags"
  | "files"
  | "fileKeys"
  | "feed"
  | "offer"
  | "available"
  | "until"
  | "when"
  | "ends"
  | "cancelled"
  | "body"
  | "members"
  | "groupTitle"
  | "partly"
  | "motion"
  | "vote"
  | "result"
> {
  const type = one(content, "type");
  // What a message has of these is for a newer reader, so nothing here depends on it, not even on its shape.
  const partly = isMessage({ type }) && NOT_ON_A_MESSAGE.some((name) => values(content, name).length > 0);
  const refs = (partly ? [] : values(content, "ref")).map((text) => {
    const ref = parseRef(text);
    if (ref === undefined) throw new InvalidFile(`bad ref ${JSON.stringify(text)}`);
    return ref;
  });
  const title = partly ? undefined : optional(content, "title");
  checkReaction({ type, title, refs, body: content.body });
  checkAcknowledgement({ author: key.author, type, title, refs, files: values(content, "file"), body: content.body });
  checkTrustmark({ type, title, refs, files: values(content, "file"), body: content.body });
  checkAnswer({ type, title, refs, files: values(content, "file"), body: content.body });
  const members = isMessage({ type })
    ? checkMessage({
        author: key.author,
        to,
        members: values(content, "member"),
        body: content.body,
      })
    : undefined;
  const groupTitle = members === undefined ? undefined : groupTitleIn(values(content, "group-title"));
  const parts = { key, to, title, refs, files: values(content, "file"), body: content.body, content };
  const motion = isMotion({ type }) ? checkMotion(parts) : undefined;
  const vote = isVote({ type }) ? checkVote(parts) : undefined;
  const result = isResult({ type }) ? checkResult(parts) : undefined;
  // Ignored, and never a reason to reject the item, unless it is one post that a public response names.
  const threads = values(content, "thread");
  const thread = threads.length === 1 ? parseRef(threads[0]!) : undefined;
  const named = thread !== undefined && thread.version === undefined && refs.length > 0;
  const placed =
    named &&
    to === undefined &&
    !isMessage({ type }) &&
    !isReaction({ type }) &&
    !isAnswer({ type }) &&
    !isTrustmark({ type }) &&
    // Votes and results are not in the feed: they belong to their motion.
    !isVote({ type }) &&
    !isResult({ type });
  // One that is malformed, or there twice, is ignored: the item is then an ordinary post.
  const feeds = values(content, "feed");
  const feed = feeds.length === 1 && isFeed(feeds[0]!) && isMarkdown({ type }) ? feeds[0] : undefined;
  // The same holds for each header of an offer or an event: one that is no word, no `no`, no `yes` or no time is ignored.
  const alone = (name: string) => {
    const all = values(content, name);
    return all.length === 1 && isMarkdown({ type }) ? all[0] : undefined;
  };
  const timeIn = (name: string) => {
    const value = alone(name);
    return value !== undefined && isTime(value) ? value : undefined;
  };
  const offer = alone("offer");
  const invited = feed === EVENTS_FEED && to !== undefined ? invitedIn(content, key.author, to) : undefined;
  const [until, when, ends] = [timeIn("until"), timeIn("when"), timeIn("ends")];
  return {
    type,
    ...(title === undefined ? {} : { title }),
    refs,
    ...(placed ? { thread } : {}),
    ...(named && to !== undefined && canBeUnderEvent({ type }) ? { underEvent: thread } : {}),
    // One that is malformed or too many is ignored, and never a reason to reject the item.
    tags: canHaveTags({ type, groupTitle }) ? usableTags(values(content, "tag")) : [],
    ...filesOf(content, to),
    ...(feed === undefined ? {} : { feed }),
    ...(offer === undefined || !isOfferWord(offer) ? {} : { offer }),
    ...(alone("available") === "no" ? { available: false as const } : {}),
    ...(until === undefined ? {} : { until }),
    ...(when === undefined ? {} : { when }),
    // An end that is not after the start is ignored too, and the event has none.
    ...(when === undefined || ends === undefined || !isLater(ends, when) ? {} : { ends }),
    ...(alone("cancelled") === "yes" ? { cancelled: true as const } : {}),
    body: content.body,
    ...(members === undefined ? {} : { members }),
    ...(invited === undefined ? {} : { members: invited }),
    ...(groupTitle === undefined ? {} : { groupTitle }),
    ...(partly ? { partly } : {}),
    ...(motion === undefined ? {} : { motion }),
    ...(vote === undefined ? {} : { vote }),
    ...(result === undefined ? {} : { result }),
  };
}
