/**
 * Making a picture smaller, for an image of a private post that is over the
 * user's limit. The only file that knows the library that does it. Node only.
 */
import type sharp from "sharp";
import { ImageError, imageKind } from "../image.ts";
import type { Bytes } from "../keys.ts";
import { paddedFileSize } from "../seal.ts";

const QUALITY = 85;
const MAX_TRIES = 8;

/**
 * The picture as an upright JPEG of at most `limit` bytes, on white, with no
 * metadata. It is as large as fits, near enough: it stops at a size that is
 * sealed in as many bytes as `limit` itself would be, so that scaled pictures
 * mostly look the same from outside. Not when `limit` is hardly over what
 * fits in half of that, as at the smallest limits, 262,144 and a little more:
 * almost no JPEG has a size in between, so after the last try it gives the
 * best that fits, which is then sealed in half as many bytes. Never makes a
 * picture larger than it was. Throws `ImageError` for a file that cannot be
 * read, or that does not fit.
 */
export async function scaleImage(bytes: Bytes, limit: number): Promise<Bytes> {
  // The library reads more kinds than the format has, such as SVG, and none of those may reach it.
  if (imageKind(bytes) === undefined) throw new ImageError("that is not a JPEG, PNG, GIF or WebP image");
  // Else the library writes the pixels of a WebP that takes over 100 MB to a temporary file, in the clear. It reads
  // this once, when it starts. It is in bytes, and more than any picture takes, so all of them stay in memory.
  process.env["VIPS_DISC_THRESHOLD"] ??= "1000000000000";
  // Loaded only here: it is native code, and most of what nntp2 does needs no pixels.
  const { default: load } = await import("sharp");
  try {
    return await fit(load, bytes, limit);
  } catch (e) {
    if (e instanceof ImageError) throw e;
    throw new ImageError("the image is damaged, or cannot be made smaller");
  }
}

async function fit(load: typeof sharp, bytes: Bytes, limit: number): Promise<Bytes> {
  const open = () => load(bytes, { failOn: "error" });
  const { width } = (await open().metadata()).autoOrient;
  const at = async (scale: number): Promise<Bytes> => {
    const upright = open().autoOrient().flatten({ background: "#ffffff" });
    const sized = scale === 1 ? upright : upright.resize({ width: Math.max(1, Math.round(width * scale)) });
    return new Uint8Array(await sized.jpeg({ quality: QUALITY }).toBuffer());
  };

  const full = paddedFileSize(limit);
  /** The most bytes that are sealed in less than `limit` would be. */
  const small = full / 2 - 4;
  const aim = Math.max(limit * 0.95, (small + limit) / 2);
  let best: Bytes | undefined;
  let [fits, over] = [0, 1];
  let scale = 1;
  for (let i = 0; i < MAX_TRIES; i++) {
    const jpeg = await at(scale);
    if (jpeg.length <= limit) {
      if (scale === 1 || paddedFileSize(jpeg.length) === full) return jpeg;
      best = jpeg;
      fits = scale;
    } else over = scale;
    // The bytes go roughly with the area.
    const guess = scale * Math.sqrt(aim / jpeg.length);
    scale = guess > fits && guess < over ? guess : (fits + over) / 2;
  }
  if (best === undefined) throw new ImageError("the image cannot be made small enough for a private post");
  return best;
}
