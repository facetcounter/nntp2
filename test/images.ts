/** Small images for tests, and the same images as a camera or an editor would save them. */
import { crc32, deflateSync } from "node:zlib";
import type { ImageKind } from "../src/image.ts";

const decode = (base64: string) => new Uint8Array(Buffer.from(base64, "base64"));

/** Each holds nothing that is not needed to show it. */
export const IMAGES = {
  jpg: decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDkIdO2fw5zWhDp2z+HOa3odO2fw5zWhDp2z+HOa5quOt1tb8P87/gc2BzHbUwIdO2fw5zRXXw6ds/hzmiuGWYcjtzcvla/4n1NHMfdP//Z",
  ),
  progressiveJpg: decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wgARCAAQABgDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAABAAF/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwX/2gAMAwEAAhADEAAAAcdD0EQLXgq//8QAFhAAAwAAAAAAAAAAAAAAAAAAAAED/9oACAEBAAEFAlMUxTFMUxTP/8QAGBEAAgMAAAAAAAAAAAAAAAAAAAQCAyH/2gAIAQMBAT8BoYIMYf/EABoRAAEFAQAAAAAAAAAAAAAAAAABAgMEEUH/2gAIAQIBAT8BdOLYzuH/xAAUEAEAAAAAAAAAAAAAAAAAAAAg/9oACAEBAAY/Al//xAAWEAADAAAAAAAAAAAAAAAAAAAAEUH/2gAIAQEAAT8hVBUFQVBUFQ//2gAMAwEAAgADAAAAEPzv/8QAFhEAAwAAAAAAAAAAAAAAAAAAECEx/9oACAEDAQE/EIsL/8QAGREBAAIDAAAAAAAAAAAAAAAAEQChQYHR/9oACAECAQE/ECyFdaiTQNz/xAAWEAADAAAAAAAAAAAAAAAAAAAAEWH/2gAIAQEAAT8QrMrMrMrMrMrM/9k=",
  ),
  png: decode(
    "iVBORw0KGgoAAAANSUhEUgAAABgAAAAQBAMAAAD+CqKmAAAAGFBMVEW0z0U1z1K0h1A1h0W0R0a0D1U1R1E1Dz8WZ8HCAAAASklEQVR42o3NywmAMBAE0JdgA9ZicVaZFraFbUDBQ8AY8eAcBob5lR0EqB6oZNJ5cpZE6vzutHbHwNGnywby82cSEU4iKOvfzsAFFuQS+qg7ZREAAAAASUVORK5CYII=",
  ),
  gif: decode(
    "R0lGODlhDAAIAIIAAMq/eH+/Hiq/ZqpvSypvS8ofHn8feCofMCH/C05FVFNDQVBFMi4wAwEAAAAh+QQAFAAAACwAAAAADAAIAAAIOgAPCDxgoKCBAggLDCRoMKHCgQYPJiRAkWLBARgHFKhIMUCAjAMACBgpwKNHAChFkjQZIKXKkSxdBgQAIfkEARQACAAsAAAAAAwACACCz78ehL94Lr94r29LLm9Lzx94hB8eLh8eCDwADQg0UKBggQMIDwwkaDChwoEGDyYkIHCAxQEFCGjUGCDAxQEANhLo2BGASQACUgogGeAkSpUsXaoUEBAAOw==",
  ),
  webp: decode(
    "UklGRpQAAABXRUJQVlA4IIgAAABQBQCdASoYABAAPtFYpEwoJSOiMAgBABoJbACdMoRwN5LTAbgDeZ6H/pRn7MgVthNbv7AA/vRUa34oxttWeMYfY90HbinSSZEOkLlt6bK41/fQuNeWHrYS1hz5mlu++9fel9+5/6/OxdulrFDgUKLsOWNP3KebOmPcOWZ5hYHs4RkPdYW+gUAA",
  ),
  animatedWebp: decode(
    "UklGRhYBAABXRUJQVlA4WAoAAAACAAAACwAABwAAQU5JTQYAAAAAAAAAAABBTk1GcgAAAAAAAAAAAAsAAAcAAMgAAAJWUDggWgAAAFABAJ0BKgwACAADgFolsAAFjAAA/tnX/tP/2hH/zCRBqK//8wjl11/en08Hby+OXS7JHic8l/ESTFQT5XtzyIXkX2MA9HweZ3at4/4b8aP4GemJ/PriENAAAEFOTUZwAAAAAAAAAAAACwAABwAAyAAAAFZQOCBYAAAAVAEAnQEqDAAIAAAAWiWwAAWMAAD+q7+Nf/1CP/mEiDUV//5hHLrr+9Pp4O3l8cul2SPE55L+IkmKgn/a+jjrQvIYgCyPz9pL1Zf+2G/gcbnKaw7PGq9wAA==",
  ),
};

/** What the tagged images hold that nobody should publish. */
export const SECRET = "51.5N 0.12W";

const text = (s: string) => Buffer.from(s, "latin1");
const join = (...parts: (Uint8Array | string)[]) =>
  new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === "string" ? text(p) : p))));

const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

const u32le = (n: number) => Buffer.from(u32(n)).reverse();

/** Exif data as a camera writes it: the place, then the rotation. */
export function cameraExif(rotation: number): Uint8Array {
  const exif = Buffer.alloc(38);
  exif.write("II*\0", "latin1");
  exif.writeUInt32LE(8, 4);
  exif.writeUInt16LE(2, 8);
  exif.writeUInt16LE(0x010e, 10);
  exif.writeUInt16LE(2, 12);
  exif.writeUInt32LE(SECRET.length, 14);
  exif.writeUInt32LE(38, 18);
  exif.writeUInt16LE(0x0112, 22);
  exif.writeUInt16LE(3, 24);
  exif.writeUInt32LE(1, 26);
  exif.writeUInt16LE(rotation, 30);
  return join(exif, SECRET);
}

/** Exif data with a rotation and nothing else, as `cleanImage` writes it. */
const bareExif = (rotation: number) =>
  join("MM\0*", u32(8), Uint8Array.of(0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, rotation, 0, 0, 0, 0, 0, 0));

const segment = (marker: number, data: Uint8Array | string) =>
  join(Uint8Array.of(0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff), data);

const pngChunk = (type: string, data: Uint8Array | string) => {
  const body = join(type, data);
  return join(u32(data.length), body, u32(crc32(body)));
};

const riffChunk = (type: string, data: Uint8Array | string) =>
  join(type, u32le(data.length), data, new Uint8Array(data.length & 1));

const webp = (...chunks: Uint8Array[]) => {
  const body = join("WEBP", ...chunks);
  return join("RIFF", u32le(body.length), body);
};

/** Puts `parts` into `image` at `at`, and `after` at its end. */
const insert = (image: Uint8Array, at: number, parts: Uint8Array[], after = "") =>
  join(image.subarray(0, at), ...parts, image.subarray(at), after);

/** Extended WebP: what it holds, then a 24 by 16 canvas. */
const vp8x = (flags: number) => riffChunk("VP8X", Uint8Array.of(flags, 0, 0, 0, 23, 0, 0, 15, 0, 0));

/**
 * For each kind, an image saved with a rotation and everything else there is
 * a place for, and the same image with only what should be left.
 */
export const TAGGED: Record<ImageKind, { raw: Uint8Array<ArrayBuffer>; clean: Uint8Array<ArrayBuffer> }> = {
  jpg: {
    raw: insert(
      IMAGES.jpg,
      20,
      [
        segment(0xe1, join("Exif\0\0", cameraExif(6))),
        segment(0xe1, "http://ns.adobe.com/xap/1.0/\0" + SECRET),
        segment(0xe2, "MPF\0" + SECRET),
        segment(0xe2, "ICC_PROFILE\0\x01\x01profile"),
        segment(0xeb, "new kind " + SECRET),
        segment(0xfe, SECRET),
      ],
      "a second picture " + SECRET,
    ),
    clean: insert(IMAGES.jpg, 20, [
      segment(0xe1, join("Exif\0\0", bareExif(6))),
      segment(0xe2, "ICC_PROFILE\0\x01\x01profile"),
    ]),
  },
  png: {
    raw: insert(
      IMAGES.png,
      33,
      [
        pngChunk("eXIf", cameraExif(8)),
        pngChunk("tEXt", "Comment\0" + SECRET),
        pngChunk("tIME", "1234567"),
        pngChunk("neWk", SECRET),
        pngChunk("gAMA", u32(45455)),
      ],
      "after the end " + SECRET,
    ),
    clean: insert(IMAGES.png, 33, [pngChunk("eXIf", bareExif(8)), pngChunk("gAMA", u32(45455))]),
  },
  gif: {
    // A GIF has no rotation. Its header and color table end at 37.
    raw: insert(
      IMAGES.gif,
      37,
      [
        join("!\xfe", Uint8Array.of(SECRET.length), SECRET, "\0"),
        join("!\xff\x0bXMP DataXMP", Uint8Array.of(SECRET.length), SECRET, "\0"),
      ],
      "after the end " + SECRET,
    ),
    clean: IMAGES.gif,
  },
  webp: {
    raw: join(
      webp(
        vp8x(0x0c),
        IMAGES.webp.subarray(12),
        riffChunk("EXIF", cameraExif(3)),
        riffChunk("XMP ", SECRET),
        riffChunk("NEWK", SECRET),
      ),
      "after the end " + SECRET,
    ),
    clean: webp(vp8x(0x08), IMAGES.webp.subarray(12), riffChunk("EXIF", bareExif(3))),
  },
};

/** An SVG, which can hold scripts. */
export const SVG = join('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

/** A grey PNG of `width` by `height` pixels, for what depends on the size of a picture. */
export function greyPng(width: number, height = width): Uint8Array<ArrayBuffer> {
  // Each row is a filter byte, then one byte for each pixel.
  const rows = Buffer.alloc((width + 1) * height, 0x80);
  for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
  return join(
    "\x89PNG\r\n\x1a\n",
    pngChunk("IHDR", join(u32(width), u32(height), Uint8Array.of(8, 0, 0, 0, 0))),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", ""),
  );
}
