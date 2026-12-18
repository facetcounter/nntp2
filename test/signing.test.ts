import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { isEmoji, newContentId, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Bytes, loadIdentity, newIdentity, verify } from "../src/keys.ts";
import { parseConnection, readProfile, trustOf, writeProfile } from "../src/profile.ts";
import { FORMAT, InvalidFile, NewerFormat, writeSigned } from "../src/signed.ts";
import { signedAt } from "./helpers.ts";

const text = (s: string): Bytes => new TextEncoder().encode(s);
const str = (b: Uint8Array): string => new TextDecoder().decode(b);

/** Replaces the first occurrence of `from` in a file, and checks it was there. */
function swap(raw: Bytes, from: string, to: string): Bytes {
  const before = str(raw);
  assert.ok(before.includes(from), `test bug: ${JSON.stringify(from)} not in file`);
  return text(before.replace(from, to));
}

const invalid = (promise: Promise<unknown>, why: string) => assert.rejects(promise, InvalidFile, why);

test("keys and signatures match the Ed25519 standard (RFC 8032, test 1)", async () => {
  const id = await loadIdentity("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
  assert.equal(id.publicKey, "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
  const sig = await id.sign(new Uint8Array(0));
  assert.equal(
    sig,
    "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
  );
  assert.equal(await verify(id.publicKey, new Uint8Array(0), sig), true);
  assert.equal(await verify(id.publicKey, text("x"), sig), false);
});

test("verify returns false for garbage instead of throwing", async () => {
  const id = await newIdentity();
  const sig = await id.sign(text("hi"));
  assert.equal(await verify("not a key", text("hi"), sig), false);
  assert.equal(await verify(id.publicKey, text("hi"), "not a signature"), false);
  assert.equal(await verify("0".repeat(64), text("hi"), sig), false);
});

test("an error while verifying counts as not verified", async () => {
  // Node verifies a key that is not a point as false. Another WebCrypto may throw instead.
  const id = await newIdentity();
  const sig = await id.sign(text("hi"));
  for (const method of ["importKey", "verify"] as const) {
    const broken = mock.method(crypto.subtle, method, () => Promise.reject(new Error(`${method} failed`)));
    try {
      assert.equal(await verify(id.publicKey, text("hi"), sig), false, method);
    } finally {
      broken.mock.restore();
    }
  }
  assert.equal(await verify(id.publicKey, text("hi"), sig), true);
});

test("a private key must be 64 hex characters", async () => {
  await assert.rejects(loadIdentity(""));
  await assert.rejects(loadIdentity("abc"));
  await assert.rejects(loadIdentity("Z".repeat(64)));
});

test("an item survives a round trip", async () => {
  const me = await newIdentity();
  const parent = { author: "a".repeat(64), id: "b".repeat(32), version: 3 };
  const latest = { author: "c".repeat(64), id: "d".repeat(32) };
  const body = text("hello\n\nworld: with a colon\n");
  const { raw, key } = await writeItem(me, { title: "A title", refs: [parent, latest], body });

  assert.equal(key.author, me.publicKey);
  assert.equal(key.version, 1);
  const item = await readItem(raw, key);
  assert.deepEqual(item.key, key);
  assert.equal(item.title, "A title");
  assert.equal(item.type, "text/markdown");
  assert.deepEqual(item.refs, [parent, latest]);
  assert.equal(str(item.body), str(body));
});

test("an item's body can be empty, or any bytes", async () => {
  const me = await newIdentity();
  const empty = await writeItem(me, { body: new Uint8Array(0) });
  assert.equal((await readItem(empty.raw)).body.length, 0);

  const bytes = new Uint8Array([0, 255, 10, 10, 13, 128]);
  const binary = await writeItem(me, { type: "application/octet-stream", body: bytes });
  assert.deepEqual([...(await readItem(binary.raw)).body], [...bytes]);
});

test("an edit keeps the content id and raises the version", async () => {
  const me = await newIdentity();
  const first = await writeItem(me, { body: text("v1") });
  const second = await writeItem(me, { id: first.key.id, version: 2, body: text("v2") });
  assert.equal(second.key.id, first.key.id);
  assert.equal((await readItem(second.raw, second.key)).key.version, 2);
});

test("any change to an item is detected", async () => {
  const me = await newIdentity();
  const other = await newIdentity();
  const item = { id: "e".repeat(32), created: "2026-12-09T00:00:00Z", title: "T", body: text("original\n") };
  const { raw } = await writeItem(me, item);
  const theirs = await writeItem(other, item);
  const sigLine = (b: Bytes) => str(b).split("\n")[0]!;

  await invalid(readItem(swap(raw, "original", "modified")), "body changed");
  await invalid(readItem(swap(raw, "title: T", "title: X")), "header changed");
  await invalid(readItem(swap(raw, "version: 1", "version: 2")), "version changed");
  await invalid(readItem(swap(raw, `id: ${"e".repeat(32)}`, `id: ${"f".repeat(32)}`)), "id changed");
  await invalid(
    readItem(swap(raw, "title: T", "title: T\nref: " + "a".repeat(64) + "/" + "b".repeat(32))),
    "header added",
  );
  await invalid(readItem(swap(raw, me.publicKey, other.publicKey)), "author swapped");
  await invalid(readItem(swap(raw, sigLine(raw), sigLine(theirs.raw))), "signature swapped");
});

test("a valid item is rejected at the wrong key", async () => {
  const me = await newIdentity();
  const other = await newIdentity();
  const { raw, key } = await writeItem(me, { body: text("hi") });
  await readItem(raw, key);
  await invalid(readItem(raw, { ...key, author: other.publicKey }), "another user's tree");
  await invalid(readItem(raw, { ...key, id: "0".repeat(32) }), "another content id");
  await invalid(readItem(raw, { ...key, version: 2 }), "another version");
});

test("malformed items are rejected", async () => {
  const me = await newIdentity();
  const { raw } = await writeItem(me, { created: "2026-12-09T00:00:00Z", body: text("hi") });
  await invalid(readItem(text("")), "empty");
  await invalid(readItem(text("nntp2: 1\n\nbody")), "no signature line");
  await invalid(readItem(text("sig: 00\nno blank line")), "no blank line");
  await invalid(readItem(text("sig: 00\nBad Key: x\n\n")), "bad header name");
  await invalid(readItem(new Uint8Array([...text("sig: 00\ntitle: "), 0xff, ...text("\n\n")])), "bad UTF-8");

  // Signed by the author, but not well formed: the signature is not enough.
  const signedBad = async (from: string, to: string) => {
    const file = str(swap(raw, from, to));
    const signed = file.slice(file.indexOf("\n") + 1);
    return text(`sig: ${await me.sign(text(signed))}\n${signed}`);
  };
  await invalid(readItem(await signedBad("nntp2: 1", "nntp2: 2")), "unknown format version");
  await invalid(readItem(await signedBad("version: 1", "version: 0")), "version 0");
  await invalid(readItem(await signedBad("created: 2026-12-09T00:00:00Z", "created: yesterday")), "bad time");
  await invalid(readItem(await signedBad("type: text/markdown", "type: a\ntype: b")), "two types");
  await invalid(readItem(await signedBad("type: text/markdown", "type: a\nref: nonsense")), "bad ref");
});

test("a newer format is told apart from a bad file, and only once its signature is good", async () => {
  const me = await newIdentity();
  const other = await newIdentity();
  const id = "a".repeat(32);
  const key = { author: me.publicKey, id, version: 1 };
  // Nothing else in it has to make sense to this code.
  const item = (format: number | string) => signedAt(me, format, [["id", id], ["version", "1"], ["when", "?"]], "hi"); // prettier-ignore
  const profile = await signedAt(me, FORMAT + 1, [["name", "me"]]);
  const raw = await item(FORMAT + 1);

  const newer = (e: unknown) => e instanceof NewerFormat && /Update nntp2/.test(e.message);
  await assert.rejects(readItem(raw, key), newer);
  await assert.rejects(readProfile(profile, me.publicKey), newer);

  const notNewer = (promise: Promise<unknown>, why: string) =>
    assert.rejects(promise, (e) => e instanceof InvalidFile && !(e instanceof NewerFormat), why);
  await notNewer(readItem(swap(raw, "hi", "ho"), key), "the body was changed");
  await notNewer(readItem(raw, { ...key, author: other.publicKey }), "another user's tree");
  await notNewer(readProfile(profile, other.publicKey), "another user's tree");
  for (const bad of ["0", "-1", "01", "1.5", "two", ""]) await notNewer(readItem(await item(bad), key), bad);
});

test("writeItem refuses values that would not read back", async () => {
  const me = await newIdentity();
  await assert.rejects(writeItem(me, { title: "two\nlines", body: text("") }));
  await assert.rejects(writeItem(me, { id: "short", body: text("") }));
  await assert.rejects(writeItem(me, { version: 0, body: text("") }));
  await assert.rejects(writeItem(me, { version: 1.5, body: text("") }));
});

test("a reaction survives a round trip", async () => {
  const me = await newIdentity();
  const to = { author: "a".repeat(64), id: "b".repeat(32), version: 2 };
  for (const emoji of ["👍", "❤️", "👨‍👩‍👧", "🇳🇿", "1️⃣", "👍🏽"]) {
    const { raw, key } = await writeItem(me, { type: REACTION_TYPE, refs: [to], body: text(emoji) });
    const item = await readItem(raw, key);
    assert.equal(item.type, REACTION_TYPE);
    assert.deepEqual(item.refs, [to]);
    assert.equal(str(item.body), emoji);
  }
});

test("one emoji is one grapheme cluster with no space or control character", () => {
  for (const ok of ["👍", "❤️", "👨‍👩‍👧", "🇳🇿", "🎉"]) assert.equal(isEmoji(ok), true, ok);
  for (const bad of ["", "👍👍", "hi", "👍 ", " ", "\n", "\u0007", "🇳🇿🇳🇿"])
    assert.equal(isEmoji(bad), false, JSON.stringify(bad));
  assert.equal(isEmoji("👍" + "\u{1F3FD}".repeat(20)), false, "over 64 bytes");
});

test("a reaction that breaks the rules is rejected, and writeItem will not sign one", async () => {
  const me = await newIdentity();
  const to = `${"a".repeat(64)}/${"b".repeat(32)}`;
  /** Signs a reaction with these extra headers and body, bypassing writeItem's check. */
  const signed = (extra: [string, string][], body: string) =>
    writeSigned(
      me,
      [
        { key: "id", value: newContentId() },
        { key: "version", value: "1" },
        { key: "created", value: "2026-12-01T00:00:00Z" },
        { key: "type", value: REACTION_TYPE },
        ...extra.map(([key, value]) => ({ key, value })),
      ],
      text(body),
    );
  await readItem(await signed([["ref", to]], "👍"));
  await invalid(readItem(await signed([], "👍")), "no ref");
  await invalid(
    readItem(
      await signed(
        [
          ["ref", to],
          ["ref", to],
        ],
        "👍",
      ),
    ),
    "two refs",
  );
  await invalid(
    readItem(
      await signed(
        [
          ["title", "Nice"],
          ["ref", to],
        ],
        "👍",
      ),
    ),
    "a title",
  );
  await invalid(readItem(await signed([["ref", to]], "👍🎉")), "two emoji");
  await invalid(readItem(await signed([["ref", to]], "nice")), "a word");
  await invalid(readItem(await signed([["ref", to]], "")), "an empty body");

  const ref = { author: "a".repeat(64), id: "b".repeat(32) };
  await assert.rejects(writeItem(me, { type: REACTION_TYPE, refs: [ref], body: text("nice") }));
  await assert.rejects(writeItem(me, { type: REACTION_TYPE, body: text("👍") }));
});

test("items of other types are read as before", async () => {
  const me = await newIdentity();
  const ref = { author: "a".repeat(64), id: "b".repeat(32) };
  // A reply with a title and two refs, and a body that is a word, was valid before reactions and still is.
  const { raw } = await writeItem(me, { title: "Re", refs: [ref, ref], body: text("nice") });
  assert.equal(str((await readItem(raw)).body), "nice");
});

test("a profile survives a round trip", async () => {
  const me = await newIdentity();
  const brian = await newIdentity();
  const phil = await newIdentity();
  const connections = [
    {
      publicKey: brian.publicKey,
      type: "pull",
      location: "git@github.com:facetcounter/brianKantor-nntp2.git",
      handle: "brianKantor",
      alias: "bri",
      others: [],
    },
    {
      publicKey: phil.publicKey,
      type: "pull",
      location: "https://example.com/b.git?x=1",
      others: [["since", "2026"]] as const,
    },
  ];
  const raw = await writeProfile(me, { handle: "facetcounter-test", connections, bio: "Hello.\n" });
  const profile = await readProfile(raw, me.publicKey);
  assert.equal(profile.publicKey, me.publicKey);
  assert.equal(profile.handle, "facetcounter-test");
  assert.deepEqual(profile.connections, connections);
  assert.match(
    new TextDecoder().decode(raw),
    new RegExp(
      "^connection: key=[0-9a-f]{64} type=pull " +
        "location=git@github.com:facetcounter/brianKantor-nntp2.git handle=brianKantor alias=bri$",
      "m",
    ),
  );
  assert.equal(profile.bio, "Hello.\n");
});

test("each step of trust is written after the alias and read back, and other text is kept and means nothing", async () => {
  const me = await newIdentity();
  const c = {
    publicKey: "a".repeat(64),
    type: "pull",
    location: "https://example.com/a.git",
    alias: "bri",
    others: [],
  };
  for (const trust of ["1", "2", "3", "4", "5", "9", "high", "0", "2.5"]) {
    const raw = await writeProfile(me, { connections: [{ ...c, trust }] });
    assert.match(new TextDecoder().decode(raw), new RegExp(` alias=bri trust=${trust.replace(".", "\\.")}$`, "m"));
    const [read] = (await readProfile(raw, me.publicKey)).connections;
    assert.equal(read?.trust, trust, "kept as it was written");
    assert.equal(trustOf(read), /^[1-5]$/.test(trust) ? Number(trust) : undefined, trust);
  }
  assert.equal(trustOf({}), undefined, "none said");
});

test("a profile needs nothing but a signature", async () => {
  const me = await newIdentity();
  const profile = await readProfile(await writeProfile(me, {}));
  assert.equal(profile.handle, undefined);
  assert.deepEqual(profile.connections, []);
  assert.equal(profile.bio, "");
});

test("a changed or misplaced profile is rejected", async () => {
  const me = await newIdentity();
  const brian = await newIdentity();
  const mallory = await newIdentity();
  const connections = [
    { publicKey: brian.publicKey, type: "pull", location: "https://example.com/brianKantor-nntp2.git", others: [] },
  ];
  const raw = await writeProfile(me, { handle: "me", connections });

  await invalid(readProfile(swap(raw, brian.publicKey, mallory.publicKey)), "connection's key swapped");
  await invalid(readProfile(swap(raw, "handle: me", "handle: you")), "handle changed");
  await invalid(readProfile(swap(raw, "type=pull", "type=mutual")), "type changed");
  await invalid(readProfile(raw, brian.publicKey), "found in another user's tree");
});

test("an item is not a profile, and a profile is not an item", async () => {
  const me = await newIdentity();
  const item = await writeItem(me, { body: text("hi") });
  const profile = await writeProfile(me, { handle: "me" });
  await invalid(readProfile(item.raw), "item read as profile");
  await invalid(readItem(profile), "profile read as item");
});

test("writeProfile refuses names that are unsafe as directory names", async () => {
  const me = await newIdentity();
  const c = { publicKey: "a".repeat(64), type: "pull", location: "https://example.com/a.git", others: [] };
  for (const name of ["", ".", "..", "../x", "a/b", "a b", ".hidden", "x".repeat(65)]) {
    await assert.rejects(writeProfile(me, { handle: name }), name);
    await assert.rejects(writeProfile(me, { connections: [{ ...c, handle: name }] }), name);
    await assert.rejects(writeProfile(me, { connections: [{ ...c, alias: name }] }), name);
  }
});

test("writeProfile refuses a malformed or repeated connection", async () => {
  const me = await newIdentity();
  const c = { publicKey: "a".repeat(64), type: "pull", location: "https://example.com/a.git", others: [] };
  await assert.rejects(writeProfile(me, { connections: [{ ...c, publicKey: "nope" }] }), "bad key");
  await assert.rejects(writeProfile(me, { connections: [{ ...c, location: "has space" }] }), "space");
  await assert.rejects(writeProfile(me, { connections: [{ ...c, location: "" }] }), "empty location");
  await assert.rejects(writeProfile(me, { connections: [{ ...c, type: "Pull!" }] }), "bad type");
  await assert.rejects(
    writeProfile(me, { connections: [{ ...c, others: [["alias", "x"]] }] }),
    "known field as unknown",
  );
  await assert.rejects(writeProfile(me, { connections: [c, { ...c, alias: "again" }] }), "listed twice");
});

test("a connection line must have key, type and location, each once", () => {
  const key = "a".repeat(64);
  assert.ok(parseConnection(`key=${key} type=pull location=x`));
  assert.ok(parseConnection(`location=x type=pull key=${key}`), "any order");
  assert.equal(parseConnection(`type=pull location=x`), undefined);
  assert.equal(parseConnection(`key=${key} location=x`), undefined);
  assert.equal(parseConnection(`key=${key} type=pull`), undefined);
  assert.equal(parseConnection(`key=${key} type=pull location=x type=pull`), undefined);
  assert.equal(parseConnection(`key=${key}  type=pull location=x`), undefined, "double space");
  assert.equal(parseConnection(`key=${key} type=pull location=`), undefined, "empty value");
  assert.equal(parseConnection(`key=${key} type=pull location=x stray`), undefined, "no =");
  assert.equal(parseConnection(`key=${key} type=newkind location=x`)?.type, "newkind", "unknown types are kept");
});

test("an item's files survive a round trip, and a name this code does not know is left out", async () => {
  const me = await newIdentity();
  const names = ["jpg", "png", "gif", "webp"].map((ext, i) => `${String(i).repeat(64)}.${ext}`);
  const { raw, key } = await writeItem(me, { files: names, body: text("hi") });
  assert.deepEqual((await readItem(raw, key)).files, names);
  await assert.rejects(writeItem(me, { files: [...names, `${"a".repeat(64)}.png`], body: text("hi") }), /at most 4/);
  await assert.rejects(writeItem(me, { files: ["../profile.txt"], body: text("hi") }));

  const later = await writeSigned(
    me,
    [
      { key: "id", value: "a".repeat(32) },
      { key: "version", value: "1" },
      { key: "created", value: "2026-12-09T00:00:00Z" },
      { key: "type", value: "text/markdown" },
      { key: "file", value: `${"a".repeat(64)}.mp4` },
      { key: "file", value: names[0]! },
    ],
    text("hi"),
  );
  assert.deepEqual((await readItem(later)).files, [names[0]]);
});

test("a response's thread survives a round trip, and one that a reader must ignore leaves the item as it is", async () => {
  const me = await newIdentity();
  const post = { author: me.publicKey, id: "b".repeat(32) };
  const ref = { ...post, id: "c".repeat(32) };
  const { raw, key } = await writeItem(me, { refs: [ref], thread: post, body: text("hi") });
  assert.deepEqual((await readItem(raw, key)).thread, post);
  assert.equal((await readItem((await writeItem(me, { refs: [ref], body: text("hi") })).raw)).thread, undefined);

  // writeItem will not sign one that a reader would ignore.
  await assert.rejects(writeItem(me, { thread: post, body: text("a post") }), /public response/);
  await assert.rejects(
    writeItem(me, { type: REACTION_TYPE, refs: [ref], thread: post, body: text("👍") }),
    /public response/,
  );
  await assert.rejects(writeItem(me, { refs: [ref], thread: post, readers: [], body: text("hi") }), /public response/);
  await assert.rejects(writeItem(me, { refs: [ref], thread: { ...post, version: 1 }, body: text("hi") }), /no version/);

  const signed = (headers: [string, string][], type = "text/markdown", body = "hi") =>
    writeSigned(
      me,
      [["id", "a".repeat(32)], ["version", "1"], ["created", "2026-12-09T00:00:00Z"], ["type", type], ...headers].map(
        ([k, value]) => ({ key: k!, value: value! }),
      ),
      text(body),
    );
  const thread = (value: string) => ["thread", value] as [string, string];
  const answer = ["ref", formatRefText(ref)] as [string, string];
  const ignored: [string, [string, string][], string?, string?][] = [
    ["malformed", [answer, thread("not a post")]],
    ["with a version", [answer, thread(`${formatRefText(post)}/1`)]],
    ["two of them", [answer, thread(formatRefText(post)), thread(formatRefText(post))]],
    ["on a post", [thread(formatRefText(post))]],
    ["on a reaction", [answer, thread(formatRefText(post))], REACTION_TYPE, "👍"],
  ];
  for (const [why, headers, type, body] of ignored) {
    const item = await readItem(await signed(headers, type, body));
    assert.equal(item.thread, undefined, why);
  }
});

const formatRefText = (ref: { author: string; id: string }) => `${ref.author}/${ref.id}`;
