/**
 * What of the user's own content the host has. A push can arrive and still
 * report a failure, so before a commit that was not pushed is replaced or
 * discarded, the host is asked. What another computer of the user published
 * there is taken from it here.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isMissing } from "../files.ts";
import {
  type Author,
  changedBetween,
  commonBase,
  everSent,
  fetchOwnBranch,
  fileAt,
  headCommit,
  inUnsent,
  isAhead,
  isRepository,
  remoteUrl,
  replaceCommits,
  sentBase,
  unsentCommits,
  wasHere,
} from "../git.ts";
import { INDEX } from "../indexfile.ts";
import type { Bytes, Identity } from "../keys.ts";
import type { Profile } from "../profile.ts";
import { now } from "../signed.ts";
import { isStatic } from "../staticaddress.ts";
import type { Sent } from "../views.ts";
import { keepOwnBytes } from "./bytes.ts";
import { changing, sending } from "./lock.ts";
import { keepLaterMemory, memoryPath } from "./memory.ts";
import { readOwnProfile } from "./profile.ts";
import { uploadedCommit } from "./upload.ts";
import { replaceFile } from "./write.ts";

/** The host could not be asked, or what it has cannot be put together with what is here. Nothing was changed. */
export class HostError extends Error {}

/** What to say when the host has commits that come from nothing that is here. */
const APART =
  "what is published at your address shares nothing with what is on this computer, so the two are not put together. " +
  'Check the address with "nntp2 repository test".';

/** Who a commit of the user's content is by: never their own git name and email, which may be private. */
export const authorOf = (publicKey: string, profile: Profile | undefined): Author => ({
  name: profile?.handle ?? publicKey.slice(0, 16),
  email: `${publicKey}@nntp2.invalid`,
});

/** What was taken from the host, which another computer of the user published. */
export interface Got {
  /** The newest commit here before that. */
  readonly was: string;
  /** Each file that both computers changed. The one here was kept. */
  readonly kept: readonly string[];
}

/**
 * Runs `work` in `changing`, given the newest commit that the host has, which
 * is what anything new goes after. It is undefined when the host has none.
 * Every commit of `HEAD` after it can be replaced, because it never arrived.
 * Uses no network when `HEAD` is known to be on the host. Otherwise it asks
 * first, outside `changing`. Call it inside `sending`.
 *
 * When the host has a commit that was never here, another computer of the user
 * published it. It is taken first, with `take`, and `work` is given what that
 * did as `got`.
 */
export async function afterSent<T>(
  meDir: string,
  identity: Identity,
  work: (base: string | undefined, got?: Got) => Promise<T>,
): Promise<T> {
  for (;;) {
    const asked = unsentCommits(meDir).length > 0 ? headCommit(meDir) : undefined;
    const there = asked === undefined ? undefined : await ask(meDir, identity.publicKey, asked);
    const done = await changing(meDir, async () => {
      // Committed since, by hand: the host was not asked about that.
      if (headCommit(meDir) !== asked && unsentCommits(meDir).length > 0) return undefined;
      if (there?.isNew) return { result: await work(there.commit, await take(meDir, identity, there.commit)) };
      return { result: await work(there?.commit ?? sentBase(meDir)) };
    });
    if (done !== undefined) return done.result;
  }
}

/**
 * Gets what another computer of the user published, when the host has
 * something that was never here, and does nothing otherwise. A host that
 * gives files out one by one has no commits to get, and is left alone. Throws
 * when the host cannot be read.
 */
export async function getPublished(meDir: string, identity: Identity): Promise<void> {
  if (isStatic(remoteUrl(meDir) ?? "")) return;
  await sending(meDir, async () => {
    const found = await fetchOwnBranch(meDir);
    await changing(meDir, async () => {
      const head = headCommit(meDir);
      if (found === undefined || head === undefined || isAhead(meDir, found, head) || wasHere(meDir, found)) return;
      await take(meDir, identity, found);
    });
  });
}

/** What is on disk at `file`: its bytes, undefined when nothing is there, and null for what is no file. */
async function onDisk(file: string): Promise<Bytes | undefined | null> {
  try {
    if (!(await fs.lstat(file)).isFile()) return null;
    return new Uint8Array(await fs.readFile(file));
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
}

const same = (a: Bytes | undefined | null, b: Bytes | undefined): boolean =>
  a !== null && (a === undefined || b === undefined ? a === b : Buffer.from(a).equals(b));

/**
 * Puts what this computer has after `found`, a commit of the host that was
 * never here, so that nothing of either is lost. Call it inside `changing`.
 *
 * It does not rebase: a file that differs from what is committed, as the
 * private memory does after any fetch, would stop that. Each file that only the
 * other computer changed is written here as it is in `found`. One that both
 * changed stays as it is here, and is named in `kept`. The index is not named,
 * because the next publish makes it anew. Then one commit after `found` takes
 * the place of those that were not sent.
 *
 * The files are written before the branch moves. One that is cut short leaves
 * them as changes of this computer that are the same as in `found`, and the
 * next one ends the same. The other order would leave what the other computer
 * published as something that this one took out.
 *
 * The memory with the later `saved` is kept, as `keepLaterMemory` says.
 */
async function take(meDir: string, identity: Identity, found: string): Promise<Got> {
  const { publicKey } = identity;
  const head = headCommit(meDir);
  const base = head === undefined ? undefined : commonBase(meDir, found, head);
  if (head === undefined || base === undefined) throw new HostError(APART);
  await keepOwnBytes(meDir, publicKey);
  const memory = memoryPath(publicKey);
  const mine = new Set(changedBetween(meDir, base, head).map((c) => c.path));
  const back: string[] = [];
  const kept: string[] = [];
  for (const { path: name, kind } of changedBetween(meDir, base, found)) {
    // The file of the memory stays as it is here until the later one is known.
    if (name === memory) {
      back.push(name);
      continue;
    }
    const file = path.join(meDir, name);
    const theirs = kind === "removed" ? undefined : fileAt(meDir, found, name);
    const here = await onDisk(file);
    if (same(here, theirs)) back.push(name);
    else if (!mine.has(name) && same(here, fileAt(meDir, head, name))) {
      if (theirs === undefined) await remove(file);
      else {
        await fs.mkdir(path.dirname(file), { recursive: true });
        await replaceFile(meDir, file, theirs);
      }
      back.push(name);
    } else {
      // Changed here and not committed: the commit has theirs, and the file waits as a change.
      if (!mine.has(name)) back.push(name);
      if (name !== `${publicKey}/${INDEX}`) kept.push(name);
    }
  }
  const profile = await readOwnProfile(meDir, publicKey).catch(() => undefined);
  replaceCommits(meDir, found, back, `Publish ${now()}`, authorOf(publicKey, profile));
  const theirMemory = fileAt(meDir, found, memory);
  if (theirMemory !== undefined) await keepLaterMemory(meDir, identity, theirMemory);
  return { was: head, kept };
}

/** Removes `file`, and the directory it was in when that is left empty. */
async function remove(file: string): Promise<void> {
  await fs.rm(file, { force: true });
  await fs.rmdir(path.dirname(file)).catch(() => undefined);
}

/**
 * Asks the host what it has of the branch that `head` is on. Returns a commit
 * only when it is none of `head`'s. One that was here before was replaced or
 * discarded after a push that seemed to fail, and arrived later. One that was
 * never here `isNew`: another computer published it.
 */
async function ask(
  meDir: string,
  publicKey: string,
  head: string,
): Promise<{ readonly commit: string; readonly isNew: boolean } | undefined> {
  if (isStatic(remoteUrl(meDir) ?? "")) {
    const commit = await askTarget(meDir, publicKey);
    return commit === undefined ? undefined : { commit, isNew: false };
  }
  let found: string | undefined;
  try {
    found = await fetchOwnBranch(meDir);
  } catch (e) {
    throw new HostError(
      "an earlier publish may have arrived. This needs the network to find out, and your repository could not be " +
        `read: ${e instanceof Error ? e.message : String(e)}`,
      { cause: e },
    );
  }
  if (found === undefined || isAhead(meDir, found, head)) return undefined;
  return { commit: found, isNew: !wasHere(meDir, found) };
}

/**
 * Asks a static host. Returns the commit whose index is there, also when it is
 * one of `HEAD`'s. The upload of it may have ended before old files were
 * deleted, so it is not noted as published, and the next one does the rest.
 */
async function askTarget(meDir: string, publicKey: string): Promise<string | undefined> {
  try {
    return await uploadedCommit(meDir, publicKey);
  } catch (e) {
    throw new HostError(e instanceof Error ? e.message : String(e), { cause: e });
  }
}

/**
 * Tells whether one of the user's own files was ever published, as this
 * computer last saw it, or with a directory, which ends with "/", whether
 * anything in it was. Reads only from disk. Undefined without a content repository.
 */
export function sentOf(meDir: string, publicKey: string): ((file: string) => Sent) | undefined {
  if (!isRepository(meDir)) return undefined;
  const [sent, unsure] = [everSent(meDir, publicKey), inUnsent(meDir, publicKey)].map(withDirectories);
  return (file) => (sent!.has(file) ? "yes" : unsure!.has(file) ? "maybe" : "no");
}

/** The files, and the directory that each is in, which ends with "/". */
const withDirectories = (files: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...files].flatMap((file) => [file, file.slice(0, file.lastIndexOf("/") + 1)]));
