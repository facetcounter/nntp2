/** Messages: what makes one missing, which group it is in, and their order. See "Messages" in docs/format.md. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFeed } from "../src/feed.ts";
import { type Item, type NewItem, readItem, writeItem } from "../src/item.ts";
import { type Bytes, concat, type Identity, newIdentity } from "../src/keys.ts";
import {
  firstLocation,
  groupId,
  groupsOf,
  MAX_GROUP_TITLE,
  type Member,
  MESSAGE_TYPE,
  parseMember,
} from "../src/message.ts";
import { PRIVATE_TYPE, type Reader } from "../src/private.ts";
import { encryptionOf, seal } from "../src/seal.ts";
import { FORMAT, formatContent, InvalidFile } from "../src/signed.ts";
import { signedAt } from "./helpers.ts";

const text = (s: string) => new TextEncoder().encode(s);
const str = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const [tester, brian, phil, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
const reader = async (who: Identity): Promise<Reader> => ({
  publicKey: who.publicKey,
  encryptKey: (await encryptionOf(who)).encryptKey,
});
const locationOf = (who: Identity) => `https://example.com/${who.publicKey.slice(0, 8)}.git`;
const member = (who: Identity): Member => ({ publicKey: who.publicKey, location: locationOf(who) });
const readAs = async (who: Identity, raw: Bytes): Promise<Item> => readItem(raw, undefined, await encryptionOf(who));
const invalid = (read: Promise<unknown>, why: RegExp) =>
  assert.rejects(read, (e) => e instanceof InvalidFile && why.test(e.message));

/** A message from `from`, as `as` reads it. */
async function message(
  from: Identity,
  to: readonly Identity[],
  words: string,
  { as = from, ...more }: Partial<NewItem> & { as?: Identity } = {},
): Promise<Item> {
  const readers = await Promise.all(to.map(reader));
  const { raw } = await writeItem(from, { body: text(words), readers, members: [from, ...to].map(member), ...more });
  return readAs(as, raw);
}

const words = (group: { readonly messages: readonly { readonly latest: Item }[] } | undefined) =>
  group?.messages.map((m) => str(m.latest.body));

test("a message reads back for everyone in its group, with where each publishes", async () => {
  const { raw } = await writeItem(brian, {
    body: text("Hello, *both*."),
    readers: [await reader(phil), await reader(tester)],
    members: [member(brian), member(phil), member(tester)],
  });
  for (const who of [brian, phil, tester]) {
    const item = await readAs(who, raw);
    assert.deepEqual([item.type, str(item.body)], [MESSAGE_TYPE, "Hello, *both*."]);
    assert.deepEqual(item.members, [member(brian), member(phil), member(tester)]);
    assert.match(item.created, /\.\d{3}Z$/, "with milliseconds");
  }
  const shown = Buffer.from(raw);
  for (const hidden of ["Hello", "member", MESSAGE_TYPE, "example.com", phil.publicKey, tester.publicKey]) {
    assert.equal(shown.indexOf(hidden), -1, hidden);
  }
  assert.equal((await readAs(stranger, raw)).type, PRIVATE_TYPE);
  assert.equal((await readAs(stranger, raw)).members, undefined);
});

/** A private item by Brian whose sealed part has exactly these headers, for Brian and `to`. */
async function crafted(
  headers: readonly (readonly [string, string])[],
  to: readonly Identity[] = [phil],
  body: Bytes = text("hi"),
): Promise<Bytes> {
  const id = "a".repeat(32);
  const inner = [["nntp2", String(FORMAT)], ...headers, ...to.map((who) => ["to", who.publicKey])] as [
    string,
    string,
  ][];
  const keys = await Promise.all([brian, ...to].map(async (who) => (await reader(who)).encryptKey));
  const sealed = await seal(
    `${brian.publicKey}/${id}/1`,
    keys,
    formatContent({ headers: inner.map(([key, value]) => ({ key, value })), body }),
  );
  const outer = [
    ["nntp2", String(FORMAT)],
    ["author", brian.publicKey],
    ["id", id],
    ["version", "1"],
    ["created", "2026-12-16T09:00:00Z"],
    ["type", PRIVATE_TYPE],
  ].map(([key, value]) => ({ key: key!, value: value! }));
  const signed = formatContent({ headers: outer, body: sealed });
  return concat(text(`sig: ${await brian.sign(signed)}\n`), signed);
}

test("a message that breaks a rule is missing", async () => {
  const type = ["type", MESSAGE_TYPE] as const;
  const line = (who: Identity) => ["member", `key=${who.publicKey} location=${locationOf(who)}`] as const;
  const good = [type, line(brian), line(phil)];
  assert.equal(str((await readAs(phil, await crafted(good))).body), "hi");
  const later = [type, line(brian), ["member", `${line(phil)[1]} x-later=1`]] as const;
  assert.deepEqual((await readAs(phil, await crafted(later))).members, [member(brian), member(phil)]);
  // A thread on a message is ignored, and the message is still read.
  const threaded = await readAs(phil, await crafted([...good, ["thread", `${phil.publicKey}/${"b".repeat(32)}`]]));
  assert.equal(threaded.thread, undefined);
  assert.equal(str(threaded.body), "hi");

  const missing = async (headers: readonly (readonly [string, string])[], why: RegExp, to?: Identity[], body?: Bytes) =>
    invalid(readAs(brian, await crafted(headers, to, body)), why);
  await missing([type, line(brian)], /at least one other/, []);
  await missing([type, line(brian)], /one "member"/);
  await missing([...good, line(tester)], /one "member"/);
  await missing([...good, line(phil)], /one "member"/);
  await missing([type, line(brian), line(brian)], /one "member"/);
  await missing([type, line(brian), line(tester)], /one "member"/);
  for (const bad of ["", "phil", `key=${phil.publicKey}`, "key=phil location=x", `${line(phil)[1]} location=y`]) {
    await missing([type, line(brian), ["member", bad]], /bad "member"/);
  }
  await missing(good, /UTF-8/, undefined, new Uint8Array([0xff]));
  // The type is the same however it is written.
  await missing([["type", `${MESSAGE_TYPE.toUpperCase()}; a=b`], line(brian)], /one "member"/);

  const open = await signedAt(brian, FORMAT, [
    ["id", "a".repeat(32)],
    ["version", "1"],
    ["created", "2026-12-16T09:00:00Z"],
    ["type", MESSAGE_TYPE],
    line(brian),
  ]);
  await invalid(readItem(open), /is private/);
});

test("a message with a title, a ref or a file is read without it, and says so", async () => {
  const member = (who: Identity) => ["member", `key=${who.publicKey} location=${locationOf(who)}`] as const;
  const good = [["type", MESSAGE_TYPE], member(brian), member(phil)] as const;
  const plain = await readAs(phil, await crafted(good));
  assert.equal(plain.partly, undefined);
  const ref = `${phil.publicKey}/${"b".repeat(32)}`;
  const sealed = `${"c".repeat(64)}.sealed`;
  for (const more of [
    [["title", "Hi"]],
    [
      ["title", "Hi"],
      ["title", "Again"],
    ],
    [["ref", ref]],
    [["ref", "of a shape that is not known"]],
    [["file", "x"]],
    [["file", `${sealed} ${"d".repeat(64)}`]],
    [
      ["title", "Hi"],
      ["ref", `${ref}/1`],
      ["file", "x"],
    ],
  ] as [string, string][][]) {
    const item = await readAs(phil, await crafted([...good, ...more]));
    const said = JSON.stringify(more);
    assert.deepEqual([str(item.body), item.partly, item.title, item.refs], ["hi", true, undefined, []], said);
    assert.deepEqual(words((await groupsOf(phil.publicKey, [item]))[0]), ["hi"], said);
  }
  // Its author's tool must not take the file for one that nothing uses.
  const filed = await readAs(brian, await crafted([...good, ["file", `${sealed} ${"d".repeat(64)}`]]));
  assert.deepEqual(filed.files, [sealed]);
  // Who is in the group is as strict as without them.
  await invalid(readAs(phil, await crafted([good[0], good[1], ["title", "Hi"]])), /one "member"/);
});

test("a tag on a message never makes it missing, and is the message's unless it changes a title", async () => {
  const member = (who: Identity) => ["member", `key=${who.publicKey} location=${locationOf(who)}`] as const;
  const good = [["type", MESSAGE_TYPE], member(brian), member(phil)] as const;
  const tags = [
    ["tag", "bread"],
    ["tag", "Not one"],
    ["tag", "rye"],
  ] as const;
  const tagged = await readAs(phil, await crafted([...good, ...tags], [phil], text("more on #bread")));
  assert.deepEqual([str(tagged.body), tagged.tags], ["more on #bread", ["bread", "rye"]]);
  const titled = await readAs(phil, await crafted([...good, ...tags, ["group-title", "Hi"]], [phil], text("Hi")));
  assert.deepEqual([titled.groupTitle, titled.tags], ["Hi", []]);
  // Nothing but the header makes a tag.
  assert.deepEqual((await readAs(phil, await crafted(good, [phil], text("more on #bread")))).tags, []);
  // A message has tags as a post does, and nothing else that only a post in Markdown has.
  const other = [
    ["feed", "events"],
    ["offer", "lend"],
    ["when", "2999-01-09T10:00:00Z"],
  ] as const;
  const { feed, offer, when } = await readAs(phil, await crafted([...good, ...other]));
  assert.deepEqual([feed, offer, when], [undefined, undefined, undefined]);
});

test("writeItem refuses a message that readers would reject", async () => {
  const good = { body: text("hi"), readers: [await reader(phil)], members: [member(brian), member(phil)] };
  await writeItem(brian, good);
  await assert.rejects(writeItem(brian, { ...good, readers: [] }), /at least one other/);
  await assert.rejects(writeItem(brian, { ...good, title: "Hi" }), /no title/);
  const refs = [{ author: phil.publicKey, id: "b".repeat(32) }];
  await assert.rejects(writeItem(brian, { ...good, refs }), /no ref/);
  const sealed = `${"c".repeat(64)}.sealed`;
  const fileKeys = new Map([[sealed, "d".repeat(64)]]);
  await assert.rejects(writeItem(brian, { ...good, files: [sealed], fileKeys }), /no file/);
  await assert.rejects(writeItem(brian, { ...good, members: [member(brian)] }), /one "member"/);
  await assert.rejects(writeItem(brian, { body: good.body, members: good.members }), /is private/);
  await assert.rejects(writeItem(brian, { ...good, type: "text/markdown" }), /only a message/);
  await assert.rejects(writeItem(brian, { ...good, groupTitle: "hi", tags: ["bread"] }), /changes no title, has tags/);
  const spaced = [member(brian), { publicKey: phil.publicKey, location: "/a b" }];
  await assert.rejects(writeItem(brian, { ...good, members: spaced }), /bad "member"/);
});

test("a member line has a key and a location, and ignores the rest", () => {
  const { publicKey } = phil;
  assert.deepEqual(parseMember(`location=/a?b=c key=${publicKey} type=pull`), { publicKey, location: "/a?b=c" });
  assert.equal(parseMember(`key=${publicKey}  location=/a`), undefined);
});

test("a group is its people, whoever wrote and in whatever order", async () => {
  const items = [
    await message(phil, [brian, tester], "one", { as: tester, created: "2026-12-16T09:00:00Z" }),
    await message(tester, [phil, brian], "two", { created: "2026-12-16T09:01:00Z" }),
    await message(tester, [phil], "only Phil", { created: "2026-12-16T09:02:00Z" }),
    await message(phil, [brian, tester, stranger], "four", { as: tester, created: "2026-12-16T09:03:00Z" }),
  ];
  const groups = await groupsOf(tester.publicKey, items);
  assert.deepEqual(groups.map(words), [["four"], ["only Phil"], ["one", "two"]], "the latest first");
  const people = [phil, brian, tester].map((who) => who.publicKey);
  assert.equal(groups[2]!.id, await groupId(people));
  assert.equal(await groupId(people.toReversed()), await groupId(people));
  assert.deepEqual(groups[2]!.people, people.toSorted());
  assert.notEqual(groups[1]!.id, groups[2]!.id);
});

test("a stranger's message counts only in a group that is known", async () => {
  const first = await message(phil, [brian, tester], "from Phil", { as: tester, created: "2026-12-16T09:00:00Z" });
  const answer = await message(brian, [phil, tester], "from Brian", { as: tester, created: "2026-12-16T09:01:00Z" });
  const other = await message(brian, [tester], "another group", { as: tester });
  assert.deepEqual((await groupsOf(tester.publicKey, [first], [answer, other])).map(words), [
    ["from Phil", "from Brian"],
  ]);
  assert.deepEqual(await groupsOf(tester.publicKey, [], [answer, other]), []);
});

test("anything else, and a message whose group does not have the user, is in no group", async () => {
  const post = await readAs(
    tester,
    (await writeItem(phil, { body: text("post"), readers: [await reader(tester)] })).raw,
  );
  assert.deepEqual(await groupsOf(tester.publicKey, [post]), []);
  // Phil says it is for Brian.
  const said = await message(phil, [brian], "for Brian");
  assert.deepEqual(await groupsOf(tester.publicKey, [said]), []);
});

test("messages are in the order of their moments, and then of their keys", async () => {
  const at = (created: string, id: string) =>
    message(tester, [phil], `${id[0]!} ${created}`, { created, id: id.repeat(32) });
  const items = [
    await at("2026-12-16T09:00:00.5Z", "a"),
    await at("2026-12-16T09:00:00Z", "b"),
    await at("2026-12-16T10:00:00.25+01:00", "c"),
    await at("2026-12-16T09:00:00.250Z", "0"),
    await at("2026-12-16T11:00:00+02:30", "d"),
  ];
  const order = ["d", "b", "0", "c", "a"];
  for (const given of [items, items.toReversed()]) {
    const [group] = await groupsOf(tester.publicKey, given);
    assert.deepEqual(
      words(group)!.map((w) => w[0]),
      order,
    );
  }
});

test("an edit keeps the place of the earliest version that is there", async () => {
  const id = "a".repeat(32);
  const one = await message(tester, [phil], "one", { id, created: "2026-12-16T09:00:00Z" });
  const two = await message(phil, [tester], "two", { as: tester, created: "2026-12-16T09:01:00Z" });
  const three = await message(tester, [phil], "three", { created: "2026-12-16T09:03:00Z" });
  const edit = await message(tester, [phil], "one, again", { id, version: 2, created: "2026-12-16T09:02:00Z" });
  const order = async (...items: Item[]) => words((await groupsOf(tester.publicKey, items))[0]);
  assert.deepEqual(await order(edit, three, two, one), ["one, again", "two", "three"]);
  assert.deepEqual(await order(edit, three, two), ["two", "one, again", "three"], "version 1 is gone");
});

test("a message is not in the feed, and a private post to the same people is", async () => {
  const sent = await message(phil, [tester], "a message", { as: tester });
  const post = await readAs(
    tester,
    (await writeItem(phil, { body: text("a post"), readers: [await reader(tester)] })).raw,
  );
  const { threads } = buildFeed([sent, post], tester.publicKey, new Map());
  assert.deepEqual(
    threads.map((t) => t.item?.text),
    ["a post"],
  );
});

test("someone is first read where the user or a connection says, whatever time anyone else writes", async () => {
  const people = [brian, tester, stranger];
  const saying = (who: Identity, location: string, others: readonly Identity[]) =>
    [who, ...others].map((p) => (p === stranger ? { publicKey: p.publicKey, location } : member(p)));
  const first = await message(phil, people, "first", {
    as: tester,
    created: "2026-12-16T09:00:00Z",
    members: saying(phil, "https://example.com/first.git", people),
  });
  const later = await message(phil, people, "later", {
    as: tester,
    created: "2026-12-16T10:00:00Z",
    members: saying(phil, "https://example.com/later.git", people),
  });
  const rest = [phil, tester, stranger];
  const backdated = await message(brian, rest, "backdated", {
    as: tester,
    created: "2020-01-01T00:00:00Z",
    members: saying(brian, "https://example.com/false.git", rest),
  });
  const groups = await groupsOf(tester.publicKey, [later, first], [backdated]);
  assert.deepEqual(words(groups[0]), ["backdated", "first", "later"]);
  const close = new Set([tester.publicKey, phil.publicKey]);
  assert.equal(firstLocation(stranger.publicKey, groups, close), "https://example.com/first.git");
  assert.equal(firstLocation("0".repeat(64), groups, close), undefined);
  assert.equal(firstLocation(stranger.publicKey, groups, new Set([tester.publicKey])), undefined);
});

/** A message from `from` that gives the group with `to` a title, as the tester reads it. */
const titled = (from: Identity, to: readonly Identity[], groupTitle: string, more: Partial<NewItem> = {}) =>
  message(from, to, groupTitle, { as: tester, groupTitle, ...more });
const titleIn = async (...items: Item[]) => (await groupsOf(tester.publicKey, items))[0]?.title;

test("of two changes of the title, the later holds, whoever wrote it and in whatever order", async () => {
  const plain = await message(tester, [phil], "hi", { created: "2026-12-16T12:00:00Z" });
  assert.equal(await titleIn(plain), undefined);
  const first = await titled(tester, [phil], "Bike trip", { created: "2026-12-16T10:00:00+02:00" });
  const second = await titled(phil, [tester], "Boat trip", { created: "2026-12-16T09:00:00Z" });
  assert.equal(first.groupTitle, "Bike trip");
  assert.equal(await titleIn(plain, first), "Bike trip");
  // As text, the first is the later one.
  assert.equal(await titleIn(plain, first, second), "Boat trip");
  assert.equal(await titleIn(second, first, plain), "Boat trip");
  assert.equal(await titleIn(plain, first), "Bike trip", "without the later one, the one before holds");
  // Another set of people is another group.
  const elsewhere = await titled(phil, [tester, brian], "Other", { created: "2026-12-16T10:00:00Z" });
  assert.deepEqual(
    (await groupsOf(tester.publicKey, [plain, first, elsewhere])).map((g) => g.title),
    ["Bike trip", "Other"],
  );
});

test("of two at the same time, the author with the greater key holds, and then the greater content id", async () => {
  const created = "2026-12-16T09:00:00Z";
  const [low, high] = [tester, phil].toSorted((a, b) => (a.publicKey < b.publicKey ? -1 : 1)) as [Identity, Identity];
  const lows = await titled(low, [high], "low", { created, id: "f".repeat(32) });
  // The same moment, written in another way.
  const highs = await titled(high, [low], "high", { created: "2026-12-16T09:00:00.000Z", id: "0".repeat(32) });
  for (const items of [
    [lows, highs],
    [highs, lows],
  ])
    assert.equal(await titleIn(...items), "high");
  const other = await titled(low, [high], "other", { created, id: "e".repeat(32) });
  for (const items of [
    [lows, other],
    [other, lows],
  ])
    assert.equal(await titleIn(...items), "low");
});

test("the newest version of a change says what it is, and when", async () => {
  const id = "a".repeat(32);
  const one = await titled(phil, [tester], "one", { id, created: "2026-12-16T09:00:00Z" });
  const between = await titled(tester, [phil], "between", { created: "2026-12-16T10:00:00Z" });
  const two = await titled(phil, [tester], "two", { id, version: 2, created: "2026-12-16T11:00:00Z" });
  assert.equal(await titleIn(one, between, two), "two");
  const plain = await message(phil, [tester], "words", { as: tester, id, version: 3, created: "2026-12-16T12:00:00Z" });
  assert.equal(await titleIn(one, between, two, plain), "between");
});

test("a malformed title is ignored, and the message is an ordinary one", async () => {
  const good = [
    ["type", MESSAGE_TYPE],
    ["member", `key=${brian.publicKey} location=${locationOf(brian)}`],
    ["member", `key=${phil.publicKey} location=${locationOf(phil)}`],
  ] as const;
  const read = async (...titles: string[]) =>
    readAs(phil, await crafted([...good, ...titles.map((title) => ["group-title", title] as const)]));
  const longest = "🚲".repeat(MAX_GROUP_TITLE);
  assert.equal((await read(longest)).groupTitle, longest, "a character is a code point");
  assert.equal((await read("  Bike trip ")).groupTitle, "Bike trip");
  for (const titles of [[], [""], ["   "], [`${longest}x`], ["a\tb"], ["a\u0007b"], ["a", "a"], ["a", ""]]) {
    const item = await read(...titles);
    assert.equal("groupTitle" in item, false, JSON.stringify(titles));
    assert.equal(str(item.body), "hi");
    assert.equal((await groupsOf(phil.publicKey, [item]))[0]!.title, undefined);
  }
  // On anything but a message it means nothing.
  const post = await crafted([
    ["type", "text/markdown"],
    ["group-title", "Bike trip"],
  ]);
  assert.equal((await readAs(phil, post)).groupTitle, undefined);
});

test("writeItem refuses a title that readers would ignore", async () => {
  const to = { readers: [await reader(phil)], members: [member(brian), member(phil)] };
  const write = (groupTitle: string, more: Partial<NewItem> = {}) =>
    writeItem(brian, { ...to, groupTitle, body: text(groupTitle), ...more });
  await write("Bike trip");
  await assert.rejects(write(" "), /is empty/);
  await assert.rejects(write("a\nb"), /one line/);
  await assert.rejects(write("x".repeat(MAX_GROUP_TITLE + 1)), /at most 80/);
  await assert.rejects(write("Bike trip", { body: text("something else") }), /is that title/);
  await assert.rejects(writeItem(brian, { groupTitle: "x", body: text("x") }), /only a message/);
});
