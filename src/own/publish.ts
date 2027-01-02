/**
 * What is not published yet, and publishing it.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { isMissing } from "../files.ts";
import {
  blobs,
  BEFORE_MOVE,
  changedBetween,
  commit,
  committedBytes,
  committedFiles,
  currentBranch,
  fileAt,
  headCommit,
  push,
  remoteUrl,
  replaceCommits,
  sentBase,
  signInHint,
  unpushed,
  unpushedFiles,
} from "../git.ts";
import { isFileName, SEALED_NAME, sizeText } from "../image.ts";
import { buildIndex, INDEX } from "../indexfile.ts";
import { isAcknowledgement } from "../acknowledgement.ts";
import { isMotion, isResult, isVote } from "../ballot.ts";
import { isReaction, type Item, readItem, reactionEmoji } from "../item.ts";
import { answerWord, isAnswer } from "../answer.ts";
import { isAnyEvent } from "../events.ts";
import { latestOf } from "../feed.ts";
import { isOffer } from "../offers.ts";
import { isPhoto } from "../photos.ts";
import type { Bytes, Identity } from "../keys.ts";
import { readProfile } from "../profile.ts";
import { CHANGE_EITHER_WAY, chosenElsewhere } from "../privacy.ts";
import { isSealed } from "../private.ts";
import { encryptionOf } from "../seal.ts";
import { formatRef } from "../ref.ts";
import { changesSince, FORMAT, NewerFormat, now } from "../signed.ts";
import { isStatic } from "../staticaddress.ts";
import { ITEM_PATH, ownChanges, readTree, spareFiles, type Tree } from "../tree.ts";
import { isTrustmark } from "../trustmark.ts";
import type { Change, Discarded, PublishState, Removable } from "../views.ts";
import { keepBytesOf } from "./bytes.ts";
import { afterSent, authorOf, type Got, HostError, sentOf } from "./host.ts";
import { keyInUnpushed, keyState, loadKeyFile } from "./keyfile.ts";
import { sending } from "./lock.ts";
import {
  choiceArrived,
  isSentByPublish,
  keepLaterMemory,
  memoryArrived,
  memoryPath,
  readOwnMemory,
  sealForPublish,
} from "./memory.ts";
import { isBehind, movedAway, movingNow, publishOldPlace, wrongPlace } from "./place.ts";
import { profilePath, readOwnProfile } from "./profile.ts";
import { OLDER_COPIES } from "./site.ts";
import { olderCopies } from "./target.ts";
import { dropLeft, OtherMemory, PublishedElsewhere, upload } from "./upload.ts";
import { replaceFile } from "./write.ts";

/**
 * The paths a publish commits: the user's tree and `.gitignore`. Nothing else
 * in the content repository is ever staged, so a stray file is never
 * published by accident.
 */
export function publishPaths(publicKey: string): string[] {
  return [publicKey, ".gitignore"];
}

/** Whether `file`, a path relative to the content repository, is a sealed file. */
const isSealedPath = (file: string): boolean => file.split("/")[1] === "files" && SEALED_NAME.test(path.basename(file));

/**
 * The path of an index or of a private memory, relative to the content
 * repository. A publish writes both itself, so neither is a change of the
 * user's that waits to be published.
 */
const INDEX_PATH = /^[0-9a-f]{64}\/(?:index\.json|private-memory\.txt)$/;

/**
 * What is saved and not published yet, and what would stop a publish. Reads
 * only from disk: the count of unpushed commits is as of the last push or
 * fetch. An index that is missing or stale is not a change: the next publish
 * of anything else writes it. Nor is the private memory: every publish has it.
 */
export async function publishState(meDir: string, keyFile: string, branch?: string): Promise<PublishState> {
  return (await stateAndTree(meDir, keyFile, branch)).state;
}

/** The `PublishState`, and the tree that it was made from. */
async function stateAndTree(
  meDir: string,
  keyFile: string,
  branch?: string,
): Promise<{ state: PublishState; tree: Tree }> {
  // Before the changes are read: a commit made in between then gives a hash that no publish accepts.
  const head = headCommit(meDir);
  const identity = await loadKeyFile(keyFile);
  const { publicKey } = identity;
  const { problems, warnings } = await keyState(meDir, keyFile);
  problems.push(...wrongBranch(meDir, branch));
  const encryption = await encryptionOf(identity);
  const tree = await readTree(meDir, publicKey, { checkFiles: true, encryption });
  const memory = await readOwnMemory(meDir, publicKey, encryption);
  if (memory.problem !== undefined) warnings.push(memory.problem.text);
  const sent = sentOf(meDir, publicKey) ?? (() => "no" as const);
  const removable: Removable[] = [];
  for (const p of tree.problems) {
    const problem = `${p.path}: ${p.reason}`;
    problems.push(problem);
    // Nothing is wrong with a newer one.
    if (ITEM_PATH.test(p.path) && p.newer !== true) {
      removable.push({ problem, kind: "item", ref: p.path.slice(0, -".txt".length), path: p.path, sent: sent(p.path) });
    }
  }
  if (tree.profile === undefined && !tree.problems.some((p) => p.path === `${publicKey}/profile.txt`)) {
    problems.push(`you have no profile yet. Make one with "nntp2 identity set --handle <h>".`);
  }
  const named = new Set(tree.items.flatMap((i) => i.files));
  const spare = new Set(spareFiles(tree));
  for (const name of tree.files) {
    if (named.has(name)) continue;
    const file = `${publicKey}/files/${name}`;
    const problem = `${file}: ${unusedProblem(tree, name, spare.has(name))}`;
    problems.push(problem);
    if (spare.has(name)) removable.push({ problem, kind: "image", ref: name, path: file, sent: sent(file) });
  }
  problems.push(...wrongPlace(meDir, tree.profile));
  const moving = movingNow(meDir);
  if (moving?.behind === true) {
    warnings.push(
      `Your old place, ${moving.from}, does not have all that you published. The next publish tries it again. ` +
        `If it is gone, stop publishing there: "nntp2 repository move --finish", or the button on your profile page.`,
    );
  }
  const older = [undefined, ...(moving === undefined ? [] : [BEFORE_MOVE])].some(
    (remote) => olderCopies(meDir, remote) !== undefined,
  );
  if (older) warnings.push(`${OLDER_COPIES} Publish again to delete them, also when nothing else is new.`);
  if (tree.size > LARGE_TREE) {
    warnings.push(
      `Everything you publish comes to ${sizeText(tree.size)}. Everyone who reads you copies all of it, ` +
        "and your git host may ask for repositories under about 1 GB.",
    );
  }
  const formats = [...(tree.profile === undefined ? [] : [tree.profile]), ...tree.items].map((file) => file.format);
  const items = new Map([...tree.items, ...tree.sealed].map((i) => [`${formatRef(i.key)}.txt`, i]));
  const listed = ownChanges(meDir, publishPaths(publicKey)).filter((c) => !INDEX_PATH.test(c.path));
  const changed = await Promise.all(
    listed.map(async (c): Promise<Change> => {
      const item = items.get(c.path);
      const secret =
        isSealedPath(c.path) ||
        (item === undefined
          ? c.kind !== "new" && ITEM_PATH.test(c.path) && (await isPrivateFile(committedBytes(meDir, c.path)))
          : item.to !== undefined || isSealed(item));
      return { ...c, what: secret ? describeSecret(c.path) : describe(c.path, items), private: secret };
    }),
  );
  const state: PublishState = {
    hash: await hashOf(meDir, head, changed),
    changes: changed,
    ...(await unpushedOf(meDir, publicKey)),
    discards: await discardsOf(meDir, publicKey, changed, items),
    problems,
    removable,
    warnings,
    older: formats.filter((format) => format < FORMAT).length,
    upgrades: changesSince(Math.min(FORMAT, ...formats)),
    ...(moving === undefined ? {} : { moving }),
    ...(older ? { olderCopies: true as const } : {}),
  };
  return { state, tree };
}

/**
 * What is wrong with the file `name`, which no item that can be read names, and
 * what to do. A private item that does not open is no problem of its own, so it
 * is named here: nothing else would tell the user what stops the publish.
 *
 * What it says of those items stands in until the gate of
 * docs/plans/todo/sanitizers.md is built. The gate then finds them itself, and its
 * result replaces these words.
 */
function unusedProblem(tree: Tree, name: string, spare: boolean): string {
  const sealed = SEALED_NAME.test(name);
  // What is in a sealed one that nothing names cannot be known.
  const what = sealed ? "file" : "image";
  if (spare) return `no post of yours uses this ${what}. Delete the file.`;
  const parts: string[] = [];
  if (tree.problems.some((p) => ITEM_PATH.test(p.path))) {
    parts.push(`no post of yours that can be read uses this ${what}. Put the posts that cannot be read right first.`);
  }
  if (sealed && tree.sealed.length > 0) {
    const commands = tree.sealed.map((item) => `"nntp2 item remove ${formatRef(item.key)}"`).join(", ");
    const one = tree.sealed.length === 1;
    parts.push(
      `${one ? "a private item of yours does" : `${tree.sealed.length} private items of yours do`} not open, and could ` +
        `use this file. If you do not need ${one ? "it" : "them"}, remove ${one ? "it" : "each"} with ${commands}. ` +
        "Then delete the file.",
    );
  }
  if (sealed && tree.items.some((item) => item.partly === true)) {
    parts.push("part of a message of yours needs a newer nntp2, and could use this file. Update nntp2.");
  }
  return parts.join(" ");
}

/**
 * What discarding would change: `changed`, and what commits that are not on the
 * host have. If it turns out that they are there, they stay. Nothing before
 * the first publish, when there is nothing to go back to.
 */
async function discardsOf(
  meDir: string,
  publicKey: string,
  changed: readonly Change[],
  items: ReadonlyMap<string, Item>,
): Promise<Discarded[]> {
  const base = sentBase(meDir);
  if (base === undefined || fileAt(meDir, base, `${publicKey}/profile.txt`) === undefined) return [];
  const tops = publishPaths(publicKey);
  const committed = changedBetween(meDir, base, "HEAD").filter(
    (c) => tops.includes(c.path.split("/")[0]!) && !INDEX_PATH.test(c.path),
  );
  const unsure = new Set(committed.map((c) => c.path));
  const onDisk = new Map(changed.map((c) => [c.path, c.kind !== "removed"]));
  const becomes = { new: "deleted", changed: "undone", removed: "back" } as const;
  return [
    ...changed
      .filter((c) => !unsure.has(c.path))
      .map(({ path: file, what, private: secret, kind }) => ({
        path: file,
        what,
        private: secret,
        becomes: becomes[kind],
      })),
    ...(await Promise.all(
      committed.map(async ({ path: file, kind }) => {
        const item = items.get(file);
        let secret = isSealedPath(file) || (item !== undefined && (item.to !== undefined || isSealed(item)));
        // Gone from the disk. Git is asked only then: after an upgrade there can be thousands that are not.
        if (item === undefined && ITEM_PATH.test(file)) {
          const raw = fileAt(meDir, "HEAD", file) ?? fileAt(meDir, base, file);
          secret = raw !== undefined && (await isPrivateFile(raw));
        }
        const there = onDisk.get(file) ?? kind !== "removed";
        return {
          path: file,
          what: secret ? describeSecret(file) : describe(file, items),
          private: secret,
          becomes: kind === "new" ? becomes.new : there ? becomes.changed : becomes.removed,
          unsure: true as const,
        };
      }),
    )),
  ];
}

/** What is wrong when the checkout is not on the branch that the configuration names, or cannot be. */
function wrongBranch(meDir: string, branch: string | undefined): string[] {
  if (branch === undefined) return [];
  if (isStatic(remoteUrl(meDir) ?? "")) {
    return [`a static host has no branches, and the branch setting is ${branch}. Publish without it.`];
  }
  const on = currentBranch(meDir);
  if (on === branch) return [];
  return [
    `${meDir} is on ${on ?? "no branch"}, but the branch setting is ${branch}. Use a checkout made for that branch.`,
  ];
}

/**
 * The `hash` of a `PublishState`. It covers what is in each file, because a
 * file can change again and still be the same line in the list. The commits
 * not pushed are covered by the newest, which names those before it. The index
 * is not in it, because it follows from the rest.
 */
export async function hashOf(meDir: string, head: string | undefined, changed: readonly Change[]): Promise<string> {
  const files: (readonly string[])[] = [];
  for (const { path: file, kind } of changed) {
    // The name of an image is the hash of its bytes, and one that does not match stops a publish.
    const named = file.split("/")[1] === "files";
    files.push([kind, file, kind === "removed" || named ? "" : await contentHash(path.join(meDir, file))]);
  }
  return createHash("sha256")
    .update(JSON.stringify([head ?? "", files]))
    .digest("hex");
}

/** The SHA-256 of a file, or nothing when it was removed since it was listed. */
async function contentHash(file: string): Promise<string> {
  try {
    return createHash("sha256")
      .update(await fs.readFile(file))
      .digest("hex");
  } catch (e) {
    if (isMissing(e)) return "";
    throw e;
  }
}

/** Whether the bytes of an item's file are a private one. Needs no key. */
async function isPrivateFile(raw: Bytes): Promise<boolean> {
  try {
    return isSealed(await readItem(raw));
  } catch {
    return false;
  }
}

/** How many commits are not pushed, how many of them changed something private, and something public, and the profile. */
async function unpushedOf(
  meDir: string,
  publicKey: string,
): Promise<Pick<PublishState, "unpushed" | "unpushedPrivate" | "unpushedPublic" | "unpushedProfile">> {
  // Every publish changes the index, so it says nothing about whether one was public.
  // Every publish has the memory too, and a commit of nothing else has nothing that waits.
  const commits = unpushedFiles(meDir)
    .filter((files) => files.length === 0 || files.some((f) => f.path !== memoryPath(publicKey)))
    .map((files) => files.filter((f) => !INDEX_PATH.test(f.path)));
  const itemBlobs = commits.flatMap((files) => files.filter((f) => ITEM_PATH.test(f.path)).map((f) => f.blob));
  const sealed = new Set<string>();
  for (const [name, raw] of blobs(meDir, itemBlobs)) if (await isPrivateFile(raw)) sealed.add(name);
  const isSecret = (f: { readonly path: string; readonly blob: string }) => sealed.has(f.blob) || isSealedPath(f.path);
  return {
    unpushed: commits.length,
    unpushedPrivate: commits.filter((files) => files.some(isSecret)).length,
    unpushedPublic: commits.filter((files) => files.length === 0 || files.some((f) => !isSecret(f))).length,
    unpushedProfile: commits.some((files) => files.some((f) => f.path === `${publicKey}/profile.txt`)),
  };
}

/** The size in bytes above which a publish warns. */
const LARGE_TREE = 500_000_000;

/** What a private file is, in a list that is copied and shown to others: nothing more than that it is private. */
const describeSecret = (file: string): string => (isSealedPath(file) ? "a private file" : "a private item");

/** What a file in the user's content repository is, in a few words. */
function describe(file: string, items: ReadonlyMap<string, Item>): string {
  if (file === ".gitignore") return "keeps your private key out of git";
  if (file.endsWith("/profile.txt")) return "your profile";
  if (file.split("/")[1] === "files") return "an image";
  const item = items.get(file);
  // Removed, or it fails verification and is listed as a problem.
  if (item === undefined) return "a post, reply or reaction";
  if (isReaction(item)) return `your reaction ${reactionEmoji(item)}`;
  if (isAnswer(item)) return `your answer "${answerWord(item)}"`;
  if (isAcknowledgement(item))
    return item.acknowledgement?.confirms === undefined ? "your acknowledgement" : "your confirmation";
  if (isTrustmark(item)) return "your trust mark";
  if (isVote(item)) return "your vote";
  if (isResult(item)) return "your signature under a result";
  const text = (item.title ?? new TextDecoder().decode(item.body))
    .replace(/!\[(.*?)\]\(files\/[^)]*\)/g, (_, alt: string) => `[image: ${alt || "no description"}]`)
    .trim()
    .replace(/\s+/g, " ");
  const start = [...text];
  const kind = isMotion(item)
    ? "the vote you started"
    : `your ${isAnyEvent(item, (ref) => latestOf(items.values(), ref)) ? "event" : item.refs.length > 0 ? "reply" : isPhoto(item) ? "photo" : isOffer(item) ? "offer" : "post"}`;
  const what = `${kind} "${start.length > 60 ? start.slice(0, 60).join("") + "…" : text}"`;
  return item.key.version > 1 ? `an edit of ${what}` : what;
}

/** A publish that was refused or failed part way. The message says what to do. */
export class PublishError extends Error {}

export interface Published {
  /** The paths committed by this publish. Empty when there was nothing new. */
  readonly committed: readonly string[];
  /** Whether this publish pushed. */
  readonly pushed: boolean;
  readonly state: PublishState;
}

/**
 * Verifies the user's tree, writes its index, seals their private memory
 * anew, commits all of it and `.gitignore` as the user's handle and public
 * key, and pushes. It does so also when nothing changed: the memory differs
 * each time, so that nobody can tell when it changed. Commits nothing if any file
 * has a problem, or if a commit that it would push holds the key. A failed
 * push leaves the commit. The next publish asks the host whether it arrived,
 * and if not, replaces it with one of what there is now, so that nothing goes
 * out that was removed or changed since. Never pulls, merges or forces. Other
 * changes wait for the commit, and not for the network. Other publishes wait
 * for all of it. For a user on a static host, the push is an upload of the
 * files of that commit.
 *
 * `shown` is the `hash` of the state that the user saw. When something else
 * would be published by now, nothing is. Without it, whatever is there is
 * published, so leave it out only where nobody was shown anything.
 *
 * With `only`, commits what `commitProfile` or `commitMemory` does, and leaves
 * the rest as it is.
 */
export async function publish(
  meDir: string,
  keyFile: string,
  branch?: string,
  shown?: string,
  only?: Only,
): Promise<Published> {
  return sending(meDir, async () => {
    const { publicKey } = await loadKeyFile(keyFile);
    try {
      const done = await publishNow(meDir, keyFile, branch, shown, only);
      const when = choiceArrived(meDir, publicKey);
      return when === undefined ? done : { ...done, state: { ...done.state, chosenElsewhere: when } };
    } catch (e) {
      // The choice holds although nothing was published, and nothing else would say so.
      const when = e instanceof PublishError ? choiceArrived(meDir, publicKey) : undefined;
      if (when === undefined) throw e;
      throw new PublishError(`${(e as Error).message}\n${chosenElsewhere(when, CHANGE_EITHER_WAY)}`, { cause: e });
    }
  });
}

/** What a publish can send by itself. */
type Only = "profile" | "memory";

const NOT_PUBLISHED: Readonly<Record<Only, string>> = {
  profile: "your profile was not published:",
  memory: "your private memory was not published:",
};

async function publishNow(
  meDir: string,
  keyFile: string,
  branch?: string,
  shown?: string,
  only?: Only,
  again: { readonly taken?: Bytes } | undefined = undefined,
): Promise<Published> {
  const not = only === undefined ? "nothing was published:" : NOT_PUBLISHED[only];
  // Before the host is asked: a key in a commit matters more than a host that cannot be read.
  const key = await keyInUnpushed(meDir, keyFile);
  if (key !== undefined) throw new PublishError(`${not}\n  ${key}`);
  const owner = await loadKeyFile(keyFile);
  const own = owner.publicKey;
  const warnings: string[] = [];
  const { committed, tip } = await afterSent(meDir, owner, async (base, got) => {
    if (got !== undefined && got.kept.length > 0) warnings.push(keptHere(got, only === "memory"));
    if (only === "profile") {
      return { committed: await commitProfile(meDir, keyFile, base, warnings, branch), tip: headCommit(meDir) };
    }
    if (only === "memory") {
      return { committed: await commitMemory(meDir, owner, keyFile, base, warnings, branch), tip: headCommit(meDir) };
    }
    await keepBytesOf(meDir, keyFile);
    const { state: before, tree } = await stateAndTree(meDir, keyFile, branch);
    if (before.problems.length > 0) {
      throw new PublishError(`nothing was published:\n  ${before.problems.join("\n  ")}`);
    }
    // What was taken from another computer moved the newest commit, and nothing that the user was shown.
    const seen = got === undefined ? before.hash : await hashOf(meDir, got.was, before.changes);
    if (shown !== undefined && shown !== before.hash && shown !== seen) {
      throw new PublishError(
        "nothing was published: what there is to publish changed after you were shown it. Look at it again, then publish.",
      );
    }
    const identity = await loadKeyFile(keyFile);
    const { publicKey } = identity;
    const memory = await sealForPublish(meDir, identity);
    warnings.push(...memory.said);
    const committed = [...before.changes.map((c) => c.path), ...memory.paths];
    // With commits that did not arrive, also when nothing changed: one that was stopped can have left an old index.
    const waiting = headCommit(meDir) !== base;
    if (committed.length > 0 || waiting) {
      const index = `${publicKey}/${INDEX}`;
      await replaceFile(meDir, path.join(meDir, index), buildIndex(publicKey, tree));
      committed.push(...ownChanges(meDir, [index]).map((c) => c.path));
      const author = authorOf(publicKey, await readOwnProfile(meDir, publicKey));
      if (committed.length > 0) commit(meDir, committed, `Publish ${now()}`, author);
      if (waiting) replaceCommits(meDir, base, [], `Publish ${now()}`, author);
    }
    return { committed, tip: headCommit(meDir) };
  }).catch((e: unknown) => {
    if (!(e instanceof HostError)) throw e;
    throw new PublishError(`${not} ${e.message}`, { cause: e });
  });
  const uploads = isStatic(remoteUrl(meDir) ?? "");
  let pushed = false;
  if (tip !== undefined && unpushed(meDir, tip) > 0) {
    // Again, and for the very commit that is pushed: something else may have made one since the first check.
    const held = await keyInUnpushed(meDir, keyFile, tip);
    if (held !== undefined) throw new PublishError(`nothing was published:\n  ${held}`);
    try {
      if (uploads) {
        const warning = await upload(meDir, own, tip, undefined, again?.taken);
        if (warning !== undefined) warnings.push(warning);
      } else await push(meDir, tip);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const onceMore = async (taken?: Bytes): Promise<Published> => {
        const next = await publishNow(meDir, keyFile, branch, undefined, only, { ...(taken && { taken }) });
        return { ...next, committed: [...new Set([...committed, ...next.committed])] };
      };
      // As with a push that is refused, below: what the other computer put there is taken first, and once.
      if (e instanceof OtherMemory && again === undefined) {
        // One that cannot take it would go over it, and could undo a choice there.
        if (!(await isSentByPublish(meDir, keyFile))) {
          const { problem } = await readOwnMemory(meDir, own, await encryptionOf(owner));
          throw new PublishError(
            "nothing was published: another computer published your private memory since, and the one here cannot take " +
              `what it has.\n${problem?.text ?? ""}`,
          );
        }
        await keepLaterMemory(meDir, owner, e.raw);
        return await onceMore(e.raw);
      }
      if (e instanceof PublishedElsewhere) throw new PublishError(message, { cause: e });
      if (uploads) {
        throw new PublishError(
          `the upload failed: ${message}\nYour changes are committed. Run "nntp2 repository publish" again to upload them.`,
          { cause: e },
        );
      }
      const moved = await movedAway(meDir, own, message);
      // Another computer published since the host was last asked. The commit that was just made waits, so the host is
      // asked now, and what it has is taken first. Once: something else is wrong when that is refused too.
      if (moved === undefined && isBehind(message) && again === undefined) return await onceMore();
      throw new PublishError(
        `the push failed: ${message}${signInHint(message)}\n` +
          (moved ?? `Your changes are committed. Run "nntp2 repository publish" again to push them.`),
      );
    }
    pushed = true;
    memoryArrived(meDir, own);
  } else if (uploads) {
    const warning = await dropLeft(meDir, "origin");
    if (warning !== undefined) warnings.push(warning);
  }
  // While the user moves, the old place gets the same. One that cannot be reached is a warning in the state.
  const missed = tip === undefined ? undefined : await publishOldPlace(meDir, own, tip);
  if (missed !== undefined) warnings.push(`The old place: ${missed}`);
  const state = await publishState(meDir, keyFile, branch);
  // What was just found says more than what is noted.
  const noted = warnings.some((w) => w.includes(OLDER_COPIES))
    ? (w: string) => !w.startsWith(OLDER_COPIES)
    : () => true;
  return { committed, pushed, state: { ...state, warnings: [...state.warnings.filter(noted), ...warnings] } };
}

/** What to tell the user of the files that this computer and another one both changed. With `waits`, none of them was sent. */
const keptHere = ({ kept }: Got, waits: boolean): string =>
  `You changed ${kept.length === 1 ? "a file" : `${kept.length} files`} on this computer and on another one: ${kept.join(", ")}. ` +
  `What this computer has ${waits ? "goes out with your next publish" : "is published"}. ` +
  "What the other one published before is in the history of your repository.";

/** As `publish`, for the private memory alone. */
export const publishMemory = (meDir: string, keyFile: string, branch?: string): Promise<Published> =>
  publish(meDir, keyFile, branch, undefined, "memory");

/** As `publish`, for the profile alone, with what an earlier publish could not push and the user still has. */
export const publishProfile = (meDir: string, keyFile: string, branch?: string): Promise<Published> =>
  publish(meDir, keyFile, branch, undefined, "profile");

/**
 * Commits the user's profile, `.gitignore`, their private memory sealed anew
 * and an index of what is committed, and returns their paths. Puts what to tell
 * the user in `warnings`. Nothing wrong with a post stops it, because no post is
 * committed. Commits since
 * `base` did not arrive. What they have goes along, except what the user has
 * removed or changed since.
 */
async function commitProfile(
  meDir: string,
  keyFile: string,
  base: string | undefined,
  warnings: string[],
  branch?: string,
): Promise<string[]> {
  await keepBytesOf(meDir, keyFile);
  const identity = await loadKeyFile(keyFile);
  const { publicKey } = identity;
  const { problems } = await keyState(meDir, keyFile);
  problems.push(...wrongBranch(meDir, branch));
  const own = `${publicKey}/profile.txt`;
  const profile = await readOwnProfile(meDir, publicKey).catch((e: unknown) => {
    problems.push(`${own}: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  });
  if (profile === undefined && problems.length === 0) {
    problems.push(`you have no profile yet. Make one with "nntp2 identity set --handle <h>".`);
  }
  problems.push(...wrongPlace(meDir, profile));
  if (problems.length > 0) throw new PublishError(`your profile was not published:\n  ${problems.join("\n  ")}`);

  const author = authorOf(publicKey, profile);
  const waiting = headCommit(meDir) !== base;
  // Before the index is made, which names what is committed.
  if (waiting) replaceCommits(meDir, base, changedSince(meDir, base, publicKey), `Publish ${now()}`, author);
  const memory = await sealForPublish(meDir, identity);
  warnings.push(...memory.said);
  const committed = [...ownChanges(meDir, [own, ".gitignore"]).map((c) => c.path), ...memory.paths];
  if (committed.length === 0 && !waiting) return [];
  const index = `${publicKey}/${INDEX}`;
  const listed = await committedItems(meDir, publicKey);
  listed.hashes.set(own, await contentHash(profilePath(meDir, publicKey)));
  await replaceFile(meDir, path.join(meDir, index), buildIndex(publicKey, listed));
  committed.push(...ownChanges(meDir, [index]).map((c) => c.path));
  if (committed.length > 0) commit(meDir, committed, `Publish ${now()}`, author);
  if (waiting) replaceCommits(meDir, base, [], `Publish ${now()}`, author);
  return committed;
}

/**
 * Commits the user's private memory, sealed anew, and nothing else, and returns
 * its path. Commits since `base` did not arrive. All that they have is taken
 * out of them, stays as it is on disk, and waits for the next publish. The
 * index stays the one of `base`, which lists what `base` has. Nothing wrong
 * with the profile or a post stops it, because none is sent.
 */
async function commitMemory(
  meDir: string,
  identity: Identity,
  keyFile: string,
  base: string | undefined,
  warnings: string[],
  branch?: string,
): Promise<string[]> {
  await keepBytesOf(meDir, keyFile);
  const { publicKey } = identity;
  const { problems } = await keyState(meDir, keyFile);
  problems.push(...wrongBranch(meDir, branch));
  const own = `${publicKey}/profile.txt`;
  const sent = base === undefined ? undefined : fileAt(meDir, base, own);
  if (base === undefined || sent === undefined) problems.push("your profile is not published yet. Publish that first.");
  // Not the one on disk, whose handle can be a new one that waits.
  const profile = sent === undefined ? undefined : await readProfile(sent, publicKey).catch(() => undefined);
  problems.push(...wrongPlace(meDir, await readOwnProfile(meDir, publicKey).catch(() => profile)));
  if (base === undefined || problems.length > 0) {
    throw new PublishError(`${NOT_PUBLISHED.memory}\n  ${problems.join("\n  ")}`);
  }
  const author = authorOf(publicKey, profile);
  if (headCommit(meDir) !== base) {
    const back = changedBetween(meDir, base, "HEAD").map((c) => c.path);
    replaceCommits(meDir, base, back, `Publish ${now()}`, author);
  }
  const memory = await sealForPublish(meDir, identity);
  if (memory.paths.length === 0) {
    const { problem } = await readOwnMemory(meDir, publicKey, await encryptionOf(identity));
    throw new PublishError(`${NOT_PUBLISHED.memory} ${problem?.text ?? "it cannot be used"}`);
  }
  warnings.push(...memory.said);
  commit(meDir, memory.paths, `Publish ${now()}`, author);
  return [...memory.paths];
}

/**
 * The path of each post, reply, reaction and image that the commits since
 * `base` have, and that is another on disk by now, or gone. The profile and the
 * index are not in it: both are committed again.
 */
function changedSince(meDir: string, base: string | undefined, publicKey: string): string[] {
  const sinceBase =
    base === undefined
      ? [...committedFiles(meDir, publicKey).keys()]
      : changedBetween(meDir, base, "HEAD").map((c) => c.path);
  const now = new Set(ownChanges(meDir, [publicKey]).map((c) => c.path));
  return sinceBase.filter((file) => now.has(file) && !INDEX_PATH.test(file) && file !== `${publicKey}/profile.txt`);
}

/**
 * What `buildIndex` needs of the items and images committed at `HEAD`. The
 * disk can have others, and the index may not name what nobody can fetch.
 */
async function committedItems(meDir: string, publicKey: string) {
  const committed = committedFiles(meDir, publicKey);
  const paths = [...committed.keys()].filter((file) => ITEM_PATH.test(file));
  const bytes = blobs(
    meDir,
    paths.map((file) => committed.get(file)!),
  );
  const sealed: Item[] = [];
  const hashes = new Map<string, string>();
  for (const file of paths) {
    const raw = bytes.get(committed.get(file)!)!;
    const [author, id, name] = file.split("/") as [string, string, string];
    try {
      // With no key to open it, a private one says only what anyone can read.
      sealed.push(await readItem(raw, { author, id, version: Number(name.slice(0, -".txt".length)) }));
      hashes.set(file, createHash("sha256").update(raw).digest("hex"));
    } catch (e) {
      if (!(e instanceof NewerFormat)) continue; // For everyone else it is missing too.
      throw new PublishError(
        `your profile was not published:\n  ${file} was written by a newer version of nntp2. Update nntp2 first.`,
      );
    }
  }
  const files = [...committed.keys()]
    .filter((file) => file.startsWith(`${publicKey}/files/`))
    .map((file) => file.slice(`${publicKey}/files/`.length))
    .filter(isFileName);
  return { items: [], sealed, files, hashes };
}
