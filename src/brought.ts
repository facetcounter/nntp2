/**
 * Whether a fetch of a connection brought something: what was in their copy
 * when that was last noted, kept in the connections directory beside the
 * copies. Two fetches at once then do not both note the same post, and a fetch
 * that could not be noted is noted by the next one. It holds paths and hashes
 * and nothing that anyone wrote. Without it, a fetch is compared with the copy
 * as it was before.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { replaceFile } from "./own/write.ts";

/** The hash of each file in a copy, by its path. */
export type Content = ReadonlyMap<string, string>;

/** The start of the name with a dot, so that it is no copy and no stray. */
const folder = (dir: string): string => path.join(dir, ".brought");
const fileOf = (dir: string, publicKey: string): string => path.join(folder(dir), `${publicKey}.json`);

/** What was noted last of the copy of `publicKey`, or undefined when nothing was or it cannot be read. */
export async function lastNoted(dir: string, publicKey: string): Promise<Content | undefined> {
  try {
    const value = JSON.parse(await fs.readFile(fileOf(dir, publicKey), "utf8")) as unknown;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    return new Map(Object.entries(value) as [string, string][]);
  } catch {
    return undefined;
  }
}

/**
 * Keeps `had`, what the copy holds before its first fetch, unless something is
 * kept already. Call it before the fetch, so that nothing which that fetch
 * brings can be in it.
 */
export async function startNoting(dir: string, publicKey: string, had: Content): Promise<void> {
  await fs.mkdir(folder(dir), { recursive: true });
  await fs
    .writeFile(fileOf(dir, publicKey), JSON.stringify(Object.fromEntries(had)), { flag: "wx" })
    .catch((e: unknown) => {
      if (!(e instanceof Error && "code" in e && e.code === "EEXIST")) throw e;
    });
}

/**
 * Notes that the user has been told of `has`, besides `noted`. What is gone
 * from the copy stays: another fetch can be putting the files in place at this
 * moment, and one that comes back is not new.
 */
export async function noteContent(dir: string, publicKey: string, noted: Content, has: Content): Promise<void> {
  await fs.mkdir(folder(dir), { recursive: true });
  await replaceFile(folder(dir), fileOf(dir, publicKey), JSON.stringify(Object.fromEntries([...noted, ...has])));
}

/** Whether `has` holds a file that is new or changed since `noted`. One that is gone does not count. */
export const isNew = (noted: Content, has: Content): boolean =>
  [...has].some(([file, hash]) => noted.get(file) !== hash);

/** Forgets what was noted of `publicKey`, whom the user no longer follows. */
export const forgetNoted = (dir: string, publicKey: string): Promise<void> =>
  fs.rm(fileOf(dir, publicKey), { force: true }).catch(() => undefined);

/** Forgets everyone but `publicKeys`. */
export async function forgetOthers(dir: string, publicKeys: readonly string[]): Promise<void> {
  const keep = new Set(publicKeys.map((key) => `${key}.json`));
  const names = await fs.readdir(folder(dir)).catch((): string[] => []);
  // Only what `fileOf` names: another program can be saving one at this moment.
  const gone = names.filter((name) => /^[0-9a-f]{64}\.json$/.test(name) && !keep.has(name));
  await Promise.all(gone.map((name) => forgetNoted(dir, name.slice(0, 64))));
}
