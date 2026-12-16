/**
 * Ghosts: people whom your connections answer or follow, and you do not. This
 * keeps a copy of a ghost's repository once you ask to read it, works out what
 * is known about each, and remembers what a check of a post found. See
 * "Ghosts" in the connections skill.
 *
 * The copies are a cache. Nothing but the verbs of `ghost` reads them.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { buildThreads, contentKey, type FeedOptions, followerView, type GhostContent } from "./feed.ts";
import { cloneStranger, isRepository, remoteUrl, update } from "./git.ts";
import type { Item } from "./item.ts";
import { PUBLIC_KEY } from "./keys.ts";
import type { Connection, Profile } from "./profile.ts";
import { readTree } from "./tree.ts";
import type { Answers, GhostProgress, Ghosts, GhostView } from "./views.ts";

/** A ghost that could not be read. The message says why. */
export class GhostError extends Error {}

/** How many ghosts a check reads at once. */
const AT_ONCE = 4;

/** Where the copy of one ghost is. */
function copyOf(dir: string, publicKey: string): string {
  if (!PUBLIC_KEY.test(publicKey)) throw new Error("a ghost copy is named by a public key");
  return path.join(dir, publicKey);
}

/** The copies that are being read from the network now, so that two that ask for one share it. */
const reading = new Map<string, Promise<void>>();

/** Why each ghost could not be read the last time, by the path of its copy. */
const problems = new Map<string, string>();

/**
 * Makes the ghost copy of `publicKey`, or brings it up to date. Tries each of
 * `locations` until one has a profile signed with that key. Throws a
 * `GhostError` when none does, and leaves a copy that was there.
 */
export async function copyGhost(
  dir: string,
  publicKey: string,
  locations: readonly string[],
  branch?: string,
): Promise<void> {
  const copy = copyOf(dir, publicKey);
  const running = reading.get(copy);
  if (running !== undefined) return running;
  const work = copyFrom(copy, publicKey, locations, branch).then(
    () => void problems.delete(copy),
    (e: unknown) => {
      problems.set(copy, e instanceof Error ? e.message : String(e));
      throw e;
    },
  );
  reading.set(copy, work);
  try {
    await work;
  } finally {
    reading.delete(copy);
  }
}

async function copyFrom(copy: string, publicKey: string, locations: readonly string[], branch?: string): Promise<void> {
  if (locations.length === 0) throw new GhostError("None of your connections says where they publish.");
  const why: string[] = [];
  for (const location of new Set(locations)) {
    try {
      await copyOne(copy, publicKey, location, branch);
      return;
    } catch (e) {
      why.push(`Could not read ${location}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new GhostError(why.join(" "));
}

async function copyOne(copy: string, publicKey: string, location: string, branch?: string): Promise<void> {
  if (isCopy(copy) && remoteUrl(copy) === location) {
    await update(copy, branch, { stranger: true });
    await checkCopy(copy, publicKey);
    return;
  }
  await fs.mkdir(path.dirname(copy), { recursive: true });
  const incoming = await fs.mkdtemp(path.join(path.dirname(copy), ".incoming-"));
  try {
    await cloneStranger(location, incoming, branch);
    await checkCopy(incoming, publicKey);
    await fs.rm(copy, { recursive: true, force: true });
    await fs.rename(incoming, copy);
  } finally {
    await fs.rm(incoming, { recursive: true, force: true });
  }
}

/** Whether there is a repository at `copy`. Git cannot be asked about a directory that is not there. */
function isCopy(copy: string): boolean {
  try {
    return isRepository(copy);
  } catch {
    return false;
  }
}

/** Throws unless the copy has a verified profile for `publicKey`. */
async function checkCopy(copy: string, publicKey: string): Promise<void> {
  const tree = await readTree(copy, publicKey);
  if (tree.profile !== undefined) return;
  if (tree.problems.some((p) => p.newer)) {
    throw new Error("They publish with a newer version of nntp2. Update nntp2 to read it.");
  }
  const others = (await fs.readdir(copy)).filter((name) => PUBLIC_KEY.test(name) && name !== publicKey);
  throw new Error(
    others.length === 0
      ? "That repository has no valid profile for them."
      : `That repository has no valid profile for them. It has files for ${others.join(", ")}.`,
  );
}

/** What a ghost copy holds. */
export interface GhostCopy {
  /** The address it was read from. */
  readonly location?: string;
  /** Every version of their public items that verifies. */
  readonly items: readonly Item[];
}

/** Reads the ghost copy of `publicKey`. Undefined when there is none. No network. */
export async function readGhost(dir: string, publicKey: string): Promise<GhostCopy | undefined> {
  const copy = copyOf(dir, publicKey);
  if (!isCopy(copy)) return undefined;
  try {
    // With no encryption key, so that nothing private opens.
    const { items } = await readTree(copy, publicKey);
    const location = remoteUrl(copy);
    return { ...(location === undefined ? {} : { location }), items };
  } catch {
    return undefined;
  }
}

/** Deletes the ghost copy of someone who is a connection now. */
export async function forgetGhost(dir: string, publicKey: string): Promise<void> {
  const copy = copyOf(dir, publicKey);
  problems.delete(copy);
  // It is only a cache, so one that cannot be deleted does no harm.
  await fs.rm(copy, { recursive: true, force: true }).catch(() => undefined);
}

/** What one check of a post found. */
export interface PostCheck {
  /** The ghosts' replies. */
  readonly items: readonly Item[];
  readonly of: number;
  readonly failed: number;
}

/** What checks found, by the user's content repository and then by the post: `<public key>/<contentid>`. */
const checks = new Map<string, Map<string, PostCheck>>();

/** How far each running check is, by the same two. */
const progress = new Map<string, GhostProgress>();

const progressKey = (meDir: string, post: string) => `${path.resolve(meDir)}\n${post}`;

/** What every check since this process started found. */
export const checksOf = (meDir: string): ReadonlyMap<string, PostCheck> => checks.get(path.resolve(meDir)) ?? new Map();

/** How far the check of `post` has got, or undefined when none is running. */
export const progressOf = (meDir: string, post: string): GhostProgress | undefined =>
  progress.get(progressKey(meDir, post));

/** Keeps what a check of `post` found, or forgets it. */
export function keepCheck(meDir: string, post: string, check: PostCheck | undefined): void {
  const dir = path.resolve(meDir);
  const of = checks.get(dir) ?? new Map<string, PostCheck>();
  checks.set(dir, of);
  if (check === undefined) of.delete(post);
  else of.set(post, check);
}

/** A ghost to read, and where any connection says they publish. */
export interface Whereabouts {
  readonly publicKey: string;
  readonly locations: readonly string[];
}

/**
 * Reads the ghost copy of each of `ghosts` from the network, a few at a time,
 * and gives what is in those that could be read. One that fails stops no
 * other. Says how far it is to whoever asks `progressOf` about `post`.
 */
export async function copyGhosts(
  { meDir, ghostsDir, branch }: { readonly meDir: string; readonly ghostsDir: string; readonly branch?: string },
  post: string,
  ghosts: readonly Whereabouts[],
): Promise<PostCheck> {
  const key = progressKey(meDir, post);
  const items: Item[] = [];
  let checked = 0;
  let failed = 0;
  const say = () => progress.set(key, { checked, of: ghosts.length });
  say();
  const left = [...ghosts];
  const work = async () => {
    for (let next = left.shift(); next !== undefined; next = left.shift()) {
      try {
        await copyGhost(ghostsDir, next.publicKey, next.locations, branch);
        const copy = await readGhost(ghostsDir, next.publicKey);
        // Not `push(...)`: a stranger decides how many there are.
        for (const item of copy?.items ?? []) items.push(item);
      } catch {
        // `problems` has why, for the page of ghosts.
        failed++;
      }
      checked++;
      say();
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  } finally {
    progress.delete(key);
  }
  return { items, of: ghosts.length, failed };
}

/** Where `publicKey` publishes, as your connections say: first `first`, if it follows them, then each other one. */
export function locationsOf(publicKey: string, profiles: ReadonlyMap<string, Profile>, first?: string): string[] {
  const order = [...profiles.keys()].sort((a, b) => Number(b === first) - Number(a === first));
  return order.flatMap((follower) => lineFor(publicKey, profiles.get(follower))?.location ?? []);
}

const lineFor = (publicKey: string, profile: Profile | undefined): Connection | undefined =>
  profile?.connections.find((c) => c.publicKey === publicKey);

/** What is known about the ghosts of one connection. `ghostContent` is everyone's. No network. */
export async function listGhosts(
  dir: string,
  connection: string,
  me: string,
  library: {
    readonly items: readonly Item[];
    readonly profiles: ReadonlyMap<string, Profile>;
    readonly names: ReadonlyMap<string, string>;
    readonly options: FeedOptions & { readonly connections: ReadonlySet<string> };
  },
): Promise<Ghosts> {
  const { items, profiles, names, options } = library;
  const answersTo = new Map<string, GhostContent[]>();
  for (const content of buildThreads(items, me, names, options).ghostContent) {
    if (content.item.key.author !== connection) continue;
    const [ghost] = content.top.split("/") as [string];
    const all = answersTo.get(ghost) ?? [];
    answersTo.set(ghost, all);
    all.push(content);
  }
  const lines = new Map(
    (profiles.get(connection)?.connections ?? [])
      .filter((c) => c.publicKey !== me && !options.connections.has(c.publicKey))
      .map((c) => [c.publicKey, c]),
  );
  // In the order of the profile, which is how those that nobody answered stay.
  const keys = new Set([...lines.keys(), ...answersTo.keys()]);
  const found = await Promise.all(
    [...keys].map(async (publicKey): Promise<GhostView> => {
      const line = lines.get(publicKey);
      const answered = answersTo.get(publicKey) ?? [];
      const tops = new Set(answered.map((a) => a.top));
      const copy = await readGhost(dir, publicKey);
      const theirs = copy?.items ?? [];
      const { threads } = buildThreads(
        [...items, ...theirs.filter((item) => tops.has(contentKey(item.key)))],
        me,
        names,
        { ...options, roots: [...tops] },
      );
      const problem = problems.get(copyOf(dir, publicKey));
      return {
        publicKey,
        ...(line === undefined
          ? {}
          : {
              line: {
                type: line.type,
                location: line.location,
                ...(line.handle === undefined ? {} : { handle: line.handle }),
                ...(line.alias === undefined ? {} : { alias: line.alias }),
              },
            }),
        others: [...profiles].flatMap(([follower, profile]) => {
          const other = follower === connection ? undefined : lineFor(publicKey, profile);
          return other === undefined ? [] : [followerView(follower, other, names)];
        }),
        located: locationsOf(publicKey, profiles).length > 0,
        answered: tally(answered.map((a) => a.item)),
        answers: tally(latestOf(theirs).filter((item) => item.refs[0]?.author === connection)),
        threads,
        ...(copy?.location === undefined ? {} : { copiedFrom: copy.location }),
        ...(problem === undefined ? {} : { problem }),
      };
    }),
  );
  const time = (at: string | undefined) => (at === undefined ? -Infinity : Date.parse(at));
  const newer = (a: Answers, b: Answers) => time(b.latest) - time(a.latest) || 0;
  found.sort((a, b) => newer(a.answered, b.answered) || newer(a.answers, b.answers));
  const name = names.get(connection);
  return { connection: { publicKey: connection, ...(name === undefined ? {} : { name }) }, ghosts: found };
}

/** The newest version of each piece of content. */
function latestOf(items: readonly Item[]): Item[] {
  const latest = new Map<string, Item>();
  for (const item of items) {
    const id = contentKey(item.key);
    if (item.key.version > (latest.get(id)?.key.version ?? 0)) latest.set(id, item);
  }
  return [...latest.values()];
}

/** How many items there are, with the first and the latest time that one was made. */
function tally(items: readonly Item[]): Answers {
  const times = items.map((item) => item.created).sort((a, b) => Date.parse(a) - Date.parse(b));
  const [first, latest] = [times[0], times.at(-1)];
  return first === undefined || latest === undefined ? { count: 0 } : { count: times.length, first, latest };
}
