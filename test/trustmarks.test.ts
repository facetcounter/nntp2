/** Trust marks. See "Trust marks" in docs/format.md. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ACKNOWLEDGEMENT_TYPE, acknowledgementBody } from "../src/acknowledgement.ts";
import { answersBetween } from "../src/answers.ts";
import { buildFeed } from "../src/feed.ts";
import { type Item, type ItemKey, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { editOwnItem } from "../src/own/items.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { trustmarkLines, trustmarkNote } from "../src/privacy.ts";
import { isSealed, type Reader } from "../src/private.ts";
import { formatRef, type Ref } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { type Header, InvalidFile, writeSigned } from "../src/signed.ts";
import { readTree } from "../src/tree.ts";
import { isTrustmark, markedTexts, textHash, TRUSTMARK_TYPE } from "../src/trustmark.ts";
import { acknowledgementCreate } from "../src/verbs/acknowledgement.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { itemEdit } from "../src/verbs/item.ts";
import { messageCreate } from "../src/verbs/message.ts";
import { motionCreate } from "../src/verbs/motion.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { trustmarkCreate, trustmarkRemove } from "../src/verbs/trustmark.ts";
import { NotFound, type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { type NewUser, setUpUser, tempDir } from "./helpers.ts";

const text = (s: string): Bytes => new TextEncoder().encode(s);
const [brian, phil, tester, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);

interface Signed {
  readonly raw: Bytes;
  readonly key: ItemKey;
}

const post = (who: Identity, body = "A post.", more: Partial<NewItem> = {}): Promise<Signed> =>
  writeItem(who, { body: text(body), ...more });

/** A trust mark by `who` on the text of the item in `of`. */
async function mark(who: Identity, of: Signed, more: Partial<NewItem> = {}): Promise<Signed> {
  return writeItem(who, {
    type: TRUSTMARK_TYPE,
    refs: [of.key],
    body: text(await textHash(await readItem(of.raw, of.key))),
    ...more,
  });
}

/** Signs a file by `who` with these headers, bypassing writeItem's checks. */
async function signed(who: Identity, headers: [string, string][], body: Bytes): Promise<Bytes> {
  const all: Header[] = [
    { key: "id", value: "e".repeat(32) },
    { key: "version", value: "1" },
    { key: "created", value: "2026-12-01T00:00:00Z" },
    ...headers.map(([key, value]) => ({ key, value })),
  ];
  return writeSigned(who, all, body);
}

const names = new Map([
  [brian.publicKey, "Brian"],
  [phil.publicKey, "Phil"],
  [tester.publicKey, "facetcounter-test"],
]);
const read = (...files: Signed[]) => Promise.all(files.map((f) => readItem(f.raw, f.key)));
/** The feed as the tester sees it. Everyone in `names` is a connection. */
const feedWith = async (...files: Signed[]) => {
  const items = await read(...files);
  return buildFeed(items, tester.publicKey, names, { texts: await markedTexts(items) });
};
/** The two lines under the first thread. */
const lines = async (...files: Signed[]) => trustmarkLines((await feedWith(...files)).threads[0]!.trustmarks);
const HOLDS = { shown: "Brian marked this as trustworthy" };
const OTHER = { other: "Brian marked a different version of this as trustworthy" };

test("the text hash is of the type, the title, each ref and the exact body", async () => {
  const ref: Ref = { author: phil.publicKey, id: "a".repeat(32), version: 2 };
  const other: Ref = { author: phil.publicKey, id: "b".repeat(32) };
  const expected = async (s: string) => Buffer.from(await crypto.subtle.digest("SHA-256", text(s))).toString("hex");
  assert.equal(
    await textHash({ type: "text/plain", title: "Hi", refs: [ref, other], body: text("A\r\nb\n") }),
    await expected(`type: text/plain\ntitle: Hi\nref: ${formatRef(ref)}\nref: ${formatRef(other)}\n\nA\r\nb\n`),
  );
  assert.equal(
    await textHash({ type: "text/plain", refs: [], body: text("") }),
    await expected("type: text/plain\n\n"),
  );
});

test("the text hash of a private item has the key of each sealed file, and no other hash changed", async () => {
  const encryption = await encryptionOf(phil);
  const expected = async (s: string) => Buffer.from(await crypto.subtle.digest("SHA-256", text(s))).toString("hex");
  const head = "type: text/markdown\n";
  const hashOf = async (more: Partial<NewItem>) => {
    const { raw, key } = await post(phil, "Look", more);
    return textHash(await readItem(raw, key, encryption));
  };
  const image = `${"a".repeat(64)}.png`;
  const plain = await expected(`${head}\nLook`);
  assert.equal(await hashOf({}), plain);
  assert.equal(await hashOf({ files: [image] }), plain, "a public image has no line");
  assert.equal(await hashOf({ readers: [] }), plain, "nor has a private item without files");

  const [one, two] = [`${"b".repeat(64)}.sealed`, `${"a".repeat(64)}.sealed`];
  const [first, second] = ["1".repeat(64), "2".repeat(64)];
  const fileKeys = new Map([
    [two, second],
    [one, first],
  ]);
  const refs: Ref[] = [{ author: brian.publicKey, id: "c".repeat(32) }];
  assert.equal(
    await hashOf({ title: "Hi", refs, files: [one, two], fileKeys, readers: [] }),
    await expected(
      `${head}title: Hi\nref: ${formatRef(refs[0]!)}\nfile: ${one} ${first}\nfile: ${two} ${second}\n\nLook`,
    ),
    "in the order of the file",
  );
});

test("a mark on a private post does not hold once its author changes the key of a picture", async () => {
  const name = `${"b".repeat(64)}.sealed`;
  const encryption = await encryptionOf(tester);
  const readers = [await reader(tester)];
  const id = "d".repeat(32);
  const withKey = (key: string) =>
    post(phil, `![](files/${name})`, { id, version: 1, files: [name], fileKeys: new Map([[name, key]]), readers });
  const [before, again, after] = [
    await withKey("1".repeat(64)),
    await withKey("1".repeat(64)),
    await withKey("2".repeat(64)),
  ];
  const marked = await readItem(before.raw, before.key, encryption);
  const brians = await writeItem(brian, {
    type: TRUSTMARK_TYPE,
    refs: [before.key],
    body: text(await textHash(marked)),
  });
  const shown = async (of: Signed) => {
    const items = await Promise.all([of, brians].map((f) => readItem(f.raw, f.key, encryption)));
    assert.deepEqual(items[0]!.body, marked.body);
    const { threads } = buildFeed(items, tester.publicKey, names, { texts: await markedTexts(items) });
    return trustmarkLines(threads[0]!.trustmarks);
  };
  assert.deepEqual(await shown(before), HOLDS);
  assert.deepEqual(await shown(again), HOLDS, "sealed again with the same key, it says the same");
  assert.deepEqual(await shown(after), OTHER);
});

test("a mark is read back, and shown with the name of who made it", async () => {
  const phils = await post(phil);
  const brians = await mark(brian, phils);
  const item = await readItem(brians.raw, brians.key);
  assert.equal(item.type, TRUSTMARK_TYPE);
  assert.deepEqual(item.refs, [phils.key]);
  assert.deepEqual(await lines(phils, brians), HOLDS);
  assert.deepEqual(await lines(phils), {});
  assert.deepEqual(await lines(phils, await mark(tester, phils)), { shown: "You marked this as trustworthy" });
});

test("the lines name you first, then the others", () => {
  const by = (name: string, more = {}) => ({ publicKey: "c".repeat(64), name, mine: false, ...more });
  assert.deepEqual(trustmarkLines([by("Brian"), by("me", { mine: true }), by("Phil")]), {
    shown: "You, Brian, and Phil marked this as trustworthy",
  });
  assert.deepEqual(trustmarkLines([by("Brian", { otherText: true }), by("Phil")]), {
    shown: "Phil marked this as trustworthy",
    ...OTHER,
  });
});

test("a mark that breaks the rules is missing, and writeItem will not sign one", async () => {
  const phils = await post(phil);
  const ref = formatRef(phils.key);
  const hash = await textHash(await readItem(phils.raw));
  const type: [string, string] = ["type", TRUSTMARK_TYPE];
  await readItem(await signed(brian, [type, ["ref", ref]], text(hash)));
  const cases: [string, [string, string][], string][] = [
    ["no ref", [], hash],
    [
      "two refs",
      [
        ["ref", ref],
        ["ref", ref],
      ],
      hash,
    ],
    ["no version", [["ref", `${phil.publicKey}/${phils.key.id}`]], hash],
    [
      "a title",
      [
        ["ref", ref],
        ["title", "Yes"],
      ],
      hash,
    ],
    [
      "a file",
      [
        ["ref", ref],
        ["file", `${"a".repeat(64)}.png`],
      ],
      hash,
    ],
    [
      "an unknown file",
      [
        ["ref", ref],
        ["file", "x"],
      ],
      hash,
    ],
    ["uppercase", [["ref", ref]], hash.toUpperCase().replace(/^./, "A")],
    ["too short", [["ref", ref]], hash.slice(1)],
    ["a newline after", [["ref", ref]], `${hash}\n`],
    ["not hex", [["ref", ref]], `g${hash.slice(1)}`],
    ["nothing", [["ref", ref]], ""],
  ];
  for (const [why, headers, body] of cases) {
    await assert.rejects(
      signed(brian, [type, ...headers], text(body)).then((raw) => readItem(raw)),
      InvalidFile,
      why,
    );
  }
  const good = { type: TRUSTMARK_TYPE, refs: [phils.key], body: text(hash) };
  await assert.rejects(writeItem(brian, { ...good, refs: [] }), InvalidFile);
  await assert.rejects(writeItem(brian, { ...good, title: "Yes" }), InvalidFile);
  await assert.rejects(writeItem(brian, { ...good, body: text("yes") }), InvalidFile);
  const thread = { author: phil.publicKey, id: phils.key.id };
  await assert.rejects(writeItem(brian, { ...good, thread }), /names its thread/);
  // A `thread` on one is ignored.
  const threaded = await signed(brian, [type, ["ref", ref], ["thread", formatRef(thread)]], text(hash));
  assert.equal((await readItem(threaded)).thread, undefined);
});

test("after an edit, or a change in place, a mark is for a different version", async () => {
  const parent = await post(phil, "A parent.");
  const first = await post(phil, "First.", { title: "Title", refs: [parent.key] });
  const brians = await mark(brian, first);
  const { id } = first.key;
  const under = async (...files: Signed[]) =>
    trustmarkLines((await feedWith(parent, ...files)).threads[0]!.replies[0]!.trustmarks);
  assert.deepEqual(await under(first, brians), HOLDS);

  const second = await post(phil, "Second.", { id, version: 2, title: "Title", refs: [parent.key] });
  assert.deepEqual(await under(first, second, brians), OTHER);
  // The same text under another version is another version all the same.
  const same = await post(phil, "First.", { id, version: 2, title: "Title", refs: [parent.key] });
  assert.deepEqual(await under(first, same, brians), OTHER);

  const base = { id, title: "Title", refs: [parent.key] };
  assert.deepEqual(await under(await post(phil, "Rewritten.", base), brians), OTHER, "its body");
  assert.deepEqual(await under(await post(phil, "First.", { ...base, title: "Other" }), brians), OTHER, "its title");
  assert.deepEqual(await under(await post(phil, "First.", { ...base, type: "text/plain" }), brians), OTHER, "its type");
  const toLatest = { author: parent.key.author, id: parent.key.id };
  assert.deepEqual(await under(await post(phil, "First.", { ...base, refs: [toLatest] }), brians), OTHER, "its ref");
  // Another file that says the same, as one brought forward to a newer format does.
  const again = await post(phil, "First.", { ...base, created: "2026-01-01T00:00:00Z" });
  assert.notDeepEqual(again.raw, first.raw);
  assert.deepEqual(await under(again, brians), HOLDS);
});

test("a mark by its author, by a ghost, or on anything but a post or a reply is ignored", async () => {
  const phils = await post(phil);
  assert.deepEqual(await lines(phils, await mark(phil, phils)), {});
  assert.deepEqual(await lines(phils, await mark(stranger, phils)), {});

  const reaction = await post(phil, "👍", { type: REACTION_TYPE, refs: [phils.key] });
  const acknowledgement = await writeItem(brian, {
    type: ACKNOWLEDGEMENT_TYPE,
    refs: [phils.key],
    body: await acknowledgementBody(phils.raw, false),
  });
  const brians = await mark(brian, phils);
  const onEach = await Promise.all([mark(brian, reaction), mark(tester, acknowledgement), mark(tester, brians)]);
  const feed = await feedWith(phils, reaction, acknowledgement, brians, ...onEach);
  assert.equal(feed.threads.length, 1);
  assert.deepEqual(feed.threads[0]!.replies, []);
  assert.deepEqual(trustmarkLines(feed.threads[0]!.trustmarks), HOLDS);
});

test("a person counts once, by the mark that holds", async () => {
  const first = await post(phil, "First.");
  const second = await post(phil, "Second.", { id: first.key.id, version: 2 });
  const [old, now, twice] = [await mark(brian, first), await mark(brian, second), await mark(brian, second)];
  for (const order of [
    [old, now, twice],
    [now, twice, old],
  ]) {
    assert.deepEqual(await lines(first, second, ...order), HOLDS);
  }
  assert.equal((await feedWith(first, second, old, now, twice)).threads[0]!.trustmarks?.length, 1);
});

test("a mark moves no thread, is no reply or answer, and makes no placeholder", async () => {
  const older = await post(phil, "Older.", { created: "2026-12-01T00:00:00Z" });
  const newer = await post(phil, "Newer.", { created: "2026-12-02T00:00:00Z" });
  const gone = await post(phil, "Gone.");
  const marks = [await mark(brian, older, { created: "2026-12-03T00:00:00Z" }), await mark(brian, gone)];
  const feed = await feedWith(older, newer, ...marks);
  assert.deepEqual(
    feed.threads.map((t) => [t.item?.text, t.replies.length]),
    [
      ["Newer.", 0],
      ["Older.", 0],
    ],
  );
  assert.deepEqual(feed.ghosts, {});
  assert.equal(answersBetween(await read(...marks), brian.publicKey, phil.publicKey).count, 0);
});

const reader = async (who: Identity): Promise<Reader> => ({
  publicKey: who.publicKey,
  encryptKey: (await encryptionOf(who)).encryptKey,
});

test("a mark on a private item is sealed to its readers, and holds for them", async () => {
  const phils = await post(phil, "Only for you.", { readers: [await reader(brian), await reader(tester)] });
  const opened = await readItem(phils.raw, phils.key, await encryptionOf(brian));
  const hash = await textHash(opened);
  const brians = await writeItem(brian, {
    type: TRUSTMARK_TYPE,
    refs: [phils.key],
    body: text(hash),
    readers: [await reader(phil), await reader(tester)],
  });
  for (const inside of [phils.key.id, hash, TRUSTMARK_TYPE]) assert.equal(Buffer.from(brians.raw).indexOf(inside), -1);
  assert.ok(isSealed(await readItem(brians.raw, brians.key, await encryptionOf(stranger))));
  const encryption = await encryptionOf(tester);
  const items = await Promise.all([phils, brians].map((f) => readItem(f.raw, f.key, encryption)));
  const encryptKeys = new Map([
    [phil.publicKey, (await reader(phil)).encryptKey],
    [brian.publicKey, (await reader(brian)).encryptKey],
  ]);
  const [thread] = buildFeed(items, tester.publicKey, names, { texts: await markedTexts(items), encryptKeys }).threads;
  assert.deepEqual(trustmarkLines(thread!.trustmarks), HOLDS);
  assert.match(
    trustmarkNote(thread!.item!, "post"),
    /^This says that you believe what this post says\. Phil and Brian can see it, with your name\. If Phil edits/,
  );
});

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const pathsOf = ({ me, keyFile }: NewUser): Paths => ({
  meDir: me,
  keyFile,
  connectionsDir: tempDir("connections"),
  membersDir: tempDir("members"),
});

test("Brian marks Phil's post, and someone who follows both sees it, before and after an edit", async () => {
  const [philUser, brianUser, testerUser] = await Promise.all([
    setUpUser("philLapsley"),
    setUpUser("brianKantor"),
    setUpUser("facetcounter-test"),
  ]);
  const [philAt, brianAt, testerAt] = [pathsOf(philUser), pathsOf(brianUser), pathsOf(testerUser)];
  const publishOf = (user: NewUser) => publish(user.me, user.keyFile);
  const marksOf = async () => {
    const encryption = await encryptionOf(brianUser.identity);
    return (await readTree(brianUser.me, brianUser.identity.publicKey, { encryption })).items.filter(isTrustmark);
  };

  await run(connectionCreate, brianAt, { location: philUser.url });
  // A vote is among people who follow each other, so Phil needs Brian's profile with Phil in it.
  await publishOf(brianUser);
  await run(connectionCreate, philAt, { location: brianUser.url });
  const posted = await run(postCreate, philAt, { text: "Check this." });
  const secret = await run(postCreate, philAt, { text: "Between us.", to: ["brianKantor"] });
  const reacted = await run(reactionCreate, philAt, { ref: posted.key, emoji: "👍" });
  const closes = new Date(Date.now() + 86_400_000).toISOString();
  const motion = await run(motionCreate, philAt, {
    title: "Where?",
    options: ["Here", "There"],
    voters: ["brianKantor"],
    closes,
  });
  const message = await run(messageCreate, philAt, { with: ["brianKantor"], text: "Hello" });
  await publishOf(philUser);
  await run(connectionPull, brianAt);

  // Each case that is refused writes nothing.
  const own = await run(postCreate, brianAt, { text: "Mine." });
  const acknowledged = await run(acknowledgementCreate, brianAt, { ref: posted.key });
  await assert.rejects(run(trustmarkCreate, brianAt, { ref: own.key }), /your own item/);
  await assert.rejects(run(trustmarkCreate, brianAt, { ref: acknowledged.key }), Refused);
  for (const ref of [reacted.key, motion.key, message.key]) {
    await assert.rejects(run(trustmarkCreate, brianAt, { ref }), /only a post or a reply/);
  }
  await assert.rejects(run(trustmarkCreate, brianAt, { ref: `${posted.key.slice(0, -1)}9` }), NotFound);
  await assert.rejects(run(trustmarkCreate, brianAt, { ref: `${"a".repeat(64)}/${"b".repeat(32)}` }), NotFound);
  assert.equal((await marksOf()).length, 0);

  // Without a version, the latest that is here.
  const ref = posted.key.split("/").slice(0, 2).join("/");
  const marked = await run(trustmarkCreate, brianAt, { ref });
  const under = (feed: { threads: Awaited<ReturnType<typeof feedWith>>["threads"] }) =>
    trustmarkLines(feed.threads.find((t) => t.item?.key.startsWith(ref))!.trustmarks);
  assert.deepEqual(under(marked.feed), { shown: "You marked this as trustworthy" });
  assert.deepEqual(await run(trustmarkCreate, brianAt, { ref: posted.key }), { feed: marked.feed });
  const { changes } = await publishState(brianUser.me, brianUser.keyFile);
  assert.ok(changes.some((c) => c.what.includes("your trust mark")));
  const markId = marked.key!.split("/")[1]!;
  await assert.rejects(
    editOwnItem(brianUser.me, brianUser.identity, markId, { body: text("x") }),
    /a trust mark cannot be edited/,
  );

  // One of something private is private.
  const sealed = await run(trustmarkCreate, brianAt, { ref: secret.key });
  const raw = fs.readFileSync(path.join(brianUser.me, `${sealed.key}.txt`), "utf8");
  assert.ok(!raw.includes("trustmark") && !raw.includes(secret.key));
  assert.equal((await marksOf()).length, 2);
  await publishOf(brianUser);

  await run(connectionCreate, testerAt, { location: philUser.url });
  await run(connectionCreate, testerAt, { location: brianUser.url });
  assert.deepEqual(under(await run(feedShow, testerAt)), { shown: "brianKantor marked this as trustworthy" });

  await run(itemEdit, philAt, { ref: posted.key, text: "Changed." });
  await publishOf(philUser);
  await run(connectionPull, testerAt);
  assert.deepEqual(under(await run(feedShow, testerAt)), {
    other: "brianKantor marked a different version of this as trustworthy",
  });

  // Marking the new text leaves one mark on it in the tree.
  await run(connectionPull, brianAt);
  const again = await run(trustmarkCreate, brianAt, { ref });
  assert.deepEqual(under(again.feed), { shown: "You marked this as trustworthy" });
  const left = (await marksOf()).filter((m) => formatRef(m.refs[0]!).startsWith(ref));
  assert.deepEqual(
    left.map((m) => m.refs[0]!.version),
    [2],
  );

  // One bad mark does not stop the rest of the feed.
  const broken = path.join(brianUser.me, brianUser.identity.publicKey, "e".repeat(32), "1.txt");
  fs.mkdirSync(path.dirname(broken), { recursive: true });
  fs.writeFileSync(
    broken,
    await signed(
      brianUser.identity,
      [
        ["type", TRUSTMARK_TYPE],
        ["ref", posted.key],
      ],
      text("no hash"),
    ),
  );
  assert.deepEqual(under(await run(feedShow, brianAt)), { shown: "You marked this as trustworthy" });
  fs.rmSync(path.dirname(broken), { recursive: true });

  // Two marks that another tool left are both taken back, whichever version is named.
  const [item] = (
    await readTree(path.join(brianAt.connectionsDir, "philLapsley"), philUser.identity.publicKey)
  ).items.filter((i: Item) => formatRef(i.key) === posted.key);
  const twice = await writeItem(brianUser.identity, {
    type: TRUSTMARK_TYPE,
    refs: [item!.key],
    body: text(await textHash(item!)),
  });
  const extra = path.join(brianUser.me, `${formatRef(twice.key)}.txt`);
  fs.mkdirSync(path.dirname(extra), { recursive: true });
  fs.writeFileSync(extra, twice.raw);
  const taken = await run(trustmarkRemove, brianAt, { ref: posted.key });
  assert.equal(taken.removed, 2);
  assert.deepEqual(under(taken), {});
  assert.deepEqual(
    [(await run(trustmarkRemove, brianAt, { ref })).removed, (await marksOf()).length],
    [0, 1],
    "the one on the private post stays",
  );
});
