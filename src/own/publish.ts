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
  changes,
  commit,
  committedBytes,
  currentBranch,
  headCommit,
  push,
  unpushed,
  unpushedFiles,
} from "../git.ts";
import { sizeText } from "../image.ts";
import { buildIndex, INDEX } from "../indexfile.ts";
import { isReaction, type Item, readItem, reactionEmoji } from "../item.ts";
import type { Bytes } from "../keys.ts";
import { isSealed } from "../private.ts";
import { encryptionOf } from "../seal.ts";
import { formatRef } from "../ref.ts";
import { changesSince, FORMAT, now } from "../signed.ts";
import { ITEM_PATH, readTree, spareFiles, type Tree } from "../tree.ts";
import type { Change, PublishState, Removable } from "../views.ts";
import { keepBytesOf } from "./bytes.ts";
import { keyInUnpushed, keyState, loadKeyFile } from "./keyfile.ts";
import { changing } from "./lock.ts";
import { readOwnProfile } from "./profile.ts";
import { replaceFile } from "./write.ts";

/**
 * The paths a publish commits: the user's tree and `.gitignore`. Nothing else
 * in the content repository is ever staged, so a stray file is never
 * published by accident.
 */
function publishPaths(publicKey: string): string[] {
  return [publicKey, ".gitignore"];
}

/** The path of an index, relative to the content repository. */
const INDEX_PATH = /^[0-9a-f]{64}\/index\.json$/;

/**
 * What is saved and not published yet, and what would stop a publish. Reads
 * only from disk: the count of unpushed commits is as of the last push or
 * fetch. An index that is missing or stale is not a change: the next publish
 * of anything else writes it.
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
  const on = currentBranch(meDir);
  if (branch !== undefined && on !== branch) {
    problems.push(
      `${meDir} is on ${on ?? "no branch"}, but the branch setting is ${branch}. Use a checkout made for that branch.`,
    );
  }
  const tree = await readTree(meDir, publicKey, { checkFiles: true, encryption: await encryptionOf(identity) });
  const removable: Removable[] = [];
  for (const p of tree.problems) {
    const problem = `${p.path}: ${p.reason}`;
    problems.push(problem);
    // Nothing is wrong with a newer one.
    if (ITEM_PATH.test(p.path) && p.newer !== true) {
      removable.push({ problem, kind: "item", ref: p.path.slice(0, -".txt".length), path: p.path });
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
    const problem = spare.has(name)
      ? `${file}: no post of yours uses this image. Delete the file.`
      : `${file}: no post of yours that can be read uses this image. Put the posts that cannot be read right first.`;
    problems.push(problem);
    if (spare.has(name)) removable.push({ problem, kind: "image", ref: name, path: file });
  }
  if (tree.size > LARGE_TREE) {
    warnings.push(
      `Everything you publish comes to ${sizeText(tree.size)}. Everyone who reads you copies all of it, ` +
        "and GitHub asks for repositories under about 1 GB.",
    );
  }
  const formats = [...(tree.profile === undefined ? [] : [tree.profile]), ...tree.items].map((file) => file.format);
  const items = new Map([...tree.items, ...tree.sealed].map((i) => [`${formatRef(i.key)}.txt`, i]));
  const listed = changes(meDir, publishPaths(publicKey)).filter((c) => !INDEX_PATH.test(c.path));
  const changed = await Promise.all(
    listed.map(async (c): Promise<Change> => {
      const item = items.get(c.path);
      const secret =
        item === undefined
          ? c.kind !== "new" && ITEM_PATH.test(c.path) && (await isPrivateFile(committedBytes(meDir, c.path)))
          : item.to !== undefined || isSealed(item);
      return { ...c, what: secret ? "a private post" : describe(c.path, items), private: secret };
    }),
  );
  const state = {
    hash: await hashOf(meDir, head, changed),
    changes: changed,
    ...(await unpushedOf(meDir)),
    problems,
    removable,
    warnings,
    older: formats.filter((format) => format < FORMAT).length,
    upgrades: changesSince(Math.min(FORMAT, ...formats)),
  };
  return { state, tree };
}

/**
 * The `hash` of a `PublishState`. It covers what is in each file, because a
 * file can change again and still be the same line in the list. The commits
 * not pushed are covered by the newest, which names those before it. The index
 * is not in it, because it follows from the rest.
 */
async function hashOf(meDir: string, head: string | undefined, changed: readonly Change[]): Promise<string> {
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

/** How many commits are not pushed, and how many of them changed something private, and something public. */
async function unpushedOf(
  meDir: string,
): Promise<Pick<PublishState, "unpushed" | "unpushedPrivate" | "unpushedPublic">> {
  // Every publish changes the index, so it says nothing about whether one was public.
  const commits = unpushedFiles(meDir).map((files) => files.filter((f) => !INDEX_PATH.test(f.path)));
  const itemBlobs = commits.flatMap((files) => files.filter((f) => ITEM_PATH.test(f.path)).map((f) => f.blob));
  const secret = new Set<string>();
  for (const [name, raw] of blobs(meDir, itemBlobs)) if (await isPrivateFile(raw)) secret.add(name);
  return {
    unpushed: commits.length,
    unpushedPrivate: commits.filter((files) => files.some((f) => secret.has(f.blob))).length,
    unpushedPublic: commits.filter((files) => files.length === 0 || files.some((f) => !secret.has(f.blob))).length,
  };
}

/** The size in bytes above which a publish warns. */
const LARGE_TREE = 500_000_000;

/** What a file in the user's content repository is, in a few words. */
function describe(file: string, items: ReadonlyMap<string, Item>): string {
  if (file === ".gitignore") return "keeps your private key out of git";
  if (file.endsWith("/profile.txt")) return "your profile";
  if (file.split("/")[1] === "files") return "an image";
  const item = items.get(file);
  // Removed, or it fails verification and is listed as a problem.
  if (item === undefined) return "a post, reply or reaction";
  if (isReaction(item)) return `your reaction ${reactionEmoji(item)}`;
  const text = (item.title ?? new TextDecoder().decode(item.body))
    .replace(/!\[(.*?)\]\(files\/[^)]*\)/g, (_, alt: string) => `[image: ${alt || "no description"}]`)
    .trim()
    .replace(/\s+/g, " ");
  const start = [...text];
  const what = `your ${item.refs.length > 0 ? "reply" : "post"} "${start.length > 60 ? start.slice(0, 60).join("") + "…" : text}"`;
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
 * Verifies the user's tree, writes its index, commits both and `.gitignore`
 * as the user's handle and public key, and pushes. Commits nothing if any file
 * has a problem, or if a commit that it would push holds the key. A failed
 * push leaves the commit, and the next publish pushes it. Never pulls, merges
 * or forces. Other changes wait for the commit, and not for the push.
 *
 * `shown` is the `hash` of the state that the user saw. When something else
 * would be published by now, nothing is. Without it, whatever is there is
 * published, so leave it out only where nobody was shown anything.
 */
export async function publish(meDir: string, keyFile: string, branch?: string, shown?: string): Promise<Published> {
  const { committed, tip } = await changing(meDir, async () => {
    await keepBytesOf(meDir, keyFile);
    const { state: before, tree } = await stateAndTree(meDir, keyFile, branch);
    if (before.problems.length > 0) {
      throw new PublishError(`nothing was published:\n  ${before.problems.join("\n  ")}`);
    }
    if (shown !== undefined && shown !== before.hash) {
      throw new PublishError(
        "nothing was published: what there is to publish changed after you were shown it. Look at it again, then publish.",
      );
    }
    const { publicKey } = await loadKeyFile(keyFile);
    const committed = before.changes.map((c) => c.path);
    if (committed.length > 0) {
      const index = `${publicKey}/${INDEX}`;
      await replaceFile(meDir, path.join(meDir, index), buildIndex(publicKey, tree));
      committed.push(...changes(meDir, [index]).map((c) => c.path));
      const profile = await readOwnProfile(meDir, publicKey);
      commit(meDir, committed, `Publish ${now()}`, {
        name: profile?.handle ?? publicKey.slice(0, 16),
        email: `${publicKey}@nntp2.invalid`,
      });
    }
    return { committed, tip: headCommit(meDir) };
  });
  let pushed = false;
  if (tip !== undefined && unpushed(meDir, tip) > 0) {
    // Again, and for the very commit that is pushed: something else may have made one since the first check.
    const held = await keyInUnpushed(meDir, keyFile, tip);
    if (held !== undefined) throw new PublishError(`nothing was published:\n  ${held}`);
    try {
      await push(meDir, tip);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Signed in to `gh` is not yet signed in for git.
      const signIn = /could not read Username for 'https:\/\/github\.com/.test(message)
        ? `\nGit is not signed in to GitHub. Run "gh auth login", then "gh auth setup-git".`
        : "";
      throw new PublishError(
        `the push failed: ${message}${signIn}\n` +
          `Your changes are committed. Run "nntp2 repository publish" again to push them.`,
      );
    }
    pushed = true;
  }
  return { committed, pushed, state: await publishState(meDir, keyFile, branch) };
}
