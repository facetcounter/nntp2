import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ImageError, imageSize } from "../src/image.ts";
import { type Item, readItem, writeItem } from "../src/item.ts";
import { editOwnItem, writeOwnPhoto } from "../src/own/items.ts";
import { captionProblem, isPhoto, photoParts } from "../src/photos.ts";
import { files, newUser } from "./helpers.ts";
import { greyPng, IMAGES } from "./images.ts";

const text = (s: string) => new TextEncoder().encode(s);
const NAME = `${"ab".repeat(32)}.jpg`;
const OTHER = `${"cd".repeat(32)}.jpg`;

/** An item as another tool could sign it: `writeItem` would refuse some of these. */
const item = (
  change: Partial<Item> & { text?: string },
): Pick<Item, "type" | "refs" | "files" | "body"> & Partial<Item> => {
  const { text: body = `![two loaves](files/${NAME})\n\nProving overnight #bread\n`, ...rest } = change;
  return { type: "text/markdown", feed: "photos", refs: [], files: [NAME], body: text(body), ...rest };
};

test("the size of an image of each kind is read from its header", () => {
  assert.deepEqual(imageSize(IMAGES.jpg), { width: 24, height: 16 });
  assert.deepEqual(imageSize(IMAGES.progressiveJpg), { width: 24, height: 16 });
  assert.deepEqual(imageSize(IMAGES.png), { width: 24, height: 16 });
  assert.deepEqual(imageSize(IMAGES.gif), { width: 12, height: 8 });
  assert.deepEqual(imageSize(IMAGES.webp), { width: 24, height: 16 });
  assert.deepEqual(imageSize(IMAGES.animatedWebp), { width: 12, height: 8 });
  assert.deepEqual(imageSize(greyPng(7)), { width: 7, height: 7 });
});

test("an image cut off at any byte has a size or is refused, and nothing else is thrown", () => {
  for (const bytes of Object.values(IMAGES)) {
    for (let length = 0; length < bytes.length; length++) {
      try {
        const { width, height } = imageSize(bytes.subarray(0, length));
        assert.ok(width > 0 && height > 0);
      } catch (e) {
        assert.ok(e instanceof ImageError, `at ${length}: ${String(e)}`);
      }
    }
  }
});

test("a photo is a post for the feed of photos that is one picture and then its caption", () => {
  assert.deepEqual(photoParts(item({})), { file: NAME, alt: "two loaves", caption: "Proving overnight #bread" });
  assert.deepEqual(photoParts(item({ text: `![](files/${NAME})\n` })), { file: NAME, alt: "", caption: "" });
  assert.equal(photoParts(item({ text: `![a \\[good\\] loaf](files/${NAME})` }))?.alt, "a [good] loaf");
});

test("an item that breaks a rule of a photo is an ordinary post", () => {
  const ref = { author: "a".repeat(64), id: "b".repeat(32) };
  assert.equal(isPhoto(item({ feed: "other" })), false);
  assert.equal(isPhoto({ ...item({}), feed: undefined }), false);
  assert.equal(isPhoto(item({ files: [NAME, OTHER] })), false);
  assert.equal(isPhoto(item({ files: [] })), false);
  assert.equal(isPhoto(item({ title: "Bread" })), false);
  assert.equal(isPhoto(item({ refs: [ref] })), false);
  assert.equal(isPhoto(item({ to: [] })), false);
  assert.equal(isPhoto(item({ type: "text/plain" })), false);
  assert.equal(isPhoto(item({ text: `Look:\n\n![](files/${NAME})\n` })), false);
  assert.equal(isPhoto(item({ text: `![](files/${OTHER})\n` })), false);
});

test("a caption that another tool made too long is cut at 280 characters", () => {
  const long = "é".repeat(300);
  assert.equal(photoParts(item({ text: `![](files/${NAME})\n\n${long}\n` }))?.caption, "é".repeat(280));
});

test("a caption is refused when it is over 280 characters or more than one paragraph", () => {
  assert.equal(captionProblem(""), undefined);
  assert.equal(captionProblem("é".repeat(280)), undefined);
  assert.equal(captionProblem("one line\nand the next"), undefined);
  assert.match(captionProblem("é".repeat(281)) ?? "", /at most 280/);
  assert.match(captionProblem("one\n\ntwo") ?? "", /one paragraph/);
});

test("nothing signs a photo that readers would show as a post", async () => {
  const user = await newUser("philLapsley");
  const sign = (change: Parameters<typeof item>[0], more: object = {}) =>
    writeItem(user.identity, { ...item(change), ...more });
  await sign({});
  await assert.rejects(sign({ title: "Bread" }), /no title/);
  await assert.rejects(sign({ files: [NAME, OTHER] }), /exactly one picture/);
  await assert.rejects(sign({ text: `Look:\n\n![](files/${NAME})\n` }), /starts with its picture/);
  await assert.rejects(sign({ text: `![](files/${NAME}) and words\n` }), /after one empty line/);
  await assert.rejects(sign({ text: `![](files/${NAME})\n\n${"a".repeat(281)}\n` }), /at most 280/);
  await assert.rejects(sign({ files: [] }, { readers: [] }), /never private/);
  await assert.rejects(sign({ feed: "Photos" }), /one word/);
  await assert.rejects(
    writeItem(user.identity, { type: "application/x-nntp2-reaction", feed: "photos", body: text("x") }),
  );
});

test("a feed is read as its author wrote it, and an item without one has none", async () => {
  const user = await newUser("philLapsley");
  const { raw, key } = await writeItem(user.identity, { feed: "later", body: text("Hello") });
  assert.equal((await readItem(raw, key)).feed, "later");
  assert.equal((await readItem((await writeItem(user.identity, { body: text("Hello") })).raw)).feed, undefined);
});

test("a photo is written as one clean square picture, its description and its caption with tags", async () => {
  const user = await newUser("philLapsley");
  const key = await writeOwnPhoto(user.me, user.identity, {
    image: { bytes: greyPng(1080), alt: "two loaves" },
    caption: "  Proving overnight #bread ",
  });
  const read = await readItem(new Uint8Array(fs.readFileSync(path.join(user.me, key.author, key.id, "1.txt"))), key);
  assert.deepEqual(read.files, files(user));
  assert.equal(read.feed, "photos");
  assert.deepEqual(read.tags, ["bread"]);
  assert.equal(read.title, undefined);
  assert.deepEqual(photoParts(read), { file: read.files[0], alt: "two loaves", caption: "Proving overnight #bread" });
});

test("a photo with no caption and no description is still a photo", async () => {
  const user = await newUser("philLapsley");
  const key = await writeOwnPhoto(user.me, user.identity, { image: { bytes: greyPng(4), alt: "" }, caption: "" });
  const read = await readItem(new Uint8Array(fs.readFileSync(path.join(user.me, key.author, key.id, "1.txt"))), key);
  assert.deepEqual(photoParts(read), { file: read.files[0], alt: "", caption: "" });
});

test("a picture that is not square or is too large, and a caption that is too long, write nothing", async () => {
  const user = await newUser("philLapsley");
  const photo = (bytes: Uint8Array<ArrayBuffer>, caption = "") =>
    writeOwnPhoto(user.me, user.identity, { image: { bytes, alt: "" }, caption });
  await assert.rejects(photo(IMAGES.jpg), /square, and this picture is 24 by 16/);
  await assert.rejects(photo(greyPng(1081)), /at most 1080 pixels/);
  await assert.rejects(photo(greyPng(4), "a".repeat(281)), /at most 280/);
  await assert.rejects(photo(greyPng(4), "one\n\ntwo"), /one paragraph/);
  await assert.rejects(photo(new Uint8Array(text("not an image").buffer)), ImageError);
  assert.deepEqual(files(user), []);
  assert.deepEqual(
    fs.readdirSync(path.join(user.me, user.identity.publicKey)).filter((n) => /^[0-9a-f]{32}$/.test(n)),
    [],
  );
});

test("a photo cannot be edited", async () => {
  const user = await newUser("philLapsley");
  const key = await writeOwnPhoto(user.me, user.identity, { image: { bytes: greyPng(4), alt: "" }, caption: "One" });
  await assert.rejects(editOwnItem(user.me, user.identity, key.id, { body: text("Two") }), /cannot be edited/);
});
