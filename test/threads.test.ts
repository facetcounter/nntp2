/** Ghosts in threads: the `thread` of a reply, the stand-in for a missing reply by a ghost, and looking for it. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { handleApi } from "../app/api.ts";
import { root } from "../src/config.ts";
import { ANSWER_TYPE } from "../src/answer.ts";
import { type Item, REACTION_TYPE, readItem } from "../src/item.ts";
import type { Identity } from "../src/keys.ts";
import { openPeek } from "../src/git.ts";
import { lookupsOf, MOST_LOOKED_UP, NO_ADDRESS, NOT_IN_THREADS, NOT_THERE } from "../src/ghosts.ts";
import { parseRef } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedOf, feedSearch } from "../src/verbs/feed.ts";
import { ghostCheck, ghostFind, hideGhosts } from "../src/verbs/ghost.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { postCreate } from "../src/verbs/post.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { NotFound, type Paths, Refused } from "../src/verbs/verb.ts";
import type { Feed, ThreadView } from "../src/views.ts";
import { allowPaths, follow, line, publish, push, refOf, run, three, write } from "./ghosthelpers.ts";
import { git, publishedUser, running, tempDir } from "./helpers.ts";

/** The file `key` names in the user's own tree, and the item in it as the user opens it. */
async function own(paths: Paths, identity: Identity, key: string): Promise<{ text: string; item: Item }> {
  const { author, id, version } = parseRef(key)!;
  const bytes = new Uint8Array(fs.readFileSync(path.join(paths.meDir, `${key}.txt`)));
  const item = await readItem(bytes, { author, id, version: version! }, await encryptionOf(identity));
  return { text: new TextDecoder().decode(bytes), item };
}

/** `<public key>/<contentid>` of what a verb's `key` names. */
const contentOf = (key: string) => key.split("/").slice(0, 2).join("/");
const threadOf = (item: Item) => (item.thread === undefined ? undefined : `${item.thread.author}/${item.thread.id}`);

test("a reply names its thread: the post it answers, or the thread of the reply it answers", async () => {
  const { me, phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Which newsreader do you use?");
  const before = await publish(phil, "An answer from before threads", post);
  await publish(brian, "Not one of Phil's", post);
  await pull();
  const read = (key: string) => own(paths, me.identity, key);

  const first = await run(replyCreate, paths, { ref: refOf(post), text: "trn." });
  assert.equal(threadOf((await read(first.key)).item), refOf(post), "a reply to a post names it");
  const second = await run(replyCreate, paths, { ref: contentOf(first.key), text: "And rn." });
  assert.equal(threadOf((await read(second.key)).item), refOf(post), "a reply to a reply copies it");
  const third = await run(replyCreate, paths, { ref: refOf(before), text: "Nothing to copy." });
  assert.equal((await read(third.key)).item.thread, undefined, "nothing is worked out");

  const edit = await run(itemEdit, paths, { ref: contentOf(second.key), text: "And rn, once." });
  assert.equal(threadOf((await read(edit.key)).item), refOf(post), "an edit keeps it");

  // A ghost's reply that a check found is answered as any other.
  const ghostly = await publish(brian, "slrn.", post, { thread: { author: post.key.author, id: post.key.id } });
  await run(ghostCheck, paths, { ref: refOf(post) });
  const toGhost = await run(replyCreate, paths, { ref: refOf(ghostly), text: "Me too." });
  assert.equal(threadOf((await read(toGhost.key)).item), refOf(post));
});

/** Phil's lesson, and an event of it. */
async function lessonOf(phil: Awaited<ReturnType<typeof three>>["phil"]) {
  const lesson = await write(phil, "", undefined, { title: "Shaping a loaf", feed: "offers", offer: "teach" });
  const more = { title: "A Saturday", feed: "events", when: "2999-01-09T10:00:00Z" };
  const date = await publish(phil, "", undefined, { ...more, refs: [inThread(lesson).thread], ...inThread(lesson) });
  return { lesson, date };
}

test("a reply to an event of an offer names the event, also when the offer is not here", async () => {
  const { me, phil, paths, pull } = await three();
  const { lesson, date } = await lessonOf(phil);
  // It has the headers of an event of an offer, and names one that has none.
  const help = await write(phil, "", undefined, { title: "Carrying", feed: "offers", offer: "help" });
  const more = { title: "A Sunday", feed: "events", when: "2999-01-10T10:00:00Z" };
  const plain = await publish(phil, "", undefined, { ...more, refs: [inThread(help).thread], ...inThread(help) });
  await pull();
  const thread = async (key: string) => threadOf((await own(paths, me.identity, key)).item);
  const answer = async (ref: string) => (await run(replyCreate, paths, { ref, text: "May I bring rye?" })).key;

  const first = await answer(refOf(date));
  assert.equal(await thread(first), refOf(date));
  assert.equal(await thread(await answer(contentOf(first))), refOf(date), "a reply to that copies it");
  const edit = await run(itemEdit, paths, { ref: contentOf(first), text: "May I bring spelt?" });
  assert.equal(await thread(edit.key), refOf(date), "an edit keeps it");
  assert.equal(await thread(await answer(refOf(lesson))), refOf(lesson));
  assert.equal(
    await thread(await answer(refOf(plain))),
    refOf(help),
    "a reply that is no event is in the thread it names",
  );

  fs.rmSync(path.join(phil.work, refOf(lesson)), { recursive: true });
  push(phil);
  await pull();
  assert.equal(await thread(await answer(refOf(date))), refOf(date));
});

test("an answer to a ghost's reply to an event of an offer is under the event, with the offer here or not", async () => {
  const { phil, brian, paths, pull } = await three();
  const { lesson, date } = await lessonOf(phil);
  const reply = await publish(brian, "May I bring rye?", date, inThread(date));
  await publish(phil, "Please do.", reply, inThread(date));
  await pull();
  const under = ({ offers, events, threads }: Feed) => [
    offers.map((o) => shape(o.replies)),
    events.map((e) => shape(e.replies)),
    shape(threads),
  ];
  const standing = [["stand-in", "Please do."]];
  const found = [["ghost: May I bring rye?", "Please do."]];
  const before = await feedOf(paths);
  assert.deepEqual(under(before), [[[]], [standing], []]);
  assert.equal(before.offers[0]!.dates![0]!.replies.length, 1, "the event under the offer is the same one");

  // A check of the offer is about the offer, and one of the event about the event.
  const offer = await run(ghostCheck, paths, { ref: refOf(lesson) });
  assert.equal(offer.checks![refOf(lesson)]!.replies, 0);
  assert.deepEqual(under(offer), under(before));
  await hideGhosts(paths, { ref: refOf(lesson) });
  const checked = await run(ghostCheck, paths, { ref: refOf(date) });
  assert.equal(checked.checks![refOf(date)]!.replies, 1);
  assert.deepEqual(under(checked), [[[]], [found], []]);
  assert.deepEqual(await hideGhosts(paths, { ref: refOf(date) }), before);

  // A lookup goes up to the event, and hiding it under the event forgets it.
  assert.deepEqual(under(await run(ghostFind, paths, { ref: refOf(reply) })), [[[]], [found], []]);
  assert.equal(lookupsOf(paths.meDir).get(refOf(reply))!.items.length, 1, "it reads nothing above the event");
  assert.deepEqual(await hideGhosts(paths, { ref: refOf(date) }), before);

  fs.rmSync(path.join(phil.work, refOf(lesson)), { recursive: true });
  push(phil);
  await pull();
  assert.deepEqual(under(await feedOf(paths)), [[], [standing], []]);
  const search = await run(feedSearch, paths, { words: "please" });
  assert.deepEqual(
    search.results.map((r) => r.kind),
    ["reply"],
  );
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [path.join(root, "src/cli.ts"), "ghost", "find", refOf(reply)],
    {
      env: {
        PATH: process.env["PATH"],
        GIT_CONFIG_GLOBAL: allowPaths,
        NNTP2_ME_DIR: paths.meDir,
        NNTP2_KEY_FILE: paths.keyFile,
        NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
        NNTP2_GHOSTS_DIR: paths.ghostsDir,
      },
      encoding: "utf8",
    },
  );
  assert.equal(status, 0, stderr);
  assert.match(stdout, /\| A Saturday\n[^]*\| May I bring rye\?\n[^]*\| Please do\.\n/);
});

test("nothing private names its thread, neither in its file nor inside", async () => {
  const { me, paths } = await three();
  const read = (key: string) => own(paths, me.identity, key);
  const secret = await run(postCreate, paths, { text: "Only for me.", private: true });
  const reply = await run(replyCreate, paths, { ref: contentOf(secret.key), text: "Still only for me." });
  const { text, item } = await read(reply.key);
  assert.ok(item.to !== undefined, "the reply is private");
  assert.equal(item.thread, undefined);
  assert.doesNotMatch(text, /^thread:/m);
  const deeper = await run(replyCreate, paths, { ref: contentOf(reply.key), text: "And again." });
  assert.equal((await read(deeper.key)).item.thread, undefined);
});

/** What each thread says, with its replies under it, and a stand-in as such. */
const shape = (threads: readonly ThreadView[]): unknown[] =>
  threads.map((t) => {
    const said =
      t.item !== undefined
        ? `${t.item.ghost ? "ghost: " : ""}${t.item.text}`
        : t.missing?.ghost !== undefined
          ? "stand-in"
          : "missing";
    return t.replies.length === 0 ? said : [said, ...shape(t.replies)];
  });

/** `thread` for an item written by hand, naming `post`. */
const inThread = (post: Item) => ({ thread: { author: post.key.author, id: post.key.id } });

test("an answer to a ghost's missing reply shows under the post, below a stand-in", async () => {
  const { phil, brian, paths, pull, mark } = await three();
  const post = await publish(phil, "Which newsreader do you use?");
  const reply = await write(brian, "tin.", post, inThread(post));
  await publish(phil, "I tried that one, and it lost my settings.", reply, inThread(post));
  await pull();
  const feed = await feedOf(paths);
  assert.deepEqual(shape(feed.threads), [
    ["Which newsreader do you use?", ["stand-in", "I tried that one, and it lost my settings."]],
  ]);
  const { missing } = feed.threads[0]!.replies[0]!;
  assert.equal(missing!.ref, refOf(reply));
  assert.deepEqual(missing!.ghost, {
    followed: { publicKey: phil.identity.publicKey, name: "phil", handle: "brianKantor", alias: "brian" },
    located: true,
    earlier: true,
  });
  assert.equal(await mark(), 1, "a ghost whose stand-in is in the feed counts");
});

test("an answer is hidden as before without the header, or with a post that is missing, a ghost's or private", async () => {
  const { me, phil, brian, paths, pull } = await three();
  const own = await publish(phil, "Phil's post");
  const gone = await write(phil, "A post Phil removed");
  const brians = await publish(brian, "Brian's post");
  const secret = await write(phil, "Only for facet", undefined, {
    readers: [{ publicKey: me.identity.publicKey, encryptKey: (await encryptionOf(me.identity)).encryptKey }],
  });
  for (const [post, header] of [
    [own, {}],
    [gone, inThread(gone)],
    [brians, inThread(brians)],
    [secret, inThread(secret)],
  ] as const) {
    const reply = await write(brian, "A reply", post);
    await write(phil, "An answer", reply, header);
  }
  fs.rmSync(path.join(phil.work, refOf(gone)), { recursive: true });
  await publish(phil, "Done");
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), ["Done", "Only for facet", "Phil's post"]);
});

test("two connections that answer one missing reply share a stand-in, and two posts named place neither", async () => {
  const { phil, brian, paths, pull } = await three();
  const another = await publishedUser("another");
  await run(connectionCreate, paths, { location: another.url });
  const post = await publish(phil, "Lunch?");
  const other = await publish(phil, "Dinner?");
  const reply = await write(brian, "Friday.", post);
  await publish(phil, "Friday it is.", reply, inThread(post));
  await publish(another, "Friday suits me.", reply, inThread(post));
  // One with no header changes nothing, and goes under it too.
  await publish(another, "So it is Friday?", reply);
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), [
    ["Lunch?", ["stand-in", "Friday it is.", "Friday suits me.", "So it is Friday?"]],
    "Dinner?",
  ]);

  await publish(another, "Or Dinner on Friday.", reply, inThread(other));
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), ["Dinner?", "Lunch?"]);
});

test("a reaction alone makes no stand-in, and one with an answer shows on it", async () => {
  const { phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Lunch?");
  const reply = await write(brian, "Friday.", post);
  const like = { type: REACTION_TYPE, refs: [{ author: reply.key.author, id: reply.key.id }] };
  await publish(phil, "👍", undefined, like);
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), ["Lunch?"]);
  await publish(phil, "Friday it is.", reply, inThread(post));
  await pull();
  const [thread] = (await feedOf(paths)).threads;
  assert.deepEqual(shape([thread!]), [["Lunch?", ["stand-in", "Friday it is."]]]);
  assert.deepEqual(
    thread!.replies[0]!.reactions.map((r) => [r.emoji, r.count]),
    [["👍", 1]],
  );
});

test("with the whole chain there, a thread that names another post changes nothing", async () => {
  const { phil, paths, pull } = await three();
  const post = await publish(phil, "Lunch?");
  const other = await publish(phil, "Dinner?");
  const reply = await publish(phil, "Friday.", post, inThread(post));
  await publish(phil, "Friday it is.", reply, inThread(other));
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), [["Lunch?", ["Friday.", "Friday it is."]], "Dinner?"]);
});

test("a private answer stays with the ghost, out of the post's thread", async () => {
  const { me, phil, brian, paths, pull, mark } = await three();
  const post = await publish(phil, "Lunch?");
  const reply = await write(brian, "Friday.", post);
  await write(phil, "Friday it is.", reply, inThread(post));
  const readers = [{ publicKey: me.identity.publicKey, encryptKey: (await encryptionOf(me.identity)).encryptKey }];
  await publish(phil, "Just between us: not Friday.", reply, { readers });
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), [["Lunch?", ["stand-in", "Friday it is."]]]);
  assert.equal(await mark(), 1);
});

/** Phil's post, with a reply of Brian's that facet does not have and Phil's answer to it, which names the post. */
async function standing() {
  const people = await three();
  const { phil, brian, pull } = people;
  const post = await publish(phil, "Which newsreader do you use?");
  const reply = await publish(brian, "tin.", post, inThread(post));
  const answer = await publish(phil, "I tried that one, and it lost my settings.", reply, inThread(post));
  await pull();
  return { ...people, post, reply, answer };
}

test("looking for a stand-in puts the reply in its place, and hiding ghosts brings the stand-in back", async () => {
  const { paths, post, reply } = await standing();
  const before = await feedOf(paths);
  const feed = await run(ghostFind, paths, { ref: refOf(reply) });
  const whole = ["Which newsreader do you use?", ["ghost: tin.", "I tried that one, and it lost my settings."]];
  assert.deepEqual(shape(feed.threads), [whole]);
  assert.equal(feed.threads[0]!.replies[0]!.item!.followed?.handle, "brianKantor");
  assert.deepEqual(shape((await feedOf(paths)).threads), [whole], "it stays in memory");
  assert.deepEqual(await hideGhosts(paths, { ref: refOf(post) }), before);

  await assert.rejects(run(ghostFind, paths, { ref: refOf(post) }), NotFound, "a post is no stand-in");
  await assert.rejects(run(ghostFind, paths, { ref: `${"d".repeat(64)}/${"0".repeat(32)}` }), NotFound);
  assert.throws(() => ghostFind.input({ ref: "x" }), Refused);
});

/** Brian's post, which facet does not have, Phil's answer to it, and facet's reply to Phil. */
async function topped(more: Parameters<typeof publish>[3] = {}) {
  const people = await three();
  const { phil, brian, paths, pull } = people;
  const post = await publish(brian, "Lunch on Friday?", undefined, more);
  const answer = await publish(phil, "I'll be there.", post, inThread(post));
  await pull();
  assert.deepEqual((await feedOf(paths)).threads, [], "nothing of facet's is in it");
  await assert.rejects(run(ghostFind, paths, { ref: refOf(post) }), NotFound, "so nothing stands in");
  const mine = await run(replyCreate, paths, { ref: refOf(answer), text: "Me too." });
  return { ...people, post, answer, mine };
}

test("a ghost's missing post in a thread you wrote in is a stand-in, which a lookup finds and hiding brings back", async () => {
  const { phil, paths, post, mine, mark } = await topped();
  const before = await feedOf(paths);
  assert.deepEqual(shape(before.threads), [["stand-in", ["I'll be there.", "Me too."]]]);
  assert.deepEqual(before.threads[0]!.missing!.ghost, {
    followed: { publicKey: phil.identity.publicKey, name: "phil", handle: "brianKantor", alias: "brian" },
    located: true,
    earlier: false,
    top: true,
  });
  assert.equal(await mark(), 1, "Phil's answer still counts");

  const feed = await run(ghostFind, paths, { ref: refOf(post) });
  const whole = ["ghost: Lunch on Friday?", ["I'll be there.", "Me too."]];
  assert.deepEqual(shape(feed.threads), [whole]);
  assert.equal(feed.threads[0]!.item!.followed?.handle, "brianKantor");
  assert.deepEqual(await hideGhosts(paths, { ref: refOf(post) }), before);

  await run(ghostFind, paths, { ref: refOf(post) });
  assert.deepEqual(shape((await feedOf(paths)).threads), [whole]);
  await run(itemRemove, paths, { ref: contentOf(mine.key), confirm: true });
  assert.deepEqual((await feedOf(paths)).threads, [], "with nothing of yours left, it goes, found or not");
});

test("the command prints a stand-in at the top, and ghost find prints the post", async () => {
  const { paths, post } = await topped();
  const nntp2 = commandOf(paths);
  assert.match(
    nntp2("feed", "show").stdout,
    /^👻 brianKantor, as phil follows them {2}[0-9a-f]{64}\/[0-9a-f]{32} {2}something by someone you do not follow$/m,
  );
  const found = nntp2("ghost", "find", refOf(post));
  assert.equal(found.status, 0, found.stderr);
  assert.match(found.stdout, /^👻 brianKantor, as phil follows them {2}2026.*\n\| Lunch on Friday\?$/m);
});

test("a lookup at the top goes on up, and hiding ghosts from the new top takes out all of it", async () => {
  const { phil, brian, paths, pull } = await three();
  const third = await publishedUser("third");
  await follow(phil, "philLapsley", [line(brian, { handle: "brianKantor" })]);
  const unknown = await publish(third, "Nobody says where I am.");
  // From before replies said which thread they are in.
  const reply = await publish(brian, "I do not know either.", unknown);
  const answer = await publish(phil, "I do.", reply);
  await pull();
  await run(replyCreate, paths, { ref: refOf(answer), text: "Where?" });
  const before = await feedOf(paths);
  assert.deepEqual(shape(before.threads), [["stand-in", ["I do.", "Where?"]]]);
  const feed = await run(ghostFind, paths, { ref: refOf(reply) });
  assert.deepEqual(shape(feed.threads), [["stand-in", ["ghost: I do not know either.", ["I do.", "Where?"]]]]);
  const { missing } = feed.threads[0]!;
  assert.equal(missing!.ref, refOf(unknown));
  assert.deepEqual(missing!.ghost, { located: false, earlier: false, top: true, problem: NO_ADDRESS });
  assert.deepEqual(await hideGhosts(paths, { ref: refOf(unknown) }), before);
});

test("a lookup of a ghost's offer says what it is, and keeps the thread", async () => {
  const { paths, post } = await topped({ type: "text/markdown", title: "A tent", feed: "offers", offer: "lend" });
  const feed = await run(ghostFind, paths, { ref: refOf(post) });
  assert.deepEqual(shape(feed.threads), [["stand-in", ["I'll be there.", "Me too."]]]);
  assert.equal(feed.threads[0]!.missing!.ghost!.problem, NOT_IN_THREADS);
});

test("a lookup takes an answer to an offer for no reply", async () => {
  const { phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Which newsreader do you use?");
  const more = { type: ANSWER_TYPE, refs: [{ author: post.key.author, id: post.key.id }] };
  const answer = await publish(brian, "interested", undefined, more);
  await publish(phil, "In what?", answer, inThread(post));
  await pull();
  const feed = await run(ghostFind, paths, { ref: refOf(answer) });
  assert.equal(feed.threads[0]!.replies[0]!.missing!.ghost!.problem, NOT_THERE);
});

test("a lookup goes up a chain through two ghosts to the post", async () => {
  const { phil, brian, paths, pull } = await three();
  const third = await publishedUser("third");
  await follow(phil, "philLapsley", [line(brian, { handle: "brianKantor" }), line(third, { handle: "third" })]);
  const post = await publish(phil, "Lunch?");
  const first = await publish(brian, "Friday?", post, inThread(post));
  const second = await publish(third, "Not Friday.", first, inThread(post));
  await publish(phil, "Saturday, then.", second, inThread(post));
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), [["Lunch?", ["stand-in", "Saturday, then."]]]);
  const feed = await run(ghostFind, paths, { ref: refOf(second) });
  assert.deepEqual(shape(feed.threads), [["Lunch?", ["ghost: Friday?", ["ghost: Not Friday.", "Saturday, then."]]]]);
});

test("a lookup stops, and keeps what it found, at a ghost with no address, a removed reply or a repository it cannot read", async () => {
  const { phil, brian, paths, pull } = await three();
  const third = await publishedUser("third");
  const post = await publish(phil, "Lunch?");
  // Nobody says where the third person publishes.
  const unknown = await publish(third, "Friday?", post);
  const known = await publish(brian, "Yes, Friday.", unknown, inThread(post));
  await publish(phil, "Friday it is.", known, inThread(post));
  await pull();
  const feed = await run(ghostFind, paths, { ref: refOf(known) });
  assert.deepEqual(shape(feed.threads), [["Lunch?", ["stand-in", ["ghost: Yes, Friday.", "Friday it is."]]]]);
  const standIn = feed.threads[0]!.replies[0]!.missing!;
  assert.equal(standIn.ref, refOf(unknown));
  assert.deepEqual([standIn.ghost!.located, standIn.ghost!.problem], [false, NO_ADDRESS]);
  await assert.rejects(run(ghostFind, paths, { ref: refOf(known) }), NotFound, "it is no stand-in now");

  const removed = await write(brian, "Never published.", post);
  await publish(phil, "What?", removed, inThread(post));
  await pull();
  const after = await run(ghostFind, paths, { ref: refOf(removed) });
  const gone = after.threads[0]!.replies.find((r) => r.missing?.ref === refOf(removed))!;
  assert.equal(gone.missing!.ghost!.problem, NOT_THERE);

  fs.renameSync(brian.url, `${brian.url}-gone`);
  const unread = await run(ghostFind, paths, { ref: refOf(removed) });
  const still = unread.threads[0]!.replies.find((r) => r.missing?.ref === refOf(removed))!;
  assert.match(still.missing!.ghost!.problem!, /^Could not read /);
});

test("a lookup stops at a loop, and after 20 replies", async () => {
  const { phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Lunch?");
  const [x, y] = ["1".repeat(32), "2".repeat(32)];
  const brianKey = brian.identity.publicKey;
  const one = await write(brian, "One", undefined, { id: x, refs: [{ author: brianKey, id: y }] });
  await publish(brian, "Two", undefined, { id: y, refs: [{ author: brianKey, id: x }] });
  await publish(phil, "Round and round.", one, inThread(post));
  await pull();
  await run(ghostFind, paths, { ref: refOf(one) });
  const looped = lookupsOf(paths.meDir).get(refOf(one))!;
  assert.deepEqual(
    [looped.items.map((i) => new TextDecoder().decode(i.body)), looped.standIn],
    [["One", "Two"], undefined],
  );

  const first = await write(brian, "Reply 1", post);
  let at = first;
  for (let i = 2; i <= MOST_LOOKED_UP + 1; i++) at = await write(brian, `Reply ${i}`, at);
  push(brian);
  await publish(phil, "Long, isn't it?", at, inThread(post));
  await pull();
  await run(ghostFind, paths, { ref: refOf(at) });
  const long = lookupsOf(paths.meDir).get(refOf(at))!;
  assert.equal(long.items.length, MOST_LOOKED_UP);
  assert.equal(long.standIn, refOf(first));
  assert.match(long.problem!, /stopped after 20/);
});

test("a reply that was found and leads to another post takes the answers with it", async () => {
  const { phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Lunch?");
  const other = await publish(phil, "Dinner?");
  const reply = await publish(brian, "Friday.", other);
  // Phil's tool says the wrong thread. The chain decides.
  await publish(phil, "Friday it is.", reply, inThread(post));
  await pull();
  assert.deepEqual(shape((await feedOf(paths)).threads), [["Lunch?", ["stand-in", "Friday it is."]], "Dinner?"]);
  const feed = await run(ghostFind, paths, { ref: refOf(reply) });
  assert.deepEqual(shape(feed.threads), [["Dinner?", ["ghost: Friday.", "Friday it is."]], "Lunch?"]);
});

test("a lookup reads no file but the items in the chain, and leaves nothing on disk", async (t) => {
  const { brian, paths, reply } = await standing();
  // A host that sends one file at a time. Without this, git sends them all, at depth 1.
  git(brian.url, "config", "uploadpack.allowFilter", "true");
  const temp = tempDir("temp");
  // Node takes the temporary directory from TMPDIR, and on Windows from TEMP and TMP.
  for (const name of ["TMPDIR", "TEMP", "TMP"]) {
    const was = process.env[name];
    t.after(() => (was === undefined ? delete process.env[name] : (process.env[name] = was)));
    process.env[name] = temp;
  }

  const peeked = await openPeek(pathToFileURL(brian.url).href, undefined, { stranger: true });
  const [dir] = fs.readdirSync(temp);
  const key = brian.identity.publicKey;
  const id = reply.key.id;
  assert.deepEqual(await peeked.list(`${key}/${id}`), ["1.txt"]);
  assert.ok((await peeked.read(`${key}/${id}/1.txt`)) !== undefined);
  assert.equal(await peeked.read(`${key}/${"0".repeat(32)}/1.txt`), undefined);
  // Of the files, only the one read came, and not Brian's profile.
  const present = git(path.join(temp, dir!), "cat-file", "--batch-all-objects", "--batch-check").split("\n");
  assert.equal(present.filter((l) => / blob /.test(l)).length, 1);
  peeked.close();
  assert.deepEqual(fs.readdirSync(temp), []);

  await run(ghostFind, paths, { ref: refOf(reply) });
  assert.deepEqual(fs.readdirSync(temp), [], "a lookup leaves nothing");
  assert.equal(fs.existsSync(paths.ghostsDir), false, "and makes no ghost copy");
});

test("a lookup refuses an address that is not HTTPS, and a file signed by another key", async (t) => {
  const { phil, brian, paths, post, reply } = await standing();
  t.after(() => void (process.env["GIT_CONFIG_GLOBAL"] = allowPaths));
  process.env["GIT_CONFIG_GLOBAL"] = "/dev/null";
  const refused = await run(ghostFind, paths, { ref: refOf(reply) });
  assert.match(refused.threads[0]!.replies[0]!.missing!.ghost!.problem!, /only those are read|not supported/i);
  process.env["GIT_CONFIG_GLOBAL"] = allowPaths;

  // Phil's file, put where one of Brian's would be.
  const forged = await write(phil, "Not Brian's", undefined, { id: "3".repeat(32), refs: [post.key] });
  const from = path.join(phil.work, refOf(forged), "1.txt");
  const to = path.join(brian.work, brian.identity.publicKey, forged.key.id, "1.txt");
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  fs.rmSync(path.dirname(from), { recursive: true });
  push(brian);
  const brianKey = brian.identity.publicKey;
  const missing = { author: brianKey, id: forged.key.id };
  await publish(phil, "Who said that?", undefined, { refs: [missing], ...inThread(post) });
  await run(connectionPull, paths);
  const feed = await run(ghostFind, paths, { ref: `${brianKey}/${forged.key.id}` });
  const standIn = feed.threads[0]!.replies.find((r) => r.missing?.ref === `${brianKey}/${forged.key.id}`)!;
  assert.equal(standIn.missing!.ghost!.problem, NOT_THERE);
});

test("only an answer to the ghost counts, and the ghost page lists the answers that are in the feed", async () => {
  const { phil, paths, pull, list, post, answer } = await standing();
  const another = await publishedUser("another");
  await run(connectionCreate, paths, { location: another.url });
  await publish(another, "Mine lost them too.", answer, inThread(post));
  await pull();
  const feed = await feedOf(paths);
  assert.deepEqual(Object.keys(feed.ghosts), [phil.identity.publicKey], "the other answers a connection");
  const [ghost] = (await list()).ghosts;
  assert.equal(ghost!.answered.count, 1);
  assert.deepEqual(shape(ghost!.threads), [
    ["missing", ["I tried that one, and it lost my settings.", "Mine lost them too."]],
  ]);
});

/** Runs the command as the user of `paths`. */
const commandOf =
  (paths: Paths) =>
  (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
      env: {
        PATH: process.env["PATH"],
        GIT_CONFIG_GLOBAL: allowPaths,
        NNTP2_ME_DIR: paths.meDir,
        NNTP2_KEY_FILE: paths.keyFile,
        NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
        NNTP2_GHOSTS_DIR: paths.ghostsDir,
      },
      encoding: "utf8",
    });
    return { status, stdout, stderr };
  };

test("the command prints a stand-in, and ghost find prints the thread with what it found, as the route gives", async (t) => {
  const { paths, reply } = await standing();
  const nntp2 = commandOf(paths);
  const shown = nntp2("feed", "show").stdout;
  assert.match(
    shown,
    /^ {4}Earlier replies may be missing\.\n {4}👻 brianKantor, as phil follows them {2}[0-9a-f]{64}\/[0-9a-f]{32} {2}a reply by someone you do not follow$/m,
  );
  const found = nntp2("ghost", "find", refOf(reply));
  assert.equal(found.status, 0, found.stderr);
  assert.match(found.stdout, /^ {4}👻 brianKantor, as phil follows them {2}2026/m);
  assert.match(found.stdout, /^ {4}\| tin\.$/m);
  const json = JSON.parse(nntp2("ghost", "find", refOf(reply), "--json").stdout) as Feed;
  assert.equal(json.threads[0]!.replies[0]!.item!.text, "tin.");

  const server = http.createServer((req, res) => void handleApi(req, res, paths, running()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const post = (ref: string) =>
    fetch(`http://127.0.0.1:${port}/api/ghost/find`, { method: "POST", body: JSON.stringify({ ref }) });
  const answered = await post(refOf(reply));
  assert.equal(answered.status, 200);
  assert.deepEqual(((await answered.json()) as Feed).threads, json.threads);
  assert.equal((await post(refOf(reply))).status, 404, "it is no stand-in now");
});
