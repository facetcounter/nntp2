/**
 * Your connections, as local copies of their repositories in the connections
 * directory. This reads the copies and fetches them, and never writes in
 * them any other way. Every problem with one connection becomes a warning on
 * that connection, so one bad repository never stops the rest from showing.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { clone, isRepository, remoteUrl, update } from "./git.ts";
import { type Identity, PUBLIC_KEY } from "./keys.ts";
import { type Connection, HANDLE, type Profile, readProfile } from "./profile.ts";
import { addOwnConnection, profilePath, readOwnProfile } from "./store.ts";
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

/** A connection that was refused. The message says why, and what to do. */
export class ConnectError extends Error {}

export interface ConnectRequest {
  /** Where they publish: a git URL. */
  readonly location: string;
  /** A name of your own for them. */
  readonly alias?: string;
  /** The public key they gave you. When given, their profile must match it. */
  readonly key?: string;
}

/**
 * Adds a connection: copies the repository at `location`, reads the one
 * profile in it, adds a `connection` line for that public key to the user's
 * profile, and gives the copy its name. The copy is made under a dot name,
 * which is never listed as a stray, and renamed only after the profile is
 * written. On any failure the copy is deleted and the profile is unchanged.
 */
export async function connect(
  meDir: string,
  identity: Identity,
  dir: string,
  request: ConnectRequest,
): Promise<ConnectionView> {
  const { location, alias, key } = request;
  if (location === "" || /\s/.test(location)) throw new ConnectError("a location is a git URL with no spaces");
  if (alias !== undefined && !HANDLE.test(alias)) {
    throw new ConnectError("an alias is 1 to 64 letters, digits, '.', '_' or '-', and does not start with a dot");
  }
  if (key !== undefined && !PUBLIC_KEY.test(key)) throw new ConnectError("a public key is 64 lowercase hex digits");
  const own = await readOwnProfile(meDir, identity.publicKey);
  if (own === undefined) throw new ConnectError(`you have no profile yet. Run "nntp2 profile --handle <h>" first.`);

  await fs.mkdir(dir, { recursive: true });
  const incoming = await fs.mkdtemp(path.join(dir, ".incoming-"));
  try {
    try {
      await clone(location, incoming);
    } catch (e) {
      throw new ConnectError(`could not copy ${location}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const found = await profilesIn(incoming);
    if (found.size === 0) {
      throw new ConnectError("this repository has no profile yet. Ask its owner to publish one, then try again.");
    }
    if (found.size > 1) {
      throw new ConnectError(
        `this repository has profiles for ${found.size} public keys, and a content repository holds one user: ${[...found.keys()].join(", ")}`,
      );
    }
    const profile = [...found.values()][0]!;
    const publicKey = profile.publicKey;
    if (key !== undefined && key !== publicKey) {
      throw new ConnectError(`the profile there is for ${publicKey}, not the public key you gave, ${key}`);
    }
    if (publicKey === identity.publicKey) throw new ConnectError("this is your own repository");
    const existing = own.connections.find((c) => c.publicKey === publicKey);
    if (existing !== undefined) {
      throw new ConnectError(`you already have a connection to ${publicKey}, called ${dirName(existing)}`);
    }

    const connection: Connection = {
      publicKey,
      type: "pull",
      location,
      ...(profile.handle === undefined ? {} : { handle: profile.handle }),
      ...(alias === undefined ? {} : { alias }),
      others: [],
    };
    const name = dirName(connection);
    const taken = own.connections.some((c) => dirName(c).toLowerCase() === name.toLowerCase());
    if (taken || (await exists(path.join(dir, name)))) {
      throw new ConnectError(
        `${taken ? "another connection" : "something in your connections folder"} is already called ${name}. ` +
          "Pass an alias to call this one something else.",
      );
    }

    const updated = await addOwnConnection(meDir, identity, connection);
    try {
      await fs.rename(incoming, path.join(dir, name));
    } catch {
      // The connection is in the profile; it shows as not fetched, and "Fetch all" copies it.
    }
    const listed = await listConnections(dir, updated.connections);
    return listed.connections.find((v) => v.connection.publicKey === publicKey)!;
  } finally {
    await fs.rm(incoming, { recursive: true, force: true });
  }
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
