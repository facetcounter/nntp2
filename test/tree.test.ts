import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { cleanImage } from "../src/image.ts";
import { writeItem } from "../src/item.ts";
import { newIdentity } from "../src/keys.ts";
import { type Connection, writeProfile } from "../src/profile.ts";
import { isContent, readFile, readTree, readTrees } from "../src/tree.ts";
import { needsLinks, tempDir } from "./helpers.ts";
import { IMAGES, SVG } from "./images.ts";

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
  assert.deepEqual(
    read.problems.map((p) => p.path).sort(),
    [`${pk}/${"0".repeat(32)}/1.txt`, `${pk}/${third.key.id}/1.txt`, `${pk}/notes.txt`].sort(),
  );
  assert.deepEqual(
    read.items.map((i) => `${i.key.id}/${i.key.version}`),
    [`${id}/1`, `${id}/2`],
  );
  assert.equal(read.profile?.handle, "brianKantor");
});

test("readTree of a tree that does not exist is empty", async () => {
  const tree = await readTree(tempDir("tree"), "a".repeat(64));
  assert.deepEqual(tree, { items: [], sealed: [], files: [], hashes: new Map(), size: 0, problems: [] });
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

test("readTree follows no link to a profile or an item", needsLinks, async () => {
  const { identity, repo, tree, id } = await treeWith();
  for (const file of ["profile.txt", `${id}/2.txt`]) {
    // To a file that would verify, because a link to a device such as /dev/zero would never end if it were followed.
    const elsewhere = path.join(tempDir("elsewhere"), "file.txt");
    fs.renameSync(path.join(tree, file), elsewhere);
    fs.symlinkSync(elsewhere, path.join(tree, file));
  }
  const { profile, items, problems } = await readTree(repo, identity.publicKey);
  assert.equal(profile, undefined);
  assert.deepEqual(
    items.map((i) => i.key.version),
    [1],
  );
  assert.deepEqual(problems.map((p) => path.basename(p.path)).sort(), ["2.txt", "profile.txt"]);
});

test("readTree checks what is in files/ only when asked, and never follows a link", needsLinks, async () => {
  const { identity, repo, tree, put } = await treeWith();
  const pk = identity.publicKey;
  const good = await cleanImage(IMAGES.png);
  put(`files/${good.name}`, good.bytes);
  assert.deepEqual((await readTree(repo, pk, { checkFiles: true })).problems, []);

  const changed = `${"0".repeat(64)}.png`;
  const link = `${"1".repeat(64)}.png`;
  put(`files/${changed}`, IMAGES.png);
  put("files/cat.svg", SVG);
  fs.symlinkSync(path.join(tree, "files", good.name), path.join(tree, "files", link));
  const names = async (checkFiles: boolean) =>
    (await readTree(repo, pk, { checkFiles })).problems.map((p) => path.basename(p.path)).sort();
  assert.deepEqual(await names(false), [link, "cat.svg"]);
  assert.deepEqual(await names(true), [changed, link, "cat.svg"]);
});

test("readTree lists a files/ that is a file as a problem", async () => {
  const { identity, repo, put } = await treeWith();
  put("files", body("not a directory"));
  const { files, problems } = await readTree(repo, identity.publicKey);
  assert.deepEqual(files, []);
  assert.deepEqual(
    problems.map((p) => p.path),
    [`${identity.publicKey}/files`],
  );
});

test("readTree does not follow a files/ that is a link", needsLinks, async () => {
  const { identity, repo, tree } = await treeWith();
  const good = await cleanImage(IMAGES.png);
  const elsewhere = tempDir("elsewhere");
  fs.writeFileSync(path.join(elsewhere, good.name), good.bytes);
  fs.symlinkSync(elsewhere, path.join(tree, "files"));
  const { files, problems } = await readTree(repo, identity.publicKey);
  assert.deepEqual(files, []);
  assert.deepEqual(
    problems.map((p) => p.path),
    [`${identity.publicKey}/files`],
  );
});

test("readFile reads an image, and refuses a link to one", needsLinks, async () => {
  const { identity, repo, tree, put } = await treeWith();
  const good = await cleanImage(IMAGES.png);
  put(`files/${good.name}`, good.bytes);
  assert.deepEqual(Buffer.from(await readFile(repo, identity.publicKey, good.name)), Buffer.from(good.bytes));

  // To the same bytes, so that only the link is wrong.
  const elsewhere = path.join(tempDir("elsewhere"), "image.png");
  fs.renameSync(path.join(tree, "files", good.name), elsewhere);
  fs.symlinkSync(elsewhere, path.join(tree, "files", good.name));
  await assert.rejects(readFile(repo, identity.publicKey, good.name), /not a file/);
});

for (const linked of ["files", "tree"] as const) {
  test(`readFile refuses an image under a ${linked} that is a link`, needsLinks, async () => {
    const { identity, repo, tree, put } = await treeWith();
    const good = await cleanImage(IMAGES.png);
    put(`files/${good.name}`, good.bytes);
    // The same directory under another name, so that only the link is wrong.
    const real = linked === "files" ? path.join(tree, "files") : tree;
    const elsewhere = path.join(tempDir("elsewhere"), linked);
    fs.renameSync(real, elsewhere);
    fs.symlinkSync(elsewhere, real);
    assert.deepEqual(fs.readFileSync(path.join(tree, "files", good.name)), Buffer.from(good.bytes));
    await assert.rejects(readFile(repo, identity.publicKey, good.name), /not a directory/);
  });
}

test("a profile, an item and an image are content, and the index, the private memory and anything else are not", () => {
  const [me, other, id] = ["a".repeat(64), "b".repeat(64), "c".repeat(32)];
  for (const file of ["profile.txt", `${id}/1.txt`, `${id}/12.txt`, `files/${id}.jpg`]) {
    assert.equal(isContent(me, `${me}/${file}`), true, file);
    assert.equal(isContent(me, `${other}/${file}`), false, `${file} of someone else`);
  }
  for (const file of ["index.txt", "private-memory.txt", `${id}/1.md`, `${id}/x.txt`, "notes/1.txt", `${id}/1.txt/1`]) {
    assert.equal(isContent(me, `${me}/${file}`), false, file);
  }
  assert.equal(isContent(me, "README.md"), false);
});
