/** A target that is a directory: that of a web server on this computer, or one that another program uploads. Node only. */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { holds, isMissing, realPath } from "../files.ts";
import { BadTarget, type Target } from "./target.ts";

/**
 * The directory at `dir`, which must be there: a disk that is not connected
 * would otherwise get a folder in its place. Refuses one that is `meDir`, inside
 * it or around it. The private key is in `meDir`, and what is here is public.
 */
export async function directoryTarget(dir: string, meDir: string): Promise<Target> {
  // As they are written, and where they lead.
  for (const at of [(p: string) => path.resolve(p), realPath]) {
    if (holds(at(dir), at(meDir)) || holds(at(meDir), at(dir))) {
      throw new BadTarget(
        `${dir} is, holds or is inside ${meDir}, which has your private key. Give a directory that is apart from it.`,
      );
    }
  }
  if ((await fs.stat(dir).catch(() => undefined))?.isDirectory() !== true) {
    throw new BadTarget(`${dir} is not a directory. Make it, or connect the disk that it is on.`);
  }
  const at = (file: string) => {
    const full = path.resolve(dir, ...file.split("/"));
    if (!holds(path.resolve(dir), full) || full === path.resolve(dir))
      throw new Error(`${file} is not a path in ${dir}`);
    return full;
  };

  const list = async (under: string): Promise<string[]> => {
    let entries;
    try {
      entries = await fs.readdir(at(under), { withFileTypes: true });
    } catch (e) {
      if (isMissing(e)) return [];
      throw e;
    }
    // A link is listed as a file, and never followed: it can lead out of here.
    const found = entries.map(async (e) => (e.isDirectory() ? list(`${under}/${e.name}`) : [`${under}/${e.name}`]));
    return (await Promise.all(found)).flat();
  };

  return {
    top: () => fs.readdir(dir),
    list,
    async get(file) {
      try {
        return new Uint8Array(await fs.readFile(at(file)));
      } catch (e) {
        if (isMissing(e)) return undefined;
        throw e;
      }
    },
    async put(file, bytes) {
      const full = at(file);
      await fs.mkdir(path.dirname(full), { recursive: true });
      // Beside it, and then renamed: a web server never gives out half a file. One left by a crash is deleted as a stray.
      const next = `${full}.${randomBytes(4).toString("hex")}.tmp`;
      try {
        await fs.writeFile(next, bytes);
        await fs.rename(next, full);
      } catch (e) {
        await fs.rm(next, { force: true }).catch(() => undefined);
        throw e;
      }
    },
    async delete(file) {
      const full = at(file);
      await fs.rm(full, { force: true });
      // Fails, as it should, when something else is in it.
      if (path.dirname(full) !== path.resolve(dir)) await fs.rmdir(path.dirname(full)).catch(() => undefined);
    },
  };
}
