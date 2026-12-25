/**
 * Letting one change to a content repository finish before the next begins,
 * whichever program makes it.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isRepository, ownGitFile } from "../git.ts";

/** A change that waited too long for another one. Nothing was changed. */
export class Busy extends Error {}

/** How long a change waits for others, in milliseconds. An object, so that a test can set it. */
export const patience = { limit: 10_000 };

/** What SQLite says when another connection, here or in another program, has the lock. */
const SQLITE_BUSY = 5;

interface Lock {
  readonly meDir: string;
  /** False once it is let go. Work that nobody waited for can still be running then. */
  held: boolean;
}

/** The lock that the running code holds. */
const holding = new AsyncLocalStorage<Lock>();

/**
 * Waits until no other change to the content repository at `meDir` is running,
 * then runs `work`, and gives its result. Inside another change to the same
 * one, runs it straight away. Throws `Busy` when the wait is too long. Never
 * use the network in `work`: every other change waits for it.
 *
 * Without a repository there is nowhere to keep the lock, and `work` runs
 * without one.
 */
export async function changing<T>(meDir: string, work: () => Promise<T>): Promise<T> {
  const dir = path.resolve(meDir);
  const outer = holding.getStore();
  if (outer?.held === true && outer.meDir === dir) return work();
  if (!isRepository(dir)) return work();

  const letGo = await take(
    ownGitFile(dir, "nntp2-lock"),
    "Another change to your content is still being saved. Nothing was changed. Try again in a moment.",
  );
  const lock: Lock = { meDir: dir, held: true };
  try {
    return await holding.run(lock, work);
  } finally {
    lock.held = false;
    letGo();
  }
}

/**
 * As `changing`, for what sends commits to the host or replaces those that it
 * does not have. It lasts as long as the network does, so other changes do not
 * wait for it. Without it, one publish could replace the commit that another
 * is sending. Take it before `changing`, and never inside.
 */
export async function sending<T>(meDir: string, work: () => Promise<T>): Promise<T> {
  if (!isRepository(meDir)) return work();
  return holdingLock(
    ownGitFile(meDir, "nntp2-sending"),
    "Another publish of yours is still running. Nothing was changed. Try again once it is done.",
    work,
  );
}

/**
 * Runs `work` while nothing else, here or in another program, holds the lock
 * on `file`, which holds nothing but the lock. Throws `Busy` with `busy` when
 * the wait is longer than `limit`, in milliseconds. Never take the same one inside `work`.
 */
export async function holdingLock<T>(
  file: string,
  busy: string,
  work: () => Promise<T>,
  limit = patience.limit,
): Promise<T> {
  const letGo = await take(file, busy, limit);
  try {
    return await work();
  } finally {
    letGo();
  }
}

/**
 * Takes the lock on `file`, and returns what lets go of it. The lock is a
 * transaction that writes nothing. The operating system ends it with the
 * program, so one that is killed leaves nothing to clear. Throws `Busy` with
 * `busy` when the wait is too long.
 */
async function take(file: string, busy: string, limit = patience.limit): Promise<() => void> {
  const end = Date.now() + limit;
  for (;;) {
    // No waiting in SQLite: that would stop everything else this program does.
    const db = new DatabaseSync(file, { timeout: 0 });
    try {
      db.exec("BEGIN EXCLUSIVE");
      return () => db.close();
    } catch (e) {
      db.close();
      if (!(e instanceof Error && "errcode" in e && e.errcode === SQLITE_BUSY)) throw e;
    }
    if (Date.now() >= end) {
      throw new Busy(busy);
    }
    // At random, so that two that wait do not keep trying at the same moment.
    await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 30));
  }
}
