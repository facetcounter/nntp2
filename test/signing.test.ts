import assert from "node:assert/strict";
import { test } from "node:test";
import { readItem, writeItem } from "../src/item.ts";
import { type Bytes, loadIdentity, newIdentity, verify } from "../src/keys.ts";
import { parseConnection, readProfile, writeProfile } from "../src/profile.ts";
import { InvalidFile } from "../src/signed.ts";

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
  await invalid(readItem(swap(raw, "title: T", "title: T\nref: " + "a".repeat(64) + "/" + "b".repeat(32))), "header added");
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

test("writeItem refuses values that would not read back", async () => {
  const me = await newIdentity();
  await assert.rejects(writeItem(me, { title: "two\nlines", body: text("") }));
  await assert.rejects(writeItem(me, { id: "short", body: text("") }));
  await assert.rejects(writeItem(me, { version: 0, body: text("") }));
  await assert.rejects(writeItem(me, { version: 1.5, body: text("") }));
});

test("a profile survives a round trip", async () => {
  const me = await newIdentity();
  const alice = await newIdentity();
  const bob = await newIdentity();
  const connections = [
    {
      publicKey: alice.publicKey,
      type: "pull",
      location: "git@github.com:alice/alice-nntp2.git",
      handle: "alice",
      alias: "al",
      others: [],
    },
    { publicKey: bob.publicKey, type: "pull", location: "https://example.com/b.git?x=1", others: [["since", "2026"]] as const },
  ];
  const raw = await writeProfile(me, { handle: "facetcounter", connections, bio: "Hello.\n" });
  const profile = await readProfile(raw, me.publicKey);
  assert.equal(profile.publicKey, me.publicKey);
  assert.equal(profile.handle, "facetcounter");
  assert.deepEqual(profile.connections, connections);
  assert.match(new TextDecoder().decode(raw), /^connection: key=[0-9a-f]{64} type=pull location=git@github.com:alice\/alice-nntp2.git handle=alice alias=al$/m);
  assert.equal(profile.bio, "Hello.\n");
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
  const alice = await newIdentity();
  const mallory = await newIdentity();
  const connections = [
    { publicKey: alice.publicKey, type: "pull", location: "https://example.com/alice-nntp2.git", others: [] },
  ];
  const raw = await writeProfile(me, { handle: "me", connections });

  await invalid(readProfile(swap(raw, alice.publicKey, mallory.publicKey)), "connection's key swapped");
  await invalid(readProfile(swap(raw, "handle: me", "handle: you")), "handle changed");
  await invalid(readProfile(swap(raw, "type=pull", "type=mutual")), "type changed");
  await invalid(readProfile(raw, alice.publicKey), "found in another user's tree");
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
  await assert.rejects(writeProfile(me, { connections: [{ ...c, others: [["alias", "x"]] }] }), "known field as unknown");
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
