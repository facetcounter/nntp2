/** When the newest thing by each connection on each page was made, by which the app marks its tabs. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACKNOWLEDGEMENT_TYPE, acknowledgementBody } from "../src/acknowledgement.ts";
import { ANSWER_TYPE } from "../src/answer.ts";
import { VOTE_TYPE } from "../src/ballot.ts";
import { buildFeed, contentKey, type FeedOptions } from "../src/feed.ts";
import { type Item, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Identity, newIdentity } from "../src/keys.ts";
import { markedTexts, textHash, TRUSTMARK_TYPE } from "../src/trustmark.ts";
import type { FeedPage, MotionView } from "../src/views.ts";

const [me, brian, phil, stranger] = (await Promise.all([1, 2, 3, 4].map(() => newIdentity()))) as [
  Identity,
  Identity,
  Identity,
  Identity,
];
const names = new Map([
  [me.publicKey, "facetcounter-test"],
  [brian.publicKey, "brianKantor"],
  [phil.publicKey, "philLapsley"],
]);
const text = (s: string) => new TextEncoder().encode(s);
const OLD = "2026-12-01T00:00:00Z";
const NEW = "2026-12-09T00:00:00Z";

const signed = async (who: Identity, fields: Partial<NewItem>) => {
  const { raw } = await writeItem(who, { created: NEW, body: text("words"), ...fields });
  return { raw, item: await readItem(raw) };
};
const item = async (who: Identity, fields: Partial<NewItem> = {}): Promise<Item> => (await signed(who, fields)).item;

/** What is on each page that has anything by a connection. */
async function newest(items: readonly Item[], options: FeedOptions = {}) {
  const feed = buildFeed(items, me.publicKey, names, { texts: await markedTexts(items), ...options });
  return Object.fromEntries(Object.entries(feed.newest).filter(([, by]) => Object.keys(by).length > 0));
}

const PICTURE = `${"ab".repeat(32)}.jpg`;
const mine = { created: OLD };
const post = await signed(me, mine);
const photo = await item(me, { ...mine, feed: "photos", files: [PICTURE], body: text(`![](files/${PICTURE})\n`) });
const offer = await item(me, { ...mine, feed: "offers", offer: "teach", title: "Shaping a loaf" });
const event = await item(me, { ...mine, feed: "events", when: "2999-01-09T10:00:00Z", title: "Bake sale" });
const motion = await item(me, { ...mine, title: "Tea or coffee?" });
const motions = new Map([[contentKey(motion.key), {} as MotionView]]);
const own = [post.item, photo, offer, event, motion];

test("what the user wrote is on no page", async () => {
  assert.deepEqual(await newest(own, { motions }), {});
});

const HEART = "❤️";
const cases: readonly (readonly [what: string, page: FeedPage, made: () => Promise<Item>])[] = [
  ["a post", "posts", () => item(brian)],
  ["a reply", "posts", () => item(brian, { refs: [post.item.key] })],
  ["a reaction", "posts", () => item(brian, { type: REACTION_TYPE, refs: [post.item.key], body: text("👍") })],
  [
    "an acknowledgement",
    "posts",
    async () =>
      item(brian, {
        type: ACKNOWLEDGEMENT_TYPE,
        refs: [post.item.key],
        body: await acknowledgementBody(post.raw, false),
      }),
  ],
  [
    "a trust mark",
    "posts",
    async () => item(brian, { type: TRUSTMARK_TYPE, refs: [post.item.key], body: text(await textHash(post.item)) }),
  ],
  [
    "a vote",
    "votes",
    () =>
      item(brian, {
        type: VOTE_TYPE,
        refs: [motion.key],
        vote: { choice: 1, proof: post.item.hash.repeat(2), seen: [] },
        body: text(""),
      }),
  ],
  ["a reply under a vote", "votes", () => item(brian, { refs: [motion.key] })],
  ["a photo", "photos", () => item(brian, { feed: "photos", files: [PICTURE], body: text(`![](files/${PICTURE})\n`) })],
  ["a heart", "photos", () => item(brian, { type: REACTION_TYPE, refs: [photo.key], body: text(HEART) })],
  ["an offer", "offers", () => item(brian, { feed: "offers", offer: "lend", title: "A tin" })],
  ["a reply under an offer", "offers", () => item(brian, { refs: [offer.key] })],
  [
    "interest in an offer",
    "offers",
    () => item(brian, { type: ANSWER_TYPE, refs: [unversioned(offer)], body: text("interested") }),
  ],
  ["an event", "events", () => item(brian, { feed: "events", when: "2999-02-09T10:00:00Z", title: "Fair" })],
  [
    "an answer to an event",
    "events",
    () => item(brian, { type: ANSWER_TYPE, refs: [unversioned(event)], body: text("yes") }),
  ],
];
const unversioned = ({ key: { author, id } }: Item) => ({ author, id });

for (const [what, page, made] of cases) {
  test(`${what} by a connection is on ${page}, and on no other page`, async () => {
    assert.deepEqual(await newest([...own, await made()], { motions }), { [page]: { [brian.publicKey]: NEW } });
  });
}

test("a changed event has the time of its newest version, whichever comes first", async () => {
  const fields = { feed: "events", when: "2999-02-09T10:00:00Z", title: "Fair" };
  const first = await item(brian, { ...fields, created: OLD });
  const second = await item(brian, { ...fields, id: first.key.id, version: 2 });
  for (const items of [
    [first, second],
    [second, first],
  ]) {
    assert.deepEqual(await newest(items), { events: { [brian.publicKey]: NEW } });
  }
});

test("each connection has a time of their own, the latest as a moment, and a ghost has none", async () => {
  const later = "2026-12-09T01:00:00+02:00";
  const all = [
    await item(brian, { created: OLD }),
    // Later as text, and an hour earlier than `NEW`.
    await item(brian, { created: later }),
    await item(brian),
    await item(phil, { created: OLD }),
    await item(stranger, { refs: [post.item.key] }),
  ];
  assert.deepEqual(await newest([post.item, ...all]), {
    posts: { [brian.publicKey]: NEW, [phil.publicKey]: OLD },
  });
});

test("what is in a thread that is not shown is on no page", async () => {
  const missing = { author: stranger.publicKey, id: "a".repeat(32), version: 1 };
  assert.deepEqual(await newest([await item(brian, { refs: [missing] })]), {});
});
