/**
 * Whether a file is there, telling one that is missing from one that cannot be read,
 * what Windows needs when a folder is moved or named, and which folder is in which.
 */
import { realpathSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { Shell } from "./shell.ts";

/** The shell that commands are shown for on this computer. */
export const shellHere = (): Shell => (process.platform === "win32" ? "powershell" : "sh");

export async function exists(file: string): Promise<boolean> {
  try {
    await fs.lstat(file);
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}

export function isMissing(e: unknown): boolean {
  return e instanceof Error && "code" in e && e.code === "ENOENT";
}

const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);

/**
 * Renames a directory. Windows refuses while another program has a file in it
 * open, as a virus scanner often does for a moment, so this tries again for up
 * to a second.
 */
export async function moveDirectory(from: string, to: string): Promise<void> {
  for (let left = 10; ; left--) {
    try {
      await fs.rename(from, to);
      return;
    } catch (e) {
      if (left === 0 || !BUSY.has((e as NodeJS.ErrnoException).code ?? "")) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Whether Windows cannot make a folder called `name`: it keeps some names for
 * devices, and drops a dot at the end, so `phil.` would be the folder `phil`.
 */
export const notForWindows = (name: string): boolean => /^(con|nul|aux|prn|com[1-9]|lpt[1-9])(\..*)?$|\.$/i.test(name);

/** `p` with every symbolic link followed, as far as it exists, and in the case it has on disk. */
export function realPath(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    const parent = path.dirname(p);
    return parent === p ? p : path.join(realPath(parent), path.basename(p));
  }
}

/** Whether `p` is `dir` or somewhere under it. */
export function holds(dir: string, p: string): boolean {
  const rel = path.relative(dir, p);
  return rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}
