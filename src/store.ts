/**
 * A user's own content repository on disk: cloning it, the key file, the
 * profile, and publishing.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  changes,
  clone,
  commit,
  committedTopLevel,
  isIgnored,
  isRepository,
  isTracked,
  push,
  remoteUrl,
  unpushed,
} from "./git.ts";
import { isEmoji, isReaction, type Item, type ItemKey, type NewItem, REACTION_TYPE, reactionEmoji, writeItem } from "./item.ts";
import { type Identity, loadIdentity, newIdentity, PUBLIC_KEY } from "./keys.ts";
import { type Connection, HANDLE, type NewProfile, type Profile, readProfile, writeProfile } from "./profile.ts";
import { ID, type Ref } from "./ref.ts";
import { now } from "./signed.ts";
import { readTree } from "./tree.ts";
import type { Change, PublishState, Status } from "./views.ts";

export type { PublishState, Stage, Status } from "./views.ts";

/** Where a user's profile is, inside their content repository. */
export function profilePath(repo: string, publicKey: string): string {
  return path.join(repo, publicKey, "profile.txt");
}

/** Whether `file` is `dir` or somewhere under it. */
function inside(dir: string, file: string): boolean {
  const rel = path.relative(dir, file);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

/**
 * Throws unless git ignores the key file and does not track it. A key file
 * outside the content repository is safe from it. Call this before any
 * commit or push of the content repository.
 */
export function checkKeyIgnored(meDir: string, keyFile: string): void {
  if (!inside(meDir, keyFile)) return;
  const rel = path.relative(meDir, keyFile);
  if (!isIgnored(meDir, rel)) {
    throw new Error(`git does not ignore ${keyFile}. Add it to ${path.join(meDir, ".gitignore")}.`);
  }
  if (isTracked(meDir, rel)) {
    throw new Error(`git tracks ${keyFile}. Remove it from the repository with "git rm --cached".`);
  }
}

/**
 * Adds the key file to the content repository's `.gitignore`, unless git
 * already ignores it. Does nothing when the key file is outside the content
 * repository. Does not commit the change.
 */
export async function ignoreKeyFile(meDir: string, keyFile: string): Promise<void> {
  if (!inside(meDir, keyFile)) return;
  const rel = path.relative(meDir, keyFile);
  if (isIgnored(meDir, rel)) return;
  const pattern = "/" + rel.split(path.sep).join("/");
  const ignore = path.join(meDir, ".gitignore");
  const before = (await exists(ignore)) ? await fs.readFile(ignore, "utf8") : "";
  const gap = before === "" || before.endsWith("\n") ? "" : "\n";
  await fs.writeFile(ignore, `${before}${gap}# Your private key. Never commit it.\n${pattern}\n`);
}

/**
 * Clones the user's content repository from `url` into `meDir`, then makes
 * git ignore the key file. Running it again with the same URL only does the
 * second part. Refuses when `meDir` holds anything else, and never deletes
 * or overwrites it. Refuses a repository that is not a content repository,
 * such as this code repository pasted by mistake. A failed clone leaves
 * nothing behind that it made.
 */
export async function initRepository(meDir: string, keyFile: string, url: string): Promise<Status> {
  const made = await claimDir(meDir, url);
  if (made === "cloned already") {
    checkContentRepository(meDir, url);
  } else {
    try {
      await clone(url, meDir);
      checkContentRepository(meDir, url);
    } catch (e) {
      if (made === "created") await fs.rm(meDir, { recursive: true, force: true });
      else await emptyDir(meDir);
      throw e;
    }
  }
  await ignoreKeyFile(meDir, keyFile);
  return ownStatus(meDir, keyFile);
}

/**
 * Throws unless what is committed in the clone at `meDir` could be a content
 * repository: nothing yet, or at most one `<public key>/` directory and a
 * `.gitignore`. See "Content repositories" in docs/format.md.
 */
function checkContentRepository(meDir: string, url: string): void {
  const names = committedTopLevel(meDir);
  const others = names.filter((n) => n !== ".gitignore" && !PUBLIC_KEY.test(n));
  const trees = names.filter((n) => PUBLIC_KEY.test(n));
  if (others.length === 0 && trees.length <= 1) return;
  const what =
    others.length > 0
      ? `it holds ${others.slice(0, 5).join(", ")}${others.length > 5 ? ", …" : ""}`
      : `it holds ${trees.length} users' trees`;
  throw new Error(
    `${url} is not a content repository: ${what}. Give the URL of your own <handle>-nntp2 repository, ` +
      "created empty on GitHub with no README, license or .gitignore.",
  );
}

/**
 * Checks that `meDir` can take a clone of `url`. Says whether it is missing
 * ("created", as the clone will make it), an empty directory ("empty"), or
 * already a clone of `url`. Throws for anything else.
 */
async function claimDir(meDir: string, url: string): Promise<"created" | "empty" | "cloned already"> {
  let stat;
  try {
    stat = await fs.lstat(meDir);
  } catch (e) {
    if (isMissing(e)) return "created";
    throw e;
  }
  if (!stat.isDirectory()) throw new Error(`${meDir} is a file, not a directory. Move it out of the way first.`);
  if (isRepository(meDir)) {
    const origin = remoteUrl(meDir);
    if (origin === url) return "cloned already";
    const has = origin === undefined ? "with no origin" : `whose origin is ${origin}`;
    throw new Error(`${meDir} is already a git repository ${has}. Not touching it.`);
  }
  const entries = await fs.readdir(meDir);
  if (entries.length > 0) {
    throw new Error(`${meDir} is not empty and is not a git repository. It holds: ${entries.slice(0, 5).join(", ")}${entries.length > 5 ? ", …" : ""}. Not touching it.`);
  }
  return "empty";
}

/** Removes everything inside `dir`, which `claimDir` found empty. */
async function emptyDir(dir: string): Promise<void> {
  for (const entry of await fs.readdir(dir)) await fs.rm(path.join(dir, entry), { recursive: true, force: true });
}

/**
 * Creates a new identity and writes its key file, readable by its owner
 * only. Never overwrites a key file. If the key file is inside the content
 * repository, makes git ignore it first.
 */
export async function createKeyFile(meDir: string, keyFile: string): Promise<Identity> {
  if (await exists(keyFile)) throw new Error(`${keyFile} already exists. Not overwriting it.`);
  if (inside(meDir, keyFile)) {
    if (!isRepository(meDir)) {
      throw new Error(`${meDir} is not a git repository. Clone your content repository there first.`);
    }
    await ignoreKeyFile(meDir, keyFile);
    checkKeyIgnored(meDir, keyFile);
  }
  const identity = await newIdentity();
  await fs.mkdir(path.dirname(keyFile), { recursive: true });
  // "wx" fails if the file appeared since the check above.
  await fs.writeFile(keyFile, identity.secret + "\n", { flag: "wx", mode: 0o600 });
  return identity;
}

/** Loads the identity in a key file. */
export async function loadKeyFile(keyFile: string): Promise<Identity> {
  let text: string;
  try {
    text = await fs.readFile(keyFile, "utf8");
  } catch (e) {
    if (isMissing(e)) throw new Error(`no key file at ${keyFile}. Run "nntp2 keygen" first.`);
    throw e;
  }
  return loadIdentity(text.trim());
}

/** Reads and verifies a user's own profile. Returns undefined if there is none. */
export async function readOwnProfile(meDir: string, publicKey: string): Promise<Profile | undefined> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = new Uint8Array(await fs.readFile(profilePath(meDir, publicKey)));
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
  return readProfile(raw, publicKey);
}

/** Signs a profile and writes it into the content repository. Returns its path. */
export async function writeOwnProfile(meDir: string, identity: Identity, profile: NewProfile): Promise<string> {
  const file = profilePath(meDir, identity.publicKey);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, await writeProfile(identity, profile));
  return file;
}

/**
 * Works out who the user is, and the first setup step not done yet. Throws
 * if the key file or the profile is there but cannot be used: that needs a
 * person to look at it, not a fresh start.
 */
export async function ownStatus(meDir: string, keyFile: string): Promise<Status> {
  if (!(await exists(meDir)) || !isRepository(meDir)) return { stage: "no-repo", meDir, keyFile };
  const location = remoteUrl(meDir);
  const base = { meDir, keyFile, ...(location === undefined ? {} : { location }) };
  if (!(await exists(keyFile))) return { stage: "no-key", ...base };
  const { publicKey } = await loadKeyFile(keyFile);
  const profile = await readOwnProfile(meDir, publicKey);
  if (profile === undefined) return { stage: "no-profile", ...base, publicKey };
  return { stage: "ready", ...base, publicKey, profile };
}

export interface ProfileChange {
  readonly handle?: string;
  readonly bio?: string;
}

/**
 * Changes the handle or the bio, keeping everything else in the profile, and
 * signs it with a new `updated` time. Creates the profile if there is none.
 */
export async function updateOwnProfile(meDir: string, identity: Identity, change: ProfileChange): Promise<string> {
  if (change.handle !== undefined && !HANDLE.test(change.handle)) {
    throw new Error("a handle is 1 to 64 letters, digits, '.', '_' or '-', and does not start with a dot");
  }
  const current = await readOwnProfile(meDir, identity.publicKey);
  const handle = change.handle ?? current?.handle;
  return writeOwnProfile(meDir, identity, {
    ...(handle === undefined ? {} : { handle }),
    connections: current?.connections ?? [],
    bio: change.bio ?? current?.bio ?? "",
    others: current?.others ?? [],
  });
}

/**
 * Adds a `connection` line to the user's profile, keeping everything else in
 * it, and signs it with a new `updated` time. Throws if there is no profile,
 * or if the profile already has a connection to that public key.
 */
export async function addOwnConnection(meDir: string, identity: Identity, connection: Connection): Promise<Profile> {
  const current = await readOwnProfile(meDir, identity.publicKey);
  if (current === undefined) throw new Error(`you have no profile yet. Run "nntp2 profile --handle <h>" first.`);
  if (current.connections.some((c) => c.publicKey === connection.publicKey)) {
    throw new Error(`you already have a connection to ${connection.publicKey}`);
  }
  await writeOwnProfile(meDir, identity, {
    ...(current.handle === undefined ? {} : { handle: current.handle }),
    connections: [...current.connections, connection],
    bio: current.bio,
    others: current.others,
  });
  return (await readOwnProfile(meDir, identity.publicKey))!;
}

/**
 * Takes the `connection` line for `publicKey` out of the user's profile,
 * keeping everything else in it, and signs it with a new `updated` time.
 * Throws if there is no profile or no such line. Returns the new profile.
 */
export async function removeOwnConnection(meDir: string, identity: Identity, publicKey: string): Promise<Profile> {
  const current = await readOwnProfile(meDir, identity.publicKey);
  if (current === undefined) throw new Error(`you have no profile yet. Run "nntp2 profile --handle <h>" first.`);
  if (!current.connections.some((c) => c.publicKey === publicKey)) {
    throw new Error(`you have no connection to ${publicKey}`);
  }
  await writeOwnProfile(meDir, identity, {
    ...(current.handle === undefined ? {} : { handle: current.handle }),
    connections: current.connections.filter((c) => c.publicKey !== publicKey),
    bio: current.bio,
    others: current.others,
  });
  return (await readOwnProfile(meDir, identity.publicKey))!;
}

/**
 * Signs a new item and writes it into the user's tree, at its key with
 * `.txt` added. Never writes over a file that is already there. Throws if
 * the user has no profile, so that readers have a name to show.
 */
export async function writeOwnItem(meDir: string, identity: Identity, item: NewItem): Promise<ItemKey> {
  if ((await readOwnProfile(meDir, identity.publicKey)) === undefined) {
    throw new Error(`you have no profile yet. Run "nntp2 profile --handle <h>" first.`);
  }
  const { raw, key } = await writeItem(identity, item);
  const file = path.join(meDir, key.author, key.id, `${key.version}.txt`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  // "wx" fails if the file is there: an item is never rewritten.
  await fs.writeFile(file, raw, { flag: "wx" });
  return key;
}

/**
 * Deletes one piece of content, every version of it, from the user's own
 * tree. Deletes nothing outside `<meDir>/<public key>/<id>/`. Copies other
 * people fetched, and the repository's git history, are not touched.
 * Returns whether there was anything to delete.
 */
export async function removeOwnItem(meDir: string, publicKey: string, id: string): Promise<boolean> {
  if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
  const dir = path.join(meDir, publicKey, id);
  if (!(await exists(dir))) return false;
  await fs.rm(dir, { recursive: true, force: true });
  return true;
}

/**
 * Deletes one version of one piece of content from the user's own tree, and
 * the content id's directory when no file is left in it. Returns whether the
 * version was there.
 */
export async function removeOwnVersion(meDir: string, publicKey: string, id: string, version: number): Promise<boolean> {
  if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
  if (!Number.isSafeInteger(version) || version < 1) throw new Error(`bad version ${version}`);
  const dir = path.join(meDir, publicKey, id);
  const file = path.join(dir, `${version}.txt`);
  if (!(await exists(file))) return false;
  await fs.rm(file);
  if ((await fs.readdir(dir)).length === 0) await fs.rmdir(dir);
  return true;
}

export interface ItemChange {
  /** The new title. Omit to keep the title; `null` removes it. */
  readonly title?: string | null;
  readonly body: Uint8Array<ArrayBuffer>;
}

/**
 * Signs the next version of one piece of the user's own content, keeping its
 * `type` and every `ref`, and keeping earlier versions. Throws if the user
 * has no content with that id, or if it is a reaction.
 */
export async function editOwnItem(meDir: string, identity: Identity, id: string, change: ItemChange): Promise<ItemKey> {
  if (!ID.test(id)) throw new Error(`bad content id ${JSON.stringify(id)}`);
  const versions = (await readTree(meDir, identity.publicKey)).items.filter((item) => item.key.id === id);
  if (versions.length === 0) throw new Error(`you have no content ${id}`);
  const latest = versions.reduce((a, b) => (b.key.version > a.key.version ? b : a));
  if (isReaction(latest)) throw new Error("a reaction cannot be edited. Remove it and react again.");
  const title = change.title === undefined ? latest.title : (change.title ?? undefined);
  return writeOwnItem(meDir, identity, {
    id,
    version: latest.key.version + 1,
    type: latest.type,
    refs: latest.refs,
    ...(title === undefined ? {} : { title }),
    body: change.body,
  });
}

/** What to say after an edit. See "Published is permanent" in the content skill. */
export function edited(version: number): string {
  return `Signed and saved as version ${version}. Earlier versions stay in your repository, and anyone who fetched them may keep them.`;
}

/** The user's reactions with `emoji` to the content `ref` names, whichever version. */
async function ownReactions(meDir: string, publicKey: string, ref: Ref, emoji: string): Promise<Item[]> {
  const { items } = await readTree(meDir, publicKey);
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
 * undefined. See "Reactions" in docs/format.md.
 */
export async function react(meDir: string, identity: Identity, ref: Ref, emoji: string): Promise<ItemKey | undefined> {
  if (!isEmoji(emoji)) throw new Error(`${JSON.stringify(emoji)} is not one emoji`);
  if ((await ownReactions(meDir, identity.publicKey, ref, emoji)).length > 0) return undefined;
  return writeOwnItem(meDir, identity, { type: REACTION_TYPE, refs: [ref], body: new TextEncoder().encode(emoji) });
}

/**
 * Removes every one of the user's reactions `emoji` to the content `ref`
 * names, from their own tree. Returns how many it removed. Copies may remain.
 */
export async function unreact(meDir: string, identity: Identity, ref: Ref, emoji: string): Promise<number> {
  if (!isEmoji(emoji)) throw new Error(`${JSON.stringify(emoji)} is not one emoji`);
  const found = await ownReactions(meDir, identity.publicKey, ref, emoji);
  const ids = new Set(found.map((item) => item.key.id));
  for (const id of ids) await removeOwnItem(meDir, identity.publicKey, id);
  return ids.size;
}

/** What to say after a reaction is taken back. See "Published is permanent" in the content skill. */
export const REMOVED = "Removed from your repository. If you had published it, copies may remain.";

/**
 * The paths a publish commits: the user's tree and `.gitignore`. Nothing else
 * in the content repository is ever staged, so a stray file is never
 * published by accident.
 */
function publishPaths(publicKey: string): string[] {
  return [publicKey, ".gitignore"];
}

/**
 * What is saved and not published yet, and what would stop a publish. Reads
 * only from disk: the count of unpushed commits is as of the last push or
 * fetch.
 */
export async function publishState(meDir: string, keyFile: string): Promise<PublishState> {
  const { publicKey } = await loadKeyFile(keyFile);
  const problems: string[] = [];
  try {
    checkKeyIgnored(meDir, keyFile);
  } catch (e) {
    problems.push(e instanceof Error ? e.message : String(e));
  }
  const tree = await readTree(meDir, publicKey);
  for (const p of tree.problems) problems.push(`${p.path}: ${p.reason}`);
  if (tree.profile === undefined && !tree.problems.some((p) => p.path === `${publicKey}/profile.txt`)) {
    problems.push(`you have no profile yet. Make one with "nntp2 profile --handle <h>".`);
  }
  const items = new Map(tree.items.map((i) => [`${i.key.author}/${i.key.id}/${i.key.version}.txt`, i]));
  return {
    changes: changes(meDir, publishPaths(publicKey)).map((c): Change => ({ ...c, what: describe(c.path, items) })),
    unpushed: unpushed(meDir),
    problems,
  };
}

/** What a file in the user's content repository is, in a few words. */
function describe(file: string, items: ReadonlyMap<string, Item>): string {
  if (file === ".gitignore") return "keeps your private key out of git";
  if (file.endsWith("/profile.txt")) return "your profile";
  const item = items.get(file);
  // Removed, or it fails verification and is listed as a problem.
  if (item === undefined) return "a post, reply or reaction";
  if (isReaction(item)) return `your reaction ${reactionEmoji(item)}`;
  const text = (item.title ?? new TextDecoder().decode(item.body)).trim().replace(/\s+/g, " ");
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
 * Verifies the user's tree, commits it and `.gitignore` as the user's handle
 * and public key, and pushes. Commits nothing if any file has a problem. A
 * failed push leaves the commit, and the next publish pushes it. Never
 * pulls, merges or forces.
 */
export async function publish(meDir: string, keyFile: string): Promise<Published> {
  const before = await publishState(meDir, keyFile);
  if (before.problems.length > 0) {
    throw new PublishError(`nothing was published:\n  ${before.problems.join("\n  ")}`);
  }
  const { publicKey } = await loadKeyFile(keyFile);
  if (before.changes.length > 0) {
    const profile = await readOwnProfile(meDir, publicKey);
    commit(meDir, before.changes.map((c) => c.path), `Publish ${now()}`, {
      name: profile?.handle ?? publicKey.slice(0, 16),
      email: `${publicKey}@nntp2.invalid`,
    });
  }
  let pushed = false;
  if (unpushed(meDir) > 0) {
    try {
      await push(meDir);
    } catch (e) {
      throw new PublishError(
        `the push failed: ${e instanceof Error ? e.message : String(e)}\n` +
          `Your changes are committed. Run "nntp2 publish" again to push them.`,
      );
    }
    pushed = true;
  }
  return { committed: before.changes.map((c) => c.path), pushed, state: await publishState(meDir, keyFile) };
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.lstat(file);
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}

function isMissing(e: unknown): boolean {
  return e instanceof Error && "code" in e && e.code === "ENOENT";
}
