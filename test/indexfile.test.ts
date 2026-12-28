import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { verifyConnections } from "../src/connections.ts";
import { buildIndex, readIndex } from "../src/indexfile.ts";
import { type NewItem, REACTION_TYPE, writeItem } from "../src/item.ts";
import { type Identity, newIdentity } from "../src/keys.ts";
import { editOwnItem, removeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { PRIVATE_TYPE } from "../src/private.ts";
import { dirName, writeProfile } from "../src/profile.ts";
import { encryptionOf } from "../src/seal.ts";
import { FORMAT, InvalidFile, NewerFormat } from "../src/signed.ts";
import { readTree, readTrees, type Tree } from "../src/tree.ts";
import { files, git, type NewUser, needsLinks, newUser, publishedUser, remoteFiles, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const sha256 = (raw: Uint8Array) => createHash("sha256").update(raw).digest("hex");
const CREATED = "2026-12-09T03:57:46Z";
const id = (n: number) => String(n).repeat(32);

/** A repository with a profile, and a function that writes one item into it and gives its hash. */
async function repository() {
  const identity = await newIdentity();
  const repo = tempDir("index");
  const tree = path.join(repo, identity.publicKey);
  fs.mkdirSync(path.join(tree, "files"), { recursive: true });
  const profile = await writeProfile(identity, { handle: "brianKantor" });
  fs.writeFileSync(path.join(tree, "profile.txt"), profile);
  const add = async (item: Omit<NewItem, "body">, text: string) => {
    const { raw, key } = await writeItem(identity, { created: CREATED, ...item, body: bytes(text) });
    fs.mkdirSync(path.join(tree, key.id), { recursive: true });
    fs.writeFileSync(path.join(tree, key.id, `${key.version}.txt`), raw);
    return sha256(raw);
  };
  return { identity, repo, tree, profile: sha256(profile), add };
}

test("a tree gives the index in the format's shape, and readIndex reads it back", async () => {
  const { identity, repo, tree, profile, add } = await repository();
  const pk = identity.publicKey;
  const image = `${sha256(IMAGES.png)}.png`;
  fs.writeFileSync(path.join(tree, "files", image), IMAGES.png);
  const first = { author: pk, id: id(1), version: 1 };
  const reaction = await add({ id: id(3), type: REACTION_TYPE, refs: [first] }, "🎉");
  const reply = await add(
    { id: id(2), title: 'Re: "é"', refs: [first, { author: pk, id: id(9) }], tags: ["rye", "bread"] },
    "Yes.",
  );
  // Version 10 comes after 2, though not as text.
  const posts = [
    await add({ id: id(1), title: "Before", files: [image] }, "Hello."),
    await add({ id: id(1), version: 2, title: "Hello", files: [image] }, "Hello!"),
    await add({ id: id(1), version: 10, created: "2026-12-10T00:00:00Z", files: [image] }, "Hello!!"),
  ];

  const text = buildIndex(pk, await readTree(repo, pk));
  assert.equal(
    text,
    `{
  "nntp2": ${FORMAT},
  "author": "${pk}",
  "profile": "${profile}",
  "items": {
    "${id(1)}": {
      "versions": {
        "1": "${posts[0]}",
        "2": "${posts[1]}",
        "10": "${posts[2]}"
      },
      "created": "2026-12-10T00:00:00Z",
      "type": "text/markdown"
    },
    "${id(2)}": {
      "versions": {
        "1": "${reply}"
      },
      "created": "${CREATED}",
      "type": "text/markdown",
      "title": "Re: \\"é\\"",
      "refs": [
        "${pk}/${id(1)}/1",
        "${pk}/${id(9)}"
      ],
      "tags": [
        "rye",
        "bread"
      ]
    },
    "${id(3)}": {
      "versions": {
        "1": "${reaction}"
      },
      "created": "${CREATED}",
      "type": "${REACTION_TYPE}",
      "refs": [
        "${pk}/${id(1)}/1"
      ]
    }
  },
  "files": [
    "${image}"
  ]
}
`,
  );

  const index = readIndex(bytes(text), pk);
  assert.deepEqual([index.author, index.profile, index.files], [pk, profile, [image]]);
  assert.deepEqual([...index.items.keys()], [id(1), id(2), id(3)]);
  assert.deepEqual(index.items.get(id(1)), {
    versions: new Map([
      [1, posts[0]],
      [2, posts[1]],
      [10, posts[2]],
    ]),
    created: "2026-12-10T00:00:00Z",
    type: "text/markdown",
    refs: [],
    tags: [],
  });
  assert.equal(index.items.get(id(2))!.title, 'Re: "é"');
  assert.deepEqual(index.items.get(id(2))!.refs, [first, { author: pk, id: id(9) }]);
  assert.deepEqual(index.items.get(id(2))!.tags, ["rye", "bread"]);
});

test("the same tree read in another order gives the same bytes", async () => {
  const { identity, repo, add } = await repository();
  for (const n of [3, 1, 2]) await add({ id: id(n) }, "x");
  await add({ id: id(1), version: 2 }, "y");
  const tree = await readTree(repo, identity.publicKey);
  const names = [1, 2, 3].map((n) => `${id(n)}${id(n)}.png`);
  const mixed: Tree = { ...tree, items: [...tree.items].reverse(), files: [...names].reverse() };
  assert.equal(buildIndex(identity.publicKey, mixed), buildIndex(identity.publicKey, { ...tree, files: names }));
});

test("the index says of a private item only what its file says, also when it was opened", async () => {
  const { identity, repo, add } = await repository();
  const pk = identity.publicKey;
  const refs = [{ author: pk, id: id(9) }];
  await add({ id: id(1), title: "Dinner", refs, tags: ["sourdough"], readers: [] }, "At eight.");
  const opened = await readTree(repo, pk, { encryption: await encryptionOf(identity) });
  assert.equal(opened.items[0]!.title, "Dinner");
  const text = buildIndex(pk, opened);
  assert.equal(text, buildIndex(pk, await readTree(repo, pk)), "opening it changes nothing");
  assert.ok(!text.includes("sourdough") && !text.includes("tags"));
  assert.ok(!text.includes("Dinner") && !text.includes(id(9)));
  assert.equal(readIndex(bytes(text), pk).items.get(id(1))!.type, PRIVATE_TYPE);
});

test("readIndex refuses what is malformed, and ignores what it does not know", () => {
  const pk = "a".repeat(64);
  const hash = "b".repeat(64);
  const item = { versions: { 1: hash }, created: CREATED, type: "text/markdown" };
  const good = { nntp2: 1, author: pk, profile: hash, items: { [id(1)]: item }, files: [`${hash}.jpg`] };
  const read = (index: unknown) => readIndex(bytes(JSON.stringify(index)), pk);
  const withItem = (change: object) => ({ ...good, items: { [id(1)]: { ...item, ...change } } });

  assert.equal(read(good).items.size, 1);
  const future = { ...withItem({ later: 1 }), later: {}, files: [`${hash}.jpg`, `${hash}.avif`] };
  assert.deepEqual(read(future), read(good));

  const bad: Record<string, unknown> = {
    "a list": [],
    null: null,
    "a string": "x",
    "another author": { ...good, author: hash },
    "no version of the format": { ...good, nntp2: undefined },
    "the format as text": { ...good, nntp2: "1" },
    "half a version of the format": { ...good, nntp2: 1.5 },
    "no profile": { ...good, profile: undefined },
    "a hash in capitals": { ...good, profile: "B".repeat(64) },
    "no items": { ...good, items: undefined },
    "a list of items": { ...good, items: [] },
    "an id with ..": { ...good, items: { "..": item } },
    "an id with /": { ...good, items: { [`${id(1)}/..`]: item } },
    "an item that is null": { ...good, items: { [id(1)]: null } },
    "no versions": withItem({ versions: {} }),
    "version 0": withItem({ versions: { 0: hash } }),
    "version 01": withItem({ versions: { "01": hash } }),
    "a version with /": withItem({ versions: { "1/../2": hash } }),
    "a version too large to count": withItem({ versions: { "9007199254740993": hash } }),
    "a short hash": withItem({ versions: { 1: "b" } }),
    "a bad time": withItem({ created: "today" }),
    "no type": withItem({ type: undefined }),
    "a title that is a number": withItem({ title: 1 }),
    "a bad ref": withItem({ refs: ["../x"] }),
    "a ref that is no list": withItem({ refs: `${pk}/${id(1)}` }),
    "a tag in capitals": withItem({ tags: ["Bread"] }),
    "a tag that is a number": withItem({ tags: [1] }),
    "a tag that is no list": withItem({ tags: "bread" }),
    "no files": { ...good, files: undefined },
    "a file with ..": { ...good, files: ["../identity.key"] },
    "a file with /": { ...good, files: [`x/${hash}.jpg`] },
    "a file that is a number": { ...good, files: [1] },
  };
  for (const [why, index] of Object.entries(bad)) assert.throws(() => read(index), InvalidFile, why);
  assert.throws(() => readIndex(bytes("{"), pk), InvalidFile);
  assert.throws(() => readIndex(new Uint8Array([0x22, 0xff, 0x22]), pk), InvalidFile);
  // Whatever else is in it may have another shape by then.
  assert.throws(() => read({ nntp2: FORMAT + 1 }), NewerFormat);
});

/** The index that was pushed, after checking that it lists every other file that was, with its hash. */
function pushedIndex(user: NewUser) {
  const pk = user.identity.publicKey;
  const show = (file: string) => Buffer.from(git(user.url, "show", `main:${file}`));
  const index = readIndex(new Uint8Array(show(`${pk}/index.json`)), pk);
  const listed = new Map([[`${pk}/profile.txt`, index.profile]]);
  for (const [item, { versions }] of index.items) {
    for (const [version, hash] of versions) listed.set(`${pk}/${item}/${version}.txt`, hash);
  }
  for (const [file, hash] of listed) assert.equal(sha256(show(file)), hash, file);
  const all = [...listed.keys(), ...index.files.map((name) => `${pk}/files/${name}`)];
  // The index names neither itself nor the private memory.
  const unlisted = [".gitignore", `${pk}/index.json`, `${pk}/private-memory.txt`];
  const pushed = remoteFiles(user.url, user.me).filter((f) => !unlisted.includes(f));
  assert.deepEqual(all.sort(), pushed.sort());
  return index;
}

const indexFile = (user: { me: string; identity: Identity }) =>
  path.join(user.me, user.identity.publicKey, "index.json");

test("a publish commits an index that matches the tree, after a post, an edit and a removal", async () => {
  const user = await newUser("brianKantor");
  const post = (text: string) =>
    writeOwnPost(user.me, user.identity, { text, images: [{ bytes: IMAGES.png, alt: "" }] });
  const publishAll = async () => {
    const { committed, state } = await publish(user.me, user.keyFile);
    assert.ok(committed.includes(`${user.identity.publicKey}/index.json`));
    assert.deepEqual([state.changes, state.unpushed], [[], 0]);
    assert.equal(git(user.me, "status", "--porcelain"), "");
    return pushedIndex(user);
  };

  const key = await post("Hello");
  assert.ok(!fs.existsSync(indexFile(user)), "only a publish writes it");
  assert.deepEqual((await publishAll()).files, files(user));
  await editOwnItem(user.me, user.identity, key.id, { body: bytes("Hello again") });
  assert.deepEqual([...(await publishAll()).items.get(key.id)!.versions.keys()], [1, 2]);
  await removeOwnItem(user.me, user.identity, key.id);
  const last = await publishAll();
  assert.deepEqual([last.items.size, last.files], [0, []]);
});

test("a missing or stale index is nothing to publish, and the next publish of anything puts it right", async () => {
  const user = await newUser("brianKantor");
  await publish(user.me, user.keyFile);
  const good = fs.readFileSync(indexFile(user), "utf8");
  const memory = `${user.identity.publicKey}/private-memory.txt`;
  for (const spoil of [() => fs.rmSync(indexFile(user)), () => fs.writeFileSync(indexFile(user), "{}")]) {
    // Again for each: a publish makes a commit, which the hash covers.
    const { hash } = await publishState(user.me, user.keyFile);
    spoil();
    const state = await publishState(user.me, user.keyFile);
    assert.deepEqual([state.changes, state.problems, state.hash], [[], [], hash]);
    assert.deepEqual((await publish(user.me, user.keyFile)).committed, [memory], "only what every publish has");
    assert.equal(fs.readFileSync(indexFile(user), "utf8"), good);
  }
  // One change that leaves the index as it was committed: it is put right, and is not in the commit.
  fs.appendFileSync(path.join(user.me, ".gitignore"), "notes.txt\n");
  assert.deepEqual((await publish(user.me, user.keyFile)).committed, [".gitignore", memory]);
  assert.equal(fs.readFileSync(indexFile(user), "utf8"), good);

  fs.writeFileSync(indexFile(user), "{}");
  await writeOwnPost(user.me, user.identity, { text: "Hello" });
  await publish(user.me, user.keyFile);
  assert.equal(pushedIndex(user).items.size, 1);
});

test("an index that is a link stops a publish", needsLinks, async () => {
  const user = await newUser("brianKantor");
  const problems = async () => (await publishState(user.me, user.keyFile)).problems.join();
  fs.symlinkSync(user.keyFile, indexFile(user));
  assert.match(await problems(), /index\.json: the format has no file or directory by this name/);
});

test("an index that is a directory stops a publish", async () => {
  const user = await newUser("brianKantor");
  const problems = async () => (await publishState(user.me, user.keyFile)).problems.join();
  fs.mkdirSync(indexFile(user));
  fs.writeFileSync(path.join(indexFile(user), "notes.txt"), "mine");
  assert.match(await problems(), /index\.json: the format has no file or directory by this name/);
});

test("a connection with no index, or a wrong one, reads as before", async () => {
  const brian = await publishedUser("brianKantor");
  const { publicKey } = brian.identity;
  const connection = { publicKey, type: "pull", location: brian.url, handle: "brianKantor", others: [] };
  const dir = tempDir("connections");
  const copy = path.join(dir, dirName(connection));
  git(dir, "clone", "-q", brian.url, copy);
  await writeOwnPost(copy, brian.identity, { text: "Hello" });
  const read = async () => {
    const { problems, items } = (await verifyConnections(dir, [connection])).connections[0]!;
    const shown = await readTrees(tempDir("me"), "a".repeat(64), dir, [connection]);
    return [problems, items, shown.map((item) => new TextDecoder().decode(item.body))];
  };
  const before = await read();
  assert.deepEqual(before, [[], 1, ["Hello"]]);
  for (const wrong of ["{", JSON.stringify({ nntp2: 99 }), JSON.stringify({ items: { "../..": {} } })]) {
    fs.writeFileSync(path.join(copy, publicKey, "index.json"), wrong);
    assert.deepEqual(await read(), before);
  }
});
