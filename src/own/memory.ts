/**
 * The user's own private memory: the one place that opens, changes and seals
 * it. See `src/memory.ts` for what it holds. Nothing here writes what it holds
 * to a log, an error or any other file.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { exists, isMissing } from "../files.ts";
import { isRepository, ownGitFile } from "../git.ts";
import type { Bytes, Identity } from "../keys.ts";
import {
  GROUP_ID,
  LAST_TIME,
  type Memory,
  NotTheirs,
  type Parts,
  readMemory,
  stoppedIn,
  withPart,
  writeMemory,
} from "../memory.ts";
import { type Encryption, encryptionOf, MEMORY_FILE } from "../seal.ts";
import { InvalidFile, NewerFormat } from "../signed.ts";
import { keepOwnBytes } from "./bytes.ts";
import { loadKeyFile } from "./keyfile.ts";
import { changing } from "./lock.ts";
import { profilePath } from "./profile.ts";
import { replaceFile } from "./write.ts";

/** Why the file in `me/` is not what the app goes by. */
export interface MemoryProblem {
  /**
   * - `newer`: the user's, in a newer version of the format. Never written over.
   * - `broken`: the user's, and it cannot be used. Written over only once they agree.
   * - `foreign`: not signed by the user. Never opened, and written over only once they agree.
   * - `directory`: a directory where the file belongs. No file can be put there.
   * - `earlier`: older than one that this process has opened, which it keeps.
   */
  readonly kind: "newer" | "broken" | "foreign" | "directory" | "earlier";
  /** What to tell the user, with what to do. */
  readonly text: string;
  /** What is wrong with a file that is written over once they agree, for the question. */
  readonly why?: string;
}

export interface OwnMemory {
  /** Empty when there is no memory that can be used. */
  readonly parts: Parts;
  readonly problem?: MemoryProblem;
}

const NEWER =
  "Your private memory was written by a newer version of nntp2, so this one runs without it and changes nothing in it. Update nntp2.";
const DIRECTORY =
  `There is a directory at ${MEMORY_FILE}, where the file of your private memory belongs, so nothing can be kept in it. ` +
  "Remove the directory from your content repository.";
const EARLIER =
  "The file of your private memory went back to an earlier one. The later one is kept, and the next change or publish writes it again.";
/** What to say of a file that is written over only once the user agrees. `kept` is whether this process opened one before. */
const waits = (why: string, kept: boolean): string =>
  `Your private memory cannot be used: ${why}. nntp2 ${kept ? "goes by what it read before" : "runs without it"}, and leaves the file as it is until you agree to ` +
  'replace it: a change under "Settings" asks, and so does "nntp2 memory set".';

/** Whether the file is written over once the user agrees, and not before. */
const isAskedAbout = (problem: MemoryProblem | undefined): boolean =>
  problem?.kind === "broken" || problem?.kind === "foreign";

/** Whether the file stays as it is whatever nntp2 does by itself. */
const staysAsItIs = (problem: MemoryProblem | undefined): boolean =>
  problem?.kind === "newer" || problem?.kind === "directory" || isAskedAbout(problem);

/** The path of the memory, relative to the content repository. */
export const memoryPath = (publicKey: string): string => `${publicKey}/${MEMORY_FILE}`;

/** Where the groups that the user stopped reading were before there was a memory. */
const oldStopped = (meDir: string): string => ownGitFile(meDir, "nntp2-stopped");

/**
 * The latest memory that this process has opened or written, by the directory
 * and the user. It is only here: opened text is never written to disk, so
 * another process has nothing to compare with.
 */
const opened = new Map<string, Memory>();
const keyOf = (meDir: string, publicKey: string): string => `${path.resolve(meDir)}\n${publicKey}`;

/**
 * The `saved` that the memory had before a publish sealed it anew, while that
 * publish has not arrived, by the directory and the user. A publish gives the
 * memory a new time whether or not anything changed, and that alone must not
 * make it later than the one that another computer published meanwhile.
 */
const beforeSeal = new Map<string, string>();

/** Notes that what a publish sealed is on the host. */
export function memoryArrived(meDir: string, publicKey: string): void {
  beforeSeal.delete(keyOf(meDir, publicKey));
}

const isEarlier = (one: Memory, other: Memory): boolean => Date.parse(one.saved) < Date.parse(other.saved);

function remember(key: string, memory: Memory): void {
  const known = opened.get(key);
  if (known === undefined || !isEarlier(memory, known)) opened.set(key, memory);
}

/** Thrown for a directory where the file belongs. */
class IsDirectory extends Error {}

/** The bytes of the file, undefined when there is none, and `NotTheirs` for what is no file: a link could lead anywhere. */
async function bytesOf(file: string): Promise<Bytes | undefined> {
  try {
    const there = await fs.lstat(file);
    if (there.isDirectory()) throw new IsDirectory();
    if (!there.isFile()) throw new NotTheirs("it is not a file");
    return new Uint8Array(await fs.readFile(file));
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
}

/**
 * The memory on disk, or why there is none. `memory` is absent when nothing can
 * be used. Except for a newer one, it is what this process opened before when
 * the file is no longer that.
 */
async function find(
  meDir: string,
  publicKey: string,
  encryption: Encryption,
): Promise<{ memory?: Memory; problem?: MemoryProblem }> {
  const key = keyOf(meDir, publicKey);
  // Before the file is read: a change that ends meanwhile makes the file that was read an earlier one, and nothing is wrong.
  const known = opened.get(key);
  const kept = known === undefined ? {} : { memory: known };
  try {
    const raw = await bytesOf(path.join(meDir, memoryPath(publicKey)));
    if (raw === undefined) return kept;
    const memory = await readMemory(raw, memoryPath(publicKey), publicKey, encryption);
    if (known !== undefined && isEarlier(memory, known)) {
      return { memory: known, problem: { kind: "earlier", text: EARLIER } };
    }
    remember(key, memory);
    return { memory };
  } catch (e) {
    if (e instanceof NewerFormat) return { problem: { kind: "newer", text: NEWER } };
    if (e instanceof NotTheirs) {
      return { ...kept, problem: { kind: "foreign", text: waits(e.message, known !== undefined), why: e.message } };
    }
    if (e instanceof IsDirectory) return { ...kept, problem: { kind: "directory", text: DIRECTORY } };
    if (e instanceof InvalidFile) {
      return { ...kept, problem: { kind: "broken", text: waits(e.message, known !== undefined), why: e.message } };
    }
    throw e;
  }
}

/** `parts` with the groups in the file that held them before there was a memory. */
async function withOldStopped(meDir: string, parts: Parts): Promise<Parts> {
  const old = await fs.readFile(oldStopped(meDir), "utf8").catch((e: unknown) => {
    if (isMissing(e)) return undefined;
    throw e;
  });
  if (old === undefined) return parts;
  const ids = old.split(/\r?\n/).filter((line) => GROUP_ID.test(line));
  return ids.length === 0 ? parts : withPart(parts, "stopped", [...new Set([...stoppedIn(parts), ...ids])]);
}

/** What the memory of `publicKey` holds, for the holder of `encryption`. Writes nothing. No network. */
export async function readOwnMemory(meDir: string, publicKey: string, encryption: Encryption): Promise<OwnMemory> {
  if (!isRepository(meDir)) return { parts: new Map() };
  const { memory, problem } = await find(meDir, publicKey, encryption);
  const parts = await withOldStopped(meDir, memory?.parts ?? new Map<string, unknown>());
  return { parts, ...(problem === undefined ? {} : { problem }) };
}

/**
 * Now, or a millisecond after `last` when that is not before now, so that a
 * memory never has an earlier time than the one it was made from. For a publish
 * it is the first whole second that is not before now and is after `last`.
 * Anyone can read that one, and with milliseconds it would tell of the changes
 * since the last publish when the clock is behind. At the last time there is, it stays that.
 */
function savedAfter(last: string | undefined, forPublish: boolean): string {
  const now = Date.now();
  const before = last === undefined ? -Infinity : Date.parse(last);
  const next = forPublish
    ? Math.max(Math.ceil(now / 1000), Math.floor(before / 1000) + 1) * 1000
    : Math.max(now, before + 1);
  return new Date(Math.min(next, LAST_TIME)).toISOString();
}

/**
 * Changes what the memory holds to what `change` gives, and seals and signs it
 * anew, also when that is the same. Makes the file when there is none. Commits
 * nothing.
 *
 * With `written` false nothing was changed, and `problem` says why: the file is
 * in a newer version, or cannot be used or is not signed by the user and
 * `replace` is not set, or a directory is in its place. `parts` is then what nntp2 goes by. When it was
 * changed, `problem` is what was wrong with the file that was there.
 */
export async function changeOwnMemory(
  meDir: string,
  identity: Identity,
  change: (parts: Parts) => Parts,
  { replace = false, forPublish = false }: { readonly replace?: boolean; readonly forPublish?: boolean } = {},
): Promise<OwnMemory & { readonly written: boolean }> {
  const { publicKey } = identity;
  // Without a repository the path of git's own file is that of another one.
  if (!isRepository(meDir)) throw new Error(`there is no content repository at ${meDir}`);
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, publicKey);
    const { memory, problem } = await find(meDir, publicKey, await encryptionOf(identity));
    const agreed = replace && isAskedAbout(problem);
    // What was agreed to needs no saying again.
    const said = problem === undefined || agreed ? {} : { problem };
    if (staysAsItIs(problem) && !agreed) {
      return { parts: memory?.parts ?? new Map<string, unknown>(), ...said, written: false };
    }
    const parts = change(await withOldStopped(meDir, memory?.parts ?? new Map<string, unknown>()));
    const key = keyOf(meDir, publicKey);
    const last = (memory ?? opened.get(key))?.saved;
    // A change that is no publish is a later memory in earnest.
    if (!forPublish) beforeSeal.delete(key);
    else if (last !== undefined && !beforeSeal.has(key)) beforeSeal.set(key, last);
    await save(meDir, identity, { saved: savedAfter(last, forPublish), parts });
    // Its ids are in the memory by now.
    await fs.rm(oldStopped(meDir), { force: true });
    return { parts, ...said, written: true };
  });
}

/** Seals and signs `next`, and writes it in place of the file. Call it inside `changing`. */
async function save(meDir: string, identity: Identity, next: Memory): Promise<void> {
  const file = path.join(meDir, memoryPath(identity.publicKey));
  const raw = await writeMemory(identity, next);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await replaceFile(meDir, file, raw);
  remember(keyOf(meDir, identity.publicKey), next);
}

/**
 * Takes the memory in `raw`, which another computer of the user published,
 * when it was saved later than the one here, and writes it anew. The one with
 * the later `saved` is kept whole, and nothing of the other. The one here
 * counts by the time it had before a publish that has not arrived sealed it.
 * Keeps the one here when `raw` cannot be used, or when the file here has to
 * stay as it is. Commits nothing.
 */
export async function keepLaterMemory(meDir: string, identity: Identity, raw: Bytes): Promise<void> {
  const { publicKey } = identity;
  const encryption = await encryptionOf(identity);
  let theirs: Memory;
  try {
    theirs = await readMemory(raw, memoryPath(publicKey), publicKey, encryption);
  } catch (e) {
    if (e instanceof InvalidFile) return;
    throw e;
  }
  await changing(meDir, async () => {
    const { memory, problem } = await find(meDir, publicKey, encryption);
    const key = keyOf(meDir, publicKey);
    const here = beforeSeal.get(key) ?? memory?.saved;
    if (staysAsItIs(problem) || (here !== undefined && Date.parse(here) >= Date.parse(theirs.saved))) return;
    // Never an earlier time than the file that it takes the place of.
    const last = memory !== undefined && isEarlier(theirs, memory) ? memory.saved : theirs.saved;
    await save(meDir, identity, { saved: savedAfter(last, false), parts: theirs.parts });
    beforeSeal.delete(key);
  });
}

/**
 * Makes the memory from what is there, when the app starts and there is no
 * file. Does nothing before the user has a profile. Returns what to tell the
 * user about a file that is there and is not what the app goes by.
 */
export async function startOwnMemory(meDir: string, keyFile: string): Promise<string | undefined> {
  if (!isRepository(meDir) || !(await exists(keyFile))) return undefined;
  const identity = await loadKeyFile(keyFile);
  if (!(await exists(profilePath(meDir, identity.publicKey)))) return undefined;
  if (await exists(path.join(meDir, memoryPath(identity.publicKey)))) {
    return (await readOwnMemory(meDir, identity.publicKey, await encryptionOf(identity))).problem?.text;
  }
  return (await changeOwnMemory(meDir, identity, (parts) => parts)).problem?.text;
}

/** Whether a publish sends the memory: not when its file has to stay as it is. */
export async function isSentByPublish(meDir: string, keyFile: string): Promise<boolean> {
  const identity = await loadKeyFile(keyFile);
  return !staysAsItIs((await readOwnMemory(meDir, identity.publicKey, await encryptionOf(identity))).problem);
}

/**
 * Seals the memory anew for a publish, whether or not anything in it changed,
 * so that nobody can tell. Gives the paths to commit with it, and what to tell
 * the user. No path when the file has to stay as it is.
 */
export async function sealForPublish(
  meDir: string,
  identity: Identity,
): Promise<{ readonly paths: readonly string[]; readonly said: readonly string[] }> {
  const { written, problem } = await changeOwnMemory(meDir, identity, (parts) => parts, { forPublish: true });
  // One that was not written is still wrong, and the state says so.
  if (!written) return { paths: [], said: [] };
  return { paths: [memoryPath(identity.publicKey)], said: problem === undefined ? [] : [problem.text] };
}
