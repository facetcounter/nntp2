/** Private items: who can open one, and what makes one missing. See "Private items" in docs/format.md. */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { type Item, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Bytes, concat, fromHex, type Identity, newIdentity, toHex } from "../src/keys.ts";
import { isSealed, PRIVATE_TYPE, type Reader } from "../src/private.ts";
import { formatRef } from "../src/ref.ts";
import { encryptionOf, isUsable, open, partsOf, seal } from "../src/seal.ts";
import { FORMAT, formatContent, InvalidFile } from "../src/signed.ts";
import { signedAt } from "./helpers.ts";

const text = (s: string) => new TextEncoder().encode(s);
const str = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const [brian, phil, tester, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
const reader = async (who: Identity): Promise<Reader> => ({
  publicKey: who.publicKey,
  encryptKey: (await encryptionOf(who)).encryptKey,
});
const readers = await Promise.all([reader(phil), reader(tester)]);
const readAs = async (who: Identity, raw: Bytes): Promise<Item> => readItem(raw, undefined, await encryptionOf(who));
const invalid = (read: Promise<unknown>, why?: RegExp) =>
  assert.rejects(read, (e) => e instanceof InvalidFile && (why === undefined || why.test(e.message)));

const REF = { author: phil.publicKey, id: "c".repeat(32), version: 1 };
const POST: NewItem = { title: "A secret title", refs: [REF], body: text("Only for you."), readers };

/** Where `needle` is in `hay`, or -1. */
const find = (hay: Uint8Array, needle: string) => Buffer.from(hay).indexOf(needle);

test("the author and each reader open a private item, and nobody else does", async () => {
  const { raw, key } = await writeItem(brian, POST);
  for (const who of [brian, phil, tester]) {
    const item = await readAs(who, raw);
    assert.deepEqual([item.title, str(item.body), item.type], ["A secret title", "Only for you.", "text/markdown"]);
    assert.deepEqual([item.refs.map(formatRef), item.key], [[formatRef(REF)], key]);
    assert.deepEqual(item.to, [phil.publicKey, tester.publicKey]);
    assert.ok(!isSealed(item));
  }
  for (const item of [await readAs(stranger, raw), await readItem(raw, key)]) {
    assert.ok(isSealed(item));
    assert.deepEqual([item.title, item.refs, item.files, item.to], [undefined, [], [], undefined]);
  }
});

test("a private item with no readers opens for its author only", async () => {
  const { raw } = await writeItem(brian, { body: text("note"), readers: [] });
  assert.deepEqual((await readAs(brian, raw)).to, []);
  assert.ok(isSealed(await readAs(phil, raw)));
});

test("the file shows no title, reader, reference or text, and its size says little", async () => {
  const { raw, key } = await writeItem(brian, POST);
  for (const word of ["secret", "Only for", REF.id, phil.publicKey, tester.publicKey, "text/markdown", "title"]) {
    assert.equal(find(raw, word), -1, word);
  }
  for (const { encryptKey } of readers) assert.equal(Buffer.from(raw).toString("hex").indexOf(encryptKey), -1);
  assert.ok(find(raw, key.id) > 0);
  const length = async (n: number) => (await writeItem(brian, { ...POST, body: text("x".repeat(n)) })).raw.length;
  assert.equal(await length(1), await length(400));
  assert.equal(await length(1500), await length(1700));
});

test("sealing the same thing twice gives nothing alike", async () => {
  const key = { id: "a".repeat(32), version: 1, created: "2026-12-14T09:00:00Z" };
  const [a, b] = [await writeItem(brian, { ...POST, ...key }), await writeItem(brian, { ...POST, ...key })];
  const [x, y] = [a, b].map(({ raw }) => partsOf(raw.subarray(find(raw, "\n\n") + 2)));
  assert.notDeepEqual(x!.commit, y!.commit);
  assert.notDeepEqual(x!.salt, y!.salt);
  assert.notDeepEqual(x!.sealed, y!.sealed);
});

const KEY = `${brian.publicKey}/${"a".repeat(32)}/1`;
const opens = async (who: Identity, bytes: Bytes, key = KEY) => open(key, bytes, await encryptionOf(who));
const keysOf = async (...who: Identity[]) => Promise.all(who.map(async (w) => (await encryptionOf(w)).encryptKey));

test("a change to any part does not open", async () => {
  const bytes = await seal(KEY, await keysOf(brian, phil), text("hello"));
  assert.equal(str((await opens(phil, bytes))!.text), "hello");
  const { head, before } = partsOf(bytes);
  // One byte in the commitment, each slot, the salt, the sealed text and its tag.
  for (const at of [0, 31, 33, 33 + 1168, 33 + 1130, head.length, before.length, bytes.length - 1]) {
    const changed = bytes.slice();
    changed[at]! ^= 1;
    for (const who of [brian, phil]) {
      const opened = await opens(who, changed).catch((e: unknown) => {
        assert.ok(e instanceof InvalidFile, String(e));
        return undefined;
      });
      assert.equal(opened, undefined, `byte ${at}`);
    }
  }
  for (const short of [0, 32, 33, 100, before.length, bytes.length - 1100]) {
    await invalid(opens(phil, bytes.slice(0, short)));
  }
  await invalid(opens(phil, concat(bytes, new Uint8Array(1))));
});

test("a copy under another author, id or version does not open", async () => {
  const { raw, key } = await writeItem(brian, POST);
  const body = raw.slice(find(raw, "\n\n") + 2);
  const copy = async (who: Identity, id: string, version: number) => {
    const headers = [
      ["id", id],
      ["version", String(version)],
      ["created", "2026-12-14T09:00:00Z"],
      ["type", PRIVATE_TYPE],
    ] as const;
    const head = await signedWith(who, headers, body);
    return readAs(phil, head);
  };
  assert.ok(!isSealed(await copy(brian, key.id, key.version)));
  assert.ok(isSealed(await copy(stranger, key.id, key.version)));
  assert.ok(isSealed(await copy(brian, "b".repeat(32), key.version)));
  assert.ok(isSealed(await copy(brian, key.id, 2)));
});

/** Signs a file whose body is any bytes. `signedAt` takes text. */
async function signedWith(who: Identity, headers: readonly (readonly [string, string])[], body: Bytes): Promise<Bytes> {
  const all = [["nntp2", String(FORMAT)], ["author", who.publicKey], ...headers] as [string, string][];
  const signed = formatContent({ headers: all.map(([key, value]) => ({ key, value })), body });
  return concat(text(`sig: ${await who.sign(signed)}\n`), signed);
}

test("slots that hold different keys do not open", async () => {
  // Two whole posts for two people, put together as one: each would read another text.
  const one = partsOf(await seal(KEY, await keysOf(phil), text("yes")));
  const two = partsOf(await seal(KEY, await keysOf(tester), text("no")));
  const both = concat(one.commit, new Uint8Array([2]), one.slots[0]!, two.slots[0]!, one.salt, one.sealed);
  await invalid(opens(tester, both), /same key/);
  await invalid(opens(phil, both), /changed/);
});

test("sealing again keeps the readers and their slots, with a new salt each time", async () => {
  const bytes = await seal(KEY, await keysOf(brian, phil), text("old"));
  const opened = (await opens(brian, bytes))!;
  const [a, b] = [await opened.again(text("old")), await opened.again(text("new"))];
  const salts = [bytes, a, b].map((x) => toHex(partsOf(x).salt));
  assert.equal(new Set(salts).size, 3);
  for (const again of [a, b]) assert.deepEqual(partsOf(again).head, partsOf(bytes).head);
  assert.equal(str((await opens(phil, b))!.text), "new");
  assert.equal(await opens(tester, b), undefined);
});

/** Signs a private item whose sealed part has exactly these headers, for as many readers as `sealedTo`. */
async function crafted(
  inner: readonly (readonly [string, string])[],
  { sealedTo = [brian, phil], outside = [] as [string, string][], body = "hi" } = {},
): Promise<Bytes> {
  const content = { headers: inner.map(([key, value]) => ({ key, value })), body: text(body) };
  const headers: [string, string][] = [
    ["id", "a".repeat(32)],
    ["version", "1"],
    ["created", "2026-12-14T09:00:00Z"],
    ["type", PRIVATE_TYPE],
    ...outside,
  ];
  return signedWith(brian, headers, await seal(KEY, await keysOf(...sealedTo), formatContent(content)));
}

test("a private item that breaks a rule is missing", async () => {
  const to = ["to", phil.publicKey] as const;
  const type = ["type", "text/plain"] as const;
  const nntp2 = ["nntp2", String(FORMAT)] as const;
  const good = [nntp2, type, to];
  assert.equal(str((await readAs(phil, await crafted(good))).body), "hi");
  // A header that no reader knows yet is ignored.
  await readAs(phil, await crafted([...good, ["x-later", "1"]]));

  const missing = async (inner: readonly (readonly [string, string])[], why: RegExp, how = {}) =>
    invalid(readAs(phil, await crafted(inner, how)), why);
  await missing([nntp2, type], /one reader for each/);
  await missing([...good, ["to", tester.publicKey]], /one reader for each/);
  await missing([...good, to], /given twice/, { sealedTo: [brian, phil, phil] });
  await missing([...good, ["to", brian.publicKey]], /names the author/, { sealedTo: [brian, phil, tester] });
  await missing([...good, ["to", "phil"]], /bad "to"/, { sealedTo: [brian, phil, tester] });
  await missing([["nntp2", String(FORMAT + 1)], type, to], /two versions/);
  await missing([type, to], /"nntp2"/);
  await missing([nntp2, to], /"type"/);
  await missing([nntp2, ["type", PRIVATE_TYPE], to], /sealed in another/);
  await missing([nntp2, ["type", `${PRIVATE_TYPE.toUpperCase()}; a=b`], to], /sealed in another/);
  for (const [key, value] of [
    ["author", phil.publicKey],
    ["id", "a".repeat(32)],
    ["version", "1"],
    ["created", "2026-12-14T09:00:00Z"],
  ] as const) {
    await missing([...good, [key, value]], /header inside/);
  }
  await missing([nntp2, ["type", REACTION_TYPE], to], /reaction/);
  for (const key of ["title", "ref", "file"]) {
    const raw = await crafted(good, { outside: [[key, "x"]] });
    // Anyone can see this one is wrong, with no key.
    await invalid(readItem(raw), /header outside/);
    await invalid(readAs(phil, raw), /header outside/);
  }
  await invalid(
    readItem(
      await signedAt(
        brian,
        FORMAT,
        [
          ["id", "a".repeat(32)],
          ["version", "1"],
          ["created", "2026-12-14T09:00:00Z"],
          ["type", PRIVATE_TYPE],
        ],
        "not sealed",
      ),
    ),
  );
});

test("a private item's thread is ignored, inside or out, and the item still opens", async () => {
  const thread = ["thread", `${phil.publicKey}/${"b".repeat(32)}`] as const;
  const inner = [
    ["nntp2", String(FORMAT)],
    ["type", "text/plain"],
    ["ref", formatRef(REF)],
    ["to", phil.publicKey],
  ] as const;
  for (const raw of [await crafted([...inner, thread]), await crafted(inner, { outside: [[...thread]] })]) {
    assert.equal((await readItem(raw)).thread, undefined);
    const opened = await readAs(phil, raw);
    assert.equal(opened.thread, undefined);
    assert.equal(str(opened.body), "hi");
  }
});

test("a tag in the file of a private item is ignored, one inside is used, and the item opens", async () => {
  const inner = [
    ["nntp2", String(FORMAT)],
    ["type", "text/markdown"],
    ["to", phil.publicKey],
  ] as const;
  const tag = ["tag", "bread"] as const;
  const outside = await crafted(inner, { outside: [[...tag]] });
  assert.deepEqual((await readItem(outside)).tags, []);
  assert.deepEqual((await readAs(phil, outside)).tags, []);
  const inside = await crafted([...inner, tag]);
  assert.deepEqual((await readItem(inside)).tags, []);
  assert.deepEqual((await readAs(phil, inside)).tags, ["bread"]);
});

test("writeItem refuses a private item that readers would reject", async () => {
  const body = text("hi");
  await assert.rejects(writeItem(brian, { body, readers: [readers[0], readers[0]] }), /twice/);
  await assert.rejects(writeItem(brian, { body, readers: [await reader(brian)] }), /author/);
  await assert.rejects(writeItem(brian, { body, readers, files: [`${"a".repeat(64)}.png`] }), /files/);
  await assert.rejects(writeItem(brian, { body, type: PRIVATE_TYPE }), /not its type/);
  await assert.rejects(writeItem(brian, { body, readers, type: PRIVATE_TYPE }), /not its type/);
  const many = Array.from({ length: 255 }, (_, i) => ({
    publicKey: String(i).padStart(64, "0"),
    encryptKey: readers[0].encryptKey,
  }));
  await assert.rejects(writeItem(brian, { body, readers: many }), /at most 254/);
  const { raw } = await writeItem(brian, { body, readers: many.slice(1) });
  assert.equal((await readAs(brian, raw)).to!.length, 254);
});

test("a key that cannot be sealed to is not usable, and asking never throws", async () => {
  const good = readers[0].encryptKey;
  assert.ok(await isUsable(good));
  for (const bad of ["", "00", "f".repeat(2432), "0".repeat(2432), good.toUpperCase(), good.slice(2)]) {
    assert.equal(await isUsable(bad), false, bad.slice(0, 8));
  }
});

const PRIVATE_HEADERS = [
  ["id", "a".repeat(32)],
  ["version", "1"],
  ["created", "2026-12-14T09:00:00Z"],
  ["type", PRIVATE_TYPE],
] as const;

/** `seal`, which also gives the content key that it keeps to itself: the first 32 random bytes it asks for. */
async function sealKeeping(keys: readonly string[], inner: Bytes): Promise<{ bytes: Bytes; contentKey: Bytes }> {
  const made: Bytes[] = [];
  const real = crypto.getRandomValues.bind(crypto);
  const random = mock.method(crypto, "getRandomValues", (array: Bytes) => {
    made.push(real(array));
    return array;
  });
  try {
    const bytes = await seal(KEY, keys, inner);
    return { bytes, contentKey: made.find((a) => a.length === 32)! };
  } finally {
    random.mock.restore();
  }
}

/**
 * The commitment and salt of `bytes`, with `slots` and with `padded` sealed under
 * their content key. It encrypts a second text with the key that `bytes` used,
 * which only a test may do. The post key is for `itemKey`.
 */
async function rebuilt(
  bytes: Bytes,
  contentKey: Bytes,
  slots: readonly Bytes[],
  padded: Bytes,
  itemKey = KEY,
): Promise<Bytes> {
  const { commit, salt } = partsOf(bytes);
  const before = concat(commit, new Uint8Array([slots.length]), ...slots, salt);
  const secret = await crypto.subtle.importKey("raw", contentKey, "HKDF", false, ["deriveKey"]);
  const postKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: text(`nntp2 private post 1${itemKey}`) },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = new Uint8Array(12);
  return concat(
    before,
    new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: before }, postKey, padded)),
  );
}

/** `size` bytes: `length` as 4 bytes, big-endian, then `inner`, then zeros. */
function padded(length: number, inner: Bytes, size = 1024): Bytes {
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, length);
  out.set(inner, 4);
  return out;
}

test("a slot whose X25519 half is weak is someone else's, and every reader still opens the item", async () => {
  const { bytes, contentKey } = await sealKeeping(await keysOf(brian, phil), text("hello"));
  // The last 32 of the 1,120 bytes are the X25519 half. Zeros there make decapsulation throw, for every key.
  const weak = new Uint8Array(1168).fill(7);
  weak.fill(0, 1088, 1120);
  // First, so that each reader tries it before their own.
  const body = await rebuilt(bytes, contentKey, [weak, ...partsOf(bytes).slots], padded(5, text("hello")));
  for (const who of [brian, phil]) assert.equal(str((await opens(who, body))!.text), "hello");
  assert.equal(await opens(stranger, body), undefined);
  assert.ok(isSealed(await readAs(stranger, await signedWith(brian, PRIVATE_HEADERS, body))));
});

/** A slot for `encryptKey` that holds `contentKey`, made as the format says, but for what `about` gives to hash. */
async function slotFor(
  encryptKey: string,
  contentKey: Bytes,
  about: (sent: Bytes, reader: Bytes) => readonly Bytes[],
): Promise<Bytes> {
  const reader = fromHex(encryptKey)!;
  const kem = await crypto.subtle.importKey("raw-public", reader, "MLKEM768-X25519", false, ["encapsulateBits"]);
  const { sharedKey, ciphertext } = await crypto.subtle.encapsulateBits("MLKEM768-X25519", kem);
  const sent = new Uint8Array(ciphertext);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", concat(...about(sent, reader))));
  const slotKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: concat(text("nntp2 private slot 1"), hash) },
    await crypto.subtle.importKey("raw", sharedKey, "HKDF", false, ["deriveKey"]),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(12) }, slotKey, contentKey);
  return concat(sent, new Uint8Array(sealed));
}

test("a slot's key is tied to the item, to the 1,120 bytes and to the reader's key", async () => {
  const { bytes, contentKey } = await sealKeeping(await keysOf(phil), text("hello"));
  const [philKey] = await keysOf(phil);
  const opened = async (about: (sent: Bytes, reader: Bytes) => readonly Bytes[]) =>
    opens(
      phil,
      await rebuilt(bytes, contentKey, [await slotFor(philKey!, contentKey, about)], padded(5, text("hello"))),
    );
  // The wrong ones first, so that what is missing from the key is what a failure names.
  assert.equal(await opened((sent) => [text(KEY), sent]), undefined, "without the reader's key");
  assert.equal(await opened((_, reader) => [text(KEY), reader]), undefined, "without the 1,120 bytes");
  assert.equal(await opened((sent, reader) => [sent, reader]), undefined, "without the item key");
  assert.equal(str((await opened((sent, reader) => [text(KEY), sent, reader]))!.text), "hello");
});

test("the key of the sealed text is tied to the item", async () => {
  const { bytes, contentKey } = await sealKeeping(await keysOf(phil), text("hello"));
  const { slots } = partsOf(bytes);
  // The slot is right for this item in each, so only the key of the text is wrong.
  const sealedFor = async (itemKey: string) =>
    opens(phil, await rebuilt(bytes, contentKey, slots, padded(5, text("hello")), itemKey));
  await invalid(sealedFor(""), /changed after/);
  for (const other of [
    `${phil.publicKey}/${"a".repeat(32)}/1`,
    `${brian.publicKey}/${"b".repeat(32)}/1`,
    `${brian.publicKey}/${"a".repeat(32)}/2`,
  ]) {
    await invalid(sealedFor(other), /changed after/);
  }
  assert.equal(str((await sealedFor(KEY))!.text), "hello");
});

test("a private item is sealed to 1 to 255 keys, and only to whole ones", async () => {
  const [good] = await keysOf(phil);
  // The count is one byte: 256 would be written as 0.
  for (const count of [0, 256]) {
    await assert.rejects(seal(KEY, Array<string>(count).fill(good!), text("hello")), /1 to 255 readers/);
  }
  for (const bad of ["", good!.slice(2), `${good!}00`, good!.toUpperCase()]) {
    await assert.rejects(seal(KEY, [good!, bad], text("hello")), /^Error: not an encryption key$/);
  }
});

test("a private item with less than the least sealed text is cut short, and anyone can see that without a key", async () => {
  const bytes = await seal(KEY, await keysOf(brian, phil), text("hello"));
  const { before } = partsOf(bytes);
  for (const length of [33, before.length, before.length + 16, before.length + 512 + 16, bytes.length - 1]) {
    const cut = bytes.slice(0, length);
    await invalid(opens(phil, cut), /cut short/);
    await invalid(readItem(await signedWith(brian, PRIVATE_HEADERS, cut)), /cut short/);
  }
});

test("a body put in place of the one that was signed is refused before any slot is tried", async () => {
  // Anyone can seal a text to the readers of a post, for that same item. Only the signature says who wrote it.
  const inner = [
    ["nntp2", String(FORMAT)],
    ["type", "text/plain"],
    ["to", phil.publicKey],
  ] as const;
  const [real, other] = [await crafted(inner), await crafted(inner, { body: "not by Brian" })];
  const afterSig = (raw: Bytes) => find(raw, "\n") + 1;
  const forged = concat(real.slice(0, afterSig(real)), other.slice(afterSig(other)));
  const body = forged.slice(find(forged, "\n\n") + 2);
  assert.match(str((await opens(phil, body))!.text), /not by Brian$/, "the body alone opens");

  const tries = mock.method(crypto.subtle, "decapsulateBits");
  try {
    for (const who of [brian, phil]) await invalid(readAs(who, forged), /signature/);
    assert.equal(tries.mock.callCount(), 0);
    assert.equal(str((await readAs(phil, real)).body), "hi");
    assert.ok(tries.mock.callCount() > 0, "the count sees a slot that is tried");
  } finally {
    tries.mock.restore();
  }
});

test("a private item with no slots is wrong, and anyone can see that without a key", async () => {
  const { commit, salt, sealed } = partsOf(await seal(KEY, await keysOf(phil), text("hello")));
  const none = concat(commit, new Uint8Array([0]), salt, sealed);
  await invalid(opens(phil, none), /at least one reader/);
  await invalid(readItem(await signedWith(brian, PRIVATE_HEADERS, none)), /at least one reader/);
});

test("a sealed text whose length runs past its padding does not open", async () => {
  const { bytes, contentKey } = await sealKeeping(await keysOf(brian, phil), text("hello"));
  const { slots } = partsOf(bytes);
  const full = text("x".repeat(1020));
  assert.equal(str((await opens(phil, await rebuilt(bytes, contentKey, slots, padded(1020, full))))!.text), str(full));
  for (const length of [1021, 0xffffffff]) {
    await invalid(opens(phil, await rebuilt(bytes, contentKey, slots, padded(length, full))), /cut short/);
  }
});

test("a header inside a private item that holds a carriage return is wrong", async () => {
  const inner = text(`nntp2: ${FORMAT}\ntype: text/plain\ntitle: hi\r\nto: ${phil.publicKey}\n\nhi`);
  const raw = await signedWith(brian, PRIVATE_HEADERS, await seal(KEY, await keysOf(brian, phil), inner));
  await invalid(readAs(phil, raw), /bad header line/);
});

test("three slots come in all six orders, so a place does not say whose a slot is", async () => {
  const people = [brian, phil, tester];
  const keys = await keysOf(...people);
  const orders = new Set<string>();
  // Of 120 fair shuffles, one of the six orders is missing less than once in a hundred million runs.
  for (let i = 0; i < 120; i++) {
    const { commit, slots, salt, sealed } = partsOf(await seal(KEY, keys, text("hello")));
    // A file with one slot alone is one that its reader can tell was changed. To anyone else, it is not theirs.
    const isOf = async (who: Identity, slot: Bytes) =>
      opens(who, concat(commit, new Uint8Array([1]), slot, salt, sealed)).then(
        () => false,
        () => true,
      );
    const order = await Promise.all(
      slots.map(async (slot) => (await Promise.all(people.map((who) => isOf(who, slot)))).indexOf(true)),
    );
    orders.add(order.join(""));
  }
  assert.deepEqual([...orders].sort(), ["012", "021", "102", "120", "201", "210"]);
});

test("anyone can see, without a key, a private item whose sealed text is not padded to a power of two", async () => {
  const { bytes, contentKey } = await sealKeeping(await keysOf(brian, phil), text("hello"));
  const { slots } = partsOf(bytes);
  const sealedIn = async (size: number) => rebuilt(bytes, contentKey, slots, padded(5, text("hello"), size));
  assert.equal(str((await opens(phil, await sealedIn(2048)))!.text), "hello");
  for (const body of [
    await sealedIn(1025),
    await sealedIn(1536),
    await sealedIn(2047),
    concat(bytes, new Uint8Array(1)),
  ]) {
    await invalid(readItem(await signedWith(brian, PRIVATE_HEADERS, body)), /power of two/);
    await invalid(opens(phil, body), /power of two/);
  }
});

const SEALED = `${"a".repeat(64)}.sealed`;
const OTHER = `${"b".repeat(64)}.sealed`;
const PLAIN = `${"c".repeat(64)}.jpg`;
const [FILE_KEY_1, FILE_KEY_2] = ["1".repeat(64), "2".repeat(64)];

test("a private post names sealed files with their keys, and only who opens it sees either", async () => {
  const fileKeys = new Map([
    [SEALED, FILE_KEY_1],
    [OTHER, FILE_KEY_2],
  ]);
  const { raw } = await writeItem(brian, { body: text("Look"), readers, files: [SEALED, OTHER], fileKeys });
  for (const who of [brian, phil]) {
    const item = await readAs(who, raw);
    assert.deepEqual([item.files, item.fileKeys], [[SEALED, OTHER], fileKeys]);
  }
  const outside = await readAs(stranger, raw);
  assert.deepEqual([outside.files, outside.fileKeys], [[], undefined]);
  for (const secret of [SEALED, FILE_KEY_1]) assert.equal(find(raw, secret), -1);
  assert.equal(JSON.stringify(await readAs(phil, raw)).includes(FILE_KEY_1), false, "nor by accident in JSON");
});

test("a public item cannot name a sealed file, and a private one no plain file and none without its key", async () => {
  const body = text("Look");
  const fileKeys = new Map([[SEALED, FILE_KEY_1]]);
  await assert.rejects(writeItem(brian, { body, files: [SEALED] }), /none that is sealed/);
  await assert.rejects(writeItem(brian, { body, files: [PLAIN], fileKeys }), /no key of a file/);
  for (const files of [[PLAIN], [SEALED, PLAIN], [OTHER]]) {
    await assert.rejects(writeItem(brian, { body, readers, files, fileKeys }), /only sealed files, each with its key/);
  }
  // With a key, so that only its name is what is wrong.
  const withKey = new Map([[PLAIN, FILE_KEY_1]]);
  await assert.rejects(writeItem(brian, { body, readers, files: [PLAIN], fileKeys: withKey }), /only sealed files/);
  const bad = new Map([[SEALED, "not a key"]]);
  await assert.rejects(writeItem(brian, { body, readers, files: [SEALED], fileKeys: bad }), /each with its key/);
  const reaction = { type: REACTION_TYPE, refs: [REF], body: text("👍"), readers, files: [SEALED], fileKeys };
  await assert.rejects(writeItem(brian, reaction), /in Markdown/);
});

test("a reader ignores a file of the wrong shape, and shows the item", async () => {
  const file = (value: string) => ["file", value] as const;
  const good = [
    ["nntp2", String(FORMAT)],
    ["type", "text/markdown"],
    ["to", phil.publicKey],
  ] as const;
  const read = async (...values: string[]) => {
    const item = await readAs(phil, await crafted([...good, ...values.map(file)]));
    assert.equal(str(item.body), "hi");
    return item;
  };
  const none = await read(
    PLAIN,
    SEALED,
    `${SEALED} `,
    `${SEALED} x`,
    `${SEALED} ${FILE_KEY_1} x`,
    `${PLAIN} ${FILE_KEY_1}`,
  );
  assert.deepEqual([none.files, none.fileKeys], [[], undefined]);
  const twice = await read(`${SEALED} ${FILE_KEY_1}`, `${SEALED} ${FILE_KEY_2}`);
  assert.deepEqual([twice.files, twice.fileKeys!.get(SEALED)], [[SEALED], FILE_KEY_1], "the first one counts");
  const many = await read(...[..."abcdef"].map((c) => `${c.repeat(64)}.sealed ${FILE_KEY_1}`));
  assert.equal(many.files.length, 4);
  // A file that is named twice is one of the four, and not two.
  const names = [..."abcde"].map((c) => `${c.repeat(64)}.sealed`);
  const [a, ...others] = names.map((name) => `${name} ${FILE_KEY_1}`);
  const repeated = await read(a!, a!, `${names[0]!} ${FILE_KEY_2}`, ...others);
  assert.deepEqual(
    [...repeated.fileKeys!],
    names.slice(0, 4).map((name) => [name, FILE_KEY_1]),
  );

  const open = [
    ["id", "a".repeat(32)],
    ["version", "1"],
    ["created", "2026-12-14T09:00:00Z"],
    ["type", "text/markdown"],
    file(`${SEALED} ${FILE_KEY_1}`),
    file(SEALED),
    file(PLAIN),
  ] as const;
  const item = await readItem(await signedWith(brian, open, text("hi")));
  assert.deepEqual([item.files, item.fileKeys], [[PLAIN], undefined]);
});
