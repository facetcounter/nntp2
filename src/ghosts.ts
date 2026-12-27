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
import { latestOf, tally } from "./answers.ts";
import { fewAtOnce, makeCopy, problemOf, readCopy } from "./copies.ts";
import {
  buildThreads,
  contentKey,
  type FeedOptions,
  type Fetched,
  followerView,
  type GhostContent,
  ownFeed,
} from "./feed.ts";
import { openPeek, type Peeked } from "./git.ts";
import { isStatic, ONLY_CONNECTIONS } from "./staticaddress.ts";
import { isAcknowledgement } from "./acknowledgement.ts";
import { isAnswer } from "./answer.ts";
import { canBeMarked, isReaction, type Item, readItem } from "./item.ts";
import { isMotion } from "./ballot.ts";
import { isMessage } from "./message.ts";
import { isSealed } from "./private.ts";
import { type Connection, type Profile, trustOf } from "./profile.ts";
import { type Ref, VERSION } from "./ref.ts";
import { isTrustmark, markedTexts } from "./trustmark.ts";
import type { Answers, FollowerView, GhostProgress, Ghosts, GhostView } from "./views.ts";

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

/** What a lookup of a missing reply by a ghost found. See "Look for it" under "Ghosts" in the README. */
export interface Lookup {
  /** The post whose thread the missing reply was in, or what was missing at the top of it: `<public key>/<contentid>`. */
  readonly post: string;
  /** What it read, each verified: the newest version of each reply, from the missing one up. */
  readonly items: readonly Item[];
  /** The missing reply it stopped at, which stands in the thread now. Absent when nothing is left to stand in. */
  readonly standIn?: string;
  /** Why it stopped at the stand-in. */
  readonly problem?: string;
}

/** What lookups found, by the user's content repository and then by the missing reply they started at. */
const lookups = new Map<string, Map<string, Lookup>>();

/** What every lookup since this process started found, by the missing reply it started at. */
export const lookupsOf = (meDir: string): ReadonlyMap<string, Lookup> => lookups.get(path.resolve(meDir)) ?? new Map();

/** Keeps what a lookup that started at `missing` found. */
export function keepLookup(meDir: string, missing: string, lookup: Lookup): void {
  const dir = path.resolve(meDir);
  const of = lookups.get(dir) ?? new Map<string, Lookup>();
  lookups.set(dir, of);
  of.set(missing, lookup);
}

/**
 * Forgets what every lookup in the thread of `post` found, and every lookup
 * that found something of `shown`: a chain can lead to another thread.
 */
export function forgetLookups(meDir: string, post: string, shown: ReadonlySet<string>): void {
  const of = lookups.get(path.resolve(meDir));
  for (const [missing, lookup] of of ?? []) {
    if (lookup.post === post || lookup.items.some(({ key }) => shown.has(contentKey(key)))) of!.delete(missing);
  }
}

/** The most replies that one lookup reads. Each is a request or more, and a stranger decides how long a chain is. */
export const MOST_LOOKED_UP = 20;

/** Why a lookup found nothing where a reply should be. */
export const NOT_THERE = "It is not in their repository. They may have removed it.";
export const NOT_IN_THREADS = "It is a photo, an offer or an event, and those do not show here.";
export const NO_ADDRESS = "None of your connections says where they publish.";

/** What a lookup needs to know of the user's own library. */
export interface LookingFrom {
  /** Whether the user has the content: `<public key>/<contentid>`. */
  readonly has: (id: string) => boolean;
  /** Whether someone is a ghost: neither the user nor a connection. */
  readonly isGhost: (publicKey: string) => boolean;
  /** Where any connection says that someone publishes. */
  readonly locations: (publicKey: string) => readonly string[];
  readonly branch?: string;
}

/**
 * Reads the missing reply `missing` from its author's repository, and the one
 * that it answers if that is missing too, and so on up to the post. Uses the
 * network, over HTTPS only, and keeps no copy. Stops at what the user has, at
 * what a connection or the user wrote, at what cannot be read, at a loop, and
 * after `MOST_LOOKED_UP`, and keeps what it found until then.
 */
export async function lookFor(missing: string, post: string, from: LookingFrom): Promise<Lookup> {
  const items: Item[] = [];
  const read = new Set<string>();
  const peeked = new Map<string, Peeked>();
  const stop = (standIn: string, problem: string): Lookup => ({ post, items, standIn, problem });
  try {
    for (let at = missing; ;) {
      const [author, id] = at.split("/") as [string, string];
      // The chain is whole, or a loop closes, or what is missing is not a ghost's and shows as any other.
      if (from.has(at) || read.has(at) || !from.isGhost(author)) return { post, items };
      if (read.size >= MOST_LOOKED_UP)
        return stop(at, `It stopped after ${MOST_LOOKED_UP} replies. Look again to go on.`);
      let repository = peeked.get(author);
      if (repository === undefined) {
        const locations = from.locations(author);
        if (locations.length === 0) return stop(at, NO_ADDRESS);
        const opened = await openFirst(
          locations.map((location) => ({ location, stranger: true })),
          from.branch,
        );
        if (typeof opened === "string") return stop(at, opened);
        repository = opened;
        peeked.set(author, repository);
      }
      let item: Item | undefined;
      try {
        item = await newestOf(repository, author, id);
      } catch (e) {
        return stop(at, `Could not read their repository: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (item === undefined) return stop(at, NOT_THERE);
      // Those of a ghost are in no list, and would take the answers out of the feed with them.
      if (ownFeed(item, () => undefined) !== undefined) return stop(at, NOT_IN_THREADS);
      items.push(item);
      read.add(at);
      if (item.refs.length === 0) return { post, items };
      at = contentKey(item.refs[0]!);
    }
  } finally {
    for (const repository of peeked.values()) repository.close();
  }
}

/** An address that someone may publish at, and whether anyone but the user says so. */
export interface Address {
  readonly location: string;
  readonly stranger: boolean;
}

/** Opens the first of `addresses` that can be read, or says why none can. */
async function openFirst(addresses: readonly Address[], branch: string | undefined): Promise<Peeked | string> {
  const why: string[] = [];
  for (const { location, stranger } of addresses) {
    try {
      if (isStatic(location)) throw new Error(stranger ? ONLY_CONNECTIONS : NOT_ONE_ITEM);
      return await openPeek(location, branch, { stranger });
    } catch (e) {
      why.push(`Could not read ${location}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return why.join(" ");
}

/** What `item find` read, by the user's content repository and then by the item: `<public key>/<contentid>`. */
const fetched = new Map<string, Map<string, Fetched>>();

/** What every `item find` since this process started read. */
export const fetchedOf = (meDir: string): ReadonlyMap<string, Fetched> => fetched.get(path.resolve(meDir)) ?? new Map();

/** Keeps what `item find` read of `ref`. In memory only. */
export function keepFetched(meDir: string, ref: Ref, found: Fetched): void {
  const dir = path.resolve(meDir);
  const of = fetched.get(dir) ?? new Map<string, Fetched>();
  fetched.set(dir, of);
  of.set(contentKey(ref), found);
}

/** Why `item find` found nothing at an address that it could read. */
export const NOT_THERE_NOW = "It is not there now.";
/** Said of a connection on a static host, which `connection pull` reads. */
const NOT_ONE_ITEM = "This is a static host, and nntp2 cannot read one item alone from there yet. Fetch instead.";

/**
 * Reads the newest version of the item `ref` names from its author's
 * repository, at the first of `addresses` that can be read. Uses the
 * network, reads that file and nothing else, and keeps no copy.
 */
export async function fetchItem(ref: Ref, addresses: readonly Address[], branch?: string): Promise<Fetched> {
  const repository = await openFirst(addresses, branch);
  if (typeof repository === "string") return { problem: repository };
  try {
    const item = await newestFile(repository, ref.author, ref.id);
    if (item !== undefined && isSealed(item)) return { private: true };
    // Nothing else is in a thread, so a link to it leads nowhere.
    return item !== undefined && (canBeMarked(item) || isMotion(item)) ? { item } : { problem: NOT_THERE_NOW };
  } catch (e) {
    return { problem: `Could not read their repository: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    repository.close();
  }
}

/**
 * As `newestFile`, and undefined too when it is not a public reply that the
 * feed could show: one that is private, a message, a reaction, an
 * acknowledgement or a trust mark.
 */
async function newestOf(repository: Peeked, author: string, id: string): Promise<Item | undefined> {
  const item = await newestFile(repository, author, id);
  if (item === undefined || isSealed(item)) return undefined;
  if (isAnswer(item)) return undefined;
  return isMessage(item) || isReaction(item) || isAcknowledgement(item) || isTrustmark(item) ? undefined : item;
}

/**
 * The highest version of one item in a repository, verified as that item by
 * that key. Undefined when it is not there or fails. A private one is sealed.
 * Throws when the repository cannot be read.
 */
async function newestFile(repository: Peeked, author: string, id: string): Promise<Item | undefined> {
  const versions = (await repository.list(`${author}/${id}`))
    .flatMap((name) => {
      const version = name.endsWith(".txt") ? name.slice(0, -".txt".length) : "";
      return VERSION.test(version) && Number.isSafeInteger(Number(version)) ? [Number(version)] : [];
    })
    .sort((a, b) => b - a);
  const [version] = versions;
  if (version === undefined) return undefined;
  const bytes = await repository.read(`${author}/${id}/${version}.txt`);
  if (bytes === undefined) return undefined;
  try {
    // With no encryption key, so nothing private opens.
    return await readItem(bytes, { author, id, version });
  } catch {
    return undefined;
  }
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
  /** Since when each connection has followed each person in their profile, by the connection's public key. */
  sinceOf: (follower: string) => Promise<ReadonlyMap<string, string>> = () => Promise.resolve(new Map()),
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
      const shown = [...items, ...theirs.filter((item) => tops.has(contentKey(item.key)))];
      const { threads } = buildThreads(shown, me, names, {
        ...options,
        roots: [...tops],
        texts: await markedTexts(shown),
      });
      const problem = problemOf(dir, publicKey);
      const trust = line && trustOf(line);
      const since = line && (await sinceOf(connection)).get(publicKey);
      const others = await Promise.all(
        [...profiles].flatMap(([follower, profile]) => {
          const other = follower === connection ? undefined : lineFor(publicKey, profile);
          return other === undefined ? [] : [withSince(followerView(follower, other, names), publicKey, sinceOf)];
        }),
      );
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
                ...(trust === undefined ? {} : { trust }),
                ...(since === undefined ? {} : { since }),
              },
            }),
        others,
        located: locationsOf(publicKey, profiles).length > 0,
        answered: tally(answered.map((a) => a.item)),
        answers: tally(latestOf(theirs).filter((item) => item.refs[0]?.author === connection && !isTrustmark(item))),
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

/** A follower of a ghost, with since when they have followed them. */
async function withSince(
  view: FollowerView,
  ghost: string,
  sinceOf: (follower: string) => Promise<ReadonlyMap<string, string>>,
): Promise<FollowerView> {
  const since = (await sinceOf(view.publicKey)).get(ghost);
  return since === undefined ? view : { ...view, since };
}
