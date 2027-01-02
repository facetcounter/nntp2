import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildFeed,
  type Feed,
  feedNames,
  MAX_DEPTH,
  repliesUnder,
  tagsOf,
  type ThreadView,
  messagesWithTag,
  withTag,
} from "../src/feed.ts";
import { type Item, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Identity, newIdentity } from "../src/keys.ts";
import type { Profile } from "../src/profile.ts";
import { encryptionOf } from "../src/seal.ts";
import type { GroupView, MessageView } from "../src/views.ts";

const text = (s: string) => new TextEncoder().encode(s);

/** The items that start threads, in order. */
const posts = (feed: Feed) => feed.threads.flatMap((t) => (t.item === undefined ? [] : [t.item]));

async function item(identity: Identity, fields: Parameters<typeof writeItem>[1]): Promise<Item> {
  return readItem((await writeItem(identity, fields)).raw);
}

test("posts come out newest first", async () => {
  const me = await newIdentity();
  const old = await item(me, { created: "2026-01-01T00:00:00Z", body: text("old") });
  const mid = await item(me, { created: "2026-06-01T00:00:00Z", body: text("mid") });
  const recent = await item(me, { created: "2026-12-01T00:00:00Z", body: text("new") });
  const feed = buildFeed([mid, old, recent], me.publicKey, new Map());
  assert.deepEqual(
    posts(feed).map((p) => p.text),
    ["new", "mid", "old"],
  );
});

test("a reply at any depth, a reaction or an edit brings a thread to the top", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const older = await item(me, { created: "2026-01-01T00:00:00Z", body: text("older") });
  const newer = await item(me, { created: "2026-02-01T00:00:00Z", body: text("newer") });
  const order = (...more: Item[]) =>
    posts(buildFeed([older, newer, ...more], me.publicKey, new Map())).map((p) => p.text);
  assert.deepEqual(order(), ["newer", "older"]);

  const first = await reply(brian, older, "first", "2026-01-02T00:00:00Z");
  assert.deepEqual(order(first), ["newer", "older"], "a reply older than the other post changes nothing");
  assert.deepEqual(order(first, await reply(me, first, "deeper", "2026-03-01T00:00:00Z")), ["older", "newer"]);

  const like = { type: REACTION_TYPE, body: text("👍"), created: "2026-03-01T00:00:00Z" };
  assert.deepEqual(order(await item(brian, { ...like, refs: [{ author: me.publicKey, id: older.key.id }] })), [
    "older",
    "newer",
  ]);
  assert.deepEqual(
    order(first, await item(brian, { ...like, refs: [{ author: brian.publicKey, id: first.key.id }] })),
    ["older", "newer"],
    "a reaction to a reply counts for the thread",
  );

  const edit = await item(me, {
    id: older.key.id,
    version: 2,
    created: "2026-03-01T00:00:00Z",
    body: text("older, fixed"),
  });
  assert.deepEqual(order(edit), ["older, fixed", "newer"]);
});

test("of two versions only the higher shows, marked edited, with the first version's time", async () => {
  const me = await newIdentity();
  const v1 = await item(me, { created: "2026-01-01T00:00:00Z", title: "Hi", body: text("first") });
  const v2 = await item(me, { id: v1.key.id, version: 2, created: "2026-02-01T00:00:00Z", body: text("fixed") });
  const feed = buildFeed([v2, v1], me.publicKey, new Map());
  assert.equal(posts(feed).length, 1);
  const [post] = posts(feed);
  assert.equal(post!.key, `${me.publicKey}/${v1.key.id}/2`);
  assert.equal(post!.text, "fixed");
  assert.equal(post!.edited, true);
  assert.equal(post!.created, "2026-01-01T00:00:00Z");
  assert.equal(post!.title, undefined, "the title is the shown version's");
  assert.equal(post!.mine, true);
});

test("an item with a ref does not start a thread", async () => {
  const me = await newIdentity();
  const post = await item(me, { body: text("post") });
  const reply = await item(me, { refs: [{ author: me.publicKey, id: post.key.id }], body: text("reply") });
  assert.deepEqual(
    posts(buildFeed([post, reply], me.publicKey, new Map())).map((p) => p.text),
    ["post"],
  );
});

test("names are your handle, an alias, else the handle in your connection line, never a stranger's", async () => {
  const [me, brian, phil, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const own: Profile = {
    publicKey: me.publicKey,
    handle: "facetcounter-test",
    updated: "2026-12-01T00:00:00Z",
    bio: "",
    others: [],
    format: 1,
    connections: [
      { publicKey: brian.publicKey, type: "pull", location: "x", handle: "brianKantor", alias: "Bri", others: [] },
      { publicKey: phil.publicKey, type: "pull", location: "y", handle: "philLapsley", others: [] },
    ],
  };
  const items = await Promise.all([me, brian, phil, stranger].map((who) => item(who, { body: text("hi") })));
  const feed = buildFeed(items, me.publicKey, feedNames(own));
  const name = (who: Identity) => posts(feed).find((p) => p.author === who.publicKey)!;
  assert.equal(name(me).name, "facetcounter-test");
  assert.equal(name(brian).name, "Bri");
  assert.equal(name(phil).name, "philLapsley");
  assert.equal(name(stranger).name, undefined);
  assert.equal(name(brian).mine, false);
});

test("a body that is not UTF-8, or a type that is not text, has no text", async () => {
  const me = await newIdentity();
  const binary = await item(me, { body: new Uint8Array([0xff, 0xfe, 0x00]) });
  const image = await item(me, { type: "image/png", body: text("not really") });
  const plain = await item(me, { type: "text/plain; charset=utf-8", body: text("plain") });
  const feed = buildFeed([binary, image, plain], me.publicKey, new Map());
  const byType = new Map(posts(feed).map((p) => [p.key, p]));
  assert.equal(byType.get(`${me.publicKey}/${binary.key.id}/1`)!.text, undefined);
  assert.equal(byType.get(`${me.publicKey}/${image.key.id}/1`)!.text, undefined);
  assert.equal(byType.get(`${me.publicKey}/${plain.key.id}/1`)!.text, "plain");
});

const reaction = (identity: Identity, to: Item, emoji: string, version?: number) =>
  item(identity, {
    type: REACTION_TYPE,
    refs: [{ author: to.key.author, id: to.key.id, ...(version === undefined ? {} : { version }) }],
    body: text(emoji),
  });

/** A reply to `to`, whose ref names `version`, or with `null` no version. */
const reply = (
  identity: Identity,
  to: Item,
  body: string,
  created = "2026-06-01T00:00:00Z",
  version: number | null = to.key.version,
) =>
  item(identity, {
    created,
    refs: [{ author: to.key.author, id: to.key.id, ...(version === null ? {} : { version }) }],
    body: text(body),
  });

/** Each thread as nested text: the item's text, or "missing", with its replies. */
function shape(threads: readonly ThreadView[]): unknown[] {
  return threads.map((t) => [t.item?.text ?? "missing", ...(t.replies.length === 0 ? [] : [shape(t.replies)])]);
}

test("a reply sits under its post, and a reply to a reply under that, oldest first", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const post = await item(me, { created: "2026-01-01T00:00:00Z", body: text("post") });
  const later = await reply(brian, post, "second", "2026-03-01T00:00:00Z");
  const first = await reply(me, post, "first", "2026-02-01T00:00:00Z");
  const deeper = await reply(me, first, "deeper", "2026-04-01T00:00:00Z");
  const feed = buildFeed([deeper, later, post, first], me.publicKey, new Map());
  assert.deepEqual(shape(feed.threads), [["post", [["first", [["deeper"]]], ["second"]]]]);
  assert.equal(feed.threads[0]!.replies[0]!.toVersion, undefined, "a reply to the version shown is not marked");
});

test("a reply and a reaction to content that is not here show under a placeholder", async () => {
  const [me, brian, gone] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const post = await item(me, { created: "2026-01-01T00:00:00Z", body: text("post") });
  const missing = await item(gone, { created: "2025-01-01T00:00:00Z", body: text("never fetched") });
  const answer = await reply(brian, missing, "answer", "2026-05-01T00:00:00Z");
  const like = await reaction(me, missing, "👍");
  const names = new Map([[gone.publicKey, "gone"]]);

  const without = buildFeed([post], me.publicKey, names);
  const feed = buildFeed([post, answer, like], me.publicKey, names);
  assert.deepEqual(shape(feed.threads), [["missing", [["answer"]]], ["post"]], "ordered by its latest response");
  const placeholder = feed.threads[0]!;
  assert.deepEqual(placeholder.missing, {
    ref: `${gone.publicKey}/${missing.key.id}`,
    author: gone.publicKey,
    name: "gone",
  });
  assert.deepEqual(
    placeholder.reactions.map((r) => [r.emoji, r.count, r.mine]),
    [["👍", 1, true]],
  );
  assert.deepEqual(feed.threads[1], without.threads[0], "the rest of the feed is unchanged");
});

test("a thread under a ghost leaves the feed, and is counted for the connections in it", async () => {
  const [me, brian, phil, ghost] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const missing = await item(ghost, { created: "2026-01-01T00:00:00Z", body: text("a ghost's") });
  const answer = await reply(brian, missing, "to the ghost", "2026-01-02T00:00:00Z");
  const below = await reply(phil, answer, "to Brian", "2026-01-03T00:00:00Z");
  const like = await reaction(phil, missing, "👍");
  const connections = new Set([brian.publicKey, phil.publicKey]);
  // Neither has a name, and they are connections all the same.
  const build = (...more: Item[]) =>
    buildFeed([answer, below, like, ...more], me.publicKey, new Map(), { connections });
  const feed = build();
  assert.deepEqual(feed.threads, []);
  // Phil's answer and reaction are two, to one ghost: one person.
  assert.deepEqual(feed.ghosts, { [brian.publicKey]: { latest: 1 }, [phil.publicKey]: { latest: 1 } });

  for (const mine of [await reply(me, below, "mine", "2026-01-04T00:00:00Z"), await reaction(me, answer, "🎉")]) {
    assert.equal(build(mine).threads[0]?.missing?.author, ghost.publicKey, "something of yours keeps it");
  }
  // With the top here, it is a thread like any other.
  const whole = build(missing);
  assert.deepEqual(shape(whole.threads), [["a ghost's", [["to the ghost", [["to Brian"]]]]]]);
  assert.deepEqual([whole.ghosts, whole.threads[0]!.item!.ghost], [{}, true]);

  for (const author of [me, brian]) {
    const gone = await item(author, { created: "2026-01-01T00:00:00Z", body: text("gone") });
    const left = buildFeed([await reply(phil, gone, "left", "2026-01-05T00:00:00Z")], me.publicKey, new Map(), {
      connections,
    });
    assert.deepEqual([shape(left.threads), left.ghosts], [[["missing", [["left"]]]], {}]);
  }
});

test("the top of a thread with something of yours is a stand-in when something public answers it", async () => {
  const [me, brian, ghost] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const missing = await item(ghost, { created: "2026-01-01T00:00:00Z", body: text("a ghost's") });
  const mine = await reply(me, missing, "mine", "2026-01-02T00:00:00Z");
  const like = await reaction(me, missing, "👍");
  const secret = { ...mine, to: [me.publicKey, brian.publicKey] };
  const topOf = (...items: Item[]) =>
    buildFeed(items, me.publicKey, new Map(), { connections: new Set([brian.publicKey]) }).threads[0]!.missing!;
  for (const items of [[mine], [like], [secret, like]]) {
    assert.deepEqual(topOf(...items).ghost, { located: false, earlier: false, top: true });
  }
  assert.equal(topOf(secret).ghost, undefined, "what it answers may be private too");
  const gone = await item(brian, { created: "2026-01-01T00:00:00Z", body: text("gone") });
  assert.equal(topOf(await reply(me, gone, "to Brian", "2026-01-02T00:00:00Z")).ghost, undefined, "not a ghost's");
});

test("replies under a post are found at any depth, through anyone's, and a loop ends", async () => {
  const [phil, ghost] = await Promise.all([newIdentity(), newIdentity()]);
  const post = await item(phil, { created: "2026-01-01T00:00:00Z", body: text("post") });
  const first = await reply(ghost, post, "first", "2026-01-02T00:00:00Z");
  const between = await reply(phil, first, "between", "2026-01-03T00:00:00Z");
  const last = await reply(ghost, between, "last", "2026-01-04T00:00:00Z");
  const [a, b] = ["a".repeat(32), "b".repeat(32)];
  const loop = async (id: string, to: string) =>
    item(ghost, { id, refs: [{ author: ghost.publicKey, id: to }], body: text("loop") });
  const loops = [await loop(a, b), await loop(b, a)];
  const theirs = [first, last, await item(ghost, { body: text("their own post") }), await reaction(ghost, post, "👍")];
  const found = repliesUnder(`${phil.publicKey}/${post.key.id}`, [post, between], [...theirs, ...loops]);
  assert.deepEqual(found, [first, last]);
});

test("a reply to an earlier version sits under the latest, and says which version it was to", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const v1 = await item(me, { created: "2026-01-01T00:00:00Z", body: text("first") });
  const v2 = await item(me, { id: v1.key.id, version: 2, created: "2026-02-01T00:00:00Z", body: text("fixed") });
  const old = await reply(brian, v1, "to v1", "2026-01-15T00:00:00Z", 1);
  const current = await reply(brian, v1, "to v2", "2026-02-15T00:00:00Z", 2);
  const latest = await reply(brian, v1, "to the latest", "2026-03-15T00:00:00Z", null);
  const feed = buildFeed([v1, v2, old, current, latest], me.publicKey, new Map());
  assert.deepEqual(shape(feed.threads), [["fixed", [["to v1"], ["to v2"], ["to the latest"]]]]);
  assert.deepEqual(
    feed.threads[0]!.replies.map((r) => r.toVersion),
    [1, undefined, undefined],
  );
});

test("items that refer to each other, or to themselves, show once and do not loop", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  // Two items in a loop: each one's ref names the other. Their ids are
  // picked first, so each can refer to the other.
  const idA = "a".repeat(32);
  const idB = "b".repeat(32);
  const a = await item(me, {
    id: idA,
    created: "2026-01-01T00:00:00Z",
    refs: [{ author: brian.publicKey, id: idB }],
    body: text("a"),
  });
  const b = await item(brian, {
    id: idB,
    created: "2026-02-01T00:00:00Z",
    refs: [{ author: me.publicKey, id: idA }],
    body: text("b"),
  });
  const self = await item(me, {
    id: "c".repeat(32),
    created: "2026-03-01T00:00:00Z",
    refs: [{ author: me.publicKey, id: "c".repeat(32) }],
    body: text("self"),
  });
  const feed = buildFeed([a, b, self], me.publicKey, new Map());
  assert.deepEqual(shape(feed.threads), [["self"], ["a", [["b"]]]]);
});

test("a chain of replies of any length shows whole, and no deeper than the limit", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const id = (n: number) => n.toString(16).padStart(32, "0");
  const start = await item(brian, { id: id(0), created: "2026-01-01T00:00:00Z", body: text("0") });
  // Signing 20,000 takes long, and the feed is made of items already read.
  const chain = Array.from({ length: 20_000 }, (_, n): Item => ({
    ...start,
    key: { ...start.key, id: id(n) },
    refs: n === 0 ? [] : [{ author: brian.publicKey, id: id(n - 1), version: 1 }],
    body: text(String(n)),
  }));
  const other = await item(me, { created: "2026-02-01T00:00:00Z", body: text("other") });
  const { threads } = buildFeed([...chain, other], me.publicKey, new Map());
  assert.equal(threads.length, 2);
  assert.equal(threads[0]!.item?.text, "other");

  let depth = 0;
  let level = threads[1]!;
  for (; level.replies.length === 1; level = level.replies[0]!) assert.equal(level.item?.text, String(depth++));
  assert.equal(depth, MAX_DEPTH - 1);
  assert.deepEqual(
    level.replies.map((r) => r.item?.text),
    chain.slice(MAX_DEPTH).map((_, n) => String(MAX_DEPTH + n)),
    "each comes after the one it answers",
  );
  assert.ok(level.replies.every((r) => r.replies.length === 0));
  assert.doesNotThrow(() => JSON.stringify(threads));
});

test("reactions count each person once per emoji, mark yours, and name only those you have names for", async () => {
  const [me, brian, phil, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const post = await item(me, { body: text("post") });
  const reactions = await Promise.all([
    reaction(me, post, "👍"),
    reaction(brian, post, "👍"),
    reaction(stranger, post, "👍"),
    reaction(phil, post, "🎉"),
    reaction(phil, post, "🎉", 1),
  ]);
  const names = new Map([
    [me.publicKey, "me"],
    [brian.publicKey, "brianKantor"],
    [phil.publicKey, "philLapsley"],
  ]);
  const [thread] = buildFeed([post, ...reactions], me.publicKey, names).threads;
  assert.deepEqual(thread!.reactions, [
    {
      emoji: "👍",
      count: 3,
      mine: true,
      names: ["brianKantor", "me"],
      people: [me.publicKey, brian.publicKey, stranger.publicKey].sort(),
    },
    { emoji: "🎉", count: 1, mine: false, names: ["philLapsley"], people: [phil.publicKey] },
  ]);
});

test("a reaction never shows as a reply or a thread", async () => {
  const me = await newIdentity();
  const post = await item(me, { body: text("post") });
  const like = await reaction(me, post, "❤️");
  const feed = buildFeed([post, like], me.publicKey, new Map());
  assert.deepEqual(shape(feed.threads), [["post"]]);
  assert.equal(feed.threads[0]!.reactions.length, 1);
});

test("the feed of a tag has each thread whole in which the post or any reply has it", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const tagged = await item(me, { body: text("a"), tags: ["bread"] });
  const untagged = await item(me, { body: text("b") });
  const neither = await item(me, { body: text("c"), tags: ["rye"] });
  const under = await reply(brian, untagged, "d", "2026-03-01T00:00:00Z");
  const deep = await item(me, { body: text("e"), refs: [under.key], tags: ["bread"] });
  // Its post is not here, and a placeholder has no tags.
  const gone = await item(brian, { body: text("f"), refs: [{ author: me.publicKey, id: "9".repeat(32) }] });
  const feed = buildFeed(
    [tagged, untagged, neither, under, deep, gone],
    me.publicKey,
    new Map([[brian.publicKey, "b"]]),
  );

  const shown = withTag(feed, "bread");
  assert.deepEqual(new Set(posts(shown).map((p) => p.text)), new Set(["a", "b"]));
  assert.deepEqual(
    shown.threads,
    feed.threads.filter((t) => shown.threads.includes(t)),
    "in the order of the feed, and nothing is taken out of a thread",
  );
  assert.deepEqual(withTag(feed, "brea").threads, []);
  // The latest version says which tags there are.
  const edit = await item(me, { id: tagged.key.id, version: 2, body: text("a") });
  assert.deepEqual(posts(withTag(buildFeed([tagged, edit], me.publicKey, new Map()), "bread")), []);
});

/** What `tagsOf` gives for a feed, with its threads and people alone, short, after a check that each number is that of the tag's page. */
function tagsIn(feed: Feed, groups: readonly GroupView[] = []): string[] {
  const tags = tagsOf(feed, groups);
  for (const { tag, threads, photos, offers, events, messages } of tags) {
    const page = withTag(feed, tag);
    const lists = [page.threads, page.photos, page.offers, page.events, messagesWithTag(groups, tag)];
    assert.deepEqual(
      [threads, photos, offers, events, messages],
      lists.map((all) => all.length),
      tag,
    );
  }
  return tags.map(({ tag, threads, people }) => `${tag} ${threads} ${people}`);
}

test("a tag counts each thread that has it anywhere once, and each person who used it once", async () => {
  const [me, brian, phil] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const names = new Map([brian, phil].map((who) => [who.publicKey, "a connection"]));
  const under = (who: Identity, to: Item, ...tags: string[]) =>
    item(who, { body: text("a reply"), refs: [to.key], tags });
  const plain = await item(me, { body: text("no tag") });
  const first = await under(brian, plain, "rye");
  const deep = await under(brian, first, "rye");
  assert.deepEqual(tagsIn(buildFeed([plain, first, deep], me.publicKey, names)), ["rye 1 1"], "only replies have it");

  const post = await item(me, { body: text("a post"), tags: ["bread"] });
  const answers = [await under(brian, post, "bread"), await under(phil, post, "bread")];
  assert.deepEqual(tagsIn(buildFeed([post, ...answers], me.publicKey, names)), ["bread 1 3"]);
  assert.deepEqual(tagsIn(buildFeed([plain], me.publicKey, names)), []);
});

test("a tag counts each message that has it in any group, with its author, as the page of the tag shows them", async () => {
  const [me, brian, phil] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const message = (who: Identity, id: string, ...tags: string[]): MessageView => ({
    ...{ key: `${who.publicKey}/${id.repeat(32)}/1`, author: who.publicKey, mine: who === me },
    ...{ created: "2026-01-01T00:00:00Z", edited: false, text: "a message", tags },
  });
  const group = (id: string, ...messages: MessageView[]): GroupView => ({
    ...{ id, people: [], reading: true, messages, warnings: [] },
  });
  const groups = [
    group("1", message(me, "a", "bread", "rye"), message(brian, "b", "bread")),
    group("2", message(phil, "c", "bread"), message(phil, "d")),
  ];
  const post = await item(me, { body: text("a post"), tags: ["bread", "oat"] });
  const feed = buildFeed([post], me.publicKey, new Map());
  assert.deepEqual(tagsIn(feed, groups), ["bread 1 3", "oat 1 1", "rye 0 1"]);
  assert.deepEqual(
    tagsOf(feed, groups).map(({ tag, messages }) => `${tag} ${messages}`),
    ["bread 3", "oat 0", "rye 1"],
  );
});

test("the tags are in order of their people, then of their threads, then of their characters", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const posts = (who: Identity, count: number, ...tags: string[]) =>
    Promise.all(Array.from({ length: count }, () => item(who, { body: text("a post"), tags })));
  const items = [
    ...(await posts(me, 5, "mine")),
    ...(await posts(me, 1, "shared", "b", "a-b", "a", "2")),
    ...(await posts(brian, 1, "shared")),
  ];
  const feed = buildFeed(items, me.publicKey, new Map([[brian.publicKey, "brian"]]));
  assert.deepEqual(tagsIn(feed), ["shared 2 2", "mine 5 1", "2 1 1", "a 1 1", "a-b 1 1", "b 1 1"]);
});

test("a private item that opens counts for its tag, and a placeholder and one that does not open do not", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const names = new Map([[brian.publicKey, "brian"]]);
  const readers = [{ publicKey: me.publicKey, encryptKey: (await encryptionOf(me)).encryptKey }];
  const { raw } = await writeItem(brian, { body: text("At eight."), tags: ["sourdough"], readers });
  const gone = await item(brian, { body: text("f"), refs: [{ author: me.publicKey, id: "9".repeat(32) }] });
  const feedWith = (secret: Item) => buildFeed([secret, gone], me.publicKey, names);
  assert.deepEqual(tagsIn(feedWith(await readItem(raw, undefined, await encryptionOf(me)))), ["sourdough 1 1"]);
  assert.deepEqual(tagsIn(feedWith(await readItem(raw))), []);
});

const PICTURE = `${"ab".repeat(32)}.jpg`;

/** A photo as `writeOwnPhoto` signs one, without its picture on disk. */
const photo = (
  identity: Identity,
  caption: string,
  created: string,
  more: Partial<Parameters<typeof writeItem>[1]> = {},
) =>
  item(identity, {
    created,
    feed: "photos",
    files: [PICTURE],
    body: text(`![two loaves](files/${PICTURE})\n\n${caption}\n`),
    ...more,
  });

test("a photo is in the photos and in no thread, latest first by its first version", async () => {
  const [me, phil] = await Promise.all([newIdentity(), newIdentity()]);
  const names = new Map([[phil.publicKey, "phil"]]);
  const post = await item(me, { created: "2026-01-01T00:00:00Z", body: text("a post") });
  const older = await photo(phil, "older #bread", "2026-02-01T00:00:00Z");
  const newer = await photo(me, "newer", "2026-03-01T00:00:00Z");
  const feed = buildFeed([older, post, newer], me.publicKey, names);
  assert.deepEqual(
    posts(feed).map((p) => p.text),
    ["a post"],
  );
  assert.deepEqual(
    feed.photos.map((p) => [p.caption, p.alt, p.file, p.item.name, p.item.mine]),
    [
      ["newer", "two loaves", PICTURE, undefined, true],
      ["older #bread", "two loaves", PICTURE, "phil", false],
    ],
  );
  assert.deepEqual(feed.photos[1]!.item.tags, []);
  assert.deepEqual(withTag(feed, "bread").photos, []);
});

test("a photo, an offer and an event each count for a tag as what they are, with their authors and who replied", async () => {
  const [me, brian, phil] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const names = new Map([brian, phil].map((who) => [who.publicKey, "a connection"]));
  const tags = ["bread"];
  const picture = await photo(brian, "loaves #bread", "2026-02-01T00:00:00Z", { tags });
  const offer = await item(brian, { feed: "offers", offer: "lend", title: "A tin", body: text("round"), tags });
  const event = await item(me, {
    feed: "events",
    when: "2999-01-09T10:00:00Z",
    title: "Bake sale",
    body: text("at noon"),
  });
  const reply = await item(phil, { body: text("with #bread"), refs: [event.key], tags });
  const posts = await Promise.all([1, 2].map(() => item(me, { body: text("a post"), tags: ["rye"] })));
  const more = await item(brian, { body: text("a post"), tags: ["rye"] });
  const last = await item(phil, { body: text("a post"), tags: ["rye", "oat"] });
  const feed = buildFeed([picture, offer, event, reply, ...posts, more, last], me.publicKey, names);
  tagsIn(feed);
  assert.deepEqual(tagsOf(feed, []), [
    { tag: "rye", threads: 4, photos: 0, offers: 0, events: 0, messages: 0, people: 3 },
    { tag: "bread", threads: 0, photos: 1, offers: 1, events: 1, messages: 0, people: 2 },
    { tag: "oat", threads: 1, photos: 0, offers: 0, events: 0, messages: 0, people: 1 },
  ]);
  // With as many people, all kinds together say which is first.
  const alone = buildFeed(
    [picture, offer, await item(brian, { body: text("a post"), tags: ["a"] })],
    me.publicKey,
    names,
  );
  assert.deepEqual(
    tagsOf(alone, []).map(({ tag }) => tag),
    ["bread", "a"],
  );
});

test("an item for the photos that breaks a rule, or for another feed, is an ordinary post", async () => {
  const me = await newIdentity();
  const other = await item(me, { feed: "other", body: text("for a feed nobody has yet") });
  // Signed by another tool: `writeItem` refuses a photo with a second picture.
  const two = {
    ...(await photo(me, "two pictures", "2026-01-01T00:00:00Z")),
    files: [PICTURE, `${"cd".repeat(32)}.jpg`],
  };
  const feed = buildFeed([other, two], me.publicKey, new Map());
  assert.equal(feed.threads.length, 2);
  assert.deepEqual(feed.photos, []);
});

test("a heart counts once for each person, and no reply or other reaction to a photo is in any list", async () => {
  const [me, brian, phil] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const names = new Map([
    [brian.publicKey, "brian"],
    [phil.publicKey, "phil"],
  ]);
  const older = await photo(phil, "older", "2026-02-01T00:00:00Z");
  const newer = await photo(phil, "newer", "2026-03-01T00:00:00Z");
  const answer = await reply(brian, older, "Lovely", "2026-04-01T00:00:00Z");
  const deeper = await reply(me, answer, "Agreed", "2026-04-02T00:00:00Z");
  const feed = buildFeed(
    [
      older,
      newer,
      answer,
      deeper,
      await reaction(brian, older, "❤️"),
      await reaction(brian, older, "❤️"),
      await reaction(me, older, "❤️"),
      await reaction(me, older, "👍"),
      await reaction(phil, answer, "👍"),
    ],
    me.publicKey,
    names,
  );
  assert.deepEqual(feed.threads, []);
  assert.deepEqual(
    feed.photos.map((p) => p.caption),
    ["newer", "older"],
    "a heart on an older photo leaves it under a newer one",
  );
  const { hearts } = feed.photos[1]!;
  assert.deepEqual([hearts.emoji, hearts.count, hearts.mine, hearts.names], ["❤️", 2, true, ["brian"]]);
  assert.deepEqual([feed.photos[0]!.hearts.count, feed.photos[0]!.hearts.mine], [0, false]);
});

test("a photo that was edited by another tool keeps its place, and a ghost's photo is not shown", async () => {
  const [me, ghost] = await Promise.all([newIdentity(), newIdentity()]);
  const first = await photo(me, "first words", "2026-01-01T00:00:00Z");
  const second = await photo(me, "second words", "2026-05-01T00:00:00Z", { id: first.key.id, version: 2 });
  const between = await photo(me, "between", "2026-03-01T00:00:00Z");
  const stray = await photo(ghost, "from nobody you read", "2026-06-01T00:00:00Z");
  const feed = buildFeed([first, second, between, stray], me.publicKey, new Map(), { connections: new Set() });
  assert.deepEqual(
    feed.photos.map((p) => [p.caption, p.item.edited]),
    [
      ["between", false],
      ["second words", true],
    ],
  );
  assert.deepEqual(feed.threads, []);
});

test("a link to an item in a photo's caption is worked out for nothing", async () => {
  const [me, phil] = await Promise.all([newIdentity(), newIdentity()]);
  const address = `nntp2:${phil.publicKey}/${"1".repeat(32)}`;
  const linking = `See [the loaf](${address})`;
  const post = await item(me, { created: "2026-01-01T00:00:00Z", body: text(linking) });
  const captioned = await photo(me, linking, "2026-02-01T00:00:00Z");
  const feed = buildFeed([post, captioned], me.publicKey, new Map(), {
    linkOf: (ref) => ({ ref: `${ref.author}/${ref.id}`, author: ref.author }),
  });
  assert.equal(posts(feed)[0]!.links?.length, 1);
  assert.equal(feed.photos[0]!.caption, linking);
  assert.equal(feed.photos[0]!.item.links, undefined);
});
