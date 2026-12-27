/** Pictures large enough to need scaling, for tests. Made here, because a file of that size does not belong in git. */
import sharp, { type Sharp } from "sharp";

/** A picture of noise, which compresses badly, as a photo does. The same each time. */
export function noise(width: number, height: number, top?: readonly [number, number, number]) {
  const pixels = Buffer.alloc(width * height * 3);
  let seed = 1;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    pixels[i] = (seed >>> 16) & 0xff;
  }
  // A plain block of color along the top quarter, to see which way up it is.
  if (top !== undefined) {
    for (let i = 0; i < width * Math.floor(height / 4) * 3; i++) pixels[i] = top[i % 3]!;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } });
}

/** Bytes of a picture, as the rest of the code takes them. */
export const bytesOf = async (picture: Sharp) => new Uint8Array(await picture.toBuffer());

/** The mean of each channel in a part of a picture. */
export async function colorAt(
  picture: Uint8Array,
  part: { left: number; top: number; width: number; height: number },
): Promise<number[]> {
  // `stats` is about the picture as it was given, so the part is made a picture first.
  const { channels } = await sharp(await sharp(picture).extract(part).png().toBuffer()).stats();
  return channels.map((c) => c.mean);
}
