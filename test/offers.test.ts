/** Offers and answers. See "Offers" and "Answers" in docs/format.md. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ANSWER_TYPE, countingAnswers } from "../src/answer.ts";
import { root } from "../src/config.ts";
import { buildFeed, buildThreads, repliesUnder, withTag } from "../src/feed.ts";
import { type Item, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { isOffer, offerState } from "../src/offers.ts";
import { answer as writeAnswer } from "../src/own/items.ts";
import { publish } from "../src/own/publish.ts";
import { search } from "../src/search.ts";
import { type Header, InvalidFile, writeSigned } from "../src/signed.ts";
import { answerCreate, answerRemove } from "../src/verbs/answer.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { itemEdit, itemFind } from "../src/verbs/item.ts";
import { offerCreate, offerEdit, offerList } from "../src/verbs/offer.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { repositoryChanges } from "../src/verbs/repository.ts";
import { trustmarkCreate } from "../src/verbs/trustmark.ts";
import { type Paths, Refused, type Verb, WrongInput } from "../src/verbs/verb.ts";
import type { OfferView } from "../src/views.ts";
import { type NewUser, setUpUser, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const text = (s: string): Bytes => new TextEncoder().encode(s);
const [brian, phil, tester, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
const names = new Map([
  [brian.publicKey, "Brian"],
  [phil.publicKey, "Phil"],
  [tester.publicKey, "facetcounter-test"],
]);

const item = async (who: Identity, fields: NewItem): Promise<Item> => readItem((await writeItem(who, fields)).raw);

/** An offer by `who`, as our tool signs it. */
const offer = (who: Identity, kind: string, more: Partial<NewItem> = {}): Promise<Item> =>
  item(who, {
    title: "Shaping a loaf",
    feed: "offers",
    offer: kind,
    body: text("At my place. #bread"),
    tags: ["bread"],
    ...more,
  });

/** Who an offer or an event is for: everyone, as those here are public. */
const isPublic = () => undefined;
const refTo = (to: Item) => ({ author: to.key.author, id: to.key.id });

/** An answer by `who` to `to`. */
const answer = (who: Identity, to: Item, word = "interested", more: Partial<NewItem> = {}): Promise<Item> =>
  item(who, { type: ANSWER_TYPE, refs: [refTo(to)], body: text(word), ...more });

let ids = 0;
/** An item by `who` with these headers, as another tool could sign it: `writeItem` would refuse some. */
async function signed(who: Identity, headers: [string, string][], body = "Words."): Promise<Item> {
  const all: Header[] = [
    { key: "id", value: (++ids).toString(16).padStart(32, "0") },
    { key: "version", value: "1" },
    { key: "created", value: "2026-12-01T00:00:00Z" },
    ...headers.map(([key, value]) => ({ key, value })),
  ];
  return readItem(await writeSigned(who, all, text(body)));
}

const OFFER: [string, string][] = [
  ["type", "text/markdown"],
  ["title", "A bread tin, two pound"],
  ["feed", "offers"],
  ["offer", "lend"],
];
const without = (name: string) => OFFER.filter(([key]) => key !== name);

/** The feed as the tester sees it. Everyone in `names` is a connection. */
const feedOf = (items: Item[], clock = Date.parse("2026-12-10T00:00:00Z")) =>
  buildFeed(items, tester.publicKey, names, { clock, readers: new Set([phil.publicKey]) });

test("an offer is among the offers and in no thread, and one that breaks a rule is an ordinary post", async () => {
  const lend = await signed(phil, OFFER);
  const feed = feedOf([lend]);
  assert.deepEqual(feed.threads, []);
  assert.deepEqual(
    feed.offers.map((o) => [o.kind, o.state, o.item.title, o.interested]),
    [["lend", "available", "A bread tin, two pound", undefined]],
  );

  const post = await signed(brian, [["type", "text/markdown"]], "A post.");
  for (const headers of [
    without("title"),
    without("offer"),
    [...OFFER, ["offer", "give"]] as [string, string][],
    [...without("offer"), ["offer", "Not A Word"]] as [string, string][],
    [...OFFER, ["ref", `${post.key.author}/${post.key.id}`]] as [string, string][],
    [...without("feed"), ["feed", "other"]] as [string, string][],
    [...without("type"), ["type", "text/plain"]] as [string, string][],
  ]) {
    const plain = await signed(phil, headers);
    assert.equal(isOffer(plain), false, JSON.stringify(headers));
    const built = feedOf([post, plain]);
    assert.deepEqual(built.offers, [], JSON.stringify(headers));
    const all = built.threads.flatMap((t) => [t, ...t.replies]).map((t) => t.item?.key);
    assert.ok(all.includes(`${plain.key.author}/${plain.key.id}/1`), JSON.stringify(headers));
  }

  const unknown = await signed(phil, [...without("offer"), ["offer", "swap"]]);
  assert.deepEqual(
    feedOf([unknown]).offers.map((o) => [o.kind, o.interested]),
    [["swap", undefined]],
    "a kind the reader does not know is an offer",
  );
  // A ghost's offer is not shown, as their posts are not.
  assert.deepEqual(feedOf([await signed(stranger, OFFER)]).offers, []);
});

test("the state of an offer is in its latest version, and the clock ends it", async () => {
  const clock = Date.parse("2026-12-10T00:00:00Z");
  assert.equal(offerState({}, clock), "available");
  assert.equal(offerState({ available: false }, clock), "unavailable");
  assert.equal(offerState({ until: "2026-12-09T23:59:59Z" }, clock), "ended");
  assert.equal(offerState({ until: "2026-12-10T00:00:00Z" }, clock), "ended", "at the clock's own moment");
  assert.equal(offerState({ until: "2026-12-10T02:00:00+02:00" }, clock), "ended", "a moment, and not a text");
  assert.equal(offerState({ until: "2026-12-10T00:00:01Z" }, clock), "available");
  assert.equal(offerState({ available: false, until: "2026-12-10T00:00:01Z" }, clock), "unavailable");
  assert.equal(offerState({ available: false, until: "2026-12-01T00:00:00Z" }, clock), "ended");

  const ignored = await signed(phil, [...OFFER, ["available", "maybe"], ["until", "next week"]]);
  assert.deepEqual([ignored.available, ignored.until, isOffer(ignored)], [undefined, undefined, true]);
  const twice = await signed(phil, [...OFFER, ["available", "no"], ["available", "no"]]);
  assert.equal(twice.available, undefined);
  const off = await signed(phil, [...OFFER, ["available", "no"], ["until", "2026-12-20T00:00:00Z"]]);
  assert.deepEqual([off.available, off.until], [false, "2026-12-20T00:00:00Z"]);
  assert.equal(feedOf([off]).offers[0]!.state, "unavailable");
  assert.equal(feedOf([off], Date.parse("2026-12-21T00:00:00Z")).offers[0]!.state, "ended");
});

test("nothing but an offer is signed with the headers of one, and an offer keeps the rules for writers", async () => {
  const body = text("Words.");
  const whole = { title: "A tin", feed: "offers", offer: "lend", body };
  await assert.rejects(writeItem(phil, { offer: "lend", body }), /only an offer/);
  await assert.rejects(writeItem(phil, { available: false, body }), /only an offer/);
  await assert.rejects(writeItem(phil, { until: "2027-01-01T00:00:00Z", body }), /only an offer/);
  await assert.rejects(writeItem(phil, { feed: "offers", offer: "lend", body }), /needs a title/);
  await assert.rejects(writeItem(phil, { title: "A tin", feed: "offers", body }), /kind of an offer/);
  await assert.rejects(writeItem(phil, { ...whole, offer: "Lend it" }), /kind of an offer/);
  await assert.rejects(
    writeItem(phil, { ...whole, refs: [{ author: brian.publicKey, id: "b".repeat(32) }] }),
    /answers/,
  );
  await assert.rejects(writeItem(phil, { ...whole, readers: [] }), /never private/);
  await assert.rejects(writeItem(phil, { ...whole, until: "tomorrow" }), InvalidFile);
  const read = await item(phil, { ...whole, available: false, until: "2027-01-01T00:00:00Z" });
  assert.deepEqual([read.offer, read.available, read.until], ["lend", false, "2027-01-01T00:00:00Z"]);
});

test("an answer counts once for each person, and only the right word on the right kind of offer", async () => {
  const teach = await offer(phil, "teach");
  const lend = await offer(phil, "lend", { title: "A tin" });
  const reply = await item(brian, { refs: [teach.key], thread: refTo(teach), body: text("When?") });
  const feed = feedOf([
    teach,
    lend,
    reply,
    await answer(brian, teach),
    await answer(tester, teach),
    await answer(stranger, teach),
    await answer(brian, lend),
    await item(brian, { type: REACTION_TYPE, refs: [refTo(teach)], body: text("👍") }),
  ]);
  assert.deepEqual(feed.threads, [], "no answer, reaction or reply to an offer is in a thread");
  const [first, second] = feed.offers;
  assert.deepEqual([first!.item.title, second!.item.title].sort(), ["A tin", "Shaping a loaf"]);
  const taught = feed.offers.find((o) => o.kind === "teach")!;
  assert.deepEqual(taught.interested, {
    count: 2,
    mine: true,
    names: ["Brian", "facetcounter-test"],
    people: [brian.publicKey, tester.publicKey].sort(),
  });
  assert.deepEqual(
    taught.replies.map((r) => [r.item?.text, r.reactions]),
    [["When?", []]],
  );
  assert.equal(feed.offers.find((o) => o.kind === "lend")!.interested, undefined);

  // The word of an event counts for nothing on an offer.
  assert.equal(feedOf([teach, await answer(brian, teach, "yes")]).offers[0]!.interested!.count, 0);
  // An answer with a wrong word is as good as missing, so an earlier one with the right word still counts.
  const early = await answer(brian, teach, "interested", { created: "2026-12-01T00:00:00Z" });
  const late = await answer(brian, teach, "maybe", { created: "2026-12-02T00:00:00Z" });
  for (const both of [
    [early, late],
    [late, early],
  ]) {
    assert.equal(feedOf([teach, ...both]).offers[0]!.interested!.count, 1);
  }
  // Of two with right words the later counts, whichever is read first.
  const no = await answer(brian, teach, "no", { created: "2026-12-01T12:00:00Z" });
  for (const all of [
    [early, no, late],
    [late, no, early],
  ]) {
    const counts = countingAnswers(all, () => ["yes", "no", "maybe"], isPublic);
    assert.equal(counts.get(`${teach.key.author}/${teach.key.id}`)!.get(brian.publicKey), late);
    assert.equal(countingAnswers(all, () => [], isPublic).size, 0, "what takes no answer has none");
  }
  // The next version of one answer is the one that counts.
  const changed = await answer(brian, teach, "interested", { id: late.key.id, version: 2 });
  assert.equal(feedOf([teach, late, changed]).offers[0]!.interested!.count, 1);
  // An answer to something that is not here starts no thread, and nor does a reply to an answer.
  const gone = feedOf([early, await item(tester, { refs: [early.key], body: text("Me too") })]);
  assert.deepEqual([gone.threads, gone.offers], [[], []]);
  // Nor is an answer a reply that a check of ghosts brings.
  assert.deepEqual(repliesUnder(`${teach.key.author}/${teach.key.id}`, [teach], [early, reply]), [reply]);
});

test("a tag finds an offer that has it, or that has a reply with it", async () => {
  const [teach, tin] = [await offer(phil, "teach"), await offer(phil, "lend", { title: "A tin", tags: [] })];
  const reply = await item(brian, { refs: [tin.key], body: text("For #rye?"), tags: ["rye"] });
  const feed = feedOf([teach, tin, reply]);
  const titles = (tag: string) => withTag(feed, tag).offers.map((o) => o.item.title);
  assert.deepEqual([titles("bread"), titles("rye"), titles("oats")], [["Shaping a loaf"], ["A tin"], []]);
});

test("whoever asks for the thread of one offer gets it, also when a ghost wrote it", async () => {
  const theirs = await offer(stranger, "teach");
  const reply = await item(phil, { refs: [theirs.key], body: text("When?") });
  const { threads, offers } = buildThreads([theirs, reply], tester.publicKey, names, {
    roots: [`${theirs.key.author}/${theirs.key.id}`],
  });
  assert.deepEqual(
    threads.map((t) => [t.item?.title, t.replies.map((r) => r.item?.text)]),
    [["Shaping a loaf", ["When?"]]],
  );
  assert.deepEqual(offers, []);
});

test("an item of the answer type that breaks a rule of an answer is invalid", async () => {
  const to = `${phil.publicKey}/${"b".repeat(32)}`;
  const base: [string, string][] = [
    ["type", ANSWER_TYPE],
    ["ref", to],
  ];
  assert.equal((await signed(brian, base, "interested")).type, ANSWER_TYPE);
  for (const [headers, body] of [
    [base, "interested\n"],
    [base, "Interested"],
    [base, "not sure"],
    [base, ""],
    [base, "a".repeat(65)],
    [[...base, ["ref", to]], "interested"],
    [[["type", ANSWER_TYPE]], "interested"],
    [
      [
        ["type", ANSWER_TYPE],
        ["ref", `${to}/1`],
      ],
      "interested",
    ],
    [[...base, ["title", "Me"]], "interested"],
    [[...base, ["file", `${"ab".repeat(32)}.jpg`]], "interested"],
  ] as [[string, string][], string][]) {
    await assert.rejects(signed(brian, headers, body), InvalidFile, JSON.stringify([headers, body]));
  }
  const ref = { author: phil.publicKey, id: "b".repeat(32) };
  const whole = { type: ANSWER_TYPE, refs: [ref], body: text("interested") };
  // Our tool writes neither, though a reader takes both.
  await assert.rejects(writeItem(brian, { ...whole, body: text("keen") }), /one of interested, yes, no, maybe/);
  await assert.rejects(writeItem(brian, { ...whole, tags: ["bread"] }), /tags/);
  await assert.rejects(writeItem(brian, { ...whole, thread: ref }), /thread/);
});

test("a word that the reader does not know is a valid answer, and takes back what its author said before", async () => {
  const [teach, lend] = [await offer(phil, "teach"), await offer(phil, "lend")];
  const interested = (...answers: Item[]) =>
    feedOf([teach, lend, ...answers]).offers.find((o) => o.kind === "teach")!.interested!;
  const unknown = async (id: string, version: string, created: string) => {
    const headers = { id, version, created, type: ANSWER_TYPE, ref: `${phil.publicKey}/${teach.key.id}` };
    const all = Object.entries(headers).map(([key, value]) => ({ key, value }));
    return readItem(await writeSigned(brian, all, text("waitlist")));
  };
  const keen = await answer(brian, teach, "interested", { created: "2026-12-02T00:00:00Z" });
  assert.equal(interested(keen).count, 1);
  assert.equal(interested(keen, await unknown(keen.key.id, "2", "2026-12-03T00:00:00Z")).count, 0);
  // The same when it is another item, and then only when it is the later one.
  const other = "f".repeat(32);
  assert.equal(interested(keen, await unknown(other, "1", "2026-12-03T00:00:00Z")).count, 0);
  assert.equal(interested(keen, await unknown(other, "1", "2026-12-01T00:00:00Z")).count, 1);
  // It is no reply either.
  assert.deepEqual(feedOf([teach, await unknown(other, "1", "2026-12-01T00:00:00Z")]).offers[0]!.replies, []);
});

test("a private answer to a public offer is left out, and an earlier public one still counts", async () => {
  const teach = await offer(phil, "teach");
  const open = await answer(brian, teach, "interested", { created: "2026-12-01T00:00:00Z" });
  const later = await answer(brian, teach, "interested", { created: "2026-12-02T00:00:00Z" });
  const secret: Item = { ...later, to: [tester.publicKey] };
  const { offers, threads } = feedOf([teach, secret]);
  assert.deepEqual([offers[0]!.interested!.count, offers[0]!.replies, threads], [0, [], []]);
  assert.equal(feedOf([teach, open, secret]).offers[0]!.interested!.count, 1);
});

test("a tag or a thread on an answer, and a thread on an offer, are ignored", async () => {
  const thread: [string, string] = ["thread", `${phil.publicKey}/${"b".repeat(32)}`];
  const teach = await signed(phil, [
    ["type", "text/markdown"],
    ["title", "Rye"],
    ["feed", "offers"],
    ["offer", "teach"],
    thread,
  ]);
  assert.equal(teach.thread, undefined);
  const keen = await signed(
    brian,
    [["type", ANSWER_TYPE], ["ref", `${phil.publicKey}/${teach.key.id}`], ["tag", "bread"], thread],
    "interested",
  );
  assert.deepEqual([keen.tags, keen.thread], [[], undefined]);
  assert.equal(feedOf([teach, keen]).offers[0]!.interested!.count, 1);
});

test("of two answers made in one second, the one whose id sorts last counts", async () => {
  const teach = await offer(phil, "teach");
  const created = "2026-12-01T00:00:00Z";
  const no = await answer(brian, teach, "no", { id: "a".repeat(32), created });
  const yes = await answer(brian, teach, "yes", { id: "b".repeat(32), created });
  for (const both of [
    [no, yes],
    [yes, no],
  ]) {
    const [by] = countingAnswers(both, () => ["yes", "no", "maybe"], isPublic).values();
    assert.equal(by!.get(brian.publicKey), yes);
  }
});

test("a new answer is the next version of one with a word that the tool does not know", async () => {
  const user = await setUpUser("philLapsley");
  const ref = { author: brian.publicKey, id: "b".repeat(32) };
  const id = "c".repeat(32);
  const headers = {
    id,
    version: "1",
    type: ANSWER_TYPE,
    created: "2026-12-01T00:00:00Z",
    ref: `${ref.author}/${ref.id}`,
  };
  const all = Object.entries(headers).map(([key, value]) => ({ key, value }));
  const dir = path.join(user.me, user.identity.publicKey, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "1.txt"), await writeSigned(user.identity, all, text("waitlist")));
  const { changes } = await run(repositoryChanges, pathsOf(user));
  assert.ok(changes.some((c) => c.what === 'your answer "waitlist"'));
  const key = await writeAnswer(user.me, user.identity, ref, "interested", ["interested"]);
  assert.deepEqual([key.id, key.version], [id, 2]);
});

test("whether the author reads the user is what the feed is told, and true on the user's own", async () => {
  const [theirs, mine, brians] = [await offer(phil, "help"), await offer(tester, "help"), await offer(brian, "help")];
  const reads = (items: Item[]) => Object.fromEntries(feedOf(items).offers.map((o) => [o.item.author, o.readsYou]));
  assert.deepEqual(reads([theirs, mine, brians]), {
    [phil.publicKey]: true,
    [tester.publicKey]: true,
    [brian.publicKey]: false,
  });
  const none = buildFeed([theirs], tester.publicKey, names);
  assert.equal(none.offers[0]!.readsYou, false, "nobody, when nothing says who reads the user");
});

test("offers are the latest first by their first version, and an edit, an answer or a reply moves none", async () => {
  const old = await offer(phil, "teach", { title: "Old", created: "2026-12-01T00:00:00Z" });
  const recent = await offer(brian, "give", { title: "New", created: "2026-12-02T00:00:00Z" });
  const edit = await offer(phil, "teach", {
    title: "Old, still",
    id: old.key.id,
    version: 2,
    created: "2026-12-05T00:00:00Z",
  });
  const said = await item(brian, { refs: [old.key], body: text("When?"), created: "2026-12-06T00:00:00Z" });
  const keen = await answer(brian, old, "interested", { created: "2026-12-07T00:00:00Z" });
  const feed = feedOf([old, recent, edit, said, keen]);
  assert.deepEqual(
    feed.offers.map((o) => [o.item.title, o.item.created, o.item.edited]),
    [
      ["New", "2026-12-02T00:00:00Z", false],
      ["Old, still", "2026-12-01T00:00:00Z", true],
    ],
  );
});

test("a search finds an offer by its title, its text and its tag, and a reply to one as a reply", async () => {
  const teach = await offer(phil, "teach");
  const ended = await offer(phil, "give", {
    title: "A proving basket",
    until: "2026-12-02T00:00:00Z",
    body: text("For proving. #bread"),
  });
  const reply = await item(brian, { refs: [teach.key], body: text("Which flour?") });
  const post = await item(brian, { body: text("Shaping is hard.") });
  const { threads, offers } = feedOf([teach, ended, reply, post]);
  const found = (words: string, options = {}) =>
    search({ threads, offers, groups: [] }, words, options).results.map((r) => [r.kind, r.title ?? r.line]);
  assert.deepEqual(found("shaping").sort(), [
    ["offer", "Shaping a loaf"],
    ["post", "Shaping is hard."],
  ]);
  assert.deepEqual(found("shaping", { kind: "offer" }), [["offer", "Shaping a loaf"]]);
  assert.deepEqual(found("place"), [["offer", "Shaping a loaf"]]);
  assert.deepEqual(found("#bread", { kind: "offer" }).length, 2);
  assert.deepEqual(found("basket"), [["offer", "A proving basket"]], "one that has ended is found too");
  assert.deepEqual(found("flour"), [["reply", "Which flour?"]]);
  assert.deepEqual(found("Phil", { kind: "offer" }).length, 2, "by its author");
  assert.deepEqual(search({ threads, groups: [] }, "loaf").results, [], "without the offers nothing of them is found");
});

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const pathsOf = ({ me, keyFile }: NewUser): Paths => ({
  meDir: me,
  keyFile,
  connectionsDir: tempDir("connections"),
  membersDir: tempDir("members"),
});

function nntp2(paths: Paths, ...args: string[]) {
  const result = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: {
      PATH: process.env["PATH"] ?? "",
      NNTP2_ME_DIR: paths.meDir,
      NNTP2_KEY_FILE: paths.keyFile,
      NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
    },
    input: "",
  });
  return { status: result.status, out: result.stdout.toString(), err: result.stderr.toString() };
}

const tree = (dir: string) => fs.readdirSync(dir, { recursive: true }).filter((f) => !String(f).startsWith(".git"));
const refused = (pattern: RegExp) => (e: unknown) => e instanceof Refused && pattern.test(e.message);
const wrong = (pattern: RegExp) => (e: unknown) => e instanceof WrongInput && pattern.test(e.message);
const contentOf = (key: string) => key.split("/").slice(0, 2).join("/");

test("offer create refuses what is no offer with exit 2 and writes nothing, and offer edit changes only the state", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const before = tree(user.me);
  const long = "a".repeat(101);
  for (const [args, message] of [
    [["swap", "--title", "A tin"], /one of give, lend, help, teach/],
    [["--title", "A tin"], /usage/],
    [["lend"], /needs a title/],
    [["lend", "--title", " "], /needs a title/],
    [["lend", "--title", long], /at most 100 characters/],
    [["lend", "--title", "A tin", "--until", "2020-01-01T00:00:00Z"], /later than now/],
    [["lend", "--title", "A tin", "--until", "soon"], /must be a time/],
    // It would be read in the zone of this computer.
    [["lend", "--title", "A tin", "--until", "2999-01-03T23:59:59"], /must be a time/],
  ] as [string[], RegExp][]) {
    const tried = nntp2(paths, "offer", "create", ...args);
    assert.equal(tried.status, 2, `${args.join(" ")}: ${tried.err}`);
    assert.match(tried.err, message);
  }
  assert.deepEqual(tree(user.me), before);

  const made = nntp2(paths, "offer", "create", "lend", "--title", "A bread tin, two pound", "-m", "Collect it. #tins");
  assert.equal(made.status, 0, made.err);
  const key = made.out.split("\n")[0]!;
  const listed = nntp2(paths, "offer", "list", "--kind", "lend");
  assert.match(listed.out, /^lend {2}philLapsley {2}available {2}\S+\n\| A bread tin, two pound\n$/, listed.err);
  assert.match(nntp2(paths, "offer", "list", "--kind", "give").out, /^No offers here/);
  assert.equal((await run(offerList, paths, { tag: "tins" })).offers.length, 1);
  assert.equal((await run(offerList, paths, { tag: "rye" })).offers.length, 0);
  const { changes } = await run(repositoryChanges, paths);
  assert.ok(changes.some((c) => c.what === 'your offer "A bread tin, two pound"'));

  const ref = contentOf(key);
  assert.equal(nntp2(paths, "offer", "edit", ref).status, 2, "neither option");
  assert.equal(nntp2(paths, "offer", "edit", ref, "--available", "perhaps").status, 2);
  assert.equal(nntp2(paths, "offer", "edit", ref, "--until", "2020-01-01T00:00:00Z").status, 2);
  await assert.rejects(
    run(offerEdit, paths, { ref: `${brian.publicKey}/${"b".repeat(32)}`, available: false }),
    refused(/only your own/),
  );
  const post = await run(postCreate, paths, { text: "A post." });
  await assert.rejects(run(offerEdit, paths, { ref: contentOf(post.key), available: false }), refused(/not an offer/));

  const until = new Date(Date.now() + 86_400_000).toISOString().replace(/\.\d+Z$/, "Z");
  const off = await run(offerEdit, paths, { ref, available: false });
  assert.equal(off.key, `${ref}/2`);
  const view = (feed: typeof off.feed) => {
    const { item, kind, state, until: last } = feed.offers[0]!;
    return [item.title, item.text, item.tags, kind, state, last];
  };
  const same = ["A bread tin, two pound", "Collect it. #tins", ["tins"], "lend"];
  assert.deepEqual(view(off.feed), [...same, "unavailable", undefined]);
  assert.deepEqual(view((await run(offerEdit, paths, { ref, until })).feed), [...same, "unavailable", until]);
  assert.deepEqual(view((await run(offerEdit, paths, { ref, available: true })).feed), [...same, "available", until]);
  const edited = nntp2(paths, "offer", "edit", ref, "--until", "none", "--available", "no");
  assert.equal(edited.status, 0, edited.err);
  assert.deepEqual(view(await run(feedShow, paths)), [...same, "unavailable", undefined]);

  // `item edit` changes the words, and keeps what makes it an offer and how it stands.
  await run(offerEdit, paths, { ref, until });
  const reworded = await run(itemEdit, paths, { ref, title: "A bread tin", text: "Come and get it." });
  assert.deepEqual(view(reworded.feed), ["A bread tin", "Come and get it.", [], "lend", "unavailable", until]);
  assert.deepEqual(reworded.feed.threads.length, 1, "only the post is in a thread");
  await assert.rejects(run(itemEdit, paths, { ref, title: "", text: "x" }), refused(/needs a title/));
  await assert.rejects(run(itemEdit, paths, { ref, title: long, text: "x" }), refused(/at most 100/));

  // An ended offer is listed only when asked for.
  const brief = await run(offerCreate, paths, { kind: "give", title: "Starter", until });
  const file = path.join(user.me, `${brief.key}.txt`);
  const next = await writeItem(user.identity, {
    id: brief.key.split("/")[1]!,
    version: 2,
    title: "Starter",
    feed: "offers",
    offer: "give",
    until: "2026-01-01T00:00:00Z",
    body: text(""),
  });
  fs.writeFileSync(file.replace(/1\.txt$/, "2.txt"), next.raw);
  assert.deepEqual(
    (await run(offerList, paths)).offers.map((o) => o.item.title),
    ["A bread tin"],
  );
  assert.deepEqual(
    (await run(offerList, paths, { ended: "true" })).offers.map((o) => [o.item.title, o.state]),
    [
      ["Starter", "ended"],
      ["A bread tin", "unavailable"],
    ],
  );
  assert.match(nntp2(paths, "offer", "list", "--ended").out, /^give {2}philLapsley {2}ended 2026-01-01T00:00:00Z /);
});

test("a switch keeps the images of an offer, and an offer cannot link to something private", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const image = { data: Buffer.from(IMAGES.png).toString("base64"), alt: "a tin" };
  const made = await run(offerCreate, paths, { kind: "lend", title: "A tin", images: [image] });
  const files = made.feed.offers[0]!.item.files;
  assert.equal(files.length, 1);
  const off = await run(offerEdit, paths, { ref: contentOf(made.key), available: false });
  assert.deepEqual([off.feed.offers[0]!.state, off.feed.offers[0]!.item.files], ["unavailable", files]);

  const secret = await run(postCreate, paths, { text: "Only for me", private: true });
  const before = tree(user.me);
  const link = `[that](nntp2:${contentOf(secret.key)})`;
  await assert.rejects(
    run(offerCreate, paths, { kind: "lend", title: "B", text: link }),
    wrong(/public cannot have a link to something private/),
  );
  assert.deepEqual(tree(user.me), before);
});

test("an answer cannot be edited, and a post of another tool in the wrong feed can, and stays a post", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const put = (made: { key: { author: string; id: string }; raw: Bytes }) => {
    const dir = path.join(user.me, made.key.author, made.key.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "1.txt"), made.raw);
  };
  const id = "c".repeat(32);
  const keen = await writeItem(user.identity, {
    type: ANSWER_TYPE,
    refs: [{ author: brian.publicKey, id: "b".repeat(32) }],
    body: text("interested"),
  });
  put(keen);
  await assert.rejects(run(itemEdit, paths, { ref: keen.key.id, text: "yes" }), refused(/an answer cannot be edited/));

  for (const feed of ["offers", "photos"]) {
    const headers = { id, version: "1", type: "text/markdown", created: "2026-12-01T00:00:00Z", title: "Mine", feed };
    const all = Object.entries(headers).map(([key, value]) => ({ key, value }));
    put({ key: { author: user.identity.publicKey, id }, raw: await writeSigned(user.identity, all, text("Words.")) });
    const edited = await run(itemEdit, paths, { ref: id, text: "Better." });
    const { threads, offers, photos } = edited.feed;
    assert.deepEqual(
      [offers, photos, threads.map((t) => [t.item?.title, t.item?.text])],
      [[], [], [["Mine", "Better."]]],
    );
    fs.rmSync(path.join(user.me, user.identity.publicKey, id), { recursive: true });
  }
});

// Two made in one second come in the order of their ids, so each is found by its kind.
const isTeach = ({ kind }: OfferView) => kind === "teach";
const isLend = ({ kind }: OfferView) => kind === "lend";

test("Brian is interested in what Phil teaches, sees the state Phil last published, and can reply and search", async () => {
  const [philUser, brianUser] = await Promise.all([setUpUser("philLapsley"), setUpUser("brianKantor")]);
  const [philAt, brianAt] = [pathsOf(philUser), pathsOf(brianUser)];
  const publishOf = (user: NewUser) => publish(user.me, user.keyFile);
  await run(connectionCreate, brianAt, { location: philUser.url });
  const teach = await run(offerCreate, philAt, { kind: "teach", title: "Shaping a loaf", text: "At my place." });
  const lend = await run(offerCreate, philAt, { kind: "lend", title: "A bread tin, two pound" });
  const post = await run(postCreate, philAt, { text: "A post." });
  await publishOf(philUser);
  const pulled = async () => {
    await run(connectionPull, brianAt);
    return run(feedShow, brianAt);
  };
  const first = await pulled();
  assert.deepEqual(
    new Set(first.offers.map((o) => `${o.item.title}, ${o.state}, ${o.readsYou}`)),
    new Set(["A bread tin, two pound, available, false", "Shaping a loaf, available, false"]),
    "Phil does not read Brian yet",
  );
  assert.equal(first.threads.length, 1);

  // Each refusal is for what was given, and writes nothing.
  const before = tree(brianUser.me);
  const [teachRef, lendRef] = [contentOf(teach.key), contentOf(lend.key)];
  await assert.rejects(run(answerCreate, brianAt, { ref: lendRef, word: "interested" }), wrong(/help or of teaching/));
  await assert.rejects(
    run(answerCreate, brianAt, { ref: contentOf(post.key), word: "interested" }),
    wrong(/help or of teaching/),
  );
  await assert.rejects(
    run(answerCreate, brianAt, { ref: `${phil.publicKey}/${"b".repeat(32)}`, word: "interested" }),
    wrong(/do not have that/),
  );
  await assert.rejects(run(answerCreate, philAt, { ref: teachRef, word: "interested" }), wrong(/your own offer/));
  for (const args of [[teachRef, "yes"], [teachRef, "keen"], [teachRef], [lendRef, "interested"]]) {
    assert.equal(nntp2(brianAt, "answer", "create", ...args).status, 2, args.join(" "));
  }
  assert.equal(nntp2(philAt, "answer", "create", teachRef, "interested").status, 2);
  assert.deepEqual(tree(brianUser.me), before);

  // One item, then its next version, and none after it is taken back.
  const keen = await run(answerCreate, brianAt, { ref: teach.key, word: "interested" });
  assert.deepEqual(keen.feed.offers.find(isTeach)!.interested, {
    count: 1,
    mine: true,
    names: ["brianKantor"],
    people: [brianUser.identity.publicKey],
  });
  const again = await run(answerCreate, brianAt, { ref: teachRef, word: "interested" });
  assert.equal(again.key, `${contentOf(keen.key)}/2`);
  assert.equal(again.feed.offers.find(isTeach)!.interested!.count, 1);
  const changes = await run(repositoryChanges, brianAt);
  assert.ok(changes.changes.some((c) => c.what === 'your answer "interested"'));
  const back = await run(answerRemove, brianAt, { ref: teachRef });
  assert.deepEqual([back.removed, back.sent, back.offers.find(isTeach)!.interested!.count], [1, "no", 0]);
  assert.equal((await run(answerRemove, brianAt, { ref: teachRef })).removed, 0);
  assert.equal(fs.existsSync(path.join(brianUser.me, contentOf(keen.key))), false);

  // Phil reads Brian, and sees who is interested after a fetch.
  await run(answerCreate, brianAt, { ref: teachRef, word: "interested" });
  const said = await run(replyCreate, brianAt, { ref: teach.key, text: "Which flour?" });
  await run(reactionCreate, brianAt, { ref: teach.key, emoji: "👍" });
  assert.deepEqual(
    said.feed.offers.find(isTeach)!.replies.map((r) => r.item?.text),
    ["Which flour?"],
  );
  await publishOf(brianUser);
  await run(connectionCreate, philAt, { location: brianUser.url });
  await run(connectionPull, philAt);
  const philSees = (await run(offerList, philAt, { kind: "teach" })).offers[0]!;
  assert.deepEqual([philSees.interested!.names, philSees.interested!.mine], [["brianKantor"], false]);
  assert.deepEqual([philSees.replies.length, philSees.replies[0]!.reactions], [1, []]);
  assert.match(nntp2(philAt, "offer", "list", "--kind", "teach").out, / {2}1 interested {2}/);
  await run(replyCreate, philAt, { ref: lend.key, text: "It fits #rye." });
  const forRye = nntp2(philAt, "offer", "list", "--tag", "rye");
  assert.match(forRye.out, /\| A bread tin, two pound\nA reply to it has #rye\.\n$/, forRye.err);

  // An offer can be marked like a post. The mark is for the version it names.
  const marksOf = async () => (await run(offerList, brianAt)).offers.find(isLend)!.trustmarks;
  await run(trustmarkCreate, brianAt, { ref: lend.key });
  const mark = { publicKey: brianUser.identity.publicKey, name: "brianKantor", mine: true };
  assert.deepEqual(await marksOf(), [mark]);

  // Brian has the version that Phil last published, until he fetches the next one.
  await run(offerEdit, philAt, { ref: lendRef, available: false });
  assert.equal((await pulled()).offers.find(isLend)!.state, "available");
  await publishOf(philUser);
  const after = await pulled();
  assert.deepEqual([after.offers.find(isLend)!.state, after.offers.find(isLend)!.readsYou], ["unavailable", true]);
  assert.deepEqual(await marksOf(), [{ ...mark, otherText: true }]);

  const found = nntp2(brianAt, "feed", "search", "tin", "--kind", "offer");
  assert.match(found.out, /^offer {2}philLapsley {2}\S+\n {2}\| A bread tin, two pound\n/, found.err);
  assert.match(nntp2(brianAt, "feed", "search", "flour").out, /^reply {2}brianKantor /);
  const linked = await run(itemFind, brianAt, { ref: lendRef });
  assert.deepEqual([linked.link.item?.kind, linked.item?.title], ["offer", "A bread tin, two pound"]);
});
