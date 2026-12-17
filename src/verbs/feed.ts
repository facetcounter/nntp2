/** The feed: what the user and their connections wrote, as threads. */
import path from "node:path";
import {
  buildThreads,
  contentKey,
  countGhosts,
  feedNames,
  type FeedOptions,
  followerView,
  repliesUnder,
} from "../feed.ts";
import { movedNames } from "../connections.ts";
import { checksOf, type PostCheck } from "../ghosts.ts";
import { addedByFetch } from "../git.ts";
import type { Item } from "../item.ts";
import { dirName, type Profile } from "../profile.ts";
import { formatRef } from "../ref.ts";
import { sentOf } from "../own/host.ts";
import { encryptionOf } from "../seal.ts";
import { readProfiles, readTrees } from "../tree.ts";
import type { Feed, GhostCheck } from "../views.ts";
import { nothing } from "./input.ts";
import { defineVerb, type Paths, readyUser } from "./verb.ts";

/** What the user has: their own content and their connections', read and verified. */
export interface Library {
  readonly profile: Profile;
  readonly items: readonly Item[];
  /** Each connection's own profile, by public key. */
  readonly profiles: ReadonlyMap<string, Profile>;
  readonly names: ReadonlyMap<string, string>;
  readonly options: FeedOptions & { readonly connections: ReadonlySet<string> };
}

/** Reads the trees on disk. No network. What was sealed in each private item is kept in memory: see `openContent`. */
export async function readLibrary(paths: Paths): Promise<Library> {
  const { identity, profile } = await readyUser(paths);
  const { publicKey, connections } = profile;
  const encryption = await encryptionOf(identity);
  const items = await readTrees(paths.meDir, publicKey, paths.connectionsDir, connections, encryption);
  const profiles = await readProfiles(paths.connectionsDir, connections);
  const encryptKeys = new Map(
    [...profiles].flatMap(([key, { encryptKey }]) => (encryptKey === undefined ? [] : [[key, encryptKey] as const])),
  );
  return {
    profile,
    items,
    profiles,
    names: feedNames(profile),
    options: { encryptKeys, connections: new Set(connections.map((c) => c.publicKey)) },
  };
}

/** The feed, with the replies that checks for ghosts found since this process started. No network. */
export async function feedOf(paths: Paths): Promise<Feed> {
  const library = await readLibrary(paths);
  const { profile, names, options } = library;
  const { items, followed, checks } = withReplies(library, checksOf(paths.meDir));
  const sent = sentOf(paths.meDir, profile.publicKey);
  const { threads, ghostContent } = buildThreads(items, profile.publicKey, names, {
    ...options,
    followed,
    ...(sent === undefined ? {} : { sent: ({ author, id }) => sent(`${author}/${id}/`) }),
  });
  const authors = new Set(ghostContent.map(({ item }) => item.key.author));
  const added = new Map<string, ReadonlySet<string>>();
  await Promise.all(
    profile.connections
      .filter((c) => authors.has(c.publicKey))
      .map(async (c) => {
        // A copy that git cannot read has nothing that is known to be old.
        const files = await addedByFetch(path.join(paths.connectionsDir, dirName(c))).catch(() => undefined);
        if (files !== undefined) added.set(c.publicKey, files);
      }),
  );
  return {
    threads,
    ghosts: countGhosts(ghostContent, added),
    ...(Object.keys(checks).length === 0 ? {} : { checks }),
  };
}

/** The user's items with what each check found, as far as it still has a post to be under. */
function withReplies({ items, profiles, names, profile, options }: Library, checked: ReadonlyMap<string, PostCheck>) {
  const found = new Map<string, Item>();
  const under = new Map<string, string>();
  const checks: Record<string, GhostCheck> = {};
  const here = new Set(items.map((item) => contentKey(item.key)));
  for (const [post, { items: theirs, of, failed }] of checked) {
    const [author] = post.split("/") as [string];
    if (!here.has(post) || !options.connections.has(author)) continue;
    // Someone who is a connection by now has a copy of their own.
    const ghosts = theirs.filter(({ key }) => key.author !== profile.publicKey && !options.connections.has(key.author));
    const replies = repliesUnder(post, items, ghosts);
    for (const item of replies) {
      const key = formatRef(item.key);
      found.set(key, item);
      under.set(key, author);
    }
    checks[post] = { of, failed, replies: new Set(replies.map((item) => contentKey(item.key))).size };
  }
  const followed = ({ key }: Item) => {
    const follower = under.get(formatRef(key));
    if (follower === undefined) return undefined;
    const line = profiles.get(follower)?.connections.find((c) => c.publicKey === key.author);
    return line === undefined ? undefined : followerView(follower, line, names);
  };
  return { items: [...items, ...found.values()], followed, checks };
}

export const feedShow = defineVerb<void, Feed>({
  thing: "feed",
  action: "show",
  changes: false,
  input: nothing,
  async run(paths) {
    const feed = await feedOf(paths);
    const { profile } = await readyUser(paths);
    const moved = await movedNames(paths.connectionsDir, profile.connections);
    return { ...feed, ...(moved.length === 0 ? {} : { moved }) };
  },
});
