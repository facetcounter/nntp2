/**
 * Reading trees: one user's tree, `<public key>/`, inside a repository, with
 * every file verified and every problem listed; and the user's own tree with
 * their connections' trees, for the reader. Node only: it walks directories.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { checkFile, checkFileSize, isFileName, openImage, SEALED_NAME } from "./image.ts";
import { changes } from "./git.ts";
import { INDEX } from "./indexfile.ts";
import { type Item, type ItemKey, readItem } from "./item.ts";
import type { Bytes } from "./keys.ts";
import { isSealed } from "./private.ts";
import { type Connection, dirName, type Profile, readProfile } from "./profile.ts";
import { ID, type Ref, VERSION } from "./ref.ts";
import { type Encryption, MEMORY_FILE } from "./seal.ts";
import { NewerFormat, signedBy } from "./signed.ts";
import type { Problem } from "./views.ts";

export interface Tree {
  readonly profile?: Profile;
  /** Every version of every item that verifies, but for those in `sealed`. */
  readonly items: Item[];
  /** Private items that verify and were not opened: the reader is not one they are for, or gave no key. */
  readonly sealed: Item[];
  /** The names in `files/` that the format allows, whether or not an item names them. */
  readonly files: string[];
  /** The SHA-256 of the profile and of each item in `items` and `sealed`, by its path relative to the repository. */
  readonly hashes: ReadonlyMap<string, string>;
  /** What the profile, items and files come to, in bytes. */
  readonly size: number;
  readonly problems: Problem[];
}

/** The directory in a tree that holds the files its items name. */
const FILES = "files";

/**
 * Reads and verifies every file in the tree of `publicKey` inside `repo`.
 * Each file is read on its own: a file that fails becomes a problem, and the
 * rest are still returned. A tree that does not exist is empty.
 *
 * The bytes of what is in `files/` are checked only with `checkFiles`,
 * because that reads all of every file. Without it only their names are.
 * With `encryption`, opens the private items that its holder can read.
 */
export async function readTree(
  repo: string,
  publicKey: string,
  options: { readonly checkFiles?: boolean; readonly encryption?: Encryption } = {},
): Promise<Tree> {
  const items: Item[] = [];
  const sealed: Item[] = [];
  const files: string[] = [];
  const hashes = new Map<string, string>();
  let size = 0;
  const problems: Problem[] = [];
  let profile: Profile | undefined;
  const top = await entries(path.join(repo, publicKey));
  if (top === undefined) return { items, sealed, files, hashes, size, problems };

  for (const entry of top) {
    const rel = `${publicKey}/${entry.name}`;
    const file = path.join(repo, publicKey, entry.name);
    // Neither is something that a reader shows. `src/own/memory.ts` reads the user's own memory.
    if ((entry.name === INDEX || entry.name === MEMORY_FILE) && entry.isFile()) continue;
    if (entry.name === "profile.txt" && entry.isFile()) {
      try {
        const raw = await read(file);
        size += raw.length;
        profile = await readProfile(raw, publicKey);
        hashes.set(rel, sha256(raw));
      } catch (e) {
        problems.push(problem(rel, e));
      }
      continue;
    }
    if (entry.name === FILES && entry.isDirectory()) {
      for (const f of (await entries(file)) ?? []) {
        const frel = `${rel}/${f.name}`;
        if (!isFileName(f.name) || !f.isFile()) {
          problems.push({ path: frel, reason: "the format has no file or directory by this name" });
          continue;
        }
        files.push(f.name);
        try {
          size += (await fs.lstat(path.join(file, f.name))).size;
          if (options.checkFiles === true) await readFile(repo, publicKey, f.name);
        } catch (e) {
          problems.push(problem(frel, e));
        }
      }
      continue;
    }
    if (!ID.test(entry.name) || !entry.isDirectory()) {
      problems.push({ path: rel, reason: "the format has no file or directory by this name" });
      continue;
    }
    const versions = (await entries(file)) ?? [];
    for (const v of versions) {
      const vrel = `${rel}/${v.name}`;
      const version = v.name.endsWith(".txt") ? v.name.slice(0, -".txt".length) : "";
      if (!VERSION.test(version) || !v.isFile()) {
        problems.push({ path: vrel, reason: "the format has no file or directory by this name" });
        continue;
      }
      try {
        const key = { author: publicKey, id: entry.name, version: Number(version) };
        const raw = await read(path.join(file, v.name));
        size += raw.length;
        const item = await readItem(raw, key, options.encryption);
        (isSealed(item) ? sealed : items).push(item);
        hashes.set(vrel, sha256(raw));
      } catch (e) {
        problems.push(problem(vrel, e));
      }
    }
  }
  return { ...(profile === undefined ? {} : { profile }), items, sealed, files, hashes, size, problems };
}

/** The path of an item, relative to the repository. */
export const ITEM_PATH = /^[0-9a-f]{64}\/[0-9a-f]{32}\/[1-9][0-9]*\.txt$/;

/** Whether a publish may send `file`, a path relative to the content repository, going by its name alone. */
function isOwnFile(file: string): boolean {
  if (file === ".gitignore" || ITEM_PATH.test(file)) return true;
  const [author = "", name = "", image, ...more] = file.split("/");
  if (!/^[0-9a-f]{64}$/.test(author) || more.length > 0) return false;
  const alone = ["profile.txt", INDEX, MEMORY_FILE];
  return image === undefined ? alone.includes(name) : name === FILES && isFileName(image);
}

/**
 * The `changes` under `paths` in the user's own content repository, with the
 * posts, images and other files of the format that git ignores: the user's git
 * settings are for other work, and must not hold back a post. Any other file
 * that git ignores is left out, such as a key file.
 */
export const ownChanges = (meDir: string, paths: readonly string[]) => changes(meDir, paths, isOwnFile);

/**
 * The files in a tree's `files/` that no item uses, so that nothing is lost
 * with them. None while an item cannot be read, because that one could use any
 * of them. No sealed file either while there is a private item that is not
 * open, or a message that is `partly` shown: it can name files in a way that
 * this code does not know. So give a tree read with the user's encryption
 * key: without it, every private item in it is closed.
 */
export function spareFiles(tree: Tree): string[] {
  if (tree.problems.some((p) => ITEM_PATH.test(p.path))) return [];
  const named = new Set(tree.items.flatMap((item) => item.files));
  const unsure = tree.sealed.length > 0 || tree.items.some((item) => item.partly === true);
  return tree.files.filter((name) => !named.has(name) && !(unsure && SEALED_NAME.test(name)));
}

/** A file that can be signed: the profile, or the item whose key its path gives. */
export interface SignedPath {
  /** Relative to the repository, with `/` between parts. */
  readonly path: string;
  /** Absent for the profile. */
  readonly key?: ItemKey;
}

/** Every file in the tree of `publicKey` inside `repo` where the format has a signed one. Reads none of them. */
export async function signedPaths(repo: string, publicKey: string): Promise<SignedPath[]> {
  const found: SignedPath[] = [];
  for (const entry of (await entries(path.join(repo, publicKey))) ?? []) {
    const rel = `${publicKey}/${entry.name}`;
    if (entry.name === "profile.txt" && entry.isFile()) found.push({ path: rel });
    if (!ID.test(entry.name) || !entry.isDirectory()) continue;
    for (const v of (await entries(path.join(repo, publicKey, entry.name))) ?? []) {
      const version = v.name.endsWith(".txt") ? v.name.slice(0, -".txt".length) : "";
      if (!VERSION.test(version) || !v.isFile()) continue;
      found.push({ path: `${rel}/${v.name}`, key: { author: publicKey, id: entry.name, version: Number(version) } });
    }
  }
  return found;
}

/**
 * Whether `file`, a path in a repository with `/` between parts, is where the
 * profile, an item or an image of `publicKey` goes. The index and the private
 * memory are none: every publish has new ones, and they tell a reader nothing.
 */
export function isContent(publicKey: string, file: string): boolean {
  const [author, first = "", second, ...rest] = file.split("/");
  if (author !== publicKey || rest.length > 0) return false;
  if (second === undefined) return first === "profile.txt";
  if (first === "files") return true;
  return ID.test(first) && second.endsWith(".txt") && VERSION.test(second.slice(0, -".txt".length));
}

/**
 * Throws unless `raw` is what the format allows at `file`, a path relative to
 * the repository with `/` between parts, in the tree of `publicKey`.
 */
export async function verifyBytes(publicKey: string, file: string, raw: Bytes): Promise<void> {
  const [author, first, second, ...rest] = file.split("/");
  if (author === publicKey && first !== undefined && rest.length === 0) {
    if (first === "profile.txt" && second === undefined) {
      await readProfile(raw, publicKey);
      return;
    }
    if (first === MEMORY_FILE && second === undefined) {
      // Only what git could have changed. One of the user's that breaks another rule is theirs to replace.
      if ((await signedBy(raw, publicKey)) === undefined) throw new Error("it is not signed by its user");
      return;
    }
    if (first === FILES && second !== undefined && isFileName(second)) {
      await checkFile(second, raw);
      return;
    }
    const version = second?.endsWith(".txt") ? second.slice(0, -".txt".length) : "";
    if (ID.test(first) && VERSION.test(version)) {
      await readItem(raw, { author: publicKey, id: first, version: Number(version) });
      return;
    }
  }
  throw new Error("the format has no file by this name");
}

/**
 * Reads one image, or one sealed file as it is stored, from the tree of
 * `publicKey` inside `repo`. Throws unless it is there and is what its name
 * says. Never follows a symbolic link, which could lead out of the repository:
 * not as the file, and not as a directory above it.
 */
export async function readFile(repo: string, publicKey: string, name: string): Promise<Bytes> {
  if (!isFileName(name)) throw new Error("the format has no file by this name");
  const dir = path.join(repo, publicKey, FILES);
  for (const above of [path.dirname(dir), dir]) {
    if (!(await fs.lstat(above)).isDirectory()) throw new Error("not a directory");
  }
  const file = path.join(dir, name);
  const stat = await fs.lstat(file);
  if (!stat.isFile()) throw new Error("not a file");
  checkFileSize(name, stat.size);
  const bytes = await read(file);
  await checkFile(name, bytes);
  return bytes;
}

/** Where each tree the reader shows is: the user's own, then each connection's. */
const sources = (
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
): [repo: string, publicKey: string][] => [[meDir, publicKey], ...copies(connectionsDir, connections)];

/**
 * Where each connection's tree is, inside its copy. A connection whose
 * directory an earlier one already has is left out.
 */
function copies(connectionsDir: string, connections: readonly Connection[]): [repo: string, publicKey: string][] {
  const found: [repo: string, publicKey: string][] = [];
  const claimed = new Set<string>();
  for (const c of connections) {
    const name = dirName(c);
    if (claimed.has(name)) continue;
    claimed.add(name);
    found.push([path.join(connectionsDir, name), c.publicKey]);
  }
  return found;
}

/**
 * One image of `author`, or one sealed file as it is stored. The author must
 * be the user or one of their connections.
 * Returns undefined when it is missing, fails its check, or is a stranger's.
 */
export async function readFileOf(
  author: string,
  name: string,
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
): Promise<Bytes | undefined> {
  const source = sources(meDir, publicKey, connectionsDir, connections).find(([, key]) => key === author);
  if (source === undefined) return undefined;
  try {
    return await readFile(...source, name);
  } catch {
    return undefined;
  }
}

/**
 * The image in the sealed file `name`, opened with the key that the version
 * `item` names it with. Undefined when that version is missing, does not open
 * for the holder of `encryption` or does not name the file, and when the file
 * is missing, fails a check or does not open. Never written to disk here.
 */
export async function readSealedFileOf(
  item: ItemKey,
  name: string,
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
  encryption: Encryption,
): Promise<Bytes | undefined> {
  const versions = await readContent(item, meDir, publicKey, connectionsDir, connections, encryption);
  const key = versions.find((one) => one.key.version === item.version)?.fileKeys?.get(name);
  if (key === undefined) return undefined;
  const sealed = await readFileOf(item.author, name, meDir, publicKey, connectionsDir, connections);
  return sealed === undefined ? undefined : openImage(key, sealed);
}

/**
 * Every version you have of the content `ref` names, whoever wrote it, oldest
 * first. Empty when it is not here, or is by someone who is not a connection.
 * One that is private and not for the holder of `encryption` is sealed.
 */
export async function readContent(
  ref: Ref,
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
  encryption: Encryption,
): Promise<Item[]> {
  return (await readContentFiles(ref, meDir, publicKey, connectionsDir, connections, encryption)).map((f) => f.item);
}

/** As `readContent`, with the exact bytes of each file, for what names a file by its hash. */
export async function readContentFiles(
  ref: Ref,
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
  encryption: Encryption,
): Promise<{ item: Item; raw: Bytes }[]> {
  const source = sources(meDir, publicKey, connectionsDir, connections).find(([, key]) => key === ref.author);
  return source === undefined ? [] : versionFiles(source[0], ref, encryption);
}

/** As `readContent`, from the tree of `ref`'s author inside `repo`. */
export async function readVersions(repo: string, ref: Ref, encryption: Encryption): Promise<Item[]> {
  return (await versionFiles(repo, ref, encryption)).map((f) => f.item);
}

async function versionFiles(repo: string, ref: Ref, encryption: Encryption): Promise<{ item: Item; raw: Bytes }[]> {
  const found: { item: Item; raw: Bytes }[] = [];
  for (const { path: file, key } of await signedPaths(repo, ref.author)) {
    if (key?.id !== ref.id) continue;
    // One that fails is treated as missing.
    const raw = await read(path.join(repo, file)).catch(() => undefined);
    const item = raw === undefined ? undefined : await readItem(raw, key, encryption).catch(() => undefined);
    if (item !== undefined) found.push({ item, raw: raw! });
  }
  return found.sort((a, b) => a.item.key.version - b.item.key.version);
}

/** The verified profile in each connection's copy, by public key. One that is missing or fails is left out. */
export async function readProfiles(
  connectionsDir: string,
  connections: readonly Connection[],
): Promise<Map<string, Profile>> {
  const found = new Map<string, Profile>();
  await Promise.all(
    copies(connectionsDir, connections).map(async ([repo, key]) => {
      const profile = await read(path.join(repo, key, "profile.txt"))
        .then((raw) => readProfile(raw, key))
        .catch(() => undefined);
      if (profile !== undefined) found.set(key, profile);
    }),
  );
  return found;
}

/**
 * Every item that verifies in the user's own tree and in each connection's
 * tree, with the private ones that the holder of `encryption` can read. Any
 * other private one is left out. A connection's items come only from its own tree inside its copy, so
 * another tree in the same copy is never read, and nor is a stray. A
 * connection with no copy, or one whose directory an earlier connection
 * already has, adds nothing. Problems are dropped: a file that fails is
 * treated as missing.
 */
export async function readTrees(
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
  encryption?: Encryption,
): Promise<Item[]> {
  return (await readTreesApart(meDir, publicKey, connectionsDir, connections, encryption)).items;
}

/** As `readTrees`, with the private items that do not open apart, in `sealed`. */
export async function readTreesApart(
  meDir: string,
  publicKey: string,
  connectionsDir: string,
  connections: readonly Connection[],
  encryption?: Encryption,
): Promise<{ items: Item[]; sealed: Item[] }> {
  const trees = await Promise.all(
    sources(meDir, publicKey, connectionsDir, connections).map(async ([repo, key]) => {
      try {
        return await readTree(repo, key, encryption === undefined ? {} : { encryption });
      } catch {
        return { items: [], sealed: [] };
      }
    }),
  );
  return { items: trees.flatMap((tree) => tree.items), sealed: trees.flatMap((tree) => tree.sealed) };
}

/** The entries of a directory, sorted by name, or undefined if it does not exist. */
async function entries(dir: string) {
  try {
    const list = await fs.readdir(dir, { withFileTypes: true });
    return list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  } catch (e) {
    if (e instanceof Error && "code" in e && (e.code === "ENOENT" || e.code === "ENOTDIR")) return undefined;
    throw e;
  }
}

async function read(file: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await fs.readFile(file));
}

const sha256 = (raw: Bytes): string => createHash("sha256").update(raw).digest("hex");

function problem(file: string, e: unknown): Problem {
  return {
    path: file,
    reason: e instanceof Error ? e.message : String(e),
    ...(e instanceof NewerFormat ? { newer: true } : {}),
  };
}
