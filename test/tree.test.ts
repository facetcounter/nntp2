import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { writeItem } from "../src/item.ts";
import { newIdentity } from "../src/keys.ts";
import { type Connection, writeProfile } from "../src/profile.ts";
import { readTree, readTrees } from "../src/tree.ts";
import { tempDir } from "./helpers.ts";

const body = (s: string) => new TextEncoder().encode(s);

async function treeWith() {
  const identity = await newIdentity();
  const repo = tempDir("tree");
  const tree = path.join(repo, identity.publicKey);
  const put = (rel: string, raw: Uint8Array) => {
    fs.mkdirSync(path.dirname(path.join(tree, rel)), { recursive: true });
    fs.writeFileSync(path.join(tree, rel), raw);
  };
  put("profile.txt", await writeProfile(identity, { handle: "brianKantor" }));
  const v1 = await writeItem(identity, { title: "Hello", body: body("First.") });
  const v2 = await writeItem(identity, { id: v1.key.id, version: 2, body: body("Fixed.") });
  put(`${v1.key.id}/1.txt`, v1.raw);
  put(`${v1.key.id}/2.txt`, v2.raw);
  put("index.json", body("{}"));
  return { identity, repo, tree, put, id: v1.key.id };
}

test("readTree reads a profile and two versions of an item with no problems", async () => {
  const { identity, repo } = await treeWith();
  const tree = await readTree(repo, identity.publicKey);
  assert.equal(tree.profile?.handle, "brianKantor");
  assert.deepEqual(
    tree.items.map((i) => i.key.version),
    [1, 2],
  );
  assert.deepEqual(tree.problems, []);
});

test("readTree lists each bad file as one problem and still returns the good items", async () => {
  const { identity, repo, tree, put, id } = await treeWith();
  const pk = identity.publicKey;

  // A broken signature: one byte of the body changed.
  const third = await writeItem(identity, { body: body("Third.") });
  const raw = Buffer.from(third.raw);
  raw[raw.length - 1] = "!".charCodeAt(0);
  put(`${third.key.id}/1.txt`, raw);

  // A good item stored under the wrong content id.
  const moved = await writeItem(identity, { body: body("Moved.") });
  put(`${"0".repeat(32)}/1.txt`, moved.raw);

  fs.writeFileSync(path.join(tree, "notes.txt"), "mine\n");

  const read = await readTree(repo, pk);
  assert.deepEqual(read.problems.map((p) => p.path).sort(), [
    `${pk}/${"0".repeat(32)}/1.txt`,
    `${pk}/${third.key.id}/1.txt`,
    `${pk}/notes.txt`,
  ].sort());
  assert.deepEqual(read.items.map((i) => `${i.key.id}/${i.key.version}`), [`${id}/1`, `${id}/2`]);
  assert.equal(read.profile?.handle, "brianKantor");
});

test("readTree of a tree that does not exist is empty", async () => {
  const tree = await readTree(tempDir("tree"), "a".repeat(64));
  assert.deepEqual(tree, { items: [], problems: [] });
});

/** A connection line for `identity`, whose copy is named by `handle`. */
function line(publicKey: string, handle: string): Connection {
  return { publicKey, type: "pull", location: "unused", handle, others: [] };
}

/** Writes one signed post into the tree of `identity` inside `repo`. */
async function postIn(repo: string, identity: Awaited<ReturnType<typeof newIdentity>>, text: string) {
  const { raw, key } = await writeItem(identity, { body: body(text) });
  const file = path.join(repo, key.author, key.id, "1.txt");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, raw);
  return { raw, key, file };
}

const texts = (items: { body: Uint8Array }[]) => items.map((i) => new TextDecoder().decode(i.body)).sort();

test("readTrees returns your items and a connection's items", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const meDir = tempDir("me");
  const connections = tempDir("connections");
  await postIn(meDir, me, "mine");
  await postIn(path.join(connections, "brianKantor"), brian, "his");
  const items = await readTrees(meDir, me.publicKey, connections, [line(brian.publicKey, "brianKantor")]);
  assert.deepEqual(texts(items), ["his", "mine"]);
});

test("readTrees leaves out a tampered item in a connection's copy and keeps the rest", async () => {
  const [me, brian] = await Promise.all([newIdentity(), newIdentity()]);
  const meDir = tempDir("me");
  const connections = tempDir("connections");
  const copy = path.join(connections, "brianKantor");
  await postIn(copy, brian, "good");
  const bad = await postIn(copy, brian, "bad");
  const raw = Buffer.from(bad.raw);
  raw[raw.length - 1] = "!".charCodeAt(0);
  fs.writeFileSync(bad.file, raw);
  const items = await readTrees(meDir, me.publicKey, connections, [line(brian.publicKey, "brianKantor")]);
  assert.deepEqual(texts(items), ["good"]);
});

test("readTrees does not read a second tree inside a connection's copy", async () => {
  const [me, brian, other] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const meDir = tempDir("me");
  const connections = tempDir("connections");
  const copy = path.join(connections, "brianKantor");
  await postIn(copy, brian, "his");
  await postIn(copy, other, "planted");
  const items = await readTrees(meDir, me.publicKey, connections, [line(brian.publicKey, "brianKantor")]);
  assert.deepEqual(texts(items), ["his"]);
});

test("readTrees reads nothing from a stray, a connection with no copy, or a second claim on a folder", async () => {
  const [me, brian, phil, stray] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const meDir = tempDir("me");
  const connections = tempDir("connections");
  await postIn(path.join(connections, "someone"), stray, "stray");
  await postIn(path.join(connections, "shared"), brian, "brian");
  await postIn(path.join(connections, "shared"), phil, "phil");
  const items = await readTrees(meDir, me.publicKey, connections, [
    line(brian.publicKey, "shared"),
    line(phil.publicKey, "shared"),
    line(stray.publicKey, "neverFetched"),
  ]);
  assert.deepEqual(texts(items), ["brian"]);
});
