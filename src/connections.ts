/**
 * Your connections, as local copies of their repositories in the connections
 * directory. This reads the copies and fetches them, and never writes in
 * them any other way. Every problem with one connection becomes a warning on
 * that connection, so one bad repository never stops the rest from showing.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { clone, isRepository, remoteUrl, update } from "./git.ts";
import { PUBLIC_KEY } from "./keys.ts";
import { type Connection, type Profile, readProfile } from "./profile.ts";
import { profilePath } from "./store.ts";
import type { ConnectionView, Connections } from "./views.ts";

export type { ConnectionView, Connections };

/**
 * The directory a connection's copy lives in: the alias, else the handle,
 * else the start of the public key.
 */
export function dirName(c: Connection): string {
  return c.alias ?? c.handle ?? c.publicKey.slice(0, 16);
}

/** Every connection, and every stray, as they are on disk. No network. */
export async function listConnections(dir: string, connections: readonly Connection[]): Promise<Connections> {
  const claimed = new Map<string, Connection>();
  const views: ConnectionView[] = [];
  for (const c of connections) {
    const name = dirName(c);
    const owner = claimed.get(name);
    if (owner !== undefined) {
      views.push({
        dir: name,
        connection: c,
        cloned: false,
        warnings: [`shares the folder ${name} with ${owner.publicKey.slice(0, 8)}…: give one of them an alias`],
      });
      continue;
    }
    claimed.set(name, c);
    views.push(await view(path.join(dir, name), name, c));
  }
  const strays = (await entries(dir)).filter((e) => !claimed.has(e));
  return { connections: views, strays };
}

/**
 * Copies each connection that has no copy yet and fetches every other one,
 * then lists them. A connection that cannot be reached keeps its last copy
 * and gets a warning. Strays are left alone.
 */
export async function refreshConnections(dir: string, connections: readonly Connection[]): Promise<Connections> {
  await fs.mkdir(dir, { recursive: true });
  const problems = new Map<string, string>();
  const seen = new Set<string>();
  await Promise.all(
    connections.map(async (c) => {
      const name = dirName(c);
      if (seen.has(name)) return;
      seen.add(name);
      const copy = path.join(dir, name);
      try {
        if (await exists(copy)) await update(copy);
        else await clone(c.location, copy);
      } catch (e) {
        problems.set(c.publicKey, `could not fetch: ${e instanceof Error ? e.message : String(e)}`);
      }
    }),
  );
  const listed = await listConnections(dir, connections);
  return {
    ...listed,
    connections: listed.connections.map((v) => {
      const problem = problems.get(v.connection.publicKey);
      return problem === undefined ? v : { ...v, warnings: [problem, ...v.warnings] };
    }),
  };
}

/** The names in the connections directory, leaving out dotfiles such as `.gitkeep`. */
async function entries(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir)).filter((e) => !e.startsWith(".")).sort();
  } catch {
    return [];
  }
}

/** Builds the view of one connection. Never throws. */
async function view(copy: string, name: string, c: Connection): Promise<ConnectionView> {
  if (!(await exists(copy)) || !isRepository(copy)) {
    return { dir: name, connection: c, cloned: false, warnings: ["not fetched yet"] };
  }
  const warnings: string[] = [];
  const remote = remoteUrl(copy);
  if (remote !== undefined && remote !== c.location) {
    warnings.push(`the copy fetches from ${remote}, but your connection says ${c.location}`);
  }
  const found = await profilesIn(copy);
  const profile = found.get(c.publicKey);
  const others = [...found.keys()].filter((k) => k !== c.publicKey);
  if (profile === undefined) {
    warnings.push(
      others.length > 0
        ? `no profile for this public key, but the repository has one for ${others.join(", ")}`
        : "no valid profile published",
    );
  } else if (others.length > 0) {
    warnings.push(`the repository also has profiles for ${others.join(", ")}`);
  }
  const fetchedAt = await lastFetch(copy);
  return {
    dir: name,
    connection: c,
    cloned: true,
    ...(fetchedAt === undefined ? {} : { fetchedAt }),
    ...(profile === undefined ? {} : { profile }),
    warnings,
  };
}

/** The valid profiles in a copy, by public key. One that fails verification is left out. */
async function profilesIn(copy: string): Promise<Map<string, Profile>> {
  const found = new Map<string, Profile>();
  let names: string[];
  try {
    names = await fs.readdir(copy);
  } catch {
    return found;
  }
  for (const name of names) {
    if (!PUBLIC_KEY.test(name)) continue;
    try {
      const raw = new Uint8Array(await fs.readFile(profilePath(copy, name)));
      found.set(name, await readProfile(raw, name));
    } catch {
      // Missing or invalid: leave it out.
    }
  }
  return found;
}

/** When git last fetched the copy, or when it was cloned if never since. */
async function lastFetch(copy: string): Promise<string | undefined> {
  for (const file of [path.join(copy, ".git", "FETCH_HEAD"), path.join(copy, ".git")]) {
    try {
      return (await fs.stat(file)).mtime.toISOString();
    } catch {
      // Try the next.
    }
  }
  return undefined;
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.lstat(file);
    return true;
  } catch {
    return false;
  }
}
