/** Sealed files: an encrypted image, by itself. See "Sealed files" in docs/format.md. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { checkFile, cleanImage, ImageError, isFileName, openImage, sealImage } from "../src/image.ts";
import { concat, fromHex } from "../src/keys.ts";
import { isSealedFileSize, MAX_SEALED_FILE_BYTES, openFile, sealFile } from "../src/seal.ts";
import { IMAGES, SECRET, TAGGED } from "./images.ts";

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
/** Not with `equal`, which takes most of a minute to print a file that did open. */
const assertMissing = (opened: Uint8Array | undefined, message = "it opened") =>
  assert.ok(opened === undefined, message);
const same = (a: Uint8Array | undefined, b: Uint8Array) => a !== undefined && Buffer.from(a).equals(b);

test("a sealed file opens with its key, and with no other, nor when it was changed or cut short", async () => {
  const { key, bytes } = await sealFile(IMAGES.png);
  assert.ok(same(await openFile(key, bytes), IMAGES.png));
  assertMissing(await openFile("0".repeat(64), bytes));
  for (const bad of ["", "x".repeat(64), `${key}00`]) assertMissing(await openFile(bad, bytes), bad);
  for (const at of [0, 31, 32, 35, 1000, bytes.length - 17, bytes.length - 1]) {
    const changed = bytes.slice();
    changed[at]! ^= 1;
    assertMissing(await openFile(key, changed), `byte ${at}`);
  }
  for (const cut of [0, 15, 16, 32, 48, 100, bytes.length - 1]) assertMissing(await openFile(key, bytes.slice(0, cut)));
});

test("the same image sealed twice has two keys, and two files with nothing alike", async () => {
  const [a, b] = [await sealImage(IMAGES.jpg), await sealImage(IMAGES.jpg)];
  assert.notEqual(a.key, b.key);
  assert.notEqual(a.name, b.name);
  assert.equal(a.bytes.length, b.bytes.length);
  assert.notDeepEqual(a.bytes.slice(0, 32), b.bytes.slice(0, 32));
});

test("the size of a sealed file is one of a few", async () => {
  const size = async (length: number) => (await sealFile(new Uint8Array(length))).bytes.length;
  assert.deepEqual(
    [await size(10), await size(262_140), await size(262_141), await size(500_000), await size(5_000_000)],
    [262_192, 262_192, 524_336, 524_336, MAX_SEALED_FILE_BYTES],
  );
  for (const ok of [262_192, 524_336, 8_388_656]) assert.ok(isSealedFileSize(ok), String(ok));
  for (const bad of [0, 48, 1072, 131_120, 262_144, 262_160, 262_193, 393_264, 8_388_624, 16_777_264]) {
    assert.equal(isSealedFileSize(bad), false, String(bad));
  }
  await assert.rejects(sealFile(new Uint8Array(8_388_605)), /this large/);
});

test("an image is cleaned before it is sealed, and is named by the bytes that are stored", async () => {
  for (const [kind, { raw, clean }] of Object.entries(TAGGED)) {
    const { name, key, bytes } = await sealImage(raw);
    assert.equal(name, `${sha(bytes)}.sealed`);
    assert.ok(isFileName(name));
    await checkFile(name, bytes);
    const opened = await openImage(key, bytes);
    assert.ok(same(opened, clean), kind);
    assert.equal(Buffer.from(opened!).includes(SECRET), false);
  }
  await assert.rejects(sealImage(new Uint8Array(100)), ImageError);
  await assert.rejects(sealImage(IMAGES.png, IMAGES.png.length - 1), ImageError);
});

test("a sealed file that is not what its name says, or cannot be one, fails its check with no key", async () => {
  const { name, bytes } = await sealImage(IMAGES.png);
  const changed = bytes.slice();
  changed[9]! ^= 1;
  await assert.rejects(checkFile(name, changed), /do not match/);
  const short = bytes.slice(0, 1000);
  await assert.rejects(checkFile(`${sha(short)}.sealed`, short), /size of a sealed one/);
  await assert.rejects(checkFile(`${sha(bytes)}.png`, bytes), ImageError);
});

test("what opens and is no image, or too large a one, is missing", async () => {
  const large = new Uint8Array(5_000_001);
  large.set(IMAGES.png);
  for (const inside of [new TextEncoder().encode("<svg/>"), new Uint8Array(0), large]) {
    const { key, bytes } = await sealFile(inside);
    assert.ok(await openFile(key, bytes));
    assertMissing(await openImage(key, bytes));
  }
});

// As the format has it, made here step by step, so that these also hold the code to the format.
async function derived(key: string, info: string) {
  const hkdf = await crypto.subtle.importKey("raw", fromHex(key)!, "HKDF", false, ["deriveBits"]);
  const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode(info) };
  return new Uint8Array(await crypto.subtle.deriveBits(params, hkdf, 256));
}
const commitOf = (key: string) => derived(key, "nntp2 private file commit 1");
const gcmKey = async (key: string) =>
  crypto.subtle.importKey("raw", await derived(key, "nntp2 private file 1"), "AES-GCM", false, ["encrypt", "decrypt"]);
const gcm = (additionalData: Uint8Array<ArrayBuffer>) => ({ name: "AES-GCM", iv: new Uint8Array(12), additionalData });
/** A whole file. `commit` and `about` are what it begins with and its additional data, which are the same in a right one. */
async function encrypted(key: string, padded: Uint8Array<ArrayBuffer>, commit?: Uint8Array, about?: Uint8Array) {
  const start = new Uint8Array(commit ?? (await commitOf(key)));
  const text = await crypto.subtle.encrypt(gcm(new Uint8Array(about ?? start)), await gcmKey(key), padded);
  return concat(start, new Uint8Array(text));
}
/** What is in a file for `key`, whether or not the file commits to that key. */
const decrypted = async (key: string, bytes: Uint8Array<ArrayBuffer>) =>
  Buffer.from(await crypto.subtle.decrypt(gcm(bytes.slice(0, 32)), await gcmKey(key), bytes.slice(32)));
/** `image` with its length before it and zeros after it. */
function paddedTo(size: number, image: Uint8Array) {
  const padded = new Uint8Array(size);
  new DataView(padded.buffer).setUint32(0, image.length);
  padded.set(image, 4);
  return padded;
}

test("a file begins with 32 bytes that tie it to its key, and holds the length, the image, and then only zeros", async () => {
  const { key, bytes } = await sealFile(IMAGES.png);
  assert.ok(same(bytes.slice(0, 32), await commitOf(key)));
  const padded = await decrypted(key, bytes);
  assert.equal(padded.length, 262_144);
  assert.equal(padded.readUInt32BE(0), IMAGES.png.length);
  const end = 4 + IMAGES.png.length;
  assert.ok(padded.subarray(4, end).equals(IMAGES.png));
  assert.ok(padded.subarray(end).every((byte) => byte === 0));
});

test("a file of a size that no sealed one has does not open, though its key is right", async () => {
  const key = "5".repeat(64);
  for (const [size, opens] of [
    [131_072, false],
    [262_144, true],
    [300_000, false],
    [16_777_216, false],
  ] as const) {
    const file = await encrypted(key, paddedTo(size, IMAGES.png));
    assert.equal((await openFile(key, file)) !== undefined, opens, `${size} bytes`);
  }
});

test("a file with a wrong commit does not open, nor one with the right commit and changed bytes", async () => {
  const [key, other] = ["5".repeat(64), "6".repeat(64)];
  const padded = paddedTo(262_144, IMAGES.png);
  const commit = await commitOf(key);
  assert.ok(same(await openImage(key, await encrypted(key, padded)), IMAGES.png));
  // All 32 bytes count: with fewer compared, someone could look for two keys that agree on those.
  const nearly = commit.slice();
  nearly[31]! ^= 1;
  // Encrypted with the wrong one as its additional data, so that nothing but the commit is wrong.
  for (const wrong of [new Uint8Array(32), await commitOf(other), nearly]) {
    const file = await encrypted(key, padded, wrong);
    assert.ok((await decrypted(key, file)).equals(padded));
    assertMissing(await openImage(key, file));
  }
  assertMissing(await openImage(key, await encrypted(key, padded, commit, new Uint8Array(0))), "no such data");
  const changed = await encrypted(key, padded);
  changed[32 + 4 + 20]! ^= 1;
  assert.ok(same(changed.slice(0, 32), commit));
  assertMissing(await openImage(key, changed));
});

test("a file made to decrypt with two keys opens with one of them only", async () => {
  // Made once, with keys that were looked for until both gave the start of a JPEG, and with one block worked out so that
  // one tag is right for both. It begins with the commit of the first key.
  const name = "0c0044abcbe97595c45dee74c35db99674653397dabe125642db753d7d6832ea.sealed";
  const first = "8d2d546ebb825793810beef38ba585374fdf2a1d1f0617e7b2fe709ac50230fd";
  const second = "8b2701b8824c42aa44641fc46aa2fed74a6925909759289fe585f3e41aef0090";
  const bytes = new Uint8Array(fs.readFileSync(path.join(import.meta.dirname, "sealed", name)));
  await checkFile(name, bytes);
  for (const key of [first, second]) {
    const padded = await decrypted(key, bytes);
    assert.equal(padded.subarray(4, 7).toString("hex"), "ffd8ff", "AES-GCM takes both");
    assert.ok(padded.readUInt32BE(0) < 262_140);
  }
  assert.ok(same(await openImage(first, bytes), (await cleanImage(IMAGES.jpg)).bytes));
  assertMissing(await openImage(second, bytes));
  // Nor with the commit of the second in its place: the tag was made for the other one.
  assertMissing(await openImage(second, concat(await commitOf(second), bytes.slice(32))));
});

test("a length inside that is more than there is does not open", async () => {
  const key = "5".repeat(64);
  const padded = paddedTo(262_144, IMAGES.png);
  const length = new DataView(padded.buffer);
  assert.ok(same(await openImage(key, await encrypted(key, padded)), IMAGES.png));
  for (const wrong of [262_141, 0xffffffff]) {
    length.setUint32(0, wrong);
    assertMissing(await openFile(key, await encrypted(key, padded)));
  }
});

test("a sealed file from before still opens", async () => {
  // Made once with `sealImage`. It is published for good, so every later version has to open it. Never make it again.
  const key = "9b9a9e8a5de978eec5bad2c6e7679bc383866bee5b7cdd1a81ff9f714f400a72";
  const name = "09876a78e01334ea2c921c1be184d7534c720dbb53beee99df5236aae691802e.sealed";
  const bytes = new Uint8Array(fs.readFileSync(path.join(import.meta.dirname, "sealed", name)));
  await checkFile(name, bytes);
  assert.ok(same(await openImage(key, bytes), (await cleanImage(IMAGES.jpg)).bytes));
});
