/**
 * Images in a user's `files/` directory: their names, their limits, and
 * removing everything from one that is not needed to show it. See "Files" in
 * docs/format.md. No Node code, so the front end can share the limits.
 */
import { type Bytes, toHex } from "./keys.ts";
import { isSealedFileSize, openFile, sealFile } from "./seal.ts";

/** The kinds of image the format allows, as the extension in a file's name. */
export type ImageKind = "jpg" | "png" | "gif" | "webp";

/** The media type each kind is served as. */
export const IMAGE_TYPES: Readonly<Record<ImageKind, string>> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

/** The most bytes an image may take. */
export const MAX_IMAGE_BYTES = 5_000_000;

/** The most bytes of an image in a private post, when the user chose nothing. A larger one is scaled down. */
export const PRIVATE_IMAGE_BYTES = 500_000;

/** The least that they can choose. A smaller image makes no smaller sealed file. */
export const LEAST_PRIVATE_IMAGE_BYTES = 262_144;

/** Whether `bytes` can be the limit for an image in a private post. */
export const isPrivateImageLimit = (bytes: number): boolean =>
  Number.isInteger(bytes) && bytes >= LEAST_PRIVATE_IMAGE_BYTES && bytes <= MAX_IMAGE_BYTES;

/** The most images one item may name. */
export const MAX_IMAGES = 4;

/** The name of a file: the SHA-256 of its bytes, and its kind. */
export const FILE_NAME = /^[0-9a-f]{64}\.(jpg|png|gif|webp)$/;

/** The name of a sealed file: the SHA-256 of its bytes as they are stored. It does not say what is inside. */
export const SEALED_NAME = /^[0-9a-f]{64}\.sealed$/;

/** Whether the format has a file in `files/` by this name: an image, or a sealed one. */
export const isFileName = (name: string): boolean => FILE_NAME.test(name) || SEALED_NAME.test(name);

/** An image that cannot be used. The message says why. */
export class ImageError extends Error {}

/** The kind of image these bytes start as, whatever the file was called. */
export function imageKind(bytes: Uint8Array): ImageKind | undefined {
  if (ascii(bytes, 0, 3) === "\xff\xd8\xff") return "jpg";
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (/^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return "gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  return undefined;
}

/** The kind in a file's name. Only for a name that matches `FILE_NAME`. */
export function kindOf(name: string): ImageKind {
  return name.slice(name.indexOf(".") + 1) as ImageKind;
}

/** The name a file has in `files/`. */
async function fileName(bytes: Bytes, kind: ImageKind | "sealed"): Promise<string> {
  return `${toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))}.${kind}`;
}

/** Throws `ImageError` unless these bytes are the file that `name` names. */
export async function checkImage(name: string, bytes: Bytes): Promise<void> {
  if (!FILE_NAME.test(name)) throw new ImageError("the format has no file by this name");
  checkSize(bytes.length);
  const kind = imageKind(bytes);
  if (kind !== kindOf(name)) throw new ImageError("the file is not the kind of image its name says");
  if ((await fileName(bytes, kind)) !== name) throw new ImageError("the file's bytes do not match its name");
}

/** Throws `ImageError` if an image of `size` bytes is over `most`. */
export function checkSize(size: number, most = MAX_IMAGE_BYTES): void {
  if (size > most) {
    throw new ImageError(`an image can be at most ${sizeText(most)}, and this one is ${sizeText(size)}`);
  }
}

/** Throws `ImageError` if the file in `files/` that `name` names cannot be `size` bytes long. */
export function checkFileSize(name: string, size: number): void {
  if (!SEALED_NAME.test(name)) checkSize(size);
  else if (!isSealedFileSize(size)) throw new ImageError("the file does not have the size of a sealed one");
}

/**
 * Throws `ImageError` unless these bytes are the file in `files/` that `name`
 * names. Of a sealed one that is all anyone can check without its key.
 */
export async function checkFile(name: string, bytes: Bytes): Promise<void> {
  if (!SEALED_NAME.test(name)) return checkImage(name, bytes);
  checkFileSize(name, bytes.length);
  if ((await fileName(bytes, "sealed")) !== name) throw new ImageError("the file's bytes do not match its name");
}

/** An image as it is stored for a private post, and the key that opens it, which goes in that post and nowhere else. */
export interface SealedImage {
  readonly name: string;
  readonly bytes: Bytes;
  readonly key: string;
}

/**
 * Cleans an image, as `cleanImage` does, and seals the result under a new key.
 * Throws `ImageError` when it cannot be used, or is then over `most` bytes.
 */
export async function sealImage(image: Bytes, most = MAX_IMAGE_BYTES): Promise<SealedImage> {
  const clean = await cleanImage(image);
  checkSize(clean.bytes.length, most);
  const { key, bytes } = await sealFile(clean.bytes);
  return { name: await fileName(bytes, "sealed"), bytes, key };
}

/** The image in a sealed file, or undefined when `key` does not open it, or it holds no image that the format allows. */
export async function openImage(key: string, sealed: Bytes): Promise<Bytes | undefined> {
  const image = await openFile(key, sealed);
  if (image === undefined || image.length > MAX_IMAGE_BYTES || imageKind(image) === undefined) return undefined;
  return image;
}

/** A size in bytes, for a person to read. */
export function sizeText(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : `${Math.ceil(bytes / 100_000) / 10} MB`;
}

/**
 * The image with everything removed that is not needed to show it, such as
 * where and when it was taken, and the name of the result. The rotation and
 * the color profile stay, and the pixels are not compressed again. Only
 * known parts are kept, so a kind of metadata this code has never heard of
 * is dropped too. Throws `ImageError` for anything that is not a whole image
 * of an allowed kind, and when the result is over `most` bytes.
 */
export async function cleanImage(bytes: Bytes, most = MAX_IMAGE_BYTES): Promise<{ name: string; bytes: Bytes }> {
  const kind = imageKind(bytes);
  if (kind === undefined) throw new ImageError("that is not a JPEG, PNG, GIF or WebP image");
  let parts: Uint8Array[];
  try {
    parts = CLEAN[kind](bytes);
  } catch (e) {
    // Reading past the end, in a part whose own lengths are wrong.
    if (e instanceof RangeError) throw damaged();
    throw e;
  }
  const clean = concat(parts);
  checkSize(clean.length, most);
  return { name: await fileName(clean, kind), bytes: clean };
}

const CLEAN: Readonly<Record<ImageKind, (bytes: Uint8Array) => Uint8Array[]>> = {
  jpg: cleanJpeg,
  png: cleanPng,
  gif: cleanGif,
  webp: cleanWebp,
};

function damaged(): ImageError {
  return new ImageError("the image is damaged or cut off");
}

// JPEG: segments that each start with 0xFF and a marker, then compressed data
// after each "start of scan".

function cleanJpeg(bytes: Uint8Array): Uint8Array[] {
  const out = [bytes.subarray(0, 2)];
  const at = view(bytes);
  let pos = 2;
  let frame = false;
  let scan = false;
  let rotated = false;
  for (;;) {
    pos = bytes.indexOf(0xff, pos);
    if (pos < 0) throw damaged();
    while (at.getUint8(pos) === 0xff) pos++;
    const marker = at.getUint8(pos++);
    if (marker === 0xd9) break;
    // Markers with nothing after them.
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd8) throw damaged();

    const length = at.getUint16(pos);
    const data = slice(bytes, pos + 2, length - 2);
    const whole = [Uint8Array.of(0xff, marker), slice(bytes, pos, length)];
    pos += length;

    if (marker === 0xda) {
      if (!frame) throw damaged();
      scan = true;
      const start = pos;
      pos = endOfScan(bytes, pos);
      out.push(...whole, bytes.subarray(start, pos));
    } else if (marker >= 0xc0 && marker <= 0xcf) {
      // Frame headers, and the tables among them: Huffman (C4) and arithmetic (CC).
      if (marker === 0xc8) continue;
      if (marker !== 0xc4 && marker !== 0xcc) frame = true;
      out.push(...whole);
    } else if (marker === 0xdb || marker === 0xdc || marker === 0xdd) {
      out.push(...whole);
    } else if (marker === 0xe0 && ascii(data, 0, 5) === "JFIF\0" && data.length >= 14) {
      // Without the thumbnail it may hold.
      out.push(...jpegSegment(marker, data.subarray(0, 12), Uint8Array.of(0, 0)));
    } else if (marker === 0xe1 && !rotated && ascii(data, 0, 6) === "Exif\0\0") {
      const rotation = readRotation(data.subarray(6));
      if (rotation === undefined) continue;
      rotated = true;
      out.push(...jpegSegment(marker, data.subarray(0, 6), rotationOnly(rotation)));
    } else if (marker === 0xe2 && ascii(data, 0, 12) === "ICC_PROFILE\0") {
      out.push(...whole);
    } else if (marker === 0xee && ascii(data, 0, 5) === "Adobe" && data.length >= 12) {
      // Says how the colors are stored.
      out.push(...jpegSegment(marker, data.subarray(0, 12)));
    }
  }
  if (!scan) throw damaged();
  out.push(Uint8Array.of(0xff, 0xd9));
  return out;
}

/** Where the compressed data that starts at `pos` ends: at the next real marker. */
function endOfScan(bytes: Uint8Array, pos: number): number {
  for (;;) {
    pos = bytes.indexOf(0xff, pos);
    if (pos < 0 || pos + 1 >= bytes.length) throw damaged();
    const next = bytes[pos + 1]!;
    // A 0xFF in the data is followed by a zero. Restart markers are part of the data.
    if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) pos += 2;
    else if (next === 0xff) pos += 1;
    else return pos;
  }
}

function jpegSegment(marker: number, ...data: Uint8Array[]): Uint8Array[] {
  const length = 2 + data.reduce((n, d) => n + d.length, 0);
  return [Uint8Array.of(0xff, marker, length >> 8, length & 0xff), ...data];
}

// PNG: chunks, each a length, a four-letter type, data and a checksum.

/** What draws the picture, its transparency, its colors, and its animation. */
const PNG_KEEP = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "iCCP",
  "sBIT",
  "cICP",
  "mDCV",
  "cLLI",
  "acTL",
  "fcTL",
  "fdAT",
]);

function cleanPng(bytes: Uint8Array): Uint8Array[] {
  const out = [bytes.subarray(0, 8)];
  const at = view(bytes);
  let pos = 8;
  let data = false;
  let rotated = false;
  for (;;) {
    const length = at.getUint32(pos);
    const type = ascii(bytes, pos + 4, 4);
    const chunk = slice(bytes, pos, length + 12);
    if (pos === 8 && type !== "IHDR") throw damaged();
    pos += chunk.length;
    if (PNG_KEEP.has(type)) {
      if (view(chunk).getUint32(length + 8) !== crc32(chunk.subarray(4, length + 8))) throw damaged();
      out.push(chunk);
      if (type === "IDAT") data = true;
      if (type === "IEND") break;
    } else if (type === "eXIf" && !rotated) {
      const rotation = readRotation(chunk.subarray(8, length + 8));
      if (rotation === undefined) continue;
      rotated = true;
      out.push(pngChunk(type, rotationOnly(rotation)));
    } else if (/^[A-Z]/.test(type)) {
      // A capital letter means the image cannot be shown without it.
      throw damaged();
    }
  }
  if (!data) throw damaged();
  return out;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const at = view(chunk);
  at.setUint32(0, data.length);
  chunk.set(letters(type), 4);
  chunk.set(data, 8);
  at.setUint32(data.length + 8, crc32(chunk.subarray(4, data.length + 8)));
  return chunk;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// GIF: a header and a color table, then images and extensions, each ending in
// blocks of up to 255 bytes.

function cleanGif(bytes: Uint8Array): Uint8Array[] {
  const at = view(bytes);
  let pos = 13 + colorTable(at.getUint8(10));
  const out = [slice(bytes, 0, pos)];
  /** Timing and transparency for the next image. */
  let control: Uint8Array | undefined;
  let images = 0;
  for (;;) {
    const start = pos;
    const kind = at.getUint8(pos);
    if (kind === 0x3b) break;
    if (kind === 0x2c) {
      pos = endOfBlocks(bytes, pos + 10 + colorTable(at.getUint8(pos + 9)) + 1);
      if (control !== undefined) out.push(control);
      control = undefined;
      out.push(bytes.subarray(start, pos));
      images++;
      continue;
    }
    if (kind !== 0x21) throw damaged();
    const label = at.getUint8(pos + 1);
    pos = endOfBlocks(bytes, pos + 2);
    if (label === 0xf9) {
      if (pos - start !== 8) throw damaged();
      control = bytes.subarray(start, pos);
    } else if (label === 0x01) {
      // Text drawn on the picture. No browser shows it, and `control` was for it.
      control = undefined;
    } else if (label === 0xff) {
      const name = ascii(bytes, start + 3, 11);
      if (name === "ICCRGBG1012") out.push(bytes.subarray(start, pos));
      // How many times to play: a block of 3 bytes that starts with a 1.
      else if ((name === "NETSCAPE2.0" || name === "ANIMEXTS1.0") && ascii(bytes, start + 14, 2) === "\x03\x01") {
        out.push(slice(bytes, start, 18), Uint8Array.of(0));
      }
    }
  }
  if (images === 0) throw damaged();
  out.push(Uint8Array.of(0x3b));
  return out;
}

/** The size of the color table that these flags announce. */
function colorTable(flags: number): number {
  return flags & 0x80 ? 3 << ((flags & 0x07) + 1) : 0;
}

/** Where a run of blocks that starts at `pos` ends, after the empty one. */
function endOfBlocks(bytes: Uint8Array, pos: number): number {
  for (;;) {
    const length = bytes[pos];
    if (length === undefined) throw damaged();
    pos += length + 1;
    if (length === 0) return pos;
  }
}

// WebP: chunks, each a four-letter type, a length and data, padded to an even
// length, inside one RIFF chunk.

const WEBP_PICTURE = new Set(["VP8 ", "VP8L", "ALPH"]);

function cleanWebp(bytes: Uint8Array): Uint8Array[] {
  const riff = slice(bytes, 8, view(bytes).getUint32(4, true));
  const out: Uint8Array[] = [];
  let header: Uint8Array | undefined;
  let picture = false;
  let rotated = false;
  for (const { type, data } of webpChunks(riff, 4)) {
    if (type === "VP8X") {
      if (header !== undefined || data.length < 10) throw damaged();
      header = data.slice();
      out.push(...webpChunk(type, header));
    } else if (WEBP_PICTURE.has(type)) {
      if (type !== "ALPH") picture = true;
      out.push(...webpChunk(type, data));
    } else if (type === "ICCP" || type === "ANIM") {
      out.push(...webpChunk(type, data));
    } else if (type === "ANMF") {
      // One frame of an animation, which holds chunks of its own.
      const frame = [slice(data, 0, 16)];
      for (const part of webpChunks(data, 16)) {
        if (WEBP_PICTURE.has(part.type)) frame.push(...webpChunk(part.type, part.data));
      }
      if (frame.length === 1) throw damaged();
      picture = true;
      out.push(...webpChunk(type, concat(frame)));
    } else if (type === "EXIF" && !rotated) {
      const rotation = readRotation(ascii(data, 0, 6) === "Exif\0\0" ? data.subarray(6) : data);
      if (rotation === undefined) continue;
      rotated = true;
      out.push(...webpChunk(type, rotationOnly(rotation)));
    }
  }
  if (!picture) throw damaged();
  // The header says whether there is Exif (8) and XMP (4).
  if (header !== undefined) header[0] = (header[0]! & ~0x0c) | (rotated ? 0x08 : 0);
  const start = new Uint8Array(12);
  start.set(letters("RIFF"));
  view(start).setUint32(4, 4 + out.reduce((n, p) => n + p.length, 0), true);
  start.set(letters("WEBP"), 8);
  return [start, ...out];
}

function* webpChunks(bytes: Uint8Array, pos: number): Generator<{ type: string; data: Uint8Array }> {
  const at = view(bytes);
  while (pos < bytes.length) {
    const length = at.getUint32(pos + 4, true);
    yield { type: ascii(bytes, pos, 4), data: slice(bytes, pos + 8, length) };
    pos += 8 + length + (length & 1);
  }
}

function webpChunk(type: string, data: Uint8Array): Uint8Array[] {
  const start = new Uint8Array(8);
  start.set(letters(type));
  view(start).setUint32(4, data.length, true);
  return data.length & 1 ? [start, data, Uint8Array.of(0)] : [start, data];
}

// Exif: where a camera writes everything it knows. Only the rotation stays.

const ROTATION = 0x0112;

/**
 * The rotation in Exif data, from 2 to 8, or undefined when there is none or
 * it says the picture is upright. Exif that makes no sense has no rotation.
 */
function readRotation(exif: Uint8Array): number | undefined {
  try {
    const at = view(exif);
    const order = ascii(exif, 0, 2);
    if (order !== "II" && order !== "MM") return undefined;
    const little = order === "II";
    const list = at.getUint32(4, little);
    const count = at.getUint16(list, little);
    for (let i = 0; i < count; i++) {
      const entry = list + 2 + i * 12;
      if (at.getUint16(entry, little) !== ROTATION) continue;
      const value = at.getUint16(entry + 8, little);
      return value >= 2 && value <= 8 ? value : undefined;
    }
  } catch {
    // It points outside itself.
  }
  return undefined;
}

/** Exif data that holds a rotation and nothing else. */
function rotationOnly(value: number): Uint8Array {
  const exif = new Uint8Array(26);
  const at = view(exif);
  exif.set(letters("MM\0*"));
  at.setUint32(4, 8);
  at.setUint16(8, 1);
  at.setUint16(10, ROTATION);
  at.setUint16(12, 3);
  at.setUint32(14, 1);
  at.setUint16(18, value);
  return exif;
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** `length` bytes from `start`, all of which must be there. */
function slice(bytes: Uint8Array, start: number, length: number): Uint8Array {
  if (length < 0 || start + length > bytes.length) throw damaged();
  return bytes.subarray(start, start + length);
}

/** Bytes as text, one character for each byte. Short when the bytes run out. */
function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function letters(text: string): Uint8Array {
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

function concat(parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

/** How many pixels wide and high an image is, as its own header says, before any rotation. */
export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The size of an image, read from its first bytes and nothing after them.
 * Throws `ImageError` for bytes that are no image the format has, or that
 * end before they say.
 */
export function imageSize(bytes: Uint8Array): ImageSize {
  const kind = imageKind(bytes);
  if (kind === undefined) throw new ImageError("the file is not a JPEG, PNG, GIF or WebP image");
  try {
    const size = SIZE[kind](bytes);
    if (size.width < 1 || size.height < 1) throw damaged();
    return size;
  } catch (e) {
    // A read past the end of the bytes is a `RangeError` of the `DataView`.
    if (e instanceof ImageError) throw e;
    throw damaged();
  }
}

const SIZE: Readonly<Record<ImageKind, (bytes: Uint8Array) => ImageSize>> = {
  jpg: jpegSize,
  png: (bytes) => {
    if (ascii(bytes, 12, 4) !== "IHDR") throw damaged();
    return { width: view(bytes).getUint32(16), height: view(bytes).getUint32(20) };
  },
  gif: (bytes) => ({ width: view(bytes).getUint16(6, true), height: view(bytes).getUint16(8, true) }),
  webp: webpSize,
};

/** From the frame header, which comes before the first scan. */
function jpegSize(bytes: Uint8Array): ImageSize {
  const at = view(bytes);
  let pos = 2;
  for (;;) {
    pos = bytes.indexOf(0xff, pos);
    if (pos < 0) throw damaged();
    while (at.getUint8(pos) === 0xff) pos++;
    const marker = at.getUint8(pos++);
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0xda) throw damaged();
    const length = at.getUint16(pos);
    if (length < 2) throw damaged();
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: at.getUint16(pos + 5), height: at.getUint16(pos + 3) };
    }
    pos += length;
  }
}

/** From the header of the whole picture when there is one, and else from the picture itself. */
function webpSize(bytes: Uint8Array): ImageSize {
  const riff = slice(bytes, 8, view(bytes).getUint32(4, true));
  for (const { type, data } of webpChunks(riff, 4)) {
    const at = view(data);
    if (type === "VP8X") {
      const three = (pos: number): number => at.getUint16(pos, true) + at.getUint8(pos + 2) * 0x10000;
      return { width: three(4) + 1, height: three(7) + 1 };
    }
    if (type === "VP8 ") {
      if (ascii(data, 3, 3) !== "\x9d\x01\x2a") throw damaged();
      return { width: at.getUint16(6, true) & 0x3fff, height: at.getUint16(8, true) & 0x3fff };
    }
    if (type === "VP8L") {
      if (at.getUint8(0) !== 0x2f) throw damaged();
      const bits = at.getUint32(1, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
  }
  throw damaged();
}

/** An image written in Markdown, as `![a cat](files/<name>)`. */
export function imageMarkdown(name: string, alt: string): string {
  const text = alt
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[\\`*_[\]<>&~]/g, "\\$&");
  return `![${text}](files/${name})`;
}

/** The names of the files that a body refers to as `files/<name>`, each once. */
export function filesIn(text: string): string[] {
  return [...new Set([...text.matchAll(/\bfiles\/([0-9a-f]{64}\.(?:jpg|png|gif|webp|sealed))\b/g)].map((m) => m[1]!))];
}
