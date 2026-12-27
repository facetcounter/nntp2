/** Sealed files: an encrypted image, by itself. See "Sealed files" in docs/format.md. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { checkFile, cleanImage, ImageError, isFileName, openImage, sealImage } from "../src/image.ts";
import { fromHex } from "../src/keys.ts";
import { isSealedFileSize, MAX_SEALED_FILE_BYTES, openFile, sealFile } from "../src/seal.ts";
import { IMAGES, SECRET, TAGGED } from "./images.ts";

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const same = (a: Uint8Array | undefined, b: Uint8Array) => a !== undefined && Buffer.from(a).equals(b);

test("a sealed file opens with its key, and with no other, nor when it was changed or cut short", async () => {
  const { key, bytes } = await sealFile(IMAGES.png);
  assert.ok(same(await openFile(key, bytes), IMAGES.png));
  assert.equal(await openFile("0".repeat(64), bytes), undefined);
  for (const bad of ["", "x".repeat(64), `${key}00`]) assert.equal(await openFile(bad, bytes), undefined, bad);
  for (const at of [0, 3, 1000, bytes.length - 17, bytes.length - 1]) {
    const changed = bytes.slice();
    changed[at]! ^= 1;
    assert.equal(await openFile(key, changed), undefined, `byte ${at}`);
  }
  for (const cut of [0, 15, 16, 100, bytes.length - 1])
    assert.equal(await openFile(key, bytes.slice(0, cut)), undefined);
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
    [262_160, 262_160, 524_304, 524_304, MAX_SEALED_FILE_BYTES],
  );
  for (const ok of [262_160, 524_304, 8_388_624]) assert.ok(isSealedFileSize(ok), String(ok));
  for (const bad of [0, 16, 1040, 131_088, 262_144, 262_161, 393_232, 16_777_232]) {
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
    assert.equal(await openImage(key, bytes), undefined);
  }
});

test("a length inside that is more than there is does not open", async () => {
  // As the format has it, made here step by step, so that this also holds the code to the format.
  const encrypted = async (key: string, padded: Uint8Array<ArrayBuffer>) => {
    const hkdf = await crypto.subtle.importKey("raw", fromHex(key)!, "HKDF", false, ["deriveBits"]);
    const info = new TextEncoder().encode("nntp2 private file 1");
    const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info };
    const aes = await crypto.subtle.deriveBits(params, hkdf, 256);
    const gcm = await crypto.subtle.importKey("raw", aes, "AES-GCM", false, ["encrypt"]);
    return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(12) }, gcm, padded));
  };
  const key = "5".repeat(64);
  const padded = new Uint8Array(262_144);
  const length = new DataView(padded.buffer);
  length.setUint32(0, IMAGES.png.length);
  padded.set(IMAGES.png, 4);
  assert.ok(same(await openImage(key, await encrypted(key, padded)), IMAGES.png));
  for (const wrong of [262_141, 0xffffffff]) {
    length.setUint32(0, wrong);
    assert.equal(await openFile(key, await encrypted(key, padded)), undefined);
  }
});

test("a sealed file from before still opens", async () => {
  // Made once with `sealImage`. It is published for good, so every later version has to open it. Never make it again.
  const key = "41778a39f30d122bceb667c85b21e44c947a05569bb0cb4044ef4dac317ca94a";
  const name = "50f98b294dd856f262c62b7e9e14d2a5a8fa4ffcd9b4a8b3c530287f1c362ca4.sealed";
  const bytes = new Uint8Array(fs.readFileSync(path.join(import.meta.dirname, "sealed", name)));
  await checkFile(name, bytes);
  assert.ok(same(await openImage(key, bytes), (await cleanImage(IMAGES.jpg)).bytes));
});
