import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFeed, type Feed, feedNames, type ThreadView } from "../src/feed.ts";
import { type Item, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Identity, newIdentity } from "../src/keys.ts";
import type { Profile } from "../src/profile.ts";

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
  const [me, alice, bob, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const own: Profile = {
    publicKey: me.publicKey,
    handle: "facetcounter",
    updated: "2026-12-01T00:00:00Z",
    bio: "",
    others: [],
    connections: [
      { publicKey: alice.publicKey, type: "pull", location: "x", handle: "alice", alias: "Al", others: [] },
      { publicKey: bob.publicKey, type: "pull", location: "y", handle: "bob", others: [] },
    ],
  };
  const items = await Promise.all([me, alice, bob, stranger].map((who) => item(who, { body: text("hi") })));
  const feed = buildFeed(items, me.publicKey, feedNames(own));
  const name = (who: Identity) => posts(feed).find((p) => p.author === who.publicKey)!;
  assert.equal(name(me).name, "facetcounter");
  assert.equal(name(alice).name, "Al");
  assert.equal(name(bob).name, "bob");
  assert.equal(name(stranger).name, undefined);
  assert.equal(name(alice).mine, false);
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
const reply = (identity: Identity, to: Item, body: string, created = "2026-06-01T00:00:00Z", version: number | null = to.key.version) =>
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
  const [me, alice] = await Promise.all([newIdentity(), newIdentity()]);
  const post = await item(me, { created: "2026-01-01T00:00:00Z", body: text("post") });
  const later = await reply(alice, post, "second", "2026-03-01T00:00:00Z");
  const first = await reply(me, post, "first", "2026-02-01T00:00:00Z");
  const deeper = await reply(me, first, "deeper", "2026-04-01T00:00:00Z");
  const feed = buildFeed([deeper, later, post, first], me.publicKey, new Map());
  assert.deepEqual(shape(feed.threads), [["post", [["first", [["deeper"]]], ["second"]]]]);
  assert.equal(feed.threads[0]!.replies[0]!.toVersion, undefined, "a reply to the version shown is not marked");
});

test("a reply and a reaction to content that is not here show under a placeholder", async () => {
  const [me, alice, gone] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const post = await item(me, { created: "2026-01-01T00:00:00Z", body: text("post") });
  const missing = await item(gone, { created: "2025-01-01T00:00:00Z", body: text("never fetched") });
  const answer = await reply(alice, missing, "answer", "2026-05-01T00:00:00Z");
  const like = await reaction(me, missing, "👍");
  const names = new Map([[gone.publicKey, "gone"]]);

  const without = buildFeed([post], me.publicKey, names);
  const feed = buildFeed([post, answer, like], me.publicKey, names);
  assert.deepEqual(shape(feed.threads), [["missing", [["answer"]]], ["post"]], "ordered by its earliest response");
  const placeholder = feed.threads[0]!;
  assert.deepEqual(placeholder.missing, { ref: `${gone.publicKey}/${missing.key.id}`, author: gone.publicKey, name: "gone" });
  assert.deepEqual(
    placeholder.reactions.map((r) => [r.emoji, r.count, r.mine]),
    [["👍", 1, true]],
  );
  assert.deepEqual(feed.threads[1], without.threads[0], "the rest of the feed is unchanged");
});

test("a reply to an earlier version sits under the latest, and says which version it was to", async () => {
  const [me, alice] = await Promise.all([newIdentity(), newIdentity()]);
  const v1 = await item(me, { created: "2026-01-01T00:00:00Z", body: text("first") });
  const v2 = await item(me, { id: v1.key.id, version: 2, created: "2026-02-01T00:00:00Z", body: text("fixed") });
  const old = await reply(alice, v1, "to v1", "2026-01-15T00:00:00Z", 1);
  const current = await reply(alice, v1, "to v2", "2026-02-15T00:00:00Z", 2);
  const latest = await reply(alice, v1, "to the latest", "2026-03-15T00:00:00Z", null);
  const feed = buildFeed([v1, v2, old, current, latest], me.publicKey, new Map());
  assert.deepEqual(shape(feed.threads), [["fixed", [["to v1"], ["to v2"], ["to the latest"]]]]);
  assert.deepEqual(
    feed.threads[0]!.replies.map((r) => r.toVersion),
    [1, undefined, undefined],
  );
});

test("items that refer to each other, or to themselves, show once and do not loop", async () => {
  const [me, alice] = await Promise.all([newIdentity(), newIdentity()]);
  // Two items in a loop: each one's ref names the other. Their ids are
  // picked first, so each can refer to the other.
  const idA = "a".repeat(32);
  const idB = "b".repeat(32);
  const a = await item(me, {
    id: idA,
    created: "2026-01-01T00:00:00Z",
    refs: [{ author: alice.publicKey, id: idB }],
    body: text("a"),
  });
  const b = await item(alice, {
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

test("reactions count each person once per emoji, mark yours, and name only those you have names for", async () => {
  const [me, alice, bob, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const post = await item(me, { body: text("post") });
  const reactions = await Promise.all([
    reaction(me, post, "👍"),
    reaction(alice, post, "👍"),
    reaction(stranger, post, "👍"),
    reaction(bob, post, "🎉"),
    reaction(bob, post, "🎉", 1),
  ]);
  const names = new Map([
    [me.publicKey, "me"],
    [alice.publicKey, "alice"],
    [bob.publicKey, "bob"],
  ]);
  const [thread] = buildFeed([post, ...reactions], me.publicKey, names).threads;
  assert.deepEqual(thread!.reactions, [
    { emoji: "👍", count: 3, mine: true, names: ["alice", "me"] },
    { emoji: "🎉", count: 1, mine: false, names: ["bob"] },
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
