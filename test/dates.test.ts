/** Events of an offer to teach, which its card calls dates. See rule 3 for writers under "Events" in docs/format.md. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ANSWER_TYPE } from "../src/answer.ts";
import { root } from "../src/config.ts";
import { buildFeed, linkViews } from "../src/feed.ts";
import { type Item, type NewItem, readItem, writeItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { MESSAGE_TYPE } from "../src/message.ts";
import { publish } from "../src/own/publish.ts";
import { type Header, writeSigned } from "../src/signed.ts";
import { answerCreate } from "../src/verbs/answer.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { eventCancel, eventCreate, isEventIn } from "../src/verbs/event.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { offerCreate, offerEdit } from "../src/verbs/offer.ts";
import { postCreate } from "../src/verbs/post.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { repositoryChanges } from "../src/verbs/repository.ts";
import type { Paths, Verb } from "../src/verbs/verb.ts";
import type { Feed } from "../src/views.ts";
import { IMAGES } from "./images.ts";
import { type NewUser, setUpUser, tempDir } from "./helpers.ts";

const text = (s: string): Bytes => new TextEncoder().encode(s);
const [brian, phil, tester] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
const names = new Map([
  [brian.publicKey, "Brian"],
  [phil.publicKey, "Phil"],
]);
const CLOCK = Date.parse("2027-01-01T00:00:00Z");
const feedOf = (items: Item[]) => buildFeed(items, tester.publicKey, names, { clock: CLOCK });

const item = async (who: Identity, fields: NewItem): Promise<Item> => readItem((await writeItem(who, fields)).raw);
const offer = (who: Identity, kind: string, more: Partial<NewItem> = {}): Promise<Item> =>
  item(who, { title: "Shaping a loaf", feed: "offers", offer: kind, body: text(""), ...more });
const refTo = ({ key }: Item) => ({ author: key.author, id: key.id });
const idOf = ({ key }: Item) => `${key.author}/${key.id}`;
/** A date by `who` that names `of`, as our tool signs it. */
const date = (who: Identity, of: Item, when = "2027-01-09T10:00:00Z", more: Partial<NewItem> = {}): Promise<Item> =>
  item(who, {
    title: "Shaping a loaf",
    feed: "events",
    when,
    refs: [refTo(of)],
    thread: refTo(of),
    body: text(""),
    ...more,
  });

let ids = 0;
/** A date by `who` that names each of `refs`, as another tool could sign it: `writeItem` would refuse some. */
async function signed(who: Identity, refs: string[], thread?: string): Promise<Item> {
  const all: Header[] = [
    ["id", (++ids).toString(16).padStart(32, "0")],
    ["version", "1"],
    ["created", "2026-12-01T00:00:00Z"],
    ["type", "text/markdown"],
    ["title", "A Saturday"],
    ...refs.map((ref) => ["ref", ref]),
    ...(thread === undefined ? [] : [["thread", thread]]),
    ["feed", "events"],
    ["when", "2027-01-09T10:00:00Z"],
  ].map(([key, value]) => ({ key: key!, value: value! }));
  return readItem(await writeSigned(who, all, text("Words.")));
}

test("an event that names a teach by its own author is a date of it, in the events and in no thread", async () => {
  const lesson = await offer(phil, "teach");
  const saturday = await date(phil, lesson);
  const reply = await item(brian, { refs: [refTo(saturday)], thread: refTo(saturday), body: text("May I bring rye?") });
  for (const items of [
    [lesson, saturday, reply],
    [reply, saturday, lesson],
  ]) {
    const feed = feedOf(items);
    assert.deepEqual(feed.threads, []);
    assert.equal(feed.events.length, 1);
    assert.deepEqual(feed.events[0]!.offer, { ref: idOf(lesson), title: "Shaping a loaf" });
    assert.deepEqual(
      feed.events[0]!.replies.map((r) => r.item?.text),
      ["May I bring rye?"],
    );
    assert.deepEqual([feed.offers[0]!.dates, feed.offers[0]!.replies], [feed.events, []]);
  }
  const link = linkViews([lesson, saturday], tester.publicKey, names)(refTo(saturday), false);
  assert.equal(link.item?.kind, "event");
});

test("one that names anything else, two things, or its offer in only one way is an ordinary reply", async () => {
  const lesson = await offer(phil, "teach");
  const post = await item(phil, { body: text("A post.") });
  const [help, theirs] = [await offer(phil, "help"), await offer(brian, "teach")];
  const all = [lesson, post, help, theirs];
  const cases: [string, Item][] = [
    ["a help", await signed(phil, [idOf(help)], idOf(help))],
    ["a post", await signed(phil, [idOf(post)], idOf(post))],
    ["an offer by someone else", await signed(phil, [idOf(theirs)], idOf(theirs))],
    ["two", await signed(phil, [idOf(lesson), idOf(post)], idOf(lesson))],
    ["a version", await signed(phil, [`${idOf(lesson)}/1`], idOf(lesson))],
    ["no thread", await signed(phil, [idOf(lesson)])],
    ["another thread", await signed(phil, [idOf(lesson)], idOf(post))],
  ];
  for (const [name, plain] of cases) {
    const feed = feedOf([...all, plain]);
    assert.deepEqual(feed.events, [], name);
    assert.deepEqual(
      feed.offers.map((o) => o.dates?.length ?? 0),
      [0, 0, 0],
      name,
    );
    const replies = [...feed.offers, ...feed.threads].flatMap((t) => t.replies.map((r) => r.item?.key));
    assert.deepEqual(replies, [`${idOf(plain)}/1`], name);
  }
  // A message is taken out of the feed. What the reply names is here all the same, and is no offer.
  const message = { ...post, type: MESSAGE_TYPE, to: [tester.publicKey] };
  assert.deepEqual(feedOf([message, await signed(phil, [idOf(post)], idOf(post))]).events, []);
});

test("an offer has the dates that are not past, the soonest first, and only a teach has any", async () => {
  const lesson = await offer(phil, "teach");
  const dates = [
    await date(phil, lesson, "2027-02-01T10:00:00Z", { title: "third" }),
    await date(phil, lesson, "2026-12-01T10:00:00Z", { title: "past" }),
    await date(phil, lesson, "2027-01-20T10:00:00Z", { title: "off", cancelled: true }),
    // As text this is after the first of February, and it is before the others.
    await date(phil, lesson, "2027-01-09T11:00:00+02:00", { title: "first" }),
  ];
  const own = await item(phil, { title: "Bake sale", feed: "events", when: "2027-01-10T10:00:00Z", body: text("") });
  const feed = feedOf([lesson, await offer(phil, "help"), own, ...dates]);
  const teach = feed.offers.find((o) => o.kind === "teach")!;
  assert.deepEqual(
    teach.dates!.map((d) => [d.item.title, d.state]),
    [
      ["first", "coming"],
      ["off", "cancelled"],
      ["third", "coming"],
    ],
  );
  assert.equal(feed.offers.find((o) => o.kind === "help")!.dates, undefined);
  assert.equal(feed.events.length, 5, "the past one and the one of its own are among the events");
  assert.equal(feed.events.find((e) => e.item.title === "Bake sale")!.offer, undefined);
});

test("a date of an offer that is not here is an event on its own, and makes no placeholder", async () => {
  const lesson = await offer(phil, "teach");
  const feed = feedOf([await date(phil, lesson)]);
  assert.deepEqual([feed.threads, feed.offers], [[], []]);
  assert.deepEqual(feed.events[0]!.offer, { ref: idOf(lesson) });
});

test("a verb takes an offer that it cannot open for one that is not here, as the feed does", async () => {
  const lesson = await offer(phil, "teach");
  const saturday = await date(phil, lesson);
  const sealed = { ...lesson, type: "application/x-nntp2-private" };
  assert.equal(await isEventIn(saturday, () => Promise.resolve([sealed])), true);
  assert.equal(feedOf([sealed, saturday]).events.length, 1);
  assert.equal(await isEventIn(saturday, async () => [await offer(phil, "help")]), false);
});

test("the answers to two dates are counted apart, and interest in the offer in neither", async () => {
  const lesson = await offer(phil, "teach");
  const [first, second] = [await date(phil, lesson), await date(phil, lesson, "2027-01-16T10:00:00Z")];
  const answer = (to: Item, word: string) => item(brian, { type: ANSWER_TYPE, refs: [refTo(to)], body: text(word) });
  const feed = feedOf([
    lesson,
    first,
    second,
    await answer(first, "yes"),
    await answer(second, "maybe"),
    await answer(lesson, "interested"),
  ]);
  const { dates, interested } = feed.offers[0]!;
  assert.deepEqual(
    dates!.map((d) => [d.yes.names, d.maybe.names, d.no.names]),
    [
      [["Brian"], [], []],
      [[], ["Brian"], []],
    ],
  );
  assert.deepEqual(interested!.names, ["Brian"]);
});

test("writeItem signs no date that names someone else's offer, a version, or two things", async () => {
  const [lesson, theirs] = [await offer(phil, "teach"), await offer(brian, "teach")];
  for (const more of [
    { refs: [refTo(theirs)], thread: refTo(theirs) },
    { refs: [lesson.key] },
    { refs: [refTo(lesson), refTo(theirs)] },
    { thread: refTo(theirs) },
  ]) {
    await assert.rejects(date(phil, lesson, undefined, more), /an event answers nothing/);
  }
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
const contentOf = (key: string) => key.split("/").slice(0, 2).join("/");
const [FIRST, SECOND] = ["2999-01-09T10:00:00Z", "2999-01-16T10:00:00Z"];
/** Writes the version `version` of an item of `user` that our verbs would not write. */
async function put(user: NewUser, key: string, version: number, fields: NewItem): Promise<void> {
  const [, id] = key.split("/") as [string, string];
  const { raw } = await writeItem(user.identity, { ...fields, id, version });
  fs.writeFileSync(path.join(user.me, user.identity.publicKey, id, `${version}.txt`), raw);
}

test("event create --offer refuses what takes no date with exit 2 and writes nothing", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const make = async (kind: string) => contentOf((await run(offerCreate, paths, { kind, title: kind })).key);
  const [gone, ended, help] = [await make("teach"), await make("teach"), await make("help")];
  await run(offerEdit, paths, { ref: gone, available: false });
  await put(user, ended, 2, {
    title: "Old lesson",
    feed: "offers",
    offer: "teach",
    until: "2026-01-01T00:00:00Z",
    body: text(""),
  });
  const post = contentOf((await run(postCreate, paths, { text: "A post." })).key);
  const lesson = await make("teach");
  const before = tree(user.me);
  for (const [args, message] of [
    [["--offer", `${brian.publicKey}/${"b".repeat(32)}`], /only to your own/],
    [["--offer", "b".repeat(32)], /you have no content/],
    [["--offer", "nope"], /"offer" must be/],
    [["--offer", help], /only an offer to teach can have events/],
    [["--offer", post], /only an offer to teach can have events/],
    [["--offer", gone], /not available/],
    [["--offer", ended], /has ended/],
    [["--offer", lesson, "--title", " "], /needs a title/],
    [[], /needs a title/],
  ] as [string[], RegExp][]) {
    const tried = nntp2(paths, "event", "create", "--when", FIRST, ...args);
    assert.deepEqual([tried.status, message.test(tried.err)], [2, true], `${args.join(" ")}: ${tried.err}`);
  }
  assert.deepEqual(tree(user.me), before);
});

test("a date is checked again once its images are cleaned, and has the title that the offer has then", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const lesson = contentOf((await run(offerCreate, paths, { kind: "teach", title: "Shaping a loaf" })).key);
  const id = lesson.split("/")[1]!;
  const teach = { title: "Shaping two loaves", feed: "offers", offer: "teach", body: text("") };
  /** Makes a date, and writes the next version of the offer when its image is read, which is after the first check. */
  const make = async (version: number, more: Partial<NewItem> = {}) => {
    const { raw } = await writeItem(user.identity, { ...teach, ...more, id, version });
    const image = {
      alt: "",
      get bytes() {
        fs.writeFileSync(path.join(user.me, lesson, `${version}.txt`), raw);
        return new Uint8Array(IMAGES.png);
      },
    };
    return eventCreate.run(paths, { ...eventCreate.input({ offer: lesson, when: FIRST }), images: [image] });
  };
  const { feed } = await make(2);
  assert.equal(feed.events[0]!.item.title, "Shaping two loaves");
  const before = tree(user.me);
  await assert.rejects(make(3, { available: false }), /not available/);
  assert.deepEqual(tree(user.me).sort(), [...before, `${lesson}/3.txt`].sort());
});

test("no verb takes a reply for a date, when what it names is no offer to teach", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const help = contentOf((await run(offerCreate, paths, { kind: "help", title: "Carrying" })).key);
  const post = contentOf((await run(postCreate, paths, { text: "A post." })).key);
  for (const [n, of] of [help, post].entries()) {
    const [author, id] = of.split("/") as [string, string];
    const key = `${user.identity.publicKey}/${String(n + 1).repeat(32)}`;
    fs.mkdirSync(path.join(user.me, key));
    const named = { author, id };
    await put(user, key, 1, {
      title: "A Saturday",
      feed: "events",
      when: FIRST,
      refs: [named],
      thread: named,
      body: text("Words."),
    });
    const before = tree(user.me);
    await assert.rejects(run(answerCreate, paths, { ref: key, word: "yes" }));
    await assert.rejects(run(eventCancel, paths, { ref: key }), /not an event/);
    await assert.rejects(run(itemEdit, paths, { ref: key, text: "More.", ends: SECOND }), /only an event has an end/);
    assert.deepEqual(tree(user.me), before);
  }
});

test("a date has the title of its offer or its own, both lists name it, and an edit keeps what makes it a date", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const lesson = contentOf((await run(offerCreate, paths, { kind: "teach", title: "Shaping a loaf" })).key);
  assert.doesNotMatch(nntp2(paths, "offer", "list").out, /Next event/);
  const second = await run(eventCreate, paths, { offer: lesson, when: SECOND, title: "With rye" });
  const made = nntp2(paths, "event", "create", "--offer", lesson.split("/")[1]!, "--when", FIRST, "-m", "Bring #rye.");
  assert.equal(made.status, 0, made.err);
  const first = made.out.split("\n")[0]!;
  const dates = async () => (await run(feedShow, paths)).offers[0]!.dates!;
  assert.deepEqual(
    (await dates()).map((d) => d.item.title),
    ["Shaping a loaf", "With rye"],
  );
  assert.ok(nntp2(paths, "offer", "list").out.endsWith(`| Shaping a loaf\nNext event: ${FIRST}  ${first}\n`));
  const listed = nntp2(paths, "event", "list").out;
  assert.equal(listed.match(/^\| Part of “Shaping a loaf”$/gm)?.length, 2, listed);
  const { changes } = await run(repositoryChanges, paths);
  assert.ok(changes.some((c) => c.what === 'your event "With rye"'));

  const file = (key: string, version: number) =>
    fs.readFileSync(path.join(user.me, contentOf(key), `${version}.txt`), "utf8");
  const headers = (raw: string) => raw.split("\n").filter((line) => /^(feed|when|ref|thread): /.test(line));
  const before = headers(file(first, 1));
  assert.equal(before.length, 4);
  const ends = "2999-01-09T12:00:00Z";
  const edited = nntp2(paths, "item", "edit", contentOf(first), "--title", "Baguettes", "-m", "", "--ends", ends);
  assert.equal(edited.status, 0, edited.err);
  assert.deepEqual(headers(file(first, 2)), before);
  const [now] = await dates();
  assert.deepEqual([now!.item.title, now!.item.text, now!.ends], ["Baguettes", "", ends]);

  await run(eventCancel, paths, { ref: contentOf(first) });
  assert.deepEqual(headers(file(first, 3)), before);
  assert.deepEqual(
    (await dates()).map((d) => d.state),
    ["cancelled", "coming"],
  );
  // One that is cancelled is no date to come to.
  assert.match(nntp2(paths, "offer", "list").out, new RegExp(`\nNext event: ${SECOND}  ${second.key}\n$`));

  // An offer that takes no new date keeps those it has.
  await run(offerEdit, paths, { ref: lesson, available: false });
  assert.equal((await dates()).length, 2);
});

test("removing an offer with a date to come asks first, and leaves the date as an event", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const lesson = contentOf((await run(offerCreate, paths, { kind: "teach", title: "Shaping a loaf" })).key);
  const plain = contentOf((await run(offerCreate, paths, { kind: "teach", title: "Knots" })).key);
  const only = await run(eventCreate, paths, { offer: lesson, when: FIRST });
  const before = tree(user.me);
  // Its one version is all of it.
  for (const ref of [lesson, `${lesson}/1`]) {
    const asked = nntp2(paths, "item", "remove", ref);
    assert.deepEqual([asked.status, asked.out], [1, ""], asked.err);
    assert.match(asked.err, /nothing was removed\. This offer has an event to come\..* Pass --yes/);
  }
  assert.deepEqual(tree(user.me), before);
  assert.equal((await run(itemRemove, paths, { ref: plain })).question, undefined);
  // With another version left, the offer is still there, and so there is nothing to ask.
  await run(offerEdit, paths, { ref: lesson, available: false });
  assert.equal((await run(itemRemove, paths, { ref: `${lesson}/2` })).question, undefined);
  assert.equal((await run(feedShow, paths)).offers[0]!.dates!.length, 1);

  await run(eventCreate, paths, { offer: lesson, when: SECOND });
  assert.match((await run(itemRemove, paths, { ref: lesson })).question!, /has 2 events to come/);
  const gone = nntp2(paths, "item", "remove", lesson, "--yes");
  assert.equal(gone.status, 0, gone.err);
  const feed = await run(feedShow, paths);
  assert.deepEqual([feed.offers, feed.threads, feed.events.length], [[], [], 2]);
  assert.match(nntp2(paths, "event", "list").out, /\| Part of an offer that is not here\n/);
  // It can still be edited and cancelled, and stays a date.
  await run(itemEdit, paths, { ref: contentOf(only.key), text: "Bring an apron." });
  const off = await run(eventCancel, paths, { ref: contentOf(only.key) });
  assert.deepEqual([off.feed.events[0]!.state, off.feed.events[0]!.offer], ["cancelled", { ref: lesson }]);

  // A date that is cancelled is not to come.
  const next = contentOf((await run(offerCreate, paths, { kind: "teach", title: "Ovens" })).key);
  await run(eventCancel, paths, { ref: contentOf((await run(eventCreate, paths, { offer: next, when: FIRST })).key) });
  assert.equal((await run(itemRemove, paths, { ref: next })).question, undefined);
});

test("Brian fetches two dates of Phil's lesson, answers each, and sees one cancelled", async () => {
  const [philUser, brianUser] = await Promise.all([setUpUser("philLapsley"), setUpUser("brianKantor")]);
  const [philAt, brianAt] = [pathsOf(philUser), pathsOf(brianUser)];
  await run(connectionCreate, brianAt, { location: philUser.url });
  const lesson = contentOf((await run(offerCreate, philAt, { kind: "teach", title: "Shaping a loaf" })).key);
  const [first, second] = [
    contentOf((await run(eventCreate, philAt, { offer: lesson, when: FIRST })).key),
    contentOf((await run(eventCreate, philAt, { offer: lesson, when: SECOND })).key),
  ];
  const pulled = async () => {
    await publish(philUser.me, philUser.keyFile);
    await run(connectionPull, brianAt);
    return run(feedShow, brianAt);
  };
  const said = ({ offers }: Pick<Feed, "offers">) =>
    offers[0]!.dates!.map((d) => [d.state, d.yes.names, d.maybe.names, d.no.names]);
  assert.equal((await pulled()).offers[0]!.dates!.length, 2);
  await run(answerCreate, brianAt, { ref: first, word: "yes" });
  await run(answerCreate, brianAt, { ref: second, word: "maybe" });
  assert.equal(nntp2(brianAt, "answer", "create", first, "interested").status, 2);
  await run(eventCancel, philAt, { ref: second });
  const after = await pulled();
  assert.deepEqual(said(after), [
    ["coming", ["brianKantor"], [], []],
    ["cancelled", [], ["brianKantor"], []],
  ]);
  assert.equal(nntp2(brianAt, "answer", "create", second, "yes").status, 1);
  const { feed } = await run(replyCreate, brianAt, { ref: `${first}/1`, text: "May I bring rye?" });
  assert.deepEqual([feed.offers[0]!.replies, feed.threads, feed.events[0]!.replies.length], [[], [], 1]);
});
