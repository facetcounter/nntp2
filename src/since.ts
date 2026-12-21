/**
 * Since when the owner of a profile has followed each of their connections,
 * worked out from the history of the profile and stored nowhere. See "How
 * long they have been connected" under "Trust" in the README.
 *
 * It is a claim and not proof: it goes by the signed `updated` time of each
 * version, which the owner can set to anything, and they can rewrite their
 * history. One whose history was lost gives a later day.
 */
import fs from "node:fs/promises";
import { blobs, headCommit, isRepository, versionsOf } from "./git.ts";
import type { Bytes } from "./keys.ts";
import { readProfile } from "./profile.ts";

/** The most versions of a profile that are read. Someone else decides how long their history is. */
export const MOST_VERSIONS = 1000;

/** One version of a profile that verified: when it says it was written, and whom it follows. */
interface Version {
  readonly updated: string;
  readonly keys: ReadonlySet<string>;
}

/** What the history of each profile gave, by repository and public key, for the `HEAD` it was read at. */
const kept = new Map<string, { readonly head: string; readonly versions: readonly Version[] }>();

/**
 * When the owner of `publicKey`, whose profile is in `repo`, started to follow
 * each connection in the newest version of it, by public key: the `updated`
 * time of the oldest version in the unbroken run of versions that has a line
 * for them. Someone who was removed and added again counts from the last time.
 * Reads every version in the commits that `HEAD` reaches, and the one on disk,
 * which may not be published. Leaves out a version that does not verify, and
 * a connection whose run goes back past the oldest version read when there are
 * more. With no history, or when git fails, gives none and throws nothing.
 */
export async function followedSince(repo: string, publicKey: string): Promise<ReadonlyMap<string, string>> {
  try {
    // The files of a static host have no history, and git would answer for a repository that they are in.
    if (!isRepository(repo)) return new Map();
    const head = headCommit(repo);
    if (head === undefined) return new Map();
    const history = await historyOf(repo, publicKey, head);
    const disk = await onDisk(repo, publicKey);
    return walk([...(disk === undefined ? [] : [disk]), ...history], history.length < MOST_VERSIONS);
  } catch {
    return new Map();
  }
}

/** The versions in history, from memory when `HEAD` is the same. */
async function historyOf(repo: string, publicKey: string, head: string): Promise<readonly Version[]> {
  const key = `${repo}\0${publicKey}`;
  const known = kept.get(key);
  if (known?.head === head) return known.versions;
  const names = versionsOf(repo, `${publicKey}/profile.txt`, MOST_VERSIONS);
  const found = blobs(repo, names);
  const versions: Version[] = [];
  for (const name of names) {
    const raw = found.get(name);
    const version = raw && (await verified(raw, publicKey));
    if (version !== undefined) versions.push(version);
  }
  kept.set(key, { head, versions });
  return versions;
}

/** The version in the working tree. Never follows a link, which could lead to a device. */
async function onDisk(repo: string, publicKey: string): Promise<Version | undefined> {
  const file = `${repo}/${publicKey}/profile.txt`;
  try {
    if (!(await fs.lstat(file)).isFile()) return undefined;
    return await verified(new Uint8Array(await fs.readFile(file)), publicKey);
  } catch {
    return undefined;
  }
}

async function verified(raw: Bytes, publicKey: string): Promise<Version | undefined> {
  try {
    const profile = await readProfile(raw, publicKey);
    return { updated: profile.updated, keys: new Set(profile.connections.map((c) => c.publicKey)) };
  } catch {
    return undefined;
  }
}

/** Walks back from the newest version. `whole`: the oldest version read is the oldest there is. */
function walk(versions: readonly Version[], whole: boolean): ReadonlyMap<string, string> {
  // By the moment each says, newest first. Times are in whole seconds. The sort is stable, so equal ones keep their
  // order here: the one on disk, and then the history from its newest commit.
  const sorted = [...versions].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  const since = new Map<string, string>();
  const [newest] = sorted;
  for (const key of newest?.keys ?? []) {
    let i = 0;
    while (i + 1 < sorted.length && sorted[i + 1]!.keys.has(key)) i++;
    if (i + 1 === sorted.length && !whole) continue;
    since.set(key, sorted[i]!.updated);
  }
  return since;
}
