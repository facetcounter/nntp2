/**
 * The copy of someone who publishes on a static host: a plain directory with
 * their tree in it, filled from the files that their index names. The host is
 * trusted for nothing. Node only.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AT_ONCE, fetchFile, type FetchFile, NotServed } from "./fetchfile.ts";
import { isRepository } from "./git.ts";
import { INDEX, type Index, readIndex } from "./indexfile.ts";
import type { Bytes } from "./keys.ts";
import { type Profile, readProfile } from "./profile.ts";
import { NewerFormat } from "./signed.ts";
import { BadAddress, filesAt } from "./staticaddress.ts";

/** The most bytes in one file of any kind, the index too. */
const MOST = 5_000_000;
/** The most bytes in one user's tree. */
const MOST_IN_ALL = 1_000_000_000;
/** The most time one pull may take, in milliseconds. A host could otherwise hold it up for ever, a little at a time. */
const LONGEST = 30 * 60_000;

/** What to say about a user whose files are in a newer format than this code reads. */
export const THEY_ARE_AHEAD =
  "They publish with a newer version of nntp2. Update nntp2 to read everything they publish.";

/** Whether the copy lacks a file that the index names, or has an older one. It then has no index. */
export const isBehind = async (copy: string, publicKey: string): Promise<boolean> =>
  (await readOld(path.join(copy, publicKey, INDEX))) === undefined;

/** Whether there is a tree of `publicKey` in `copy`. A clone has one too. */
export async function hasTree(copy: string, publicKey: string): Promise<boolean> {
  return (await fs.lstat(path.join(copy, publicKey)).catch(() => undefined))?.isDirectory() === true;
}

/** The profile of `publicKey` at `location`, verified. Fetches nothing else. */
export async function staticProfile(
  location: string,
  publicKey: string,
  fetch: FetchFile = fetchFile,
): Promise<Profile> {
  const raw = await fetch(`${baseOf(location, publicKey)}profile.txt`, MOST);
  return readProfile(raw, publicKey);
}

/**
 * Fills `into`, an empty directory, with the tree of `publicKey` as it is at
 * `location` now. Takes each file from `old`, the copy there is, when that has
 * the bytes that the index names, and fetches the rest. Returns false, and
 * fills nothing, when the index is the one that `old` has.
 *
 * A file that the host does not have as the index names it is left as it is in
 * `old`, or out, and then the index is not kept, so that the next pull looks
 * again. Throws when the host cannot be reached, and when the profile does not
 * verify or is older than the one in `old`, which may be a clone.
 */
export async function fillFrom(
  location: string,
  publicKey: string,
  into: string,
  old?: string,
  fetch: FetchFile = fetchFile,
): Promise<boolean> {
  const base = baseOf(location, publicKey);
  const signal = AbortSignal.timeout(LONGEST);
  const rawIndex = await fetch(`${base}${INDEX}`, MOST, signal);
  const oldTree = old === undefined ? undefined : path.join(old, publicKey);
  const before = async (file: string) => (oldTree === undefined ? undefined : readOld(path.join(oldTree, file)));

  // A clone is made again as plain files, also when it has the same index.
  const known = old === undefined || isRepository(old) ? undefined : await before(INDEX);
  if (known !== undefined && Buffer.from(known).equals(rawIndex)) return false;

  const tree = path.join(into, publicKey);
  await fs.mkdir(tree, { recursive: true });
  // Its names lead nowhere else: `readIndex` checks each.
  const wanted = filesOf(await understood(() => readIndex(rawIndex, publicKey)));
  let size = 0;
  let behind = false;
  const get = async ([file, hash]: readonly [string, string]) => {
    const mine = await before(file);
    let bytes = mine;
    if (mine === undefined || sha256(mine) !== hash) {
      const theirs = await fetch(`${base}${file}`, MOST, signal).catch((e: unknown) => {
        if (e instanceof NotServed) return undefined;
        throw e;
      });
      if (theirs !== undefined && sha256(theirs) === hash) bytes = theirs;
      else behind = true;
    }
    if (bytes === undefined) return;
    size += bytes.length;
    if (size > MOST_IN_ALL) throw new Error("all their files together are larger than 1 GB");
    await fs.mkdir(path.dirname(path.join(tree, file)), { recursive: true });
    await fs.writeFile(path.join(tree, file), bytes);
  };

  // First, so that nothing else is fetched when it is no good.
  await get(wanted[0]!);
  await checkProfile(tree, oldTree, publicKey);
  const left = wanted.slice(1).values();
  let failed = false;
  const work = async () => {
    for (const each of left) {
      if (failed) return;
      try {
        await get(each);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  // All of them, also after one failed: the caller deletes `into`, so nothing may still write there.
  const done = await Promise.allSettled(Array.from({ length: AT_ONCE }, work));
  for (const each of done) if (each.status === "rejected") throw each.reason;
  if (!behind) await fs.writeFile(path.join(tree, INDEX), rawIndex);
  return true;
}

/** Throws unless the profile in `tree` verifies, and is not older than the one in `oldTree`. */
async function checkProfile(tree: string, oldTree: string | undefined, publicKey: string): Promise<void> {
  const raw = await readOld(path.join(tree, "profile.txt"));
  if (raw === undefined) {
    throw new Error("their profile there is not the one that their index names. Try again in a few minutes.");
  }
  const profile = await understood(() => readProfile(raw, publicKey));
  const oldRaw = oldTree === undefined ? undefined : await readOld(path.join(oldTree, "profile.txt"));
  const old = oldRaw && (await readProfile(oldRaw, publicKey).catch(() => undefined));
  // Otherwise a host could bring back an old profile.
  if (old !== undefined && Date.parse(profile.updated) < Date.parse(old.updated)) {
    throw new Error("the profile there is older than the one in your copy, so your copy stays as it is");
  }
}

/** What `read` gives. When the file is in a newer format, the error says what to do. */
async function understood<T>(read: () => T | Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (e) {
    throw e instanceof NewerFormat ? new NewerFormat(THEY_ARE_AHEAD) : e;
  }
}

/** Each file that the index names, by its path in the tree, with its SHA-256. The profile is first. */
function filesOf(index: Index): (readonly [string, string])[] {
  const items = [...index.items].flatMap(([id, { versions }]) =>
    [...versions].map(([version, hash]) => [`${id}/${version}.txt`, hash] as const),
  );
  // An image is named by its hash. A list from someone else can hold a name twice.
  const images = [...new Set(index.files)].map((name) => [`files/${name}`, name.slice(0, 64)] as const);
  return [["profile.txt", index.profile], ...items, ...images];
}

/** Where the tree of `publicKey` is, with `/` at the end. */
function baseOf(location: string, publicKey: string): string {
  const base = filesAt(location);
  if (base === undefined) throw new BadAddress(`${location} is not the address of a static host`);
  return `${base}${publicKey}/`;
}

/** The bytes of a file in a copy, or undefined when it is not there. Never follows a link to one. */
async function readOld(file: string): Promise<Bytes | undefined> {
  try {
    if (!(await fs.lstat(file)).isFile()) return undefined;
    return new Uint8Array(await fs.readFile(file));
  } catch {
    return undefined;
  }
}

const sha256 = (raw: Bytes): string => createHash("sha256").update(raw).digest("hex");
