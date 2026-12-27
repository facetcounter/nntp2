/** Ghosts: the people your connections answer or follow, and you do not. See "Ghosts" in the connections skill. */
import path from "node:path";
import { CopyError, makeCopy, readCopy } from "../copies.ts";
import { buildThreads, contentKey, repliesUnder } from "../feed.ts";
import { copyGhosts, forgetLookups, keepCheck, keepLookup, listGhosts, locationsOf, lookFor } from "../ghosts.ts";
import { isReaction } from "../item.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { connectionsCalled, dirName } from "../profile.ts";
import { followedSince } from "../since.ts";
import type { Ref } from "../ref.ts";
import type { Feed, GhostPosts, Ghosts, ThreadView } from "../views.ts";
import { feedOf, type Library, readLibrary, threadsOf } from "./feed.ts";
import { isEventIn } from "./event.ts";
import { onlyFields, refField, trimmedField } from "./input.ts";
import { defineVerb, NotFound, type Paths, Refused, refusing } from "./verb.ts";

function ghostsDirOf({ ghostsDir }: Paths): string {
  if (ghostsDir === undefined) throw new Error("the verbs of ghost need the directory of ghost copies");
  return ghostsDir;
}

/** What is known about each ghost of one connection, from what is on disk. */
export const ghostList = defineVerb<{ connection: string }, Ghosts>({
  thing: "ghost",
  action: "list",
  changes: false,
  input(given) {
    onlyFields(given, "connection");
    const connection = trimmedField(given, "connection");
    if (connection === undefined) throw new Refused("give the name or the public key of a connection");
    return { connection };
  },
  async run(paths, { connection }) {
    const library = await readLibrary(paths);
    const found = connectionsCalled(library.profile.connections, connection);
    if (found.length === 0) throw new NotFound(`you have no connection called ${connection}`);
    if (found.length > 1) {
      throw new Refused(`${found.length} connections are called ${connection}. Give a public key.`);
    }
    // Each follower's profile is in the history of their copy: the ghost needs no copy for this.
    const copies = new Map(library.profile.connections.map((c) => [c.publicKey, dirName(c)]));
    const known = new Map<string, Promise<ReadonlyMap<string, string>>>();
    const sinceOf = (follower: string) => {
      const copy = copies.get(follower);
      if (copy === undefined) return Promise.resolve(new Map<string, string>());
      const since = known.get(follower) ?? followedSince(path.join(paths.connectionsDir, copy), follower);
      known.set(follower, since);
      return since;
    };
    return listGhosts(ghostsDirOf(paths), found[0]!.publicKey, library.profile.publicKey, library, sinceOf);
  },
});

/** Reads a ghost's repository, and gives their public posts. Uses the network. */
export const ghostPreview = defineVerb<{ key: string }, GhostPosts>({
  thing: "ghost",
  action: "preview",
  changes: true,
  publishes: "nothing",
  input(given) {
    onlyFields(given, "key");
    const key = trimmedField(given, "key") ?? "";
    if (!PUBLIC_KEY.test(key)) throw new Refused('"key" must be a public key: 64 lowercase hex digits');
    return { key };
  },
  async run(paths, { key }) {
    const dir = ghostsDirOf(paths);
    const { profile, profiles, names, options } = await readLibrary(paths);
    if (key === profile.publicKey) throw new Refused("that is your own public key");
    if (options.connections.has(key)) throw new Refused("that is a connection of yours, whose posts are in your feed");
    await refusing(makeCopy(dir, key, locationsOf(key, profiles), paths.branch), CopyError);
    const copy = await readCopy(dir, key);
    if (copy?.location === undefined) throw new Refused("their copy could not be read. Try again.");
    const posts = copy.items.filter((item) => item.refs.length === 0 && !isReaction(item));
    const { threads } = buildThreads(posts, profile.publicKey, names, options);
    return { publicKey: key, location: copy.location, posts: threads.flatMap((t) => t.item ?? []) };
  },
});

/** The author of a post that can be checked: a public one by a connection. An event of an offer is one, and no reply. */
async function authorOfPost({ profile, items, options }: Library, ref: Ref): Promise<string> {
  const versionsOf = (named: Ref) =>
    items.filter((item) => contentKey(item.key) === contentKey(named)).sort((a, b) => a.key.version - b.key.version);
  const post = versionsOf(ref).at(-1);
  if (post === undefined) throw new NotFound("that post is not here");
  if (ref.author === profile.publicKey || !options.connections.has(ref.author)) {
    throw new Refused("only a connection's post can be checked: the ghosts are the people its author follows");
  }
  const isReply = post.refs.length > 0 && !(await isEventIn(post, (named) => Promise.resolve(versionsOf(named))));
  if (isReply) throw new Refused("that is a reply. Give the post that starts the thread.");
  if (post.to !== undefined) throw new Refused("that post is private, and so is every reply to it");
  return ref.author;
}

/**
 * Looks in the repository of each ghost that a post's author follows for
 * replies to the post. Uses the network. What it finds is in every feed that
 * this process builds from then on.
 */
export const ghostCheck = defineVerb<{ ref: Ref }, Feed>({
  thing: "ghost",
  action: "check",
  changes: true,
  publishes: "nothing",
  input(given) {
    onlyFields(given, "ref");
    return { ref: refField(given) };
  },
  async run(paths, { ref }) {
    const ghostsDir = ghostsDirOf(paths);
    const library = await readLibrary(paths);
    const { profile, profiles, options } = library;
    const author = await authorOfPost(library, ref);
    const ghosts = (profiles.get(author)?.connections ?? [])
      .map((c) => c.publicKey)
      .filter((key) => key !== profile.publicKey && !options.connections.has(key))
      .map((publicKey) => ({ publicKey, locations: locationsOf(publicKey, profiles, author) }));
    const post = contentKey(ref);
    const check = await copyGhosts({ ...paths, ghostsDir }, post, ghosts);
    keepCheck(paths.meDir, post, { ...check, items: repliesUnder(post, library.items, check.items) });
    return feedOf(paths);
  },
});

/**
 * Reads a missing reply or post by a ghost, which stands in a thread, from its
 * author's repository, and each missing one above it, up to the post. Uses
 * the network. What it finds is in every feed that this process builds from
 * then on. See "Look for it" under "Ghosts" in the README.
 */
export const ghostFind = defineVerb<{ ref: Ref }, Feed>({
  thing: "ghost",
  action: "find",
  changes: true,
  publishes: "nothing",
  input(given) {
    onlyFields(given, "ref");
    return { ref: refField(given) };
  },
  async run(paths, { ref }) {
    const missing = contentKey(ref);
    const {
      library: { profile, profiles, items, options },
      built: { standIns },
    } = await threadsOf(paths);
    // Only what the feed shows, so that a page cannot have the app read any address it likes.
    const post = standIns.get(missing);
    if (post === undefined) throw new NotFound("there is no stand-in for that in your feed");
    const here = new Set(items.map((item) => contentKey(item.key)));
    const lookup = await lookFor(missing, post, {
      has: (id) => here.has(id),
      isGhost: (key) => key !== profile.publicKey && !options.connections.has(key),
      locations: (key) => locationsOf(key, profiles),
      ...(paths.branch === undefined ? {} : { branch: paths.branch }),
    });
    keepLookup(paths.meDir, missing, lookup);
    return feedOf(paths);
  },
});

/** `<public key>/<contentid>` of what a thread starts with. */
const idOf = ({ item, missing }: ThreadView): string => missing?.ref ?? item!.key.split("/", 2).join("/");

/**
 * Forgets what a check of a post found, and what lookups in its thread found,
 * and gives the feed without it. For the server, which is what remembers.
 */
export async function hideGhosts(paths: Paths, given: unknown): Promise<Feed> {
  const post = contentKey(refField(given));
  const { threads } = (await threadsOf(paths)).built;
  const thread = threads.find((t) => idOf(t) === post);
  const shown = new Set<string>();
  const next = thread === undefined ? [] : [thread];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    shown.add(idOf(t));
    // Not `push(...)`: a stranger decides how many replies there are.
    for (const reply of t.replies) next.push(reply);
  }
  keepCheck(paths.meDir, post, undefined);
  forgetLookups(paths.meDir, post, shown);
  return feedOf(paths);
}
