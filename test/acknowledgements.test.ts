/** Acknowledgements and confirmations. See "Acknowledgements" in docs/format.md. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACKNOWLEDGEMENT_TYPE, acknowledgementBody, sha256Hex } from "../src/acknowledgement.ts";
import { type Item, type ItemKey, type NewItem, readItem, writeItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { isSealed, type Reader } from "../src/private.ts";
import { formatRef } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { InvalidFile, writeSigned } from "../src/signed.ts";
import fs from "node:fs";
import path from "node:path";
import { buildFeed } from "../src/feed.ts";
import { ownAcknowledgements } from "../src/own/items.ts";
import { publish } from "../src/own/publish.ts";
import { acknowledgementCreate, acknowledgementRemove } from "../src/verbs/acknowledgement.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { NotFound, type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { type NewUser, setUpUser, tempDir } from "./helpers.ts";

const text = (s: string): Bytes => new TextEncoder().encode(s);
const [brian, phil, tester, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
const invalid = (read: Promise<unknown>, why: string) => assert.rejects(read, InvalidFile, why);

/** A file and the item it holds. */
interface Signed {
  readonly raw: Bytes;
  readonly key: ItemKey;
}

const sign = (who: Identity, item: NewItem): Promise<Signed> => writeItem(who, item);
const post = (who: Identity, body = "A post.", more: Partial<NewItem> = {}) => sign(who, { body: text(body), ...more });

/** An acknowledgement by `who` of the file `of`, or a confirmation of it. */
async function ack(who: Identity, of: Signed, confirming = false, more: Partial<NewItem> = {}): Promise<Signed> {
  return sign(who, {
    type: ACKNOWLEDGEMENT_TYPE,
    refs: [of.key],
    body: await acknowledgementBody(of.raw, confirming),
    ...more,
  });
}

/** Signs an acknowledgement by `who` with these headers and body, bypassing writeItem's checks. */
const signed = (who: Identity, headers: [string, string][], body: Bytes) =>
  writeSigned(
    who,
    [
      { key: "id", value: "e".repeat(32) },
      { key: "version", value: "1" },
      { key: "created", value: "2026-12-01T00:00:00Z" },
      { key: "type", value: ACKNOWLEDGEMENT_TYPE },
      ...headers.map(([key, value]) => ({ key, value })),
    ],
    body,
  );

const concat = (...parts: Bytes[]): Bytes => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
};

test("an acknowledgement and a confirmation open, verify and say what they acknowledge", async () => {
  const phils = await post(phil);
  const brians = await ack(brian, phils);
  const read = await readItem(brians.raw, brians.key);
  assert.equal(read.type, ACKNOWLEDGEMENT_TYPE);
  assert.deepEqual(read.refs, [phils.key]);
  assert.deepEqual(read.acknowledgement, { hash: await sha256Hex(phils.raw) });
  assert.equal(read.hash, await sha256Hex(brians.raw));

  const confirmation = await ack(phil, brians, true);
  const confirmed = await readItem(confirmation.raw, confirmation.key);
  assert.equal(confirmed.acknowledgement?.hash, await sha256Hex(brians.raw));
  assert.deepEqual(confirmed.acknowledgement?.confirms?.key, brians.key);
  assert.deepEqual(confirmed.acknowledgement?.confirms?.refs, [phils.key]);
});

test("an acknowledgement that breaks the rules is missing, and writeItem will not sign one", async () => {
  const phils = await post(phil);
  const ref = formatRef(phils.key);
  const hash = text(await sha256Hex(phils.raw));
  await readItem(await signed(brian, [["ref", ref]], hash));
  await invalid(readItem(await signed(brian, [], hash)), "no ref");
  await invalid(
    readItem(
      await signed(
        brian,
        [
          ["ref", ref],
          ["ref", ref],
        ],
        hash,
      ),
    ),
    "two refs",
  );
  await invalid(readItem(await signed(brian, [["ref", `${phil.publicKey}/${phils.key.id}`]], hash)), "no version");
  await invalid(
    readItem(
      await signed(
        brian,
        [
          ["ref", ref],
          ["title", "Read it"],
        ],
        hash,
      ),
    ),
    "a title",
  );
  await invalid(
    readItem(
      await signed(
        brian,
        [
          ["ref", ref],
          ["file", `${"a".repeat(64)}.png`],
        ],
        hash,
      ),
    ),
    "a file",
  );
  for (const body of ["read it", "A".repeat(64), "a".repeat(63), `${"a".repeat(64)}\n`, `${"a".repeat(64)}\n\n`]) {
    await invalid(readItem(await signed(brian, [["ref", ref]], text(body))), JSON.stringify(body));
  }
  // A thread is ignored, as on a reaction.
  const threaded = await readItem(
    await signed(
      brian,
      [
        ["ref", ref],
        ["thread", `${phil.publicKey}/${phils.key.id}`],
      ],
      hash,
    ),
  );
  assert.equal(threaded.thread, undefined);

  await assert.rejects(writeItem(brian, { type: ACKNOWLEDGEMENT_TYPE, refs: [phils.key], body: text("read it") }));
  await assert.rejects(
    writeItem(brian, { type: ACKNOWLEDGEMENT_TYPE, refs: [{ author: phil.publicKey, id: phils.key.id }], body: hash }),
  );
  await assert.rejects(writeItem(brian, { type: ACKNOWLEDGEMENT_TYPE, body: hash }));
  await assert.rejects(writeItem(brian, { type: ACKNOWLEDGEMENT_TYPE, refs: [phils.key], title: "Read", body: hash }));
});

test("a confirmation whose copy does not have its hash is missing", async () => {
  const brians = await ack(brian, await post(phil));
  const other = await ack(brian, await post(phil, "Another post."));
  const body = concat(text(await sha256Hex(other.raw)), text("\n\n"), brians.raw);
  await invalid(readItem(await signed(phil, [["ref", formatRef(brians.key)]], body)), "the hash of another file");
});

test("an acknowledgement of your own item, a confirmation of a confirmation and one of someone else's item are missing", async () => {
  const phils = await post(phil);
  await assert.rejects(ack(phil, phils), InvalidFile, "of your own item");
  await invalid(readItem(await signed(phil, [["ref", formatRef(phils.key)]], text(await sha256Hex(phils.raw)))), "own");

  const brians = await ack(brian, phils);
  const confirmation = await ack(phil, brians, true);
  // Brian confirming Phil's confirmation: its copy is a confirmation.
  await invalid(
    readItem(
      await signed(brian, [["ref", formatRef(confirmation.key)]], await acknowledgementBody(confirmation.raw, true)),
    ),
    "a confirmation of a confirmation",
  );
  // The tester confirming Brian's acknowledgement of Phil's post.
  await invalid(
    readItem(await signed(tester, [["ref", formatRef(brians.key)]], await acknowledgementBody(brians.raw, true))),
    "an acknowledgement of someone else's item",
  );
  // A copy that is not an acknowledgement at all.
  const reply = await sign(brian, { refs: [phils.key], body: text("Nice.") });
  await invalid(
    readItem(await signed(phil, [["ref", formatRef(reply.key)]], await acknowledgementBody(reply.raw, true))),
    "a copy of a reply",
  );
});

test("a confirmation whose copy has a bad signature, or is another item, is missing", async () => {
  const phils = await post(phil);
  const brians = await ack(brian, phils);
  const forged = new Uint8Array(brians.raw);
  forged[5] = forged[5] === 0x30 ? 0x31 : 0x30;
  await invalid(
    readItem(await signed(phil, [["ref", formatRef(brians.key)]], await acknowledgementBody(forged, true))),
    "a bad signature",
  );
  const another = await ack(brian, await post(phil, "Another."));
  await invalid(
    readItem(await signed(phil, [["ref", formatRef(brians.key)]], await acknowledgementBody(another.raw, true))),
    "a copy of another acknowledgement than the ref names",
  );
});

const reader = async (who: Identity): Promise<Reader> => ({
  publicKey: who.publicKey,
  encryptKey: (await encryptionOf(who)).encryptKey,
});
const readAs = async (who: Identity, raw: Bytes): Promise<Item> => readItem(raw, undefined, await encryptionOf(who));

test("an acknowledgement and a confirmation of a private post are sealed to its readers", async () => {
  const phils = await post(phil, "Only for you.", { readers: [await reader(brian), await reader(tester)] });
  const brians = await ack(brian, phils, false, { readers: [await reader(phil), await reader(tester)] });
  const confirmation = await ack(phil, brians, true, { readers: [await reader(brian), await reader(tester)] });
  for (const raw of [brians.raw, confirmation.raw]) {
    assert.equal(Buffer.from(raw).indexOf(phils.key.id), -1);
    assert.equal(Buffer.from(raw).indexOf(await sha256Hex(phils.raw)), -1);
    assert.ok(isSealed(await readAs(stranger, raw)));
    assert.ok(isSealed(await readItem(raw)));
  }
  for (const who of [brian, phil, tester]) {
    const read = await readAs(who, confirmation.raw);
    assert.deepEqual(read.acknowledgement?.confirms?.refs, [phils.key]);
  }
});

const names = new Map([
  [brian.publicKey, "brianKantor"],
  [phil.publicKey, "philLapsley"],
  [tester.publicKey, "facetcounter-test"],
]);
const read = (...files: Signed[]) => Promise.all(files.map((f) => readItem(f.raw, f.key)));
/** The acknowledgements under the first thread, as the tester sees it. */
const under = async (...files: Signed[]) =>
  buildFeed(await read(...files), tester.publicKey, names).threads.map((t) => t.acknowledgements);

test("the feed shows who acknowledged an item, and which are confirmed, and nothing in the thread", async () => {
  const phils = await post(phil);
  const brians = await ack(brian, phils);
  const testers = await ack(tester, phils);
  const feed = buildFeed(await read(phils, brians, testers), tester.publicKey, names);
  assert.equal(feed.threads.length, 1);
  assert.deepEqual(feed.threads[0]!.replies, []);
  assert.deepEqual(feed.threads[0]!.acknowledgements?.map((a) => [a.name, a.mine, a.version, a.confirmed]).sort(), [
    ["brianKantor", false, 1, undefined],
    ["facetcounter-test", true, 1, undefined],
  ]);
  assert.ok(feed.threads[0]!.acknowledgements?.some((a) => a.key === formatRef(brians.key)));

  const confirmation = await ack(phil, brians, true);
  assert.deepEqual(
    (await under(phils, brians, confirmation))[0]?.map((a) => [a.name, a.confirmed]),
    [["brianKantor", true]],
  );
  // Someone who pulls only Phil sees Brian's acknowledgement, from the copy. It stands after Brian takes it back.
  assert.deepEqual(
    (await under(phils, confirmation))[0]?.map((a) => [a.name, a.confirmed, a.key]),
    [["brianKantor", true, formatRef(brians.key)]],
  );
  // Nobody acknowledged a post with none.
  assert.deepEqual(await under(await post(phil, "Another.")), [undefined]);
});

test("an acknowledgement does not move its thread up the feed", async () => {
  const older = await sign(phil, { body: text("Older."), created: "2026-12-01T00:00:00Z" });
  const newer = await sign(phil, { body: text("Newer."), created: "2026-12-02T00:00:00Z" });
  const brians = await sign(brian, {
    type: ACKNOWLEDGEMENT_TYPE,
    refs: [older.key],
    body: await acknowledgementBody(older.raw, false),
    created: "2026-12-03T00:00:00Z",
  });
  const feed = buildFeed(await read(older, newer, brians), tester.publicKey, names);
  assert.deepEqual(
    feed.threads.map((t) => t.item?.text),
    ["Newer.", "Older."],
  );
});

test("an acknowledgement of version 1 stays after version 2, and one of a version changed in place says so", async () => {
  const first = await post(phil, "First.");
  const brians = await ack(brian, first);
  const second = await sign(phil, { id: first.key.id, version: 2, body: text("Second.") });
  const [view] = (await under(first, second, brians))[0]!;
  assert.deepEqual([view?.version, view?.earlier, view?.otherText], [1, true, undefined]);

  const rewritten = await sign(phil, { id: first.key.id, version: 1, body: text("Rewritten.") });
  const [changed] = (await under(rewritten, brians))[0]!;
  assert.deepEqual([changed?.earlier, changed?.otherText], [undefined, true]);
});

test("two acknowledgements of one version count once, and the latest version counts", async () => {
  const first = await post(phil, "First.");
  const second = await sign(phil, { id: first.key.id, version: 2, body: text("Second.") });
  const once = await ack(brian, first);
  const twice = await ack(brian, first);
  assert.deepEqual(
    (await under(first, second, once, twice))[0]?.map((a) => a.name),
    ["brianKantor"],
  );
  const later = await ack(brian, second);
  assert.deepEqual(
    (await under(first, second, once, later))[0]?.map((a) => [a.version, a.earlier]),
    [[2, undefined]],
  );
});

test("an acknowledgement of an acknowledgement is left out", async () => {
  const phils = await post(phil);
  const brians = await ack(brian, phils);
  const testers = await ack(tester, brians);
  const feed = buildFeed(await read(phils, brians, testers), tester.publicKey, names);
  assert.deepEqual(
    feed.threads.map((t) => t.acknowledgements?.map((a) => a.name)),
    [["brianKantor"]],
  );
});

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const pathsOf = ({ me, keyFile }: NewUser): Paths => ({ meDir: me, keyFile, connectionsDir: tempDir("connections") });

test("Brian acknowledges Phil's post from its file, Phil confirms, and someone who pulls only Phil sees both", async () => {
  const [philUser, brianUser, testerUser] = await Promise.all([
    setUpUser("philLapsley"),
    setUpUser("brianKantor"),
    setUpUser("facetcounter-test"),
  ]);
  const [philAt, brianAt, testerAt] = [pathsOf(philUser), pathsOf(brianUser), pathsOf(testerUser)];
  const me = (user: NewUser) => user.identity.publicKey;

  const posted = await run(postCreate, philAt, { text: "Read this." });
  const other = await run(postCreate, philAt, { text: "And this." });
  await publish(philUser.me, philUser.keyFile);
  await run(connectionCreate, brianAt, { location: philUser.url });

  // Opening, replying and reacting acknowledge nothing.
  await run(replyCreate, brianAt, { ref: other.key, text: "Seen." });
  await run(reactionCreate, brianAt, { ref: other.key, emoji: "👍" });
  await run(feedShow, brianAt);
  const otherRef = { author: me(philUser), id: other.key.split("/")[1]! };
  assert.deepEqual(await ownAcknowledgements(brianUser.me, brianUser.identity, otherRef), []);

  const ref = posted.key.split("/").slice(0, 2).join("/");
  const acked = await run(acknowledgementCreate, brianAt, { ref });
  assert.ok(acked.key);
  const mine = acked.feed.threads.find((t) => t.item?.key === posted.key)!.acknowledgements;
  assert.deepEqual(
    mine?.map((a) => [a.mine, a.version, a.confirmed]),
    [[true, 1, undefined]],
  );
  assert.deepEqual(await run(acknowledgementCreate, brianAt, { ref: posted.key }), { feed: acked.feed });
  await assert.rejects(run(acknowledgementCreate, brianAt, { ref: `${posted.key.slice(0, -1)}9` }), NotFound);
  await assert.rejects(run(acknowledgementCreate, brianAt, { ref: SOMEONE }), NotFound);
  const own = await run(postCreate, brianAt, { text: "Mine." });
  await assert.rejects(run(acknowledgementCreate, brianAt, { ref: own.key }), /your own item/);
  await publish(brianUser.me, brianUser.keyFile);

  // Phil sees it, and confirms it.
  await run(connectionCreate, philAt, { location: brianUser.url });
  const seen = (await run(feedShow, philAt)).threads.find((t) => t.item?.key === posted.key)!;
  assert.deepEqual(
    seen.acknowledgements?.map((a) => [a.name, a.key, a.confirmed]),
    [["brianKantor", acked.key, undefined]],
  );
  const confirmed = await run(acknowledgementCreate, philAt, { ref: acked.key });
  assert.ok(confirmed.key);
  assert.deepEqual(
    confirmed.feed.threads.find((t) => t.item?.key === posted.key)!.acknowledgements?.map((a) => a.confirmed),
    [true],
  );
  await publish(philUser.me, philUser.keyFile);

  // Brian cannot confirm Phil's confirmation, nor acknowledge an acknowledgement of Phil's post that is not his.
  await run(connectionPull, brianAt);
  await assert.rejects(run(acknowledgementCreate, brianAt, { ref: confirmed.key }), Refused);

  // The tester follows only Phil, and sees Brian's acknowledgement, confirmed, from the copy.
  await run(connectionCreate, testerAt, { location: philUser.url });
  const fromCopy = (await run(feedShow, testerAt)).threads.find((t) => t.item?.key === posted.key)!;
  assert.deepEqual(
    fromCopy.acknowledgements?.map((a) => [a.publicKey, a.confirmed]),
    [[me(brianUser), true]],
  );

  // One file that fails does not stop the rest of the feed.
  const broken = path.join(brianUser.me, me(brianUser), "f".repeat(32), "1.txt");
  fs.mkdirSync(path.dirname(broken), { recursive: true });
  fs.writeFileSync(broken, await signed(brianUser.identity, [["ref", posted.key]], text("not a hash")));
  assert.ok((await run(feedShow, brianAt)).threads.some((t) => t.item?.key === posted.key));
  fs.rmSync(path.dirname(broken), { recursive: true });

  // Taking it back says that the confirmation keeps a copy.
  const taken = await run(acknowledgementRemove, brianAt, { ref });
  assert.deepEqual([taken.removed, taken.confirmed], [1, true]);
  assert.equal((await run(acknowledgementRemove, brianAt, { ref })).removed, 0);
});

const SOMEONE = `${"a".repeat(64)}/${"b".repeat(32)}`;
