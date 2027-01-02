/**
 * The key that nntp2 made for itself at Backblaze, in a file of its own in the
 * home directory. This alone reads and writes it. The key is as strong as the
 * account, so nothing of it goes in a message. Takes every path as an argument.
 * Node only.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { holds, isMissing, realPath } from "../files.ts";
import { holdingLock } from "../own/lock.ts";
import { replacePrivately } from "../privately.ts";
import { BUCKET_NAME } from "./hosts.ts";

/** The file or its folder cannot be used. The message says what to do, and repeats nothing of the file. */
export class CannotKeep extends Error {}

/** What the file holds. */
export interface Kept {
  readonly accountId: string;
  readonly keyId: string;
  readonly key: string;
  /** What the key is called at Backblaze. */
  readonly name: string;
  readonly bucket: string;
  readonly bucketId: string;
  /** The address that people read the bucket at. */
  readonly address: string;
  /** When the key was made, as an ISO time in UTC. */
  readonly made: string;
}

/** Each goes in a header or in a request. */
const PLAIN = /^[!-~]+$/;
const SHAPE: Readonly<Record<keyof Kept, RegExp>> = {
  accountId: PLAIN,
  keyId: PLAIN,
  key: PLAIN,
  name: PLAIN,
  bucket: BUCKET_NAME,
  bucketId: PLAIN,
  address: /^https:\/\/[a-z0-9-]+\.backblazeb2\.com\/file\/[A-Za-z0-9._-]+\/$/,
  made: /^\d{4}-\d\d-\d\dT[\d:.]+Z$/,
};

/** Whether the key was made so lately that Backblaze may neither take it nor list it yet, which it says takes minutes. */
export const isNew = ({ made }: Pick<Kept, "made">): boolean => Date.now() - Date.parse(made) < 15 * 60_000;

export const keptFile = (dir: string): string => path.join(dir, "backblaze.json");

/** What of the user's `dir` may not be in: the folder becomes readable by them alone, and git ignores all of it. */
export interface Apart {
  readonly meDir: string;
  readonly root?: string;
}

/** Throws `CannotKeep` when `dir` is a folder that something else is in, or that is published. */
export function checkFolder(dir: string, { meDir, root }: Apart): void {
  const refuse = (how: string) => {
    throw new CannotKeep(
      `bad hosting.dir: ${dir} ${how}. Leave the setting out, or use a folder elsewhere that holds nothing else.`,
    );
  };
  // As they are written, and where they lead.
  for (const at of [(p: string) => p, realPath]) {
    if (holds(at(meDir), at(dir))) refuse("is in your content repository, which is published");
    if (holds(at(dir), at(meDir))) refuse("holds your content repository");
    if (holds(at(dir), at(os.homedir()))) refuse("is or holds your home directory");
    if (root !== undefined && holds(at(dir), at(root))) refuse("is or holds the nntp2 code");
  }
}

/** What the file in `dir` holds, or undefined when there is none. Throws `CannotKeep` for one of another shape. */
export async function readKept(dir: string): Promise<Kept | undefined> {
  const file = keptFile(dir);
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw new CannotKeep(`${file} cannot be read: ${codeOf(e)}.`, { cause: e });
  }
  const kept = keptIn(text);
  if (kept === undefined) {
    // Without a cause: the message of the parser has a part of the text.
    throw new CannotKeep(
      `${file} is not what nntp2 writes there. Nothing was changed. Move it away, and set up hosting again with ` +
        '"nntp2 hosting create backblaze".',
    );
  }
  return kept;
}

function keptIn(text: string): Kept | undefined {
  let given: unknown;
  try {
    given = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof given !== "object" || given === null) return undefined;
  const values = given as Record<string, unknown>;
  const names = Object.keys(SHAPE) as (keyof Kept)[];
  const isRight = names.every((name) => {
    const value = values[name];
    return typeof value === "string" && SHAPE[name].test(value);
  });
  return isRight ? (Object.fromEntries(names.map((name) => [name, values[name]])) as unknown as Kept) : undefined;
}

/**
 * Makes the folder `dir`, finds out that a file can be written there, and runs `work` while no other change to the file
 * runs. Throws `CannotKeep` before `work` when it cannot be written.
 */
export async function changingKept<T>(dir: string, work: () => Promise<T>): Promise<T> {
  try {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await checkIsOwn(dir);
    // One that was there can be open to others. This fails for a folder of somebody else.
    await fs.chmod(dir, 0o700);
    await fs.writeFile(path.join(dir, ".gitignore"), "*\n", { flag: "wx" }).catch((e: unknown) => {
      if (codeOf(e) !== "EEXIST") throw e;
    });
    const tried = path.join(dir, `backblaze.json.${process.pid}.try`);
    await fs.writeFile(tried, "", { mode: 0o600 });
    await fs.rm(tried);
  } catch (e) {
    if (e instanceof CannotKeep) throw e;
    throw new CannotKeep(`nntp2 cannot keep a key in ${dir}: ${codeOf(e)}. Nothing was changed.`, {
      cause: e,
    });
  }
  return holdingLock(
    `${keptFile(dir)}.lock`,
    "Hosting at Backblaze is being set up or taken away already. Nothing was changed. Try again in a moment.",
    work,
  );
}

/**
 * Throws `CannotKeep` for a folder that something else is in: it would be closed to others, and git would ignore what is
 * there. With the file in it, it is nntp2's already, and what came since must not stop anyone from taking the key away.
 */
async function checkIsOwn(dir: string): Promise<void> {
  const names = await fs.readdir(dir);
  if (names.includes("backblaze.json")) return;
  const ignores = names.includes(".gitignore") ? await fs.readFile(path.join(dir, ".gitignore"), "utf8") : "";
  const isOwn = (name: string) => /^backblaze\.json[.-]/.test(name) || name === ".gitignore" || name === ".DS_Store";
  if (names.every(isOwn) && ["", "*"].includes(ignores.trim())) return;
  throw new CannotKeep(
    `${dir} holds something else, and nntp2 needs a folder for this alone: it closes it to others, and has git ignore ` +
      'all that is in it. Nothing was changed. Set "hosting.dir" to a folder that is not there yet.',
  );
}

/** Puts `kept` in the file whole, readable by the user alone. Call it inside `changingKept`. */
export async function writeKept(dir: string, kept: Kept): Promise<void> {
  await replacePrivately(keptFile(dir), `${JSON.stringify(kept, null, 2)}\n`);
}

/** Deletes the file. Call it inside `changingKept`. */
export async function removeKept(dir: string): Promise<void> {
  await fs.rm(keptFile(dir), { force: true });
}

/** What the system says went wrong, in a word such as `EACCES`. */
const codeOf = (e: unknown): string =>
  e instanceof Error && "code" in e ? String(e.code) : e instanceof Error ? e.message : String(e);
