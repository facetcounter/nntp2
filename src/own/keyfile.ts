/**
 * The user's key file: making it, reading it, and keeping it out of git.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { exists, holds, isMissing, realPath, shellHere } from "../files.ts";
import {
  blobNames,
  type Committed,
  committedTopLevel,
  excludeFile,
  isIgnored,
  isRepository,
  isTracked,
  publishedBase,
  publishedFiles,
  remoteUrl,
  unpushedFiles,
} from "../git.ts";
import { type Identity, loadIdentity, newIdentity, PUBLIC_KEY } from "../keys.ts";
import { inTurn, shellWord } from "../shell.ts";
import { isStatic } from "../staticaddress.ts";
import { changing } from "./lock.ts";
import { replaceFile } from "./write.ts";

/**
 * Where the key file is in the content repository, as a path relative to it, or undefined when it is outside. Follows
 * every symbolic link first. A key file that is itself a link counts where the key is, or else where the link is.
 */
export function keyPathIn(meDir: string, keyFile: string): string | undefined {
  const me = realPath(meDir);
  const link = path.join(realPath(path.dirname(keyFile)), path.basename(keyFile));
  const found = [realPath(keyFile), link].find((file) => file !== me && holds(me, file));
  return found === undefined ? undefined : path.relative(me, found);
}

/** One line that goes to `dir` and runs `commands` there, and runs none of them when it cannot go there. */
const runIn = (dir: string, ...commands: string[]) =>
  inTurn([`cd ${shellWord(dir, shellHere())}`, ...commands], shellHere());

const notIgnored = (meDir: string, keyFile: string) =>
  `git does not ignore ${keyFile}. Add it to ${path.join(meDir, ".gitignore")}.`;

const tracked = (meDir: string, rel: string) =>
  "Git tracks your key file. This command makes it stop, and keeps the file: " +
  runIn(meDir, `git rm --cached ${shellWord(rel, shellHere())}`);

/**
 * Throws unless git ignores the key file and does not track it. A key file
 * outside the content repository is safe from it. This says nothing about
 * commits that are there already: before a push, use `keyState`.
 */
export function checkKeyIgnored(meDir: string, keyFile: string): void {
  const rel = keyPathIn(meDir, keyFile);
  if (rel === undefined) return;
  if (!isIgnored(meDir, rel)) {
    throw new Error(notIgnored(meDir, keyFile));
  }
  if (isTracked(meDir, rel)) {
    throw new Error(tracked(meDir, rel));
  }
}

/** Tells whether a file in a commit is the key, under any name and with any line ending. */
async function keyFinder(keyFile: string): Promise<(file: Committed) => boolean> {
  const raw = await fs.readFile(keyFile, "latin1");
  const secret = raw.trim();
  const contents = new Set([raw, secret, `${secret}\n`, `${secret}\r\n`]);
  const names = new Set([...contents].flatMap((c) => blobNames(Buffer.from(c, "latin1"))));
  return (file) => !file.removed && names.has(file.blob);
}

/**
 * What is wrong when a commit of `tip` that is not published holds the key,
 * even if a later one removed it: a push sends them all. An older key counts
 * too, when it was at the key file's path. Does not find a secret inside a
 * longer file. Throws when git fails.
 */
export async function keyInUnpushed(meDir: string, keyFile: string, tip = "HEAD"): Promise<string | undefined> {
  const isKey = await keyFinder(keyFile);
  const at = keyPathIn(meDir, keyFile)?.split(path.sep).join("/");
  const held = unpushedFiles(meDir, tip).some((files) => files.some((f) => isKey(f) || (!f.removed && f.path === at)));
  if (!held) return undefined;
  const base = publishedBase(meDir);
  // `read-tree` and not `rm --cached`, which refuses when a file has changed since the commit.
  const undo = base === undefined ? ["git update-ref -d HEAD", "git read-tree --empty"] : [`git reset ${base}`];
  return (
    "A commit that is not published yet holds your private key. This command undoes the commits that are not " +
    `published, and your files stay as they are: ${runIn(meDir, ...undo)}`
  );
}

/**
 * Whether the key is safe from a publish: what must stop one, and what the
 * user must know. A key that is published already does not stop one, because
 * that would protect nothing. Throws when git fails.
 */
export async function keyState(meDir: string, keyFile: string): Promise<{ problems: string[]; warnings: string[] }> {
  const problems: string[] = [];
  const rel = keyPathIn(meDir, keyFile);
  if (rel !== undefined && !isIgnored(meDir, rel)) problems.push(notIgnored(meDir, keyFile));
  // Only this key, and not an older one at its path: the user may have replaced that one for this reason.
  const published = publishedFiles(meDir)
    .flat()
    .some(await keyFinder(keyFile));
  const held = await keyInUnpushed(meDir, keyFile);
  if (held !== undefined) problems.push(held);
  else if (rel !== undefined && !published && isTracked(meDir, rel)) problems.push(tracked(meDir, rel));
  const warnings = published
    ? [
        "Your private key has been published. Anyone can have a copy and sign as you, and removing it from the " +
          "repository does not change that. Make a new identity, and tell the people who follow you.",
      ]
    : [];
  return { problems, warnings };
}

/**
 * Adds the key file to the content repository's `.gitignore`, or for a static host to `.git/info/exclude`, unless git
 * already ignores it. Does nothing when the key file is outside the content
 * repository. Does not commit the change.
 */
export async function ignoreKeyFile(meDir: string, keyFile: string): Promise<void> {
  const rel = keyPathIn(meDir, keyFile);
  if (rel === undefined) return;
  await changing(meDir, async () => {
    if (isIgnored(meDir, rel)) return;
    const pattern = "/" + rel.split(path.sep).join("/");
    // A static host gets only the files of the tree, so a .gitignore would be a change that is never published.
    const ignore = isStatic(remoteUrl(meDir) ?? "") ? excludeFile(meDir) : path.join(meDir, ".gitignore");
    await fs.mkdir(path.dirname(ignore), { recursive: true });
    const before = (await exists(ignore)) ? await fs.readFile(ignore, "utf8") : "";
    const gap = before === "" || before.endsWith("\n") ? "" : "\n";
    await replaceFile(meDir, ignore, `${before}${gap}# Your private key. Never commit it.\n${pattern}\n`);
  });
}

/**
 * The public keys whose trees are committed in the content repository. A tree
 * counts whatever is in it: the folder alone says whose repository it is.
 */
export const committedKeys = (meDir: string): string[] =>
  committedTopLevel(meDir).filter((name) => PUBLIC_KEY.test(name));

/** What to do when the content repository belongs to `owner`, whose key file is not at `keyFile`. */
export const needsKeyOf = (owner: string, keyFile: string): string =>
  `This content repository already holds the identity ${owner}. Copy its key file to ${keyFile}: ` +
  "it is on the computer it was made on, or in your backup.";

/** Throws when the content repository is someone's already: a second identity in it would stop everyone from connecting. */
function checkBelongsToNobody(meDir: string, keyFile: string): void {
  // Without its own repository, git would find the one that holds `meDir`.
  if (!isRepository(meDir)) return;
  const [owner, ...more] = committedKeys(meDir);
  if (owner === undefined) return;
  if (more.length > 0) {
    throw new Error(
      `${meDir} is not a content repository: it holds ${more.length + 1} users' trees. No key was made. ` +
        "Use a repository of your own, with nothing in it.",
    );
  }
  throw new Error(
    `${needsKeyOf(owner, keyFile)} No key was made. For a new identity, make a new repository with another name.`,
  );
}

/**
 * Creates a new identity and writes its key file, readable by its owner
 * only. Never overwrites a key file, and makes none for a content repository
 * that belongs to another key. If the key file is inside the content
 * repository, makes git ignore it first.
 */
export async function createKeyFile(meDir: string, keyFile: string): Promise<Identity> {
  return changing(meDir, async () => {
    if (await exists(keyFile)) throw new Error(`${keyFile} already exists. Not overwriting it.`);
    checkBelongsToNobody(meDir, keyFile);
    if (keyPathIn(meDir, keyFile) !== undefined) {
      if (!isRepository(meDir)) {
        throw new Error(`${meDir} is not a git repository. Clone your content repository there first.`);
      }
      await ignoreKeyFile(meDir, keyFile);
      checkKeyIgnored(meDir, keyFile);
    }
    const identity = await newIdentity();
    await fs.mkdir(path.dirname(keyFile), { recursive: true });
    // "wx" fails if the file appeared since the check above.
    const file = await fs.open(keyFile, "wx", 0o600);
    // Open until the end: where others can change the folder, the name could come to mean a file of theirs.
    try {
      if (process.platform === "win32") await ownerOnlyOnWindows(keyFile);
      await file.writeFile(identity.secret + "\n");
    } catch (e) {
      await file.close();
      await fs.rm(keyFile, { force: true });
      throw e;
    }
    await file.close();
    return identity;
  });
}

/**
 * Takes away every permission on `file` but the user's own. Windows ignores a
 * mode, and a new file has the permissions of its folder, which can let every
 * account on the computer read it. Call it before the secret is in the file.
 */
export async function ownerOnlyOnWindows(file: string): Promise<void> {
  // By their full paths, because Git for Windows has a `whoami` of its own.
  const run = (program: string, args: readonly string[]) =>
    promisify(execFile)(path.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", program), args);
  try {
    const { stdout } = await run("whoami.exe", ["/user", "/fo", "csv", "/nh"]);
    // The same in every language, unlike the name of an account.
    const sid = /"(S-[\d-]+)"\s*$/.exec(stdout)?.[1];
    if (sid === undefined) throw new Error("whoami gave no SID");
    // Windows can also give a new file permissions of its own, which turning off the folder's would leave.
    await run("icacls.exe", [file, "/reset"]);
    await run("icacls.exe", [file, "/inheritance:r", "/grant:r", `*${sid}:F`]);
  } catch (e) {
    const why = e instanceof Error ? e.message.trim() : String(e);
    throw new Error(`could not make ${file} readable by you alone, so nothing was written: ${why}`, { cause: e });
  }
}

/** Loads the identity in a key file. */
export async function loadKeyFile(keyFile: string): Promise<Identity> {
  let text: string;
  try {
    text = await fs.readFile(keyFile, "utf8");
  } catch (e) {
    if (isMissing(e)) throw new Error(`no key file at ${keyFile}. Run "nntp2 identity create" first.`);
    throw e;
  }
  return loadIdentity(text.trim());
}
