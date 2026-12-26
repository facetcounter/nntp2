/** Events, and the answers to them. See "Events" and "Answers" in docs/format.md. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ANSWER_TYPE } from "../src/answer.ts";
import { root } from "../src/config.ts";
import { eventState, inOrder, isEvent } from "../src/events.ts";
import { buildFeed, buildThreads, withTag } from "../src/feed.ts";
import { type Item, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { publish } from "../src/own/publish.ts";
import { search } from "../src/search.ts";
import { type Header, writeSigned } from "../src/signed.ts";
import { answerCreate, answerRemove } from "../src/verbs/answer.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { eventCancel, eventCreate, eventList } from "../src/verbs/event.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { itemEdit, itemFind } from "../src/verbs/item.ts";
import { offerCreate } from "../src/verbs/offer.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { repositoryChanges } from "../src/verbs/repository.ts";
import { type Paths, Refused, type Verb, WrongInput } from "../src/verbs/verb.ts";
import type { EventView, Feed } from "../src/views.ts";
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

/** An event by `who`, as our tool signs it. */
const event = (who: Identity, more: Partial<NewItem> = {}): Promise<Item> =>
  item(who, {
    title: "Bake sale",
    feed: "events",
    when: "2027-01-09T10:00:00Z",
    body: text("At the hall. #bread"),
    tags: ["bread"],
    ...more,
  });

const refTo = (to: Item) => ({ author: to.key.author, id: to.key.id });

/** An answer by `who` to `to`. */
const answer = (who: Identity, to: Item, word: string, more: Partial<NewItem> = {}): Promise<Item> =>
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

const EVENT: [string, string][] = [
  ["type", "text/markdown"],
  ["title", "Bake sale"],
  ["feed", "events"],
  ["when", "2027-01-09T10:00:00Z"],
];
const without = (name: string) => EVENT.filter(([key]) => key !== name);

const CLOCK = Date.parse("2027-01-01T00:00:00Z");
/** The feed as the tester sees it. Everyone in `names` is a connection. */
const feedOf = (items: Item[], clock = CLOCK) =>
  buildFeed(items, tester.publicKey, names, { clock, readers: new Set([phil.publicKey]) });
const titles = (feed: Feed) => feed.events.map((e) => e.item.title);
/** Who gave each answer: yes, maybe and no. */
const said = ({ yes, maybe, no }: EventView) => [yes.names, maybe.names, no.names];

test("an event is among the events and in no thread, and one that breaks a rule is an ordinary post", async () => {
  const feed = feedOf([await signed(phil, EVENT)]);
  assert.deepEqual([feed.threads, feed.offers], [[], []]);
  assert.deepEqual(
    feed.events.map((e) => [e.item.title, e.when, e.ends, e.state, e.readsYou]),
    [["Bake sale", "2027-01-09T10:00:00Z", undefined, "coming", true]],
  );

  const post = await signed(brian, [["type", "text/markdown"]], "A post.");
  for (const headers of [
    without("title"),
    without("when"),
    [...EVENT, ["when", "2027-01-10T10:00:00Z"]] as [string, string][],
    [...without("when"), ["when", "next Saturday"]] as [string, string][],
    [...without("when"), ["when", "2027-01-09T10:00:00"]] as [string, string][],
    [...EVENT, ["ref", `${post.key.author}/${post.key.id}`]] as [string, string][],
    [...without("feed"), ["feed", "other"]] as [string, string][],
    [...without("type"), ["type", "text/plain"]] as [string, string][],
  ]) {
    const plain = await signed(phil, headers);
    assert.equal(isEvent(plain), false, JSON.stringify(headers));
    const built = feedOf([post, plain]);
    assert.deepEqual(built.events, [], JSON.stringify(headers));
    const all = built.threads.flatMap((t) => [t, ...t.replies]).map((t) => t.item?.key);
    assert.ok(all.includes(`${plain.key.author}/${plain.key.id}/1`), JSON.stringify(headers));
  }
  // One that another tool signed for a few people: the format has no private events yet.
  const secret = { ...(await event(phil)), to: [tester.publicKey] };
  assert.equal(isEvent(secret), false);
  assert.deepEqual(feedOf([secret]).events, []);
  // A ghost's event is not shown, as their posts are not.
  assert.deepEqual(feedOf([await signed(stranger, EVENT)]).events, []);
});

test("an end that is not after the start and a cancellation that is no yes are ignored, and it stays an event", async () => {
  for (const [name, value] of [
    ["ends", "2027-01-09T09:00:00Z"],
    ["ends", "2027-01-09T10:00:00Z"],
    // Later as text, and the same moment.
    ["ends", "2027-01-09T12:00:00+02:00"],
    ["ends", "noon"],
    ["cancelled", "no"],
    ["cancelled", "Yes"],
  ] as [string, string][]) {
    const odd = await signed(phil, [...EVENT, [name, value]]);
    assert.deepEqual([odd.ends, odd.cancelled, isEvent(odd)], [undefined, undefined, true], `${name}: ${value}`);
    assert.equal(feedOf([odd]).events[0]!.state, "coming");
  }
  const twice = await signed(phil, [...EVENT, ["cancelled", "yes"], ["cancelled", "yes"]]);
  assert.equal(twice.cancelled, undefined);
  const off = await signed(phil, [...EVENT, ["ends", "2027-01-09T12:00:00Z"], ["cancelled", "yes"]]);
  assert.deepEqual([off.ends, off.cancelled], ["2027-01-09T12:00:00Z", true]);
});

test("the state of an event is in its latest version, and the clock makes it past", () => {
  const at = (time: string) => Date.parse(time);
  const when = "2027-01-09T10:00:00Z";
  const ends = "2027-01-09T12:00:00Z";
  assert.equal(eventState({ when }, at("2027-01-09T09:59:59Z")), "coming");
  assert.equal(eventState({ when }, at(when)), "coming", "at its own moment it is not before the clock");
  assert.equal(eventState({ when }, at("2027-01-09T10:00:01Z")), "past");
  assert.equal(eventState({ when, ends }, at("2027-01-09T11:00:00Z")), "coming", "it has started");
  assert.equal(eventState({ when, ends }, at("2027-01-09T12:00:01Z")), "past");
  assert.equal(eventState({ when, ends, cancelled: true }, at("2027-01-09T11:00:00Z")), "cancelled");
  assert.equal(eventState({ when, ends, cancelled: true }, at("2027-01-09T12:00:01Z")), "past");
  const offset = "2027-01-09T12:00:00+02:00";
  for (const clock of ["2027-01-09T09:59:59Z", when, "2027-01-09T10:00:01Z"]) {
    assert.equal(eventState({ when: offset }, at(clock)), eventState({ when }, at(clock)), clock);
  }
});

test("events are the soonest first, two at one time by when they were made, and past ones after them", async () => {
  const at = (title: string, when: string, created = "2026-12-01T00:00:00Z") => event(phil, { title, when, created });
  const all = [
    await at("later", "2027-02-01T10:00:00Z"),
    // As text this is after the one at 10:00Z, and it is an hour before it.
    await at("with an offset", "2027-01-09T11:00:00+02:00"),
    await at("second", "2027-01-09T10:00:00Z", "2026-12-03T00:00:00Z"),
    await at("first", "2027-01-09T10:00:00Z", "2026-12-02T00:00:00Z"),
    await at("long past", "2026-11-01T10:00:00Z"),
    await at("just past", "2026-12-20T10:00:00Z"),
  ];
  const order = ["with an offset", "first", "second", "later", "just past", "long past"];
  assert.deepEqual(titles(feedOf(all)), order);
  assert.deepEqual(titles(feedOf(all.toReversed())), order);
  // Two that were made in one second too have one order for every reader.
  const placed = { when: "2027-01-09T10:00:00Z", created: "2026-12-01T00:00:00Z", state: "coming" as const };
  const [a, b] = [
    { ...placed, id: "a" },
    { ...placed, id: "b" },
  ];
  assert.deepEqual(
    [[b, a].sort(inOrder), [a, b].sort(inOrder)],
    [
      [a, b],
      [a, b],
    ],
  );
});

test("each person counts once, under the latest of their answers, and only the words for an event count", async () => {
  const sale = await event(phil);
  const lesson = await item(phil, { title: "Shaping a loaf", feed: "offers", offer: "teach", body: text("") });
  const yes = await answer(brian, sale, "yes", { created: "2026-12-02T00:00:00Z" });
  const no = await answer(brian, sale, "no", { id: yes.key.id, version: 2, created: "2026-12-03T00:00:00Z" });
  const items = [sale, lesson, yes, await answer(tester, sale, "maybe"), await answer(phil, sale, "yes")];
  assert.deepEqual(said(feedOf(items).events[0]!), [["Brian", "Phil"], ["facetcounter-test"], []]);
  const changed = feedOf([...items, no]).events[0]!;
  assert.deepEqual(said(changed), [["Phil"], ["facetcounter-test"], ["Brian"]]);
  assert.deepEqual([changed.yes.mine, changed.maybe.mine, changed.no.count], [false, true, 1]);

  const wrong = feedOf([sale, lesson, await answer(brian, sale, "interested"), await answer(brian, lesson, "yes")]);
  assert.deepEqual(said(wrong.events[0]!), [[], [], []]);
  assert.equal(wrong.offers[0]!.interested!.count, 0);
  assert.deepEqual(wrong.threads, [], "an answer is no reply");

  // A word that we do not know takes back what they said, and is in none of the three.
  const late = await signed(
    brian,
    [
      ["type", ANSWER_TYPE],
      ["ref", `${sale.key.author}/${sale.key.id}`],
    ],
    "late",
  );
  assert.deepEqual(said(feedOf([sale, { ...yes, created: "2026-11-01T00:00:00Z" }, late]).events[0]!), [[], [], []]);

  // Someone the user does not read could be anyone.
  assert.equal(feedOf([sale, await answer(stranger, sale, "yes")]).events[0]!.yes.count, 0);
});

test("an answer given before an event was cancelled still shows after, and so does one to a past event", async () => {
  const sale = await event(phil);
  const off = await event(phil, { id: sale.key.id, version: 2, cancelled: true });
  const yes = await answer(brian, sale, "yes");
  const after = feedOf([sale, off, yes]).events[0]!;
  assert.deepEqual([after.state, said(after)], ["cancelled", [["Brian"], [], []]]);
  const past = feedOf([sale, off, yes], Date.parse("2027-02-01T00:00:00Z")).events[0]!;
  assert.deepEqual([past.state, said(past)], ["past", [["Brian"], [], []]]);
});

test("the replies are under the event, a reaction to one is in no list, and a tag finds it", async () => {
  const sale = await event(phil);
  const reply = await item(brian, { refs: [sale.key], body: text("I bring #rye."), tags: ["rye"] });
  const keen = await item(brian, { type: REACTION_TYPE, refs: [sale.key], body: text("👍") });
  const post = await item(brian, { body: text("A post.") });
  const feed = feedOf([sale, reply, keen, post]);
  assert.deepEqual(
    feed.threads.map((t) => t.item?.text),
    ["A post."],
  );
  assert.deepEqual(
    feed.events[0]!.replies.map((r) => r.item?.text),
    ["I bring #rye."],
  );
  assert.doesNotMatch(JSON.stringify(feed), /👍/);
  for (const [tag, count] of [
    ["bread", 1],
    ["rye", 1],
    ["tin", 0],
  ] as const) {
    assert.equal(withTag(feed, tag).events.length, count, tag);
  }
  // Whoever asks for the thread of one event gets it.
  const { threads } = buildThreads([sale, reply], tester.publicKey, names, {
    roots: [`${sale.key.author}/${sale.key.id}`],
  });
  assert.deepEqual([threads.length, threads[0]!.replies.length], [1, 1]);
});

test("nothing but an event is signed with the headers of one, and an event keeps the rules for writers", async () => {
  const good = { title: "Bake sale", feed: "events", when: "2027-01-09T10:00:00Z", body: text("") };
  const noStart = { title: good.title, feed: good.feed, body: good.body };
  const noTitle = { feed: good.feed, when: good.when, body: good.body };
  for (const [bad, message] of [
    [noStart, /needs a start/],
    [noTitle, /needs a title/],
    [{ ...good, when: "tomorrow" }, /not an RFC 3339 time/],
    [{ ...good, ends: good.when }, /ends after it starts/],
    [{ ...good, refs: [{ author: phil.publicKey, id: "b".repeat(32) }] }, /answers nothing/],
    [{ ...good, readers: [] }, /never private/],
    [{ title: "A post", when: good.when, body: text("") }, /only an event/],
    [{ title: "A post", cancelled: true as const, body: text("") }, /only an event/],
  ] as [NewItem, RegExp][]) {
    await assert.rejects(writeItem(phil, bad), message, JSON.stringify(bad));
  }
});

test("a search finds an event by its title, its text, its tag and its author, also a past one, and a reply", async () => {
  const sale = await event(phil);
  const gone = await event(phil, { title: "Mill visit", when: "2026-12-02T00:00:00Z", body: text(""), tags: [] });
  const reply = await item(brian, { refs: [sale.key], body: text("Which flour?") });
  const post = await item(brian, { body: text("The sale of my oven.") });
  const { threads, events } = feedOf([sale, gone, reply, post]);
  const found = (words: string, options = {}) =>
    search({ threads, events, groups: [] }, words, options).results.map((r) => [r.kind, r.title ?? r.line]);
  assert.deepEqual(found("sale").sort(), [
    ["event", "Bake sale"],
    ["post", "The sale of my oven."],
  ]);
  assert.deepEqual(found("sale", { kind: "event" }), [["event", "Bake sale"]]);
  assert.deepEqual(found("hall"), [["event", "Bake sale"]]);
  assert.deepEqual(found("#bread"), [["event", "Bake sale"]]);
  assert.deepEqual(found("mill"), [["event", "Mill visit"]]);
  assert.equal(found("Phil", { kind: "event" }).length, 2);
  assert.deepEqual(found("flour"), [["reply", "Which flour?"]]);
  assert.deepEqual(search({ threads, groups: [] }, "bake").results, [], "without the events nothing of them is found");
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
const refusedByState = (pattern: RegExp) => (e: unknown) => refused(pattern)(e) && !(e instanceof WrongInput);
const contentOf = (key: string) => key.split("/").slice(0, 2).join("/");
/** Writes the version `version` of an item of `user` that our verbs would not write. */
async function put(user: NewUser, key: string, version: number, fields: NewItem): Promise<void> {
  const [, id] = key.split("/") as [string, string];
  const { raw } = await writeItem(user.identity, { ...fields, id, version });
  fs.writeFileSync(path.join(user.me, user.identity.publicKey, id, `${version}.txt`), raw);
}

const [WHEN, ENDS] = ["2999-01-09T10:00:00Z", "2999-01-09T12:00:00Z"];

test("event create refuses what is no event with exit 2 and writes nothing, and a time is written in UTC", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const before = tree(user.me);
  const sale = ["--title", "Bake sale"];
  for (const [args, message] of [
    [["--when", WHEN], /needs a title/],
    [["--title", " ", "--when", WHEN], /needs a title/],
    [["--title", "a".repeat(101), "--when", WHEN], /at most 100 characters/],
    [sale, /"when" must be a time/],
    [[...sale, "--when", "Saturday"], /"when" must be a time/],
    [[...sale, "--when", "2020-01-01T00:00:00Z"], /later than now/],
    [[...sale, "--when", WHEN, "--ends", WHEN], /later than "when"/],
    [[...sale, "--when", WHEN, "--ends", "2999-01-09T09:00:00Z"], /later than "when"/],
    // Either would be read in the zone of this computer.
    [[...sale, "--when", "2999-01-09T10:00:00"], /"when" must be a time with its zone/],
    [[...sale, "--when", WHEN, "--ends", "2999-01-09T12:00:00"], /"ends" must be a time with its zone/],
    [[...sale, "--when", "2999-01-09"], /with its zone/],
    // `Date` would make each of these the day after, or later still.
    [[...sale, "--when", "2999-02-30T10:00:00Z"], /"when" is on a day that does not exist: 2999-02-30/],
    [[...sale, "--when", "2999-02-29T10:00:00Z"], /does not exist/],
    [[...sale, "--when", WHEN, "--ends", "2999-04-31T10:00:00+02:00"], /"ends" is on a day that does not exist/],
    [[...sale, "--when", "2999-01-09T24:00:00Z"], /"when" must be a time/],
    [[...sale, "--when", "9999-12-31T23:00:00-05:00"], /a year of four digits/],
  ] as [string[], RegExp][]) {
    const tried = nntp2(paths, "event", "create", ...args);
    assert.equal(tried.status, 2, `${args.join(" ")}: ${tried.err}`);
    assert.match(tried.err, message);
  }
  assert.deepEqual(tree(user.me), before);

  const offset = ["--when", "2999-01-09T12:00:00+02:00", "--ends", ENDS];
  const made = nntp2(paths, "event", "create", ...sale, ...offset, "-m", "At the hall. #bread");
  assert.equal(made.status, 0, made.err);
  const listed = nntp2(paths, "event", "list");
  const head = `${WHEN} to ${ENDS}  philLapsley  coming  yes 0, maybe 0, no 0  ${made.out.split("\n")[0]!}`;
  assert.equal(listed.out, `${head}\n| Bake sale\n`, listed.err);
  assert.equal((await run(eventList, paths, { tag: "bread" })).events.length, 1);
  assert.match(nntp2(paths, "event", "list", "--tag", "rye").out, /^No events here/);
  const { changes } = await run(repositoryChanges, paths);
  assert.ok(changes.some((c) => c.what === 'your event "Bake sale"'));
});

test("event cancel writes the next version once, and item edit keeps the start and the cancellation", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const made = await run(eventCreate, paths, {
    title: "Bake sale",
    when: WHEN,
    ends: ENDS,
    text: "At the hall. #bread",
  });
  const ref = contentOf(made.key);
  const view = ({ events: [e] }: Pick<Feed, "events">) =>
    [e!.item.title, e!.item.text, e!.item.tags, e!.when, e!.ends, e!.state] as unknown[];

  // `item edit` changes the words and the end, and has no way to move the start.
  const later = "2999-01-09T13:00:00Z";
  const longer = nntp2(paths, "item", "edit", ref, "--ends", "2999-01-09T15:00:00+02:00");
  assert.equal(longer.status, 0, longer.err);
  const same = ["At the hall. #bread", ["bread"], WHEN];
  assert.deepEqual(view(await run(feedShow, paths)), ["Bake sale", ...same, later, "coming"], "the text stays");
  assert.equal(nntp2(paths, "item", "edit", ref, "-m", "x", "--when", later).status, 2);
  for (const ends of [WHEN, "2999-01-09T14:00:00", "noon"]) {
    assert.equal(nntp2(paths, "item", "edit", ref, "--ends", ends).status, 2, ends);
  }
  await assert.rejects(run(itemEdit, paths, { ref, title: "", text: "x" }), refused(/needs a title/));
  assert.deepEqual(view(await run(feedShow, paths)), ["Bake sale", ...same, later, "coming"]);

  const id = ref.split("/")[1]!;
  const off = await run(eventCancel, paths, { ref: id });
  assert.equal(off.key, `${ref}/3`);
  assert.deepEqual(view(off.feed), ["Bake sale", ...same, later, "cancelled"]);
  await assert.rejects(run(eventCancel, paths, { ref }), refused(/cancelled already/));
  const reworded = await run(itemEdit, paths, { ref, title: "No bake sale", text: "", ends: null });
  assert.deepEqual(view(reworded.feed), ["No bake sale", "", [], WHEN, undefined, "cancelled"]);

  await assert.rejects(
    run(eventCancel, paths, { ref: `${brian.publicKey}/${"b".repeat(32)}` }),
    refused(/only your own/),
  );
  await assert.rejects(run(eventCancel, paths, { ref: "b".repeat(32) }), refused(/you have no content/));
  const post = await run(postCreate, paths, { text: "A post." });
  await assert.rejects(run(eventCancel, paths, { ref: contentOf(post.key) }), refused(/not an event/));
  await assert.rejects(
    run(itemEdit, paths, { ref: contentOf(post.key), text: "x", ends: ENDS }),
    wrong(/only an event/),
  );

  // One that is past cannot be cancelled, and is listed only when asked for.
  const old = await run(eventCreate, paths, { title: "Mill visit", when: WHEN });
  const past = { title: "Mill visit", feed: "events", when: "2026-01-01T10:00:00Z", body: text("") };
  await put(user, old.key, 2, past);
  await assert.rejects(run(eventCancel, paths, { ref: contentOf(old.key) }), refused(/is past/));
  assert.deepEqual(titles(await run(feedShow, paths)), ["No bake sale", "Mill visit"]);
  assert.deepEqual(
    (await run(eventList, paths)).events.map((e) => e.item.title),
    ["No bake sale"],
  );
  assert.match(nntp2(paths, "event", "list", "--past").out, /\n2026-01-01T10:00:00Z {2}philLapsley {2}past {2}/);
});

test("cancelling keeps the images of an event, and an event cannot link to something private", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const image = { data: Buffer.from(IMAGES.png).toString("base64"), alt: "a cake" };
  const made = await run(eventCreate, paths, { title: "Bake sale", when: WHEN, images: [image] });
  const { files } = made.feed.events[0]!.item;
  assert.equal(files.length, 1);
  const off = (await run(eventCancel, paths, { ref: contentOf(made.key) })).feed.events[0]!;
  assert.deepEqual([off.state, off.item.files], ["cancelled", files]);

  const secret = await run(postCreate, paths, { text: "Only for me", private: true });
  const before = tree(user.me);
  const link = `[that](nntp2:${contentOf(secret.key)})`;
  await assert.rejects(
    run(eventCreate, paths, { title: "B", when: WHEN, text: link }),
    wrong(/cannot be to something private/),
  );
  assert.deepEqual(tree(user.me), before);
});

test("a post of another tool among the events that has no start can be edited, and stays a post", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const post = await signed(user.identity, without("when"));
  const dir = path.join(user.me, post.key.author, post.key.id);
  fs.mkdirSync(dir, { recursive: true });
  const headers = [["id", post.key.id], ["version", "1"], ["created", "2026-12-01T00:00:00Z"], ...without("when")].map(
    ([key, value]) => ({ key: key!, value: value! }),
  );
  fs.writeFileSync(path.join(dir, "1.txt"), await writeSigned(user.identity, headers, text("Words.")));
  const { feed } = await run(itemEdit, paths, { ref: post.key.id, text: "Better." });
  assert.deepEqual([feed.events, feed.threads.map((t) => t.item?.text)], [[], ["Better."]]);
});

test("an event that answers something, as a date of an offer does, is not edited, and nothing is written", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const lesson = contentOf((await run(offerCreate, paths, { kind: "teach", title: "Shaping a loaf" })).key);
  const id = "d".repeat(32);
  const headers = [
    ["id", id],
    ["version", "1"],
    ["created", "2026-12-01T00:00:00Z"],
    ...without("when"),
    ["when", WHEN],
    ["ref", lesson],
    ["thread", lesson],
  ].map(([key, value]) => ({ key: key!, value: value! }));
  const dir = path.join(user.me, user.identity.publicKey, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "1.txt"), await writeSigned(user.identity, headers, text("Bring an apron.")));
  const tried = nntp2(paths, "item", "edit", id, "-m", "Bring two aprons.");
  assert.deepEqual([tried.status, /cannot be edited yet/.test(tried.err)], [1, true], tried.err);
  assert.deepEqual(fs.readdirSync(dir), ["1.txt"]);
});

test("the end of a past event cannot be changed, and its words can", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const { key } = await run(eventCreate, paths, { title: "Mill visit", when: WHEN });
  const [when, ends] = ["2026-01-01T10:00:00Z", "2026-01-01T12:00:00Z"];
  await put(user, key, 2, { title: "Mill visit", feed: "events", when, ends, body: text("") });
  const ref = contentOf(key);
  const before = tree(user.me);
  for (const end of [ENDS, "none"]) {
    const tried = nntp2(paths, "item", "edit", ref, "--ends", end);
    assert.deepEqual([tried.status, /past, so its end cannot be changed/.test(tried.err)], [1, true], tried.err);
  }
  assert.deepEqual(tree(user.me), before);
  const after = (await run(itemEdit, paths, { ref, text: "It was good." })).feed.events[0]!;
  assert.deepEqual([after.item.text, after.when, after.ends, after.state], ["It was good.", when, ends, "past"]);
});

test("Brian answers Phil's event, changes the answer, and sees it cancelled with the answers still there", async () => {
  const [philUser, brianUser] = await Promise.all([setUpUser("philLapsley"), setUpUser("brianKantor")]);
  const [philAt, brianAt] = [pathsOf(philUser), pathsOf(brianUser)];
  const publishOf = (user: NewUser) => publish(user.me, user.keyFile);
  await run(connectionCreate, brianAt, { location: philUser.url });
  const sale = contentOf((await run(eventCreate, philAt, { title: "Bake sale", when: WHEN, ends: ENDS })).key);
  const lesson = contentOf((await run(offerCreate, philAt, { kind: "teach", title: "Shaping a loaf" })).key);
  const old = await run(eventCreate, philAt, { title: "Mill visit", when: WHEN });
  await put(philUser, old.key, 2, {
    title: "Mill visit",
    feed: "events",
    when: "2026-01-01T10:00:00Z",
    body: text(""),
  });
  await publishOf(philUser);
  const pulled = async () => {
    await run(connectionPull, brianAt);
    return run(feedShow, brianAt);
  };
  const first = await pulled();
  assert.deepEqual([titles(first), first.threads], [["Bake sale", "Mill visit"], []]);

  const before = tree(brianUser.me);
  for (const [ref, word, message] of [
    [sale, "interested", /yes, no or maybe/],
    [lesson, "yes", /answered with "interested"/],
    [`${phil.publicKey}/${"b".repeat(32)}`, "yes", /do not have that/],
  ] as const) {
    await assert.rejects(run(answerCreate, brianAt, { ref, word }), wrong(message));
    assert.equal(nntp2(brianAt, "answer", "create", ref, word).status, 2, word);
  }
  // Nothing is wrong with what was typed here, so the command exits with 1, as `event cancel` does.
  const late = { ref: contentOf(old.key), word: "yes" };
  await assert.rejects(run(answerCreate, brianAt, late), refusedByState(/that event is past/));
  assert.equal(nntp2(brianAt, "answer", "create", late.ref, late.word).status, 1);
  assert.deepEqual(tree(brianUser.me), before);

  const yes = nntp2(brianAt, "answer", "create", sale, "yes");
  assert.equal(yes.status, 0, yes.err);
  const no = await run(answerCreate, brianAt, { ref: sale, word: "no" });
  assert.equal(no.key, yes.out.split("\n")[0]!.replace(/1$/, "2"), "one item, with two versions");
  assert.deepEqual(said(no.feed.events[0]!), [[], [], ["brianKantor"]]);
  assert.equal((await run(answerRemove, brianAt, { ref: sale })).events[0]!.no.count, 0);
  await run(answerCreate, brianAt, { ref: sale, word: "maybe" });
  await run(replyCreate, brianAt, { ref: `${sale}/1`, text: "Which hall?" });
  await run(reactionCreate, brianAt, { ref: `${sale}/1`, emoji: "👍" });
  await publishOf(brianUser);

  // The host may say that they are coming.
  await run(connectionCreate, philAt, { location: brianUser.url });
  await run(connectionPull, philAt);
  const host = (await run(answerCreate, philAt, { ref: sale, word: "yes" })).feed.events[0]!;
  assert.deepEqual([said(host), host.yes.mine, host.replies.length], [[["philLapsley"], ["brianKantor"], []], true, 1]);
  await run(eventCancel, philAt, { ref: sale });
  await publishOf(philUser);

  const after = (await pulled()).events[0]!;
  assert.deepEqual(
    [after.state, said(after), after.readsYou],
    ["cancelled", [["philLapsley"], ["brianKantor"], []], true],
  );
  await assert.rejects(
    run(answerCreate, brianAt, { ref: sale, word: "yes" }),
    refusedByState(/that event is cancelled/),
  );
  assert.match(nntp2(brianAt, "event", "list").out, / {2}cancelled {2}yes 1, maybe 1, no 0 {2}/);

  const found = nntp2(brianAt, "feed", "search", "bake", "--kind", "event");
  assert.match(found.out, /^event {2}philLapsley {2}\S+\n {2}\| Bake sale\n/, found.err);
  const linked = await run(itemFind, brianAt, { ref: sale });
  assert.deepEqual([linked.link.item?.kind, linked.item?.title], ["event", "Bake sale"]);
});
