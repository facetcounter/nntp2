import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { cleanImage, sealImage } from "../src/image.ts";
import { readItem, writeItem } from "../src/item.ts";
import {
  answer,
  cancelOwnEvent,
  editOwnItem,
  editOwnOffer,
  react,
  removeOwnItem,
  removeOwnVersion,
  writeOwnItem,
  writeOwnPost,
} from "../src/own/items.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { encryptionOf } from "../src/seal.ts";
import { FORMAT } from "../src/signed.ts";
import { files, git, newUser, remoteFiles, signedAt } from "./helpers.ts";
import { IMAGES, SECRET, SVG, TAGGED } from "./images.ts";

const text = (s: string) => new TextEncoder().encode(s);

test("an edit of a reply keeps its type and refs, and keeps version 1", async () => {
  const user = await newUser("brianKantor");
  const to = { author: "a".repeat(64), id: "b".repeat(32), version: 3 };
  const first = await writeOwnItem(user.me, user.identity, { type: "text/plain", refs: [to], body: text("one") });
  const second = await editOwnItem(user.me, user.identity, first.id, { body: text("two") });
  assert.equal(second.version, 2);
  const dir = path.join(user.me, user.identity.publicKey, first.id);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["1.txt", "2.txt"]);
  const item = await readItem(new Uint8Array(fs.readFileSync(path.join(dir, "2.txt"))), second);
  assert.equal(item.type, "text/plain");
  assert.deepEqual(item.refs, [to]);
  assert.equal(new TextDecoder().decode(item.body), "two");
});

test("removing the last version removes the content's directory", async () => {
  const user = await newUser("brianKantor");
  const key = await writeOwnItem(user.me, user.identity, { body: text("only") });
  assert.equal(await removeOwnVersion(user.me, user.identity, key.id, 2), false, "no version 2");
  assert.equal(await removeOwnVersion(user.me, user.identity, key.id, 1), true);
  assert.equal(fs.existsSync(path.join(user.me, user.identity.publicKey, key.id)), false);
  await assert.rejects(editOwnItem(user.me, user.identity, key.id, { body: text("x") }), /no content/);
});

test("a post with images names them, shows them after its text, and holds nothing the camera wrote", async () => {
  const user = await newUser("philLapsley");
  const key = await writeOwnPost(user.me, user.identity, {
    text: "Look:",
    images: [
      { bytes: TAGGED.jpg.raw, alt: "a cat" },
      { bytes: IMAGES.png, alt: "" },
    ],
  });
  const raw = new Uint8Array(fs.readFileSync(path.join(user.me, key.author, key.id, "1.txt")));
  const item = await readItem(raw, key);
  assert.deepEqual([...item.files].sort(), files(user));
  assert.equal(
    new TextDecoder().decode(item.body),
    `Look:\n\n![a cat](files/${item.files[0]})\n\n![](files/${item.files[1]})\n`,
  );
  for (const name of files(user)) {
    assert.equal(fs.readFileSync(path.join(user.me, key.author, "files", name)).includes(SECRET), false);
  }
  const state = await publishState(user.me, user.keyFile);
  assert.deepEqual(state.problems, []);
  assert.equal(state.changes.filter((c) => c.what === "an image").length, 2);
  assert.ok(state.changes.some((c) => c.what === 'your post "Look: [image: a cat] [image: no description]"'));
  await publish(user.me, user.keyFile);
  assert.equal(remoteFiles(user.url, user.me).filter((f) => f.includes("/files/")).length, 2);
});

test("a post with one bad image, or too many, writes nothing", async () => {
  const user = await newUser("philLapsley");
  const good = { bytes: IMAGES.png, alt: "" };
  await assert.rejects(
    writeOwnPost(user.me, user.identity, { text: "x", images: [good, { bytes: SVG, alt: "" }] }),
    /image 2: that is not/,
  );
  await assert.rejects(writeOwnPost(user.me, user.identity, { text: "x", images: Array(5).fill(good) }), /at most 4/);
  await assert.rejects(writeOwnPost(user.me, user.identity, { title: "two\nlines", text: "x", images: [good] }));
  assert.deepEqual(files(user), [], "a post that could not be signed leaves no image behind");
  assert.deepEqual(
    fs.readdirSync(path.join(user.me, user.identity.publicKey)).filter((n) => n !== "files"),
    ["profile.txt"],
  );
});

test("removing one of two posts that share an image keeps it, and removing both deletes it", async () => {
  const user = await newUser("philLapsley");
  const images = [{ bytes: IMAGES.gif, alt: "" }];
  const one = await writeOwnPost(user.me, user.identity, { text: "one", images });
  const two = await writeOwnPost(user.me, user.identity, { text: "two", images });
  assert.equal(files(user).length, 1);
  await removeOwnItem(user.me, user.identity, one.id);
  assert.equal(files(user).length, 1);
  await removeOwnVersion(user.me, user.identity, two.id, 1);
  assert.deepEqual(files(user), []);
});

test("an edit keeps the images its text still shows, and the file stays while any version names it", async () => {
  const user = await newUser("philLapsley");
  const { id } = await writeOwnPost(user.me, user.identity, { text: "one", images: [{ bytes: IMAGES.jpg, alt: "" }] });
  const [name] = files(user);
  const read = async (version: number) =>
    readItem(new Uint8Array(fs.readFileSync(path.join(user.me, user.identity.publicKey, id, `${version}.txt`))), {
      author: user.identity.publicKey,
      id,
      version,
    });
  const shown = text(`better ![](files/${name}) ![](files/${"0".repeat(64)}.png)`);
  await editOwnItem(user.me, user.identity, id, { body: shown });
  assert.deepEqual((await read(2)).files, [name], "and not a file this post never had");
  await editOwnItem(user.me, user.identity, id, { body: text("no picture") });
  assert.deepEqual((await read(3)).files, []);
  await removeOwnVersion(user.me, user.identity, id, 1);
  assert.deepEqual(files(user), [name]);
  await removeOwnVersion(user.me, user.identity, id, 2);
  assert.deepEqual(files(user), []);
  assert.deepEqual((await publishState(user.me, user.keyFile)).problems, []);
});

test("removing a version leaves a file that a version which cannot be read may use, and any other goes", async () => {
  const user = await newUser("philLapsley");
  const images = [{ bytes: IMAGES.png, alt: "" }];
  for (const more of [{}, { readers: [] }]) {
    const { id } = await writeOwnPost(user.me, user.identity, { text: "Look", images, ...more });
    const kept = files(user);
    assert.equal(kept.length, 1);
    // Their other computer has a later nntp2, which kept the picture in version 2.
    const second = path.join(user.me, user.identity.publicKey, id, "2.txt");
    const headers = [["id", id], ["version", "2"], ["file", kept[0]!]] as const; // prettier-ignore
    fs.writeFileSync(second, await signedAt(user.identity, FORMAT + 1, headers, "Look again"));
    await removeOwnVersion(user.me, user.identity, id, 1);
    assert.deepEqual(files(user), kept);
    fs.rmSync(path.dirname(second), { recursive: true });
    fs.rmSync(path.join(user.me, user.identity.publicKey, "files", kept[0]!));
  }
});

test("a removal leaves every spare file that what it removes never named", async () => {
  const user = await newUser("philLapsley");
  const { id } = await writeOwnPost(user.me, user.identity, { text: "", images: [{ bytes: IMAGES.png, alt: "" }] });
  const named = files(user);
  // As two saves that were cut short leave them. The user may want to copy them first.
  const [plain, sealed] = [await cleanImage(IMAGES.gif), await sealImage(IMAGES.gif)];
  for (const { name, bytes } of [plain, sealed]) {
    fs.writeFileSync(path.join(user.me, user.identity.publicKey, "files", name), bytes);
  }
  await removeOwnItem(user.me, user.identity, id);
  assert.deepEqual(files(user).sort(), [plain.name, sealed.name].sort());
  assert.ok(!files(user).includes(named[0]!));
});

test("an edit takes no file from a version that another tool made public, or private, under the same id", async () => {
  const user = await newUser("philLapsley");
  const pk = user.identity.publicKey;
  const open = await writeOwnPost(user.me, user.identity, { text: "", images: [{ bytes: IMAGES.png, alt: "" }] });
  const [plain] = files(user) as [string];
  const sealed = await sealImage(IMAGES.png);
  fs.writeFileSync(path.join(user.me, pk, "files", sealed.name), sealed.bytes);
  const body = text(`![](files/${plain}) ![](files/${sealed.name})`);
  const save = async (id: string, version: number, secret: boolean) => {
    const how = secret
      ? { files: [sealed.name], fileKeys: new Map([[sealed.name, sealed.key]]), readers: [] }
      : { files: [plain] };
    const { raw } = await writeItem(user.identity, { id, version, body, ...how });
    fs.mkdirSync(path.join(user.me, pk, id), { recursive: true });
    fs.writeFileSync(path.join(user.me, pk, id, `${version}.txt`), raw);
  };
  const editOf = async (id: string, readers?: []) => {
    const key = await editOwnItem(user.me, user.identity, id, { body, ...(readers === undefined ? {} : { readers }) });
    const raw = new Uint8Array(fs.readFileSync(path.join(user.me, pk, id, `${key.version}.txt`)));
    return (await readItem(raw, key, await encryptionOf(user.identity))).files;
  };
  await save(open.id, 2, true);
  assert.deepEqual(await editOf(open.id, []), [sealed.name], "private last");
  const other = "d".repeat(32);
  await save(other, 1, true);
  await save(other, 2, false);
  assert.deepEqual(await editOf(other), [plain], "public last");
});

test("an edit keeps the key that the latest version has for a file, and not an older one", async () => {
  const user = await newUser("philLapsley");
  const { name, bytes, key: right } = await sealImage(IMAGES.png);
  const [pk, id, wrong] = [user.identity.publicKey, "d".repeat(32), "0".repeat(64)];
  fs.mkdirSync(path.join(user.me, pk, "files"), { recursive: true });
  fs.writeFileSync(path.join(user.me, pk, "files", name), bytes);
  fs.mkdirSync(path.join(user.me, pk, id), { recursive: true });
  const body = text(`![](files/${name})`);
  // Another tool wrote a wrong key, and put it right in version 2.
  for (const [version, fileKey] of [
    [1, wrong],
    [2, right],
  ] as const) {
    const fileKeys = new Map([[name, fileKey]]);
    const { raw } = await writeItem(user.identity, { id, version, body, files: [name], fileKeys, readers: [] });
    fs.writeFileSync(path.join(user.me, pk, id, `${version}.txt`), raw);
  }
  const key = await editOwnItem(user.me, user.identity, id, { body, readers: [] });
  const raw = new Uint8Array(fs.readFileSync(path.join(user.me, pk, id, `${key.version}.txt`)));
  const { fileKeys } = await readItem(raw, key, await encryptionOf(user.identity));
  assert.deepEqual([...fileKeys!], [[name, right]]);
});

test("writing a version that is there already fails, and leaves its text", async () => {
  const user = await newUser("brianKantor");
  const key = await writeOwnItem(user.me, user.identity, { body: text("one") });
  const file = path.join(user.me, key.author, key.id, "1.txt");
  const before = fs.readFileSync(file);
  await assert.rejects(writeOwnItem(user.me, user.identity, { id: key.id, version: 1, body: text("two") }), /EEXIST/);
  assert.deepEqual(fs.readFileSync(file), before);
});

test("a post that fails keeps an image that another post already has", async () => {
  const user = await newUser("philLapsley");
  const images = [{ bytes: IMAGES.png, alt: "" }];
  await writeOwnPost(user.me, user.identity, { text: "one", images });
  const kept = files(user);
  await assert.rejects(writeOwnPost(user.me, user.identity, { title: "two\nlines", text: "two", images }));
  assert.deepEqual(files(user), kept);
  assert.deepEqual((await publishState(user.me, user.keyFile)).problems, []);
});

test("removing content by an id that is not one deletes nothing, and least of all the key", async () => {
  const user = await newUser("brianKantor");
  await writeOwnItem(user.me, user.identity, { body: text("kept") });
  // A file where `..` as an id would find version 1.
  fs.writeFileSync(path.join(user.me, "1.txt"), "not content");
  const tree = () => fs.readdirSync(user.me, { recursive: true }).sort();
  const before = tree();
  await assert.rejects(removeOwnItem(user.me, user.identity, ".."), /bad content id/);
  await assert.rejects(removeOwnVersion(user.me, user.identity, "..", 1), /bad content id/);
  assert.deepEqual(tree(), before);
  assert.ok(fs.existsSync(user.keyFile));
});

test("the number of a version that was published is not used again after it is removed", async () => {
  const { me, identity, keyFile } = await newUser("philLapsley");
  const { id } = await writeOwnItem(me, identity, { body: text("one") });
  const edit = async (body: string) => (await editOwnItem(me, identity, id, { body: text(body) })).version;
  assert.equal(await edit("two"), 2);
  await removeOwnVersion(me, identity, id, 2);
  assert.equal(await edit("two, which nobody had"), 2);
  await publish(me, keyFile);

  await removeOwnVersion(me, identity, id, 2);
  assert.equal(await edit("three"), 3);
  await removeOwnVersion(me, identity, id, 3);
  await publish(me, keyFile);
  assert.equal(await edit("still three"), 3, "3 was never published, and 2 was");

  // A push that failed may have arrived.
  git(me, "remote", "set-url", "--push", "origin", "/nowhere");
  await assert.rejects(publish(me, keyFile), /the push failed/);
  await removeOwnVersion(me, identity, id, 3);
  assert.equal(await edit("four"), 4);
});

test("nor is it for an offer, an event or an answer", async () => {
  const { me, identity, keyFile } = await newUser("philLapsley");
  const to = { author: "a".repeat(64), id: "b".repeat(32) };
  const offer = await writeOwnItem(me, identity, { title: "A bike", feed: "offers", offer: "lend", body: text("x") });
  const when = "2030-01-01T00:00:00Z";
  const event = await writeOwnItem(me, identity, { title: "A walk", feed: "events", when, body: text("x") });
  const first = await answer(me, identity, to, "yes", ["yes", "no"]);
  const next = {
    offer: () => editOwnOffer(me, identity, offer.id, { available: false }),
    event: () => cancelOwnEvent(me, identity, event.id),
    answer: () => answer(me, identity, to, "no", ["yes", "no"]),
  };
  const ids = { offer: offer.id, event: event.id, answer: first.id };
  for (const change of Object.values(next)) assert.equal((await change()).version, 2);
  await publish(me, keyFile);
  for (const [kind, change] of Object.entries(next)) {
    await removeOwnVersion(me, identity, ids[kind as keyof typeof ids], 2);
    assert.equal((await change()).version, 3, kind);
  }
});

test("a reaction to one person's post is not taken for one to another's with the same id", async () => {
  const { me, identity } = await newUser("philLapsley");
  const id = "b".repeat(32);
  assert.ok(await react(me, identity, { author: "a".repeat(64), id }, "👍"));
  assert.ok(await react(me, identity, { author: "c".repeat(64), id }, "👍"));
  assert.equal(await react(me, identity, { author: "c".repeat(64), id }, "👍"), undefined);
});
