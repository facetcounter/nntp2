/**
 * Changing `.env`, which holds the secrets that are not the user's key. Nothing
 * else writes that file, and `src/config.ts` reads it. No message here has a
 * value in it. Takes every path as an argument. Node only.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { exists, isMissing } from "./files.ts";
import { ownerOnlyOnWindows } from "./own/keyfile.ts";
import { holdingLock } from "./own/lock.ts";

/** The file cannot be changed without a person looking at it. Nothing was changed. */
export class CannotChange extends Error {}

/** Values by the name of their line. */
export type Lines = Readonly<Record<string, string>>;

const parsed = (text: string): Record<string, string | undefined> => ({ ...parseEnv(text) });

/**
 * `text`, which is that of a `.env` file, with each of `values` on the line of
 * its name, or at the end. Every other line stays as it is, except that a
 * second one with the same name is taken out. Throws `CannotChange` when the
 * result would not be read as exactly that, such as for a value over several lines.
 */
export function withValues(text: string, values: Lines): string {
  const before = parsed(text);
  const names = Object.keys(values).join(" and ");
  const cannot = () =>
    new CannotChange(
      `.env cannot take ${names} without a change to something else in it. Nothing was changed. Put it there by hand.`,
    );
  // Each with its own line ending.
  const lines = text.split(/(?<=\n)/).filter((line) => line !== "");
  const ending = text.includes("\r\n") ? "\r\n" : "\n";
  for (const [name, value] of Object.entries(values)) {
    const own = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
    const [first, ...more] = lines.flatMap((line, i) => (own.test(line) ? [i] : []));
    // Quotes, so that a "#" does not start a comment.
    const put = `${name}='${value}'`;
    if (first === undefined) {
      const last = lines.at(-1);
      if (last !== undefined && !last.endsWith("\n")) lines[lines.length - 1] = last + ending;
      lines.push(put + ending);
      continue;
    }
    // A value that goes on after its line would leave the rest of it behind.
    const taken = [first, ...more].map((i) => lines[i]).join("");
    if (parsed(taken)[name] !== before[name]) throw cannot();
    lines[first] = put + (/\r?\n$/.exec(lines[first]!)?.[0] ?? "");
    for (const i of more.reverse()) lines.splice(i, 1);
  }
  const after = lines.join("");
  if (!isDeepStrictEqual(parsed(after), { ...before, ...values })) throw cannot();
  return after;
}

/**
 * Puts what `change` gives for the values that `file` has now in the file, and
 * then in `env`. One change at a time, also from another program. The file is
 * readable by the user alone afterwards. If anything fails, the old one is as it was.
 */
export async function changeEnvFile(
  file: string,
  change: (now: Readonly<Record<string, string | undefined>>) => Lines,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const real = await whereItLeads(file);
  await holdingLock(
    `${real}.lock`,
    "Another change to .env is still being saved. Nothing was changed. Try again in a moment.",
    async () => {
      const bytes = (await exists(real)) ? await fs.readFile(real) : Buffer.alloc(0);
      const text = bytes.toString("utf8");
      if (!Buffer.from(text).equals(bytes)) {
        throw new CannotChange(".env is not a UTF-8 text file. Nothing was changed. Change it by hand.");
      }
      const values = change(parsed(text));
      await replacePrivately(real, withValues(text, values));
      Object.assign(env, values);
    },
  );
}

/** The file that `file` leads to through symbolic links, also when that one is not there yet. */
async function whereItLeads(file: string): Promise<string> {
  try {
    return await fs.realpath(file);
  } catch (e) {
    if (!isMissing(e)) throw e;
  }
  return (await exists(file)) ? whereItLeads(path.resolve(path.dirname(file), await fs.readlink(file))) : file;
}

/**
 * Puts `text` in place of `file` whole, or not at all, readable by its owner
 * alone from before it holds anything. It is written in a folder beside `file`
 * that tells git to ignore all of it. `file` can be in any repository, and one
 * that a stopped program left must not be there for `git add` to take.
 */
async function replacePrivately(file: string, text: string): Promise<void> {
  // Beside the file, because a rename works only within one disk.
  const dir = `${file}.nntp2-new`;
  const written = path.join(dir, "env");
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
