/** The feed: what the user and their connections wrote, as threads. */
import path from "node:path";
import {
  buildThreads,
  contentKey,
  countGhosts,
  feedNames,
  type FeedOptions,
  followerView,
  isInThread,
  type LinkOf,
  linkViews,
  messagesWithTag,
  repliesUnder,
  type Threads,
  withTag,
} from "../feed.ts";
import { movedNames } from "../connections.ts";
import { readVoterCopies, strangersOf } from "../motions.ts";
import { motionsIn, motionViews } from "../votes.ts";
import { type Address, checksOf, fetchedOf, locationsOf, type Lookup, lookupsOf, type PostCheck } from "../ghosts.ts";
import { addedByFetch, isRepository } from "../git.ts";
import { type Circle, eventWarnings, groupViews, peopleOf, readCircle } from "../groups.ts";
import { invitedStrangers } from "../invited.ts";
import { isMarkdown, type Item } from "../item.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { isEvent } from "../events.ts";
import { linksIn } from "../links.ts";
import { isMessage } from "../message.ts";
import { connectionsCalled, dirName, type Profile } from "../profile.ts";
import { formatRef, type Ref } from "../ref.ts";
import { sentOf } from "../own/host.ts";
import { MAX_RESULTS, parseQuery, search, SEARCH_KINDS, type SearchOptions } from "../search.ts";
import { type Encryption, encryptionOf } from "../seal.ts";
import { isTag } from "../tags.ts";
import { readProfiles, readTreesApart } from "../tree.ts";
import { markedTexts } from "../trustmark.ts";
import type { Feed, FollowerView, GhostCheck, GroupView, PersonView, SearchResults, StandInView } from "../views.ts";
import { field, onlyFields, stringField } from "./input.ts";
import { defineVerb, type Paths, readyUser, Refused } from "./verb.ts";

/** What the user has: their own content and their connections', read and verified. */
export interface Library {
  readonly profile: Profile;
  readonly items: readonly Item[];
  /** The private items that do not open for the user. Nothing shows them, but a link to one says that it is private. */
  readonly sealed: readonly Item[];
  /** Each connection's own profile, by public key. */
  readonly profiles: ReadonlyMap<string, Profile>;
  readonly names: ReadonlyMap<string, string>;
  readonly options: FeedOptions & { readonly connections: ReadonlySet<string> };
  /** To open what the copies of voters who are not connections hold. */
  readonly encryption: Encryption;
}

/** Reads the trees on disk. No network. What was sealed in each private item is kept in memory: see `openContent`. */
export async function readLibrary(paths: Paths): Promise<Library> {
  const { identity, profile } = await readyUser(paths);
  const { publicKey, connections } = profile;
  const encryption = await encryptionOf(identity);
  const { items, sealed } = await readTreesApart(paths.meDir, publicKey, paths.connectionsDir, connections, encryption);
  const profiles = await readProfiles(paths.connectionsDir, connections);
  const encryptKeys = new Map(
    [...profiles].flatMap(([key, { encryptKey }]) => (encryptKey === undefined ? [] : [[key, encryptKey] as const])),
  );
  const library = {
    profile,
    items,
    sealed,
    profiles,
    names: feedNames(profile),
    options: { encryptKeys, connections: new Set(connections.map((c) => c.publicKey)) },
    encryption,
  };
  return { ...library, options: { ...library.options, linkOf: linksTo(paths, library) } };
}

/**
 * What a link to an item names, for whoever has `items`, with what `item find`
 * read since this process started. Without `circle`, a message by someone whom
 * the user does not follow counts as not here.
 */
export function linksTo(
  paths: Paths,
  { items, sealed, profile, profiles, names, options: { connections } }: Library,
  circle?: Circle,
): LinkOf {
  const messages = circle?.groups.flatMap((group) => group.messages.flatMap((m) => [m.earliest, m.latest])) ?? [];
  const strangers = circle && strangersOfCircle(circle);
  return linkViews([...items, ...messages, ...sealed], profile.publicKey, names, {
    connections,
    followed: (author) => followerOf(author, profiles.keys(), profiles, names),
    fetched: fetchedOf(paths.meDir),
    located: (author) => addressesOf(author, { profile, profiles }).length > 0,
    ...(strangers === undefined ? {} : { strangers }),
    ...(circle === undefined ? {} : { unseen: privateInCopies(circle) }),
  });
}

/** What is private in the copies of the people of `circle`, as `<public key>/<contentid>`, whether it opens or not. */
const privateInCopies = ({ copies }: Circle): ReadonlySet<string> =>
  new Set(
    [...copies.values()]
      .flatMap(({ items, sealed }) => [...sealed, ...items.filter((item) => item.to !== undefined)])
      .map((item) => contentKey(item.key)),
  );

/** Everyone in a group or a private event of the user's, by public key. */
const strangersOfCircle = (circle: Circle): ReadonlyMap<string, PersonView> =>
  new Map(
    peopleOf(circle, [...new Set([...circle.groups, ...circle.events].flatMap((of) => of.people))]).map((person) => [
      person.publicKey,
      person,
    ]),
  );

/** What to show of each group of `circle`, which was read with `library`. */
export const groupsIn = (paths: Paths, library: Library, circle: Circle): GroupView[] =>
  groupViews(
    circle,
    linksTo(paths, { ...library, items: [...wholeLibrary(paths, library).items, ...circle.invitedItems] }, circle),
  );

/** Where the user says that `author` publishes, and then where each connection does, each address once. */
export function addressesOf(author: string, { profile, profiles }: Pick<Library, "profile" | "profiles">): Address[] {
  const own = lineOf(profile, author)?.location;
  const others = [...new Set(locationsOf(author, profiles))].filter((location) => location !== own);
  return [
    ...(own === undefined ? [] : [{ location: own, stranger: false }]),
    ...others.map((location) => ({ location, stranger: true })),
  ];
}

/** The library with what checks and lookups of ghosts found. */
export const wholeLibrary = (paths: Paths, library: Library): Library => ({
  ...library,
  items: withReplies(library, checksOf(paths.meDir), lookupsOf(paths.meDir)).items,
});

/** The user's groups, read with a library that is read already. No network. */
export async function circleWith(
  { meDir, membersDir }: Paths,
  { encryption, profile, items, profiles, names }: Library,
): Promise<Circle> {
  return readCircle({
    meDir,
    ...(membersDir === undefined ? {} : { membersDir }),
    encryption,
    profile,
    items,
    profiles,
    names,
  });
}

/** Whether something has a link to an item that is not in `items`. It can be a message, which is then in a copy for groups. */
function linksElsewhere(items: readonly Item[]): boolean {
  const links = items.flatMap((item) => (isMarkdown(item) ? linksIn(new TextDecoder().decode(item.body)) : []));
  if (links.length === 0) return false;
  const here = new Set(items.map((item) => contentKey(item.key)));
  return links.some((link) => !here.has(contentKey(link)));
}

/**
 * What the copies of people whom the user does not follow add to the feed: the
 * answers and the replies of those invited to a private event, what to call
 * them, and the encryption key of each. `circle` is for what links name. Reads
 * no copy when nothing private and no link needs one. No network.
 */
async function invitedTo(
  paths: Paths,
  library: Library,
): Promise<{ items: readonly Item[]; options: FeedOptions; circle?: Circle }> {
  const { profile, items, options } = library;
  const isUnknown = (key: string) => key !== profile.publicKey && !options.encryptKeys?.has(key);
  const isNeeded = items.some(
    (item) =>
      item.to !== undefined && !isMessage(item) && (isEvent(item) || [item.key.author, ...item.to].some(isUnknown)),
  );
  if (!isNeeded && !linksElsewhere(items)) return { items: [], options: {} };
  const circle = await circleWith(paths, library);
  const strangerKeys = new Map<string, string>();
  for (const [key, { profile: theirs }] of circle.copies) {
    if (theirs?.encryptKey !== undefined) strangerKeys.set(key, theirs.encryptKey);
  }
  const people = peopleOf(circle, invitedStrangers(profile, circle.events));
  return {
    circle,
    items: circle.invitedItems,
    options: {
      strangerKeys,
      strangers: new Map(people.map((person) => [person.publicKey, person])),
      warnings: (event: string) => eventWarnings(circle, event),
    },
  };
}

/** The threads, and what they were built from: the library, with what checks and lookups of ghosts found. No network. */
export async function threadsOf(
  paths: Paths,
): Promise<{ library: Library; built: Threads; checks: Record<string, GhostCheck> }> {
  const library = await readLibrary(paths);
  const { profile, names, options } = library;
  const withCopies = await votingItems(paths, library);
  const invited = await invitedTo(paths, library);
  const { items, followed, checks } = withReplies(
    { ...library, items: [...withCopies, ...invited.items] },
    checksOf(paths.meDir),
    lookupsOf(paths.meDir),
  );
  const motions = await motionViews(
    withCopies,
    profile.publicKey,
    names,
    options.connections,
    new Date().toISOString(),
  );
  const { placed, problems } = placedBy(lookupsOf(paths.meDir));
  const sent = sentOf(paths.meDir, profile.publicKey);
  const built = buildThreads(items, profile.publicKey, names, {
    ...options,
    ...invited.options,
    followed,
    placed,
    standIn: standInOf(library, problems),
    motions,
    texts: await markedTexts(items),
    linkOf: linksTo(paths, { ...library, items }, invited.circle),
    readers: readersOfUser(library),
    ...(sent === undefined ? {} : { sent: ({ author, id }) => sent(`${author}/${id}/`) }),
  });
  return { library, built, checks };
}

/** The public key of each connection whose profile, as the copy here has it, lists the user. */
export function readersOfUser({ profile, profiles }: Pick<Library, "profile" | "profiles">): Set<string> {
  const me = profile.publicKey;
  return new Set([...profiles].filter(([, theirs]) => lineOf(theirs, me) !== undefined).map(([key]) => key));
}

/** The feed, with the replies that checks and lookups of ghosts found since this process started. No network. */
export const feedOf = async (paths: Paths): Promise<Feed> => (await feedWithLibrary(paths)).feed;

/** The feed, and the library that it was built from, for what needs more of it: no tree is then read twice. */
async function feedWithLibrary(paths: Paths): Promise<{ feed: Feed; library: Library }> {
  const {
    library,
    built: { threads, photos, offers, events, ghostContent, newest },
    checks,
  } = await threadsOf(paths);
  const { profile } = library;
  const authors = new Set(ghostContent.map(({ item }) => item.key.author));
  const added = new Map<string, ReadonlySet<string>>();
  await Promise.all(
    profile.connections
      .filter((c) => authors.has(c.publicKey))
      .map(async (c) => {
        const copy = path.join(paths.connectionsDir, dirName(c));
        // Nothing says what a pull from a static host added, and what is always new would never be read.
        // A copy that git cannot read has nothing that is known to be old.
        const files = isRepository(copy) ? await addedByFetch(copy).catch(() => undefined) : new Set<string>();
        if (files !== undefined) added.set(c.publicKey, files);
      }),
  );
  const feed = {
    threads,
    photos,
    offers,
    events,
    ghosts: countGhosts(ghostContent, added),
    newest,
    ...(Object.keys(checks).length === 0 ? {} : { checks }),
  };
  return { feed, library };
}

/** The feed and the groups, from one reading of the trees. No network. */
export async function feedAndGroups(paths: Paths): Promise<{ feed: Feed; groups: GroupView[] }> {
  const { feed, library } = await feedWithLibrary(paths);
  return { feed, groups: groupsIn(paths, library, await circleWith(paths, library)) };
}

/**
 * The library's items, with the votes and results on its motions that the
 * copies of voters who are not connections hold. No network.
 */
export async function votingItems(paths: Paths, { profile, items, encryption }: Library): Promise<Item[]> {
  const motions = motionsIn(items);
  if (motions.length === 0) return [...items];
  const copies = await readVoterCopies(paths.membersDir, strangersOf(profile, motions).keys(), motions, encryption);
  return [...items, ...copies.items];
}

/**
 * The newest version of the content `ref` names, where the feed finds it: in
 * the trees on disk, or among what checks and lookups of ghosts found. No network.
 */
export async function inFeed(paths: Paths, ref: Ref): Promise<Item | undefined> {
  const id = contentKey(ref);
  const { items } = wholeLibrary(paths, await readLibrary(paths));
  return items.filter((item) => contentKey(item.key) === id).sort((a, b) => b.key.version - a.key.version)[0];
}

/** The stand-ins that lookups left, by the missing reply: the post whose thread it is in, and why it was not found. */
function placedBy(found: ReadonlyMap<string, Lookup>) {
  const placed = new Map<string, string>();
  const problems = new Map<string, string>();
  for (const { post, standIn, problem } of found.values()) {
    if (standIn === undefined) continue;
    placed.set(standIn, post);
    if (problem !== undefined) problems.set(standIn, problem);
  }
  return { placed, problems };
}

/**
 * What to say about a stand-in: who follows its author, preferring one who
 * answered it, whether anyone says where they are, and why the last lookup
 * did not find it.
 */
function standInOf({ profiles, names }: Library, problems: ReadonlyMap<string, string>) {
  return (ref: string, answeredBy: readonly string[]): StandInView => {
    const [author] = ref.split("/") as [string];
    const followed = followerOf(author, [...answeredBy, ...profiles.keys()], profiles, names);
    const problem = problems.get(ref);
    return {
      ...(followed === undefined ? {} : { followed }),
      located: locationsOf(author, profiles).length > 0,
      earlier: true,
      ...(problem === undefined ? {} : { problem }),
    };
  };
}

/** The first of `people` whose profile has a line for `author`, and what it calls them. */
function followerOf(
  author: string,
  people: Iterable<string>,
  profiles: ReadonlyMap<string, Profile>,
  names: ReadonlyMap<string, string>,
): FollowerView | undefined {
  for (const key of people) {
    const line = lineOf(profiles.get(key), author);
    if (line !== undefined) return followerView(key, line, names);
  }
  return undefined;
}

const lineOf = (profile: Profile | undefined, publicKey: string) =>
  profile?.connections.find((c) => c.publicKey === publicKey);

/**
 * The user's items with what each check and each lookup found, as far as it
 * still has a post to be under. Someone who is a connection by now has a copy
 * of their own, and what they wrote comes from there.
 */
function withReplies(
  { items, profiles, names, profile, options }: Library,
  checked: ReadonlyMap<string, PostCheck>,
  looked: ReadonlyMap<string, Lookup> = new Map(),
) {
  const found = new Map<string, Item>();
  /** By the key of each item found, the connection to name its author by. */
  const under = new Map<string, string>();
  const checks: Record<string, GhostCheck> = {};
  const here = new Set(items.map((item) => contentKey(item.key)));
  const isGhost = (publicKey: string) => publicKey !== profile.publicKey && !options.connections.has(publicKey);
  for (const [post, { items: theirs, of, failed }] of checked) {
    const [author] = post.split("/") as [string];
    if (!here.has(post) || !options.connections.has(author)) continue;
    const ghosts = theirs.filter(({ key }) => isGhost(key.author));
    const replies = repliesUnder(post, items, ghosts);
    for (const item of replies) {
      const key = formatRef(item.key);
      found.set(key, item);
      under.set(key, author);
    }
    checks[post] = { of, failed, replies: new Set(replies.map((item) => contentKey(item.key))).size };
  }
  const lookedUp = [...looked.values()].flatMap((lookup) => lookup.items);
  for (const [missing, { post, items: theirs }] of looked) {
    const [author] = post.split("/") as [string];
    // What was missing at the top of a thread shows only while something of the user's is under it.
    const isWanted = post === missing ? isInThread(profile.publicKey, post, [...items, ...lookedUp]) : here.has(post);
    if (!isWanted) continue;
    for (const item of theirs) {
      if (!isGhost(item.key.author)) continue;
      const key = formatRef(item.key);
      found.set(key, item);
      // The post's author if they follow this ghost, else any connection who does.
      const follower = [author, ...profiles.keys()].find((k) => lineOf(profiles.get(k), item.key.author) !== undefined);
      if (follower !== undefined) under.set(key, follower);
    }
  }
  const followed = ({ key }: Item) => {
    const follower = under.get(formatRef(key));
    if (follower === undefined) return undefined;
    const line = lineOf(profiles.get(follower), key.author);
    return line === undefined ? undefined : followerView(follower, line, names);
  };
  return { items: [...items, ...found.values()], followed, checks };
}

function checkedTag(tag: string): string {
  if (!isTag(tag)) throw new Refused("a tag is 1 to 64 lowercase letters, digits and hyphens, without its #");
  return tag;
}

/** The feed, or with `tag` only what has it, and how many messages do. */
export const feedShow = defineVerb<{ tag?: string }, Feed>({
  thing: "feed",
  action: "show",
  changes: false,
  input(given) {
    onlyFields(given, "tag");
    const tag = stringField(given, "tag");
    return tag === undefined ? {} : { tag: checkedTag(tag) };
  },
  async run(paths, { tag }) {
    const tagged = async (tag: string) => {
      const { feed, groups } = await feedAndGroups(paths);
      // The feed has no message, so this is all that it says of them.
      const messages = messagesWithTag(groups, tag).length;
      return { ...withTag(feed, tag), ...(messages === 0 ? {} : { messages }) };
    };
    const feed = tag === undefined ? await feedOf(paths) : await tagged(tag);
    const { profile } = await readyUser(paths);
    const moved = await movedNames(paths.connectionsDir, profile.connections);
    return { ...feed, ...(moved.length === 0 ? {} : { moved }) };
  },
});

/** What matches `words` in all that the user can read. `by` is a name or a public key. No network. */
export const feedSearch = defineVerb<{ words: string } & SearchOptions, SearchResults>({
  thing: "feed",
  action: "search",
  changes: false,
  input(given) {
    onlyFields(given, "words", "kind", "by", "tag", "public", "limit");
    const words = stringField(given, "words") ?? "";
    if (parseQuery(words).length === 0) throw new Refused("say what to search for, with a letter or a digit in it");
    const asked = stringField(given, "kind");
    const kind = SEARCH_KINDS.find((k) => k === asked);
    if (asked !== undefined && kind === undefined) throw new Refused(`the kind is one of ${SEARCH_KINDS.join(", ")}`);
    const by = stringField(given, "by")?.trim();
    if (by === "") throw new Refused("say who wrote it, by a name or a public key");
    const tag = stringField(given, "tag");
    return {
      words,
      ...(kind === undefined ? {} : { kind }),
      ...(by === undefined ? {} : { by }),
      ...(tag === undefined ? {} : { tag: checkedTag(tag) }),
      public: publicField(given),
      limit: limitField(given),
    };
  },
  async run(paths, { words, by, ...options }) {
    const { library, built } = await threadsOf(paths);
    const { profile } = library;
    const author = by === undefined ? {} : { by: keyCalled(profile, by) };
    const groups = groupsIn(paths, library, await circleWith(paths, library));
    const { handle } = profile;
    const { threads, photos, offers, events } = built;
    const searched = { threads, photos, offers, events, groups, ...(handle === undefined ? {} : { handle }) };
    return search(searched, words, { ...options, ...author });
  },
});

/** The `public` of a search. In a query string it is text. */
function publicField(given: unknown): boolean {
  const value = field(given, "public") ?? false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new Refused('"public" must be true or false');
}

/** The `limit` of a search. In a query string and on the command line it is text. */
function limitField(given: unknown): number {
  const value = field(given, "limit") ?? MAX_RESULTS;
  const limit = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
    throw new Refused(`the limit is a whole number from 1 to ${MAX_RESULTS}`);
  }
  return limit;
}

/** The public key of whom the user calls `name`: a connection, the user, or anyone by their public key. */
function keyCalled({ publicKey, handle, connections }: Profile, name: string): string {
  if (PUBLIC_KEY.test(name)) return name;
  const found = connectionsCalled(connections, name).map((c) => c.publicKey);
  if (handle?.toLowerCase() === name.toLowerCase()) found.push(publicKey);
  if (found.length > 1) throw new Refused(`${found.length} people are called ${name}. Give a public key.`);
  if (found.length === 0) throw new Refused(`you have no connection called ${name}`);
  return found[0]!;
}
