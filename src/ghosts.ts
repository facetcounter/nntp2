/**
 * Ghosts: people whom your connections answer or follow, and you do not. This
 * keeps a copy of a ghost's repository once you ask to read it, works out what
 * is known about each, and remembers what a check of a post found. See
 * "Ghosts" in the connections skill.
 *
 * The copies are as `src/copies.ts` makes them. Nothing but the verbs of
 * `ghost` reads them.
 */
import path from "node:path";
import { fewAtOnce, makeCopy, problemOf, readCopy } from "./copies.ts";
import { buildThreads, contentKey, type FeedOptions, followerView, type GhostContent } from "./feed.ts";
import type { Item } from "./item.ts";
import type { Connection, Profile } from "./profile.ts";
import type { Answers, GhostProgress, Ghosts, GhostView } from "./views.ts";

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
  const work = async ({ publicKey, locations }: Whereabouts) => {
    try {
      await makeCopy(ghostsDir, publicKey, locations, branch);
      // With no encryption key, so that nothing private opens.
      const copy = await readCopy(ghostsDir, publicKey);
      // Not `push(...)`: a stranger decides how many there are.
      for (const item of copy?.items ?? []) items.push(item);
    } catch {
      // `problemOf` has why, for the page of ghosts.
      failed++;
    }
    checked++;
    say();
  };
  try {
    await fewAtOnce(ghosts, work);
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
      const copy = await readCopy(dir, publicKey);
      const theirs = copy?.items ?? [];
      const { threads } = buildThreads(
        [...items, ...theirs.filter((item) => tops.has(contentKey(item.key)))],
        me,
        names,
        { ...options, roots: [...tops] },
      );
      const problem = problemOf(dir, publicKey);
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
