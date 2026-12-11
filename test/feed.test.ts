import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFeed, feedNames } from "../src/feed.ts";
import { type Item, readItem, writeItem } from "../src/item.ts";
import { type Identity, newIdentity } from "../src/keys.ts";
import type { Profile } from "../src/profile.ts";

const text = (s: string) => new TextEncoder().encode(s);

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
    feed.posts.map((p) => p.text),
    ["new", "mid", "old"],
  );
});

test("of two versions only the higher shows, marked edited, with the first version's time", async () => {
  const me = await newIdentity();
  const v1 = await item(me, { created: "2026-01-01T00:00:00Z", title: "Hi", body: text("first") });
  const v2 = await item(me, { id: v1.key.id, version: 2, created: "2026-02-01T00:00:00Z", body: text("fixed") });
  const feed = buildFeed([v2, v1], me.publicKey, new Map());
  assert.equal(feed.posts.length, 1);
  const [post] = feed.posts;
  assert.equal(post!.key, `${me.publicKey}/${v1.key.id}/2`);
  assert.equal(post!.text, "fixed");
  assert.equal(post!.edited, true);
  assert.equal(post!.created, "2026-01-01T00:00:00Z");
  assert.equal(post!.title, undefined, "the title is the shown version's");
  assert.equal(post!.mine, true);
});

test("an item with a ref is not a post", async () => {
  const me = await newIdentity();
  const post = await item(me, { body: text("post") });
  const reply = await item(me, { refs: [{ author: me.publicKey, id: post.key.id }], body: text("reply") });
  assert.deepEqual(
    buildFeed([post, reply], me.publicKey, new Map()).posts.map((p) => p.text),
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
  const name = (who: Identity) => feed.posts.find((p) => p.author === who.publicKey)!;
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
  const byType = new Map(feed.posts.map((p) => [p.key, p]));
  assert.equal(byType.get(`${me.publicKey}/${binary.key.id}/1`)!.text, undefined);
  assert.equal(byType.get(`${me.publicKey}/${image.key.id}/1`)!.text, undefined);
  assert.equal(byType.get(`${me.publicKey}/${plain.key.id}/1`)!.text, "plain");
});
