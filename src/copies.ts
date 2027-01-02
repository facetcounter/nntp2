/**
 * Copies of the repositories of people who are not connections. Each is named
 * by the whole public key, in a directory that the caller gives, and holds no
 * history. They are a cache. Someone else gave the address and the user never
 * saw it, so only HTTPS is read: see `cloneStranger` in `src/git.ts`.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { moveDirectory } from "./files.ts";
import { cloneStranger, isRepository, remoteUrl, update } from "./git.ts";
import type { Item } from "./item.ts";
import { PUBLIC_KEY } from "./keys.ts";
import type { Profile } from "./profile.ts";
import type { Encryption } from "./seal.ts";
import { isStatic, ONLY_CONNECTIONS } from "./staticaddress.ts";
import { readTree } from "./tree.ts";

/** Someone whose repository could not be read. The message says why. */
export class CopyError extends Error {}

/** How many are read from the network at once. */
const AT_ONCE = 4;

/** Where the copy of one person is. */
function copyOf(dir: string, publicKey: string): string {
  if (!PUBLIC_KEY.test(publicKey)) throw new Error("a copy is named by a public key");
  return path.join(dir, publicKey);
}

/** The copies that are being read from the network now, so that two that ask for one share it. */
const reading = new Map<string, Promise<void>>();

/** Why each could not be read the last time, by the path of its copy. */
const problems = new Map<string, string>();

/** Why `publicKey` could not be read the last time that this process tried. */
export const problemOf = (dir: string, publicKey: string): string | undefined => problems.get(copyOf(dir, publicKey));

/** Keeps why `publicKey` was not read, for when the caller did not try. */
export const noteProblem = (dir: string, publicKey: string, why: string): void =>
  void problems.set(copyOf(dir, publicKey), why);

/**
 * Makes the copy of `publicKey`, or brings it up to date. Tries each of
 * `locations` until one has a profile signed with that key. Throws a
 * `CopyError` when none does, and leaves a copy that was there.
 */
export async function makeCopy(
  dir: string,
  publicKey: string,
  locations: readonly string[],
  branch?: string,
): Promise<void> {
  const copy = copyOf(dir, publicKey);
  const running = reading.get(copy);
  if (running !== undefined) return running;
  const work = copyFrom(copy, publicKey, locations, branch).then(
    () => void problems.delete(copy),
    (e: unknown) => {
      problems.set(copy, e instanceof Error ? e.message : String(e));
      throw e;
    },
  );
  reading.set(copy, work);
  try {
    await work;
  } finally {
    reading.delete(copy);
  }
}

async function copyFrom(copy: string, publicKey: string, locations: readonly string[], branch?: string): Promise<void> {
  if (locations.length === 0) throw new CopyError("None of your connections says where they publish.");
  const why: string[] = [];
  for (const location of new Set(locations)) {
    try {
      await copyOne(copy, publicKey, location, branch);
      return;
    } catch (e) {
      why.push(`Could not read ${location}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new CopyError(why.join(" "));
}

async function copyOne(copy: string, publicKey: string, location: string, branch?: string): Promise<void> {
  if (isStatic(location)) throw new Error(ONLY_CONNECTIONS);
  if (isCopy(copy) && remoteUrl(copy) === location) {
    await update(copy, branch, { stranger: true });
    await checkCopy(copy, publicKey);
    return;
  }
  await fs.mkdir(path.dirname(copy), { recursive: true });
  const incoming = await fs.mkdtemp(path.join(path.dirname(copy), ".incoming-"));
  try {
    await cloneStranger(location, incoming, branch);
    await checkCopy(incoming, publicKey);
    await fs.rm(copy, { recursive: true, force: true, maxRetries: 5 });
    await moveDirectory(incoming, copy);
  } finally {
    await fs.rm(incoming, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Whether there is a repository at `copy`. Git cannot be asked about a directory that is not there. */
function isCopy(copy: string): boolean {
  try {
    return isRepository(copy);
  } catch {
    return false;
  }
}

/** Throws unless the copy has a verified profile for `publicKey`. */
async function checkCopy(copy: string, publicKey: string): Promise<void> {
  const tree = await readTree(copy, publicKey);
  if (tree.profile !== undefined) return;
  if (tree.problems.some((p) => p.newer)) {
    throw new Error("They publish with a newer version of nntp2. Update nntp2 to read it.");
  }
  const others = (await fs.readdir(copy)).filter((name) => PUBLIC_KEY.test(name) && name !== publicKey);
  throw new Error(
    others.length === 0
      ? "That repository has no valid profile for them."
      : `That repository has no valid profile for them. It has files for ${others.join(", ")}.`,
  );
}

/** What a copy holds. */
export interface Copy {
  /** The address it was read from. */
  readonly location?: string;
  readonly profile?: Profile;
  /** Every version of their items that verifies, and that opens if it is private. */
  readonly items: readonly Item[];
  /** Every version of their private items that does not open. */
  readonly sealed: readonly Item[];
  /** Whether something of theirs is in a newer format than this code reads. */
  readonly newer: boolean;
}

/**
 * Reads the copy of `publicKey`, and only their own tree in it. Undefined when
 * there is none. Without `encryption`, nothing private opens. No network.
 */
export async function readCopy(dir: string, publicKey: string, encryption?: Encryption): Promise<Copy | undefined> {
  const copy = copyOf(dir, publicKey);
  if (!isCopy(copy)) return undefined;
  try {
    const { items, sealed, profile, problems } = await readTree(
      copy,
      publicKey,
      encryption === undefined ? {} : { encryption },
    );
    const location = remoteUrl(copy);
    return {
      ...(location === undefined ? {} : { location }),
      ...(profile === undefined ? {} : { profile }),
      items,
      sealed,
      newer: problems.some((p) => p.newer),
    };
  } catch {
    return undefined;
  }
}

/** Deletes the copy of `publicKey`. */
export async function deleteCopy(dir: string, publicKey: string): Promise<void> {
  const copy = copyOf(dir, publicKey);
  problems.delete(copy);
  // It is only a cache, so one that cannot be deleted does no harm.
  await fs.rm(copy, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
}

/** The public keys that have a copy in `dir`. Anything else there is left alone. */
export async function copiesIn(dir: string): Promise<string[]> {
  return (await fs.readdir(dir).catch((): string[] => [])).filter((name) => PUBLIC_KEY.test(name));
}

/** Does `work` for each of `all`, a few at a time. `work` must not throw. */
export async function fewAtOnce<T>(all: readonly T[], work: (one: T) => Promise<void>): Promise<void> {
  const left = [...all];
  const next = async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await work(one);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
}
