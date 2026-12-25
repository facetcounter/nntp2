/**
 * Keeping the exact bytes of the user's own signed files, whatever git is set up to do.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { exists } from "../files.ts";
import { committedBytes, isRepository, keepBytes, ownGitFile, restore } from "../git.ts";
import type { Bytes } from "../keys.ts";
import { NewerFormat } from "../signed.ts";
import { ownChanges, verifyBytes } from "../tree.ts";
import { loadKeyFile } from "./keyfile.ts";
import { changing } from "./lock.ts";

/**
 * Makes git keep the exact bytes of every file in the user's content
 * repository, and undoes what it did to the user's own signed files before:
 * one that fails verification, and verifies as committed, is restored. No
 * other file is touched, because it may be work that is not published. Nor is
 * one in a newer format, which an upgrade wrote: the committed one is older.
 * One that is stopped is done again by the next call, until it has finished
 * once. Call this before reading or writing the tree in anything that changes it.
 */
export async function keepOwnBytes(meDir: string, publicKey: string): Promise<void> {
  return changing(meDir, async () => {
    // Without its own repository, git would find the one that holds `meDir`.
    if (!isRepository(meDir)) return;
    const unfinished = ownGitFile(meDir, "nntp2-repairing");
    if (!(await keepBytes(meDir, unfinished))) return;
    const verifies = async (file: string, read: () => Bytes | Promise<Bytes>) => {
      try {
        await verifyBytes(publicKey, file, await read());
        return true;
      } catch (e) {
        // Its signature is good, so git did not change it.
        return e instanceof NewerFormat;
      }
    };
    for (const { path: file, kind } of ownChanges(meDir, [publicKey])) {
      if (kind !== "changed") continue;
      const onDisk = path.join(meDir, file);
      // A link was put there by a person, and is not git's doing.
      if (!(await fs.lstat(onDisk)).isFile()) continue;
      if (await verifies(file, async () => new Uint8Array(await fs.readFile(onDisk)))) continue;
      if (await verifies(file, () => committedBytes(meDir, file))) await restore(meDir, file);
    }
    await fs.rm(unfinished, { force: true });
  });
}

/**
 * Does `keepOwnBytes` for whoever owns the key file. Does nothing before
 * there is a key: the files could not be repaired yet, and `keepOwnBytes`
 * looks at them only until it has finished once.
 */
export async function keepBytesOf(meDir: string, keyFile: string): Promise<void> {
  if (!isRepository(meDir) || !(await exists(keyFile))) return;
  await keepOwnBytes(meDir, (await loadKeyFile(keyFile)).publicKey);
}
