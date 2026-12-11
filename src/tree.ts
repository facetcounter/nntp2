/**
 * Reading trees: one user's tree, `<public key>/`, inside a repository, with
 * every file verified and every problem listed; and the user's own tree with
 * their connections' trees, for the reader. Node only: it walks directories.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { type Item, readItem } from "./item.ts";
import { type Connection, dirName, type Profile, readProfile } from "./profile.ts";
import { ID, VERSION } from "./ref.ts";

/** A file in a tree that is not what the format allows. */
export interface Problem {
  /** Relative to the repository, with `/` between parts. */
  readonly path: string;
  readonly reason: string;
}

export interface Tree {
  readonly profile?: Profile;
  /** Every version of every item that verifies. */
  readonly items: Item[];
  readonly problems: Problem[];
}

/**
 * Reads and verifies every file in the tree of `publicKey` inside `repo`.
 * Each file is read on its own: a file that fails becomes a problem, and the
 * rest are still returned. A tree that does not exist is empty.
 */
export async function readTree(repo: string, publicKey: string): Promise<Tree> {
  const items: Item[] = [];
  const problems: Problem[] = [];
  let profile: Profile | undefined;
  const top = await entries(path.join(repo, publicKey));
  if (top === undefined) return { items, problems };

  for (const entry of top) {
    const rel = `${publicKey}/${entry.name}`;
    const file = path.join(repo, publicKey, entry.name);
    if (entry.name === "index.json") continue;
    if (entry.name === "profile.txt" && entry.isFile()) {
      try {
        profile = await readProfile(await read(file), publicKey);
      } catch (e) {
        problems.push({ path: rel, reason: reason(e) });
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
        items.push(await readItem(await read(path.join(file, v.name)), key));
      } catch (e) {
        problems.push({ path: vrel, reason: reason(e) });
      }
    }
  }
  return { ...(profile === undefined ? {} : { profile }), items, problems };
}

/**
 * Every item that verifies in the user's own tree and in each connection's
 * tree. A connection's items come only from its own tree inside its copy, so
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
): Promise<Item[]> {
  const sources: [repo: string, publicKey: string][] = [[meDir, publicKey]];
  const claimed = new Set<string>();
  for (const c of connections) {
    const name = dirName(c);
    if (claimed.has(name)) continue;
    claimed.add(name);
    sources.push([path.join(connectionsDir, name), c.publicKey]);
  }
  const trees = await Promise.all(
    sources.map(async ([repo, key]) => {
      try {
        return (await readTree(repo, key)).items;
      } catch {
        return [];
      }
    }),
  );
  return trees.flat();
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

function reason(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
