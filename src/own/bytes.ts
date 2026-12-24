/**
 * Keeping the exact bytes of the user's own signed files, whatever git is set up to do.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { exists } from "../files.ts";
import { committedBytes, isRepository, keepBytes, restore } from "../git.ts";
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
 * one in a newer format, which an upgrade wrote: the committed one is older. Call
 * this before reading or writing the tree in anything that changes it.
 */
export async function keepOwnBytes(meDir: string, publicKey: string): Promise<void> {
  return changing(meDir, async () => {
    // Without its own repository, git would find the one that holds `meDir`.
    if (!isRepository(meDir) || !(await keepBytes(meDir))) return;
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
  });
}

/**
 * Does `keepOwnBytes` for whoever owns the key file. Does nothing before
 * there is a key: the files could not be repaired yet, and `keepOwnBytes`
 * looks at them only the first time.
 */
export async function keepBytesOf(meDir: string, keyFile: string): Promise<void> {
  if (!isRepository(meDir) || !(await exists(keyFile))) return;
  await keepOwnBytes(meDir, (await loadKeyFile(keyFile)).publicKey);
}
