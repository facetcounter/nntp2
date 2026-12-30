/**
 * Your connections, as local copies in the connections directory: a clone of
 * their repository, or the files of someone who publishes on a static host.
 * The directory is a cache of your profile's connections: anything
 * else in it is deleted. This reads the copies and fetches them, and never
 * writes in them any other way. Every problem with one connection becomes a warning on
 * that connection, so one bad repository never stops the rest from showing.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type Content, forgetNoted, forgetOthers, isNew, lastNoted, noteContent, startNoting } from "./brought.ts";
import { moveDirectory, notForWindows } from "./files.ts";
import { clone, isRepository, peek, remoteUrl, update } from "./git.ts";
import { readingAddress, readWho, sameAddress } from "./githubaddress.ts";
import { contentRepositories } from "./hosts/github.ts";
import { type Bytes, type Identity, PUBLIC_KEY } from "./keys.ts";
import { fetchedIn, withFetched, withoutFetched } from "./memory.ts";
import {
  type Connection,
  connectionsCalled,
  dirName,
  HANDLE,
  type Profile,
  readProfile,
  type Trust,
  TRUST,
} from "./profile.ts";
import { encryptionOf } from "./seal.ts";
import { NewerFormat } from "./signed.ts";
import { keepOwnBytes } from "./own/bytes.ts";
import { Busy, changing } from "./own/lock.ts";
import { changeOwnMemory, readOwnMemory } from "./own/memory.ts";
import {
  addOwnConnection,
  CannotAdd,
  LineChanged,
  moveOwnConnection,
  profilePath,
  readOwnProfile,
  removeOwnConnection,
  whyNot,
} from "./own/profile.ts";
import { BadAddress, filesAt, isStatic, NEEDS_KEY } from "./staticaddress.ts";
import { fillFrom, hasTree, isBehind, staticProfile, THEY_ARE_AHEAD } from "./staticcopy.ts";
import { isContent, readTree, signedPaths } from "./tree.ts";
import type {
  ConnectionView,
  Connections,
  Disconnected,
  Elsewhere,
  Found,
  FoundConnections,
  MovedConnection,
  Problem,
  StillThere,
  VerifiedConnection,
} from "./views.ts";

export type { ConnectionView, Connections };
export { dirName };

/** Whether `name` can be no folder here. On Windows it may reach another connection's copy, so never touch the disk for it. */
const unusable = (name: string): boolean => process.platform === "win32" && notForWindows(name);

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
    if (unusable(name)) {
      const warning = `Windows cannot make a folder called ${name}: remove this connection, and add it again with an alias`;
      views.push({ dir: name, connection: c, cloned: false, warnings: [warning] });
      continue;
    }
    claimed.set(name, c);
    views.push(await view(path.join(dir, name), name, c));
  }
  const strays = (await entries(dir)).filter((e) => !claimed.has(e));
  return { connections: views, strays };
}

/**
 * `listed`, with the last two fetches that brought something from each, as the
 * private memory of `user` has them. A memory that cannot be read gives none:
 * the connections are listed all the same.
 */
export async function withBrought<Listed extends Connections>(
  listed: Listed,
  { meDir, identity }: { readonly meDir: string; readonly identity: Identity },
): Promise<Listed> {
  const memory = await readOwnMemory(meDir, identity.publicKey, await encryptionOf(identity)).catch(() => undefined);
  const times = fetchedIn(memory?.parts ?? new Map<string, unknown>());
  const connections = listed.connections.map((c) => {
    const brought = times.get(c.connection.publicKey);
    return brought === undefined ? c : { ...c, brought };
  });
  return { ...listed, connections };
}

/**
 * Copies each connection that has no copy yet and fetches every other one,
 * then lists them. A connection that cannot be reached keeps its last copy
 * and gets a warning. A copy that was made from another address than the one
 * in the line is made again. Deletes every stray. With `branch`, reads that branch
 * of each repository that has it. With `user`, notes in their private memory
 * when each connection was fetched whose fetch brought something. One that
 * could not be noted is noted by the next fetch.
 */
export async function refreshConnections(
  dir: string,
  connections: readonly Connection[],
  branch?: string,
  user?: { readonly meDir: string; readonly identity: Identity },
): Promise<Connections> {
  // Before anything is fetched: what someone writes meanwhile may not come with it, and is still new next time.
  const at = new Date().toISOString();
  const fetched: Held[] = [];
  await fs.mkdir(dir, { recursive: true });
  // Without case, because on some disks `Phil` and `phil` are one folder.
  const names = new Set(connections.map((c) => dirName(c).toLowerCase()));
  const strays = (await entries(dir)).filter((e) => !names.has(e.toLowerCase()));
  for (const stray of [...strays, ...(await leftOver(dir))]) {
    // One that cannot be deleted is still listed as a stray.
    await fs.rm(path.join(dir, stray), { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
  }
  await forgetOthers(
    dir,
    connections.map((c) => c.publicKey),
  );
  const problems = new Map<string, string>();
  const seen = new Set<string>();
  await Promise.all(
    connections.map(async (c) => {
      const name = dirName(c);
      if (seen.has(name) || unusable(name)) return;
      seen.add(name);
      const copy = path.join(dir, name);
      const before = await lastFetch(copy);
      const had = user === undefined ? undefined : await notedBefore(dir, copy, c.publicKey);
      try {
        if (isStatic(c.location)) await pullFiles(dir, c, copy);
        else if (!isRepository(copy) && !(await hasTree(copy, c.publicKey))) {
          await fs.rm(copy, { recursive: true, force: true, maxRetries: 5 });
          await clone(c.location, copy, branch);
        } else if (isRepository(copy) && remoteUrl(copy) === c.location)
          await update(copy, branch, { brings: (file) => isContent(c.publicKey, file) });
        else {
          await withIncoming(dir, c.location, { branch }, async (incoming) => {
            onlyTheirs(await profilesIn(incoming), c.publicKey);
            await putInPlace(incoming, copy);
          });
        }
        if (had !== undefined) {
          fetched.push({ publicKey: c.publicKey, had, has: await contentOf(copy, c.publicKey) });
        }
      } catch (e) {
        problems.set(c.publicKey, `could not fetch: ${e instanceof Error ? e.message : String(e)}`);
        // Git empties the file when a fetch fails too, and the copy is as old as it was.
        if (before !== undefined) {
          const time = new Date(before);
          await fs.utimes(path.join(copy, ".git", "FETCH_HEAD"), time, time).catch(() => undefined);
        }
      }
    }),
  );
  const memoryProblem = user && (await noteFetched(user, dir, fetched, at));
  const listed = await listConnections(dir, connections);
  const read = listed.connections.flatMap((v) =>
    v.profile === undefined ? [] : [{ name: v.dir, profile: v.profile }],
  );
  return {
    ...listed,
    ...(memoryProblem === undefined ? {} : { memoryProblem }),
    connections: listed.connections.map((v) => {
      const problem = problems.get(v.connection.publicKey);
      if (problem === undefined) return v;
      const elsewhere = elsewhereIn(read, v.connection, v.moved);
      return {
        ...v,
        unreachable: true,
        ...(elsewhere.length === 0 ? {} : { elsewhere }),
        warnings: [problem, ...v.warnings],
      };
    }),
  };
}

/**
 * The SHA-256 of the profile and of each item in the tree of `publicKey` in
 * `copy`, and the name of each image, by path. Neither the index nor their
 * private memory is in it: every publish has a new memory, and it is nothing
 * that a fetch brings the user. Verifies nothing.
 */
async function contentOf(copy: string, publicKey: string): Promise<Content> {
  const found = new Map<string, string>();
  for (const { path: file } of await signedPaths(copy, publicKey).catch(() => [])) {
    const raw = await fs.readFile(path.join(copy, file)).catch(() => undefined);
    if (raw !== undefined) found.set(file, createHash("sha256").update(raw).digest("hex"));
  }
  const files = path.join(copy, publicKey, "files");
  for (const name of await fs.readdir(files).catch((): string[] => [])) found.set(`files/${name}`, name);
  return found;
}

/** A copy that was fetched: what was noted of it before, and what it holds now. */
interface Held {
  readonly publicKey: string;
  readonly had: Content;
  readonly has: Content;
}

/** What was noted last of `copy`. The first time, that is what it holds now, which is kept for the next. */
async function notedBefore(dir: string, copy: string, publicKey: string): Promise<Content> {
  const noted = await lastNoted(dir, publicKey);
  if (noted !== undefined) return noted;
  const had = await contentOf(copy, publicKey);
  // Without it, this fetch is compared with what is here, as before there was anything to keep.
  await startNoting(dir, publicKey, had).catch(() => undefined);
  return had;
}

/**
 * Notes a fetch at `at` of each of `fetched` that brought something, all in one
 * change. Leaves out whoever the user no longer follows by now. Returns what to
 * tell the user when their memory is not as it should be. It is never why a
 * fetch fails.
 */
async function noteFetched(
  { meDir, identity }: { readonly meDir: string; readonly identity: Identity },
  dir: string,
  fetched: readonly Held[],
  at: string,
): Promise<string | undefined> {
  const maybe = fetched.filter(({ had, has }) => isNew(had, has));
  if (maybe.length === 0) return undefined;
  try {
    // Looked at again under the lock: another fetch can have noted the same since.
    return await changing(meDir, async () => {
      const lines = (await readOwnProfile(meDir, identity.publicKey))?.connections ?? [];
      const followed = maybe.filter((each) => lines.some((c) => c.publicKey === each.publicKey));
      const now = await Promise.all(
        followed.map(async (each) => ({ ...each, had: (await lastNoted(dir, each.publicKey)) ?? each.had })),
      );
      const brought = now.filter(({ had, has }) => isNew(had, has));
      if (brought.length === 0) return undefined;
      const keys = brought.map((each) => each.publicKey);
      const { written, problem } = await changeOwnMemory(meDir, identity, (parts) => withFetched(parts, keys, at));
      if (written) await Promise.all(brought.map((each) => noteContent(dir, each.publicKey, each.had, each.has)));
      return problem?.text;
    });
  } catch (e) {
    return `When your connections were fetched could not be noted: ${whyNotKept(e)}. The next fetch tries again.`;
  }
}

/** Why the memory could not be changed, with no full stop. */
function whyNotKept(e: unknown): string {
  if (e instanceof Busy) return "another change to your content is still being saved";
  return e instanceof Error ? e.message.replace(/\.$/, "") : String(e);
}

/**
 * Notes the copy that `connect` made of `c` as a fetch at `at` that brought
 * something. Returns what to tell the user, as a fetch does.
 */
export async function noteFirstCopy(
  user: { readonly meDir: string; readonly identity: Identity },
  dir: string,
  c: Connection,
  at: string,
): Promise<string | undefined> {
  const has = await contentOf(path.join(dir, dirName(c)), c.publicKey);
  return noteFetched(user, dir, [{ publicKey: c.publicKey, had: new Map(), has }], at);
}

/** Takes the times of `publicKey` out of the memory. Returns what to tell the user when it cannot be done. */
async function forgetFetched(meDir: string, identity: Identity, publicKey: string): Promise<string | undefined> {
  try {
    return await changing(meDir, async () => {
      const { parts, problem } = await readOwnMemory(meDir, identity.publicKey, await encryptionOf(identity));
      if (withoutFetched(parts, publicKey) === parts) return problem?.text;
      return (await changeOwnMemory(meDir, identity, (now) => withoutFetched(now, publicKey))).problem?.text;
    });
  } catch (e) {
    return `When this connection was fetched is still in your private memory: ${whyNotKept(e)}.`;
  }
}

/** The start of the name of a copy that is being made. */
const INCOMING = ".incoming-";

/** How old a copy that is being made has to be, in milliseconds, before nothing can be at work on it. */
const ABANDONED = 2 * 60 * 60_000;

/** The names of the copies that a program was making when it was stopped. One that is new may be another program's. */
async function leftOver(dir: string): Promise<string[]> {
  const names = (await fs.readdir(dir).catch((): string[] => [])).filter((name) => name.startsWith(INCOMING));
  const old = await Promise.all(
    names.map(async (name) => {
      const stat = await fs.lstat(path.join(dir, name)).catch(() => undefined);
      return stat !== undefined && Date.now() - stat.mtimeMs > ABANDONED;
    }),
  );
  return names.filter((_, i) => old[i]);
}

/**
 * Brings `copy` up to date with the files on the static host in the line `c`,
 * or makes it. The time of a pull that worked is the time of its directory:
 * there is no git to keep one.
 */
async function pullFiles(dir: string, c: Connection, copy: string): Promise<void> {
  const incoming = await fs.mkdtemp(path.join(dir, INCOMING));
  try {
    if (await fillFrom(c.location, c.publicKey, incoming, copy)) await putInPlace(incoming, copy);
    const now = new Date();
    await fs.utimes(copy, now, now);
  } finally {
    await fs.rm(incoming, { recursive: true, force: true, maxRetries: 5 });
  }
}

/**
 * Copies `location` under a dot name beside the other copies, and deletes
 * whatever of it `use` leaves there. A static host needs `publicKey`, which
 * says whose files to copy.
 */
async function withIncoming<T>(
  dir: string,
  location: string,
  {
    branch,
    httpsOnly = false,
    publicKey,
  }: {
    readonly branch?: string | undefined;
    readonly httpsOnly?: boolean;
    readonly publicKey?: string | undefined;
  },
  use: (incoming: string) => Promise<T>,
): Promise<T> {
  if (isStatic(location) && publicKey === undefined) throw new ConnectError(NEEDS_KEY);
  await fs.mkdir(dir, { recursive: true });
  const incoming = await fs.mkdtemp(path.join(dir, INCOMING));
  try {
    try {
      if (isStatic(location)) await fillFrom(location, publicKey!, incoming);
      else await clone(location, incoming, branch, { httpsOnly });
    } catch (e) {
      throw new ConnectError(`could not copy ${location}: ${e instanceof Error ? e.message : String(e)}`);
    }
    return await use(incoming);
  } finally {
    await fs.rm(incoming, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Gives a checked copy its name, in place of what has it. */
async function putInPlace(incoming: string, copy: string): Promise<void> {
  await fs.rm(copy, { recursive: true, force: true, maxRetries: 5 });
  await moveDirectory(incoming, copy);
}

/** Someone's verified profile, and the name of their copy. */
interface Read {
  readonly name: string;
  readonly profile: Profile;
}

/** The verified profile in the copy of each of `connections` that has one, and nothing else in it. No network. */
async function profilesOf(dir: string, connections: readonly Connection[]): Promise<Read[]> {
  const read = connections.map(async (c): Promise<Read[]> => {
    const name = dirName(c);
    if (unusable(name)) return [];
    const profile = (await profilesIn(path.join(dir, name))).profiles.get(c.publicKey);
    return profile === undefined ? [] : [{ name, profile }];
  });
  return (await Promise.all(read)).flat();
}

/**
 * Where `profile` says its owner publishes now, when that is not where `c`
 * reads them. With no sign-in in it, because it may go in the user's profile.
 */
function movedTo(c: Connection, profile: Profile | undefined): string | undefined {
  if (profile?.location === undefined || sameAddress(profile.location, c.location)) return undefined;
  return readingAddress(profile.location);
}

/** The addresses at which those in `read` read `c`, each once, but for the one in `c` and `moved`. */
function elsewhereIn(read: readonly Read[], c: Connection, moved: string | undefined): Elsewhere[] {
  const found: Elsewhere[] = [];
  const known = [c.location, ...(moved === undefined ? [] : [moved])];
  for (const { name, profile } of read) {
    if (profile.publicKey === c.publicKey) continue;
    const line = profile.connections.find((l) => l.publicKey === c.publicKey);
    if (line === undefined || known.some((k) => sameAddress(k, line.location))) continue;
    known.push(line.location);
    found.push({ publicKey: profile.publicKey, name, location: readingAddress(line.location) });
  }
  return found;
}

/** Where else `c` may publish, as the copies here say: their own profile, and those of the other connections. No network. */
export async function whereElse(
  dir: string,
  connections: readonly Connection[],
  c: Connection,
): Promise<{ readonly moved?: string; readonly elsewhere: readonly Elsewhere[] }> {
  const read = await profilesOf(dir, connections);
  const moved = movedTo(c, read.find((r) => r.profile.publicKey === c.publicKey)?.profile);
  return { ...(moved === undefined ? {} : { moved }), elsewhere: elsewhereIn(read, c, moved) };
}

/** What the user calls each of `connections` whose copy here says that they publish somewhere else now. No network. */
export async function movedNames(dir: string, connections: readonly Connection[]): Promise<string[]> {
  const profiles = new Map((await profilesOf(dir, connections)).map(({ profile }) => [profile.publicKey, profile]));
  return connections.filter((c) => movedTo(c, profiles.get(c.publicKey)) !== undefined).map(dirName);
}

/** Those of `connections` whose own profile, in the copy here, reads `publicKey` at another address than `location`. No network. */
export async function readingElsewhere(
  dir: string,
  connections: readonly Connection[],
  publicKey: string,
  location: string,
): Promise<StillThere[]> {
  return (await profilesOf(dir, connections)).flatMap(({ name, profile }) =>
    profile.connections.some((l) => l.publicKey === publicKey && !sameAddress(l.location, location))
      ? [{ publicKey: profile.publicKey, name }]
      : [],
  );
}

/** A connection that was refused. The message says why, and what to do. */
export class ConnectError extends Error {}

/** Refused because their profile is in a newer format than this code reads. */
export class NewerProfile extends ConnectError {}

export interface ConnectRequest {
  /** Where they publish: a git URL, or the address of a static host, which needs `key` too. */
  readonly location: string;
  /** A name of your own for them. One that is the same as their handle is not recorded. */
  readonly alias?: string;
  /** The public key they gave you. When given, their profile must match it. */
  readonly key?: string;
  /** How far you know and trust them, as `trust` in the line. */
  readonly trust?: Trust;
}

/**
 * The one profile of a content repository. Refuses a repository with none, or
 * with several, or with one that this version of nntp2 cannot read.
 */
function onlyProfile({ profiles, newer }: Profiles): Profile {
  const keys = [...profiles.keys(), ...newer];
  if (keys.length === 0) {
    throw new ConnectError("this repository has no profile yet. Ask its owner to publish one, then try again.");
  }
  if (keys.length > 1) {
    throw new ConnectError(
      `this repository has profiles for ${keys.length} public keys, and a content repository holds one user: ${keys.join(", ")}`,
    );
  }
  const [profile] = profiles.values();
  if (profile === undefined) {
    throw new NewerProfile("This person publishes with a newer version of nntp2. Update nntp2, then try again.");
  }
  return profile;
}

/** The one profile of a content repository, when it is for `publicKey`. */
function onlyTheirs(found: Profiles, publicKey: string): Profile {
  const profile = onlyProfile(found);
  if (profile.publicKey === publicKey) return profile;
  throw new ConnectError(`the profile there is for ${profile.publicKey}, and your connection is to ${publicKey}`);
}

/**
 * Reads the one profile at `location`, and checks it, without keeping a copy
 * of the repository. A static host cannot say whose files it has, so one needs
 * `publicKey`. It is not used for a repository.
 */
export async function profileAt(location: string, branch?: string, publicKey?: string): Promise<Profile> {
  if (isStatic(location)) {
    checkAddress(location);
    if (publicKey === undefined) throw new ConnectError(NEEDS_KEY);
    try {
      return await staticProfile(location, publicKey);
    } catch (e) {
      if (e instanceof NewerFormat) throw new NewerProfile(THEY_ARE_AHEAD, { cause: e });
      throw new ConnectError(`could not read their profile at ${location}: ${message(e)}`, { cause: e });
    }
  }
  let files;
  try {
    const wanted = (name: string) => (PUBLIC_KEY.test(name) ? `${name}/profile.txt` : undefined);
    files = await peek(location, wanted, branch);
  } catch (e) {
    throw new ConnectError(`could not read ${location}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return onlyProfile(await readProfiles(files));
}

/** The most repositories of one account to read the profiles in. Each is a request or more. */
const MOST_FOUND = 12;

/**
 * Finds whom `who` may mean: the one at an address, or everyone whose content
 * repository is in an account on GitHub. Reads each profile, and says why one
 * cannot be added. Keeps and changes nothing.
 */
export async function findConnections(own: Profile, who: string, branch?: string): Promise<FoundConnections> {
  const read = readWho(who);
  if (read === undefined) {
    throw new ConnectError("give a GitHub username, or the address of their repository");
  }
  let locations: readonly string[];
  if ("account" in read) {
    const listed = await contentRepositories(read.account);
    if (listed === undefined) throw new ConnectError(`GitHub has no account called ${read.account}`);
    locations = listed.slice(0, MOST_FOUND);
  } else locations = [read.location];
  const found = await Promise.all(
    locations.map(async (location): Promise<Found> => {
      try {
        const { publicKey, handle, bio } = await profileAt(location, branch);
        const problem = whyNot(own, publicKey);
        return {
          location,
          publicKey,
          ...(handle === undefined ? {} : { handle }),
          ...(bio.trim() === "" ? {} : { bio }),
          ...(problem === undefined ? {} : { problem }),
        };
      } catch (e) {
        return { location, problem: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  return { ...("account" in read ? { account: read.account } : {}), found };
}

/**
 * Adds a connection: copies the repository at `location`, reads the one
 * profile in it, adds a `connection` line for that public key to the user's
 * profile, and gives the copy its name. The copy is made under a dot name,
 * which is never listed as a stray, and renamed only after the profile is
 * written, replacing any stray of that name. On any failure the copy is deleted and the profile is unchanged.
 */
export async function connect(
  meDir: string,
  identity: Identity,
  dir: string,
  request: ConnectRequest,
  branch?: string,
): Promise<ConnectionView> {
  const { location, alias, key, trust } = request;
  checkAddress(location);
  if (alias !== undefined && !HANDLE.test(alias)) {
    throw new ConnectError("an alias is 1 to 64 letters, digits, '.', '_' or '-', and does not start with a dot");
  }
  if (key !== undefined && !PUBLIC_KEY.test(key)) throw new ConnectError("a public key is 64 lowercase hex digits");
  if (trust !== undefined && !TRUST.test(String(trust))) throw new ConnectError("trust is a whole number from 1 to 5");
  await keepOwnBytes(meDir, identity.publicKey);
  const own = await readOwnProfile(meDir, identity.publicKey);
  if (own === undefined)
    throw new ConnectError(`you have no profile yet. Run "nntp2 identity set --handle <h>" first.`);

  return withIncoming(dir, location, { branch, publicKey: key }, async (incoming) => {
    const profile = onlyProfile(await profilesIn(incoming));
    const publicKey = profile.publicKey;
    if (key !== undefined && key !== publicKey) {
      throw new ConnectError(`the profile there is for ${publicKey}, not the public key you gave, ${key}`);
    }
    const connection: Connection = {
      publicKey,
      type: "pull",
      location,
      ...(profile.handle === undefined ? {} : { handle: profile.handle }),
      ...(alias === undefined || alias === profile.handle ? {} : { alias }),
      ...(trust === undefined ? {} : { trust: String(trust) }),
      others: [],
    };
    const name = dirName(connection);
    // On every system, because the same profile may be used on Windows later.
    if (notForWindows(name)) {
      throw new ConnectError(`Windows cannot make a folder called ${name}. Give them an alias.`);
    }

    let updated: Profile;
    try {
      // Checks the profile as it is now. It can have changed during the clone, which holds no lock.
      updated = await addOwnConnection(meDir, identity, connection);
    } catch (e) {
      throw e instanceof CannotAdd ? new ConnectError(e.message, { cause: e }) : e;
    }
    // All of the copy is new. Before it is there, so that a fetch at this moment does not take it for known.
    await startNoting(dir, publicKey, new Map()).catch(() => undefined);
    try {
      await putInPlace(incoming, path.join(dir, name));
    } catch {
      // The connection is in the profile; it shows as not fetched, and "Fetch" copies it.
    }
    const listed = await listConnections(dir, updated.connections);
    return listed.connections.find((v) => v.connection.publicKey === publicKey)!;
  });
}

export interface MoveRequest {
  /** The connection's public key, or its folder's name, compared without case. */
  readonly name: string;
  /** Where to read them from now on. Absent: where their own profile says they publish now. */
  readonly location?: string;
  /** Whether to go there although they do not say themselves that they publish there. */
  readonly confirm?: boolean;
}

/**
 * Reads a connection at another address from now on: copies the repository
 * there, checks that it has their profile and no older one than the copy here,
 * changes `location` in the user's line for them, and replaces the copy. When
 * neither their profile there nor the one here names that address, it changes
 * nothing and gives a question, unless the request has `confirm`. On any
 * failure the line and the copy stay as they were.
 */
export async function moveConnection(
  meDir: string,
  identity: Identity,
  dir: string,
  { name, location, confirm = false }: MoveRequest,
  branch?: string,
): Promise<Pick<MovedConnection, "changed" | "question">> {
  await keepOwnBytes(meDir, identity.publicKey);
  const own = await readOwnProfile(meDir, identity.publicKey);
  const c = connectionCalled(own?.connections ?? [], name);
  const { publicKey, location: from } = c;
  const called = dirName(c);
  const here = await profilesIn(path.join(dir, called));
  const before = here.profiles.get(publicKey);

  const to = location ?? movedTo(c, before);
  if (to === undefined) {
    throw new ConnectError(
      `${called} does not say that they publish anywhere else. Ask them for the address, and give it after their name.`,
    );
  }
  checkAddress(to);
  if (sameAddress(to, from)) throw new ConnectError(`you read ${called} at that address already`);

  // One that is in anybody's profile may be there for the user to copy, so only one that is in none was typed.
  const claimed = [
    before?.location,
    ...(await profilesOf(dir, own!.connections)).map(
      ({ profile }) => profile.connections.find((l) => l.publicKey === publicKey)?.location,
    ),
  ];
  const httpsOnly = claimed.some((l) => l !== undefined && sameAddress(l, to));

  return withIncoming(dir, to, { branch, httpsOnly, publicKey }, async (incoming) => {
    const profile = onlyTheirs(await profilesIn(incoming), publicKey);
    if (here.newer.includes(publicKey)) {
      throw new ConnectError(
        `your copy of ${called} is in a newer format than what is there. Update nntp2, then try again.`,
      );
    }
    // Otherwise a host could bring back an old profile.
    if (before !== undefined && Date.parse(profile.updated) < Date.parse(before.updated)) {
      throw new ConnectError(`what is there is older than your copy of ${called}, so it is not where they publish now`);
    }
    const theySaySo = [before, profile].some((p) => p?.location !== undefined && sameAddress(p.location, to));
    if (!theySaySo && !confirm) {
      return {
        question: `This is signed by ${called}, but ${called} does not say they publish here. Read them here anyway?`,
      };
    }
    let updated: Profile;
    try {
      updated = await moveOwnConnection(meDir, identity, publicKey, from, to);
    } catch (e) {
      throw e instanceof LineChanged ? new ConnectError(e.message, { cause: e }) : e;
    }
    // Another connection can have a folder of the same name, and then the copy may be theirs.
    const sharing = updated.connections.filter((l) => dirName(l).toLowerCase() === called.toLowerCase());
    if (sharing.length === 1 && !unusable(called)) {
      // The line is what counts: if this fails, the next fetch makes the copy from its address.
      await putInPlace(incoming, path.join(dir, called)).catch(() => undefined);
    }
    return { changed: { name: called, publicKey, from, to } };
  });
}

/** Refuses an address that nobody could be read at. */
function checkAddress(location: string): void {
  if (location === "") throw new ConnectError("give the address where they publish");
  if (/\s/.test(location)) {
    throw new ConnectError(
      "a location is an address with no spaces: a git URL, or one that starts with files+https://",
    );
  }
  try {
    filesAt(location);
  } catch (e) {
    throw e instanceof BadAddress ? new ConnectError(e.message, { cause: e }) : e;
  }
}

/** The one connection that `name` means. */
function connectionCalled(connections: readonly Connection[], name: string): Connection {
  const matches = connectionsCalled(connections, name);
  if (matches.length === 0) throw new ConnectError(`you have no connection called ${name}`);
  if (matches.length > 1) {
    throw new ConnectError(
      `${matches.length} connections are called ${name}. Give the public key of the one you mean.`,
    );
  }
  return matches[0]!;
}

/** A disconnect that was refused. The message says why, and what to do. */
export class DisconnectError extends Error {}

/** What to say after a disconnect. See "Published is permanent" in the content skill. */
export const DISCONNECTED =
  "Your profile listed this connection publicly while the line was there, and copies of that profile may remain.";

/** What `disconnect` did: the line it took out, and what became of the copy. */
export type Removal = { readonly connection: Connection; readonly memoryProblem?: string } & Pick<
  Disconnected["removed"],
  "copyRemoved" | "copyProblem"
>;

/**
 * Removes a connection: takes its line out of the user's profile and its times
 * out of their private memory, then deletes its copy, unless a connection still in the profile uses the same
 * folder. `name` is the connection's public key, or its folder's name,
 * compared without case.
 */
export async function disconnect(meDir: string, identity: Identity, dir: string, name: string): Promise<Removal> {
  await keepOwnBytes(meDir, identity.publicKey);
  const own = await readOwnProfile(meDir, identity.publicKey);
  if (own === undefined)
    throw new DisconnectError(`you have no profile yet. Run "nntp2 identity set --handle <h>" first.`);
  const matches = connectionsCalled(own.connections, name);
  if (matches.length === 0) throw new DisconnectError(`you have no connection called ${name}`);
  if (matches.length > 1) {
    throw new DisconnectError(
      `${matches.length} connections are called ${name}. Give the public key of the one to remove.`,
    );
  }
  const connection = matches[0]!;
  const updated = await removeOwnConnection(meDir, identity, connection.publicKey);
  await forgetNoted(dir, connection.publicKey);
  const said = await forgetFetched(meDir, identity, connection.publicKey);
  const memory = said === undefined ? {} : { memoryProblem: said };
  const folder = dirName(connection);
  const shared = updated.connections.some((c) => dirName(c).toLowerCase() === folder.toLowerCase());
  const copy = path.join(dir, folder);
  if (shared || unusable(folder) || !(await exists(copy))) return { connection, ...memory, copyRemoved: false };
  try {
    await fs.rm(copy, { recursive: true, force: true, maxRetries: 5 });
    return { connection, ...memory, copyRemoved: true };
  } catch (e) {
    return { connection, ...memory, copyRemoved: false, copyProblem: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Verifies every file in each connection's tree in its copy. Reads only from
 * disk. Never throws for one connection's problem.
 */
export async function verifyConnections(
  dir: string,
  connections: readonly Connection[],
): Promise<{ connections: VerifiedConnection[]; strays: readonly string[] }> {
  const listed = await listConnections(dir, connections);
  const verified = await Promise.all(
    listed.connections.map(async (view): Promise<VerifiedConnection> => {
      if (!view.cloned) return { view, items: 0, problems: [] };
      const tree = await readTreeSafely(path.join(dir, view.dir), view.connection.publicKey);
      return {
        view,
        items: tree.items,
        problems: tree.problems.map((p) => ({ ...p, path: `${view.dir}/${p.path}` })),
      };
    }),
  );
  return { connections: verified, strays: listed.strays };
}

/** The number of items that verify in one tree, and its problems. Never throws. */
async function readTreeSafely(repo: string, publicKey: string): Promise<{ items: number; problems: Problem[] }> {
  try {
    const tree = await readTree(repo, publicKey, { checkFiles: true });
    return { items: tree.items.length + tree.sealed.length, problems: tree.problems };
  } catch (e) {
    return { items: 0, problems: [{ path: publicKey, reason: e instanceof Error ? e.message : String(e) }] };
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
  const cloned = isRepository(copy);
  if (!cloned && !(await hasTree(copy, c.publicKey))) {
    return { dir: name, connection: c, cloned: false, warnings: ["not fetched yet"] };
  }
  const warnings: string[] = [];
  // Without a `.git` of its own, git would answer for a repository that this one is in.
  const remote = cloned ? remoteUrl(copy) : isStatic(c.location) ? undefined : "a static host";
  if (!cloned && (await isBehind(copy, c.publicKey))) {
    warnings.push("Some files are not up to date yet. Pull again later.");
  }
  if (remote !== undefined && remote !== c.location) {
    warnings.push(
      `the copy is from ${remote}, but your connection says ${c.location}. The next fetch makes it again from there.`,
    );
  }
  const { profiles, newer } = await profilesIn(copy);
  const profile = profiles.get(c.publicKey);
  const others = [...profiles.keys(), ...newer].filter((k) => k !== c.publicKey);
  if (profile === undefined && !newer.includes(c.publicKey)) {
    warnings.push(
      others.length > 0
        ? `no profile for this public key, but the repository has one for ${others.join(", ")}`
        : "no valid profile published",
    );
  } else if (others.length > 0) {
    warnings.push(`the repository also has profiles for ${others.join(", ")}`);
  }
  const { problems } = await readTreeSafely(copy, c.publicKey);
  if (problems.some((p) => p.newer)) warnings.push(THEY_ARE_AHEAD);
  const n = problems.filter((p) => !p.newer).length;
  if (n > 0) {
    warnings.push(
      `${n} file${n === 1 ? "" : "s"} in their tree fail${n === 1 ? "s" : ""} verification. Run "nntp2 repository verify" to see them.`,
    );
  }
  const fetchedAt = await lastFetch(copy);
  const moved = movedTo(c, profile);
  return {
    dir: name,
    connection: c,
    cloned: true,
    ...(fetchedAt === undefined ? {} : { fetchedAt }),
    ...(profile === undefined ? {} : { profile }),
    ...(moved === undefined ? {} : { moved }),
    warnings,
  };
}

/** The profiles in one repository. One that fails verification is left out. */
interface Profiles {
  /** By public key. */
  readonly profiles: ReadonlyMap<string, Profile>;
  /** The public keys whose profile is signed by them, in a newer format than this code reads. */
  readonly newer: readonly string[];
}

/** Reads each of `files`, the bytes of a profile by the public key whose tree it is in. */
async function readProfiles(files: Iterable<readonly [string, Bytes]>): Promise<Profiles> {
  const profiles = new Map<string, Profile>();
  const newer: string[] = [];
  for (const [publicKey, raw] of files) {
    try {
      profiles.set(publicKey, await readProfile(raw, publicKey));
    } catch (e) {
      if (e instanceof NewerFormat) newer.push(publicKey);
    }
  }
  return { profiles, newer };
}

/** The profiles in a copy. */
async function profilesIn(copy: string): Promise<Profiles> {
  const files: [string, Bytes][] = [];
  let names: string[];
  try {
    names = await fs.readdir(copy);
  } catch {
    return readProfiles(files);
  }
  for (const name of names) {
    if (!PUBLIC_KEY.test(name)) continue;
    try {
      const file = profilePath(copy, name);
      // A link could lead to a device, and reading one may never end.
      if (!(await fs.lstat(file)).isFile()) continue;
      files.push([name, new Uint8Array(await fs.readFile(file))]);
    } catch {
      // Missing: leave it out.
    }
  }
  return readProfiles(files);
}

/** When git last fetched the copy, or when it was cloned if never since. For one with no git, when it was last pulled. */
async function lastFetch(copy: string): Promise<string | undefined> {
  for (const file of [path.join(copy, ".git", "FETCH_HEAD"), path.join(copy, ".git"), copy]) {
    try {
      return (await fs.stat(file)).mtime.toISOString();
    } catch {
      // Try the next.
    }
  }
  return undefined;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function exists(file: string): Promise<boolean> {
  try {
    await fs.lstat(file);
    return true;
  } catch {
    return false;
  }
}
