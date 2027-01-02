/**
 * Putting a file that holds a secret in place, for `src/dotenv.ts` and
 * `src/guests/kept.ts`. Takes every path as an argument. Node only.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { ownerOnlyOnWindows } from "./own/keyfile.ts";

/**
 * Puts `text` in place of `file` whole, or not at all, readable by its owner
 * alone from before it holds anything. It is written in a folder beside `file`
 * that tells git to ignore all of it. `file` can be in any repository, and one
 * that a stopped program left must not be there for `git add` to take.
 */
export async function replacePrivately(file: string, text: string): Promise<void> {
  // Beside the file, because a rename works only within one disk.
  const dir = `${file}.nntp2-new`;
  const written = path.join(dir, "new");
  const clear = async () => {
    // The text first: without the `.gitignore` beside it, git could take it.
    await fs.rm(written, { force: true });
    await fs.rm(dir, { recursive: true, force: true });
  };
  // One that a program left when it was stopped. Only the holder of the lock writes it.
  await clear();
  try {
    await fs.mkdir(dir, { mode: 0o700 });
    // Before the text, and on the disk before it.
    await fs.writeFile(path.join(dir, ".gitignore"), "*\n", { flush: true });
    const handle = await fs.open(written, "wx", 0o600);
    try {
      if (process.platform === "win32") await ownerOnlyOnWindows(written);
      await handle.writeFile(text);
      // On the disk before the rename, or a computer that stops could keep the name and not the bytes.
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(written, file);
  } catch (e) {
    await clear();
    throw e;
  }
  // The change is made by now, so a folder that stays is no failure. The next change removes it.
  await clear().catch(() => {});
}
