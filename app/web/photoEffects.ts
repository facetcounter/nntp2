/**
 * The looks a photo can be given before it is posted. Each is a plain
 * function from pixels to pixels, with no filter of a canvas, so every
 * browser makes the same picture and each can be tested on a few pixels. The
 * names are ours, and are no product's.
 */

/** The looks, in the order they are offered. "None" is chosen to start with. */
export const LOOKS = [
  { id: "none", name: "None" },
  { id: "faded", name: "Faded" },
  { id: "sepia", name: "Sepia" },
  { id: "mono", name: "Mono" },
  { id: "warm", name: "Warm" },
  { id: "cool", name: "Cool" },
  { id: "crossed", name: "Crossed" },
] as const;

export type Look = (typeof LOOKS)[number]["id"];

type Colour = readonly [red: number, green: number, blue: number];

/** How light a colour is to the eye, from 0 to 255. */
const light = ([r, g, b]: Colour): number => 0.299 * r + 0.587 * g + 0.114 * b;

/** `colour` with `amount` of its colour left: 0 is grey, and 1 is as it was. */
const saturated = (colour: Colour, amount: number): Colour => {
  const l = light(colour);
  return [l + (colour[0] - l) * amount, l + (colour[1] - l) * amount, l + (colour[2] - l) * amount];
};

/** `value` with `amount` times the contrast, about the middle. */
const contrast = (value: number, amount: number): number => (value - 128) * amount + 128;

/**
 * What a look does to one pixel. `edge` is how far the pixel is from the
 * middle of the picture: 0 there, and 1 in a corner.
 */
const CHANGE: Readonly<Record<Look, (colour: Colour, edge: number) => Colour>> = {
  none: (colour) => colour,
  // Less contrast, lifted blacks, a little less colour.
  faded: (colour) => {
    const [r, g, b] = saturated(colour, 0.8);
    const lift = (v: number) => 32 + v * (208 / 255);
    return [lift(r), lift(g), lift(b)];
  },
  // Brown tones in place of the colours.
  sepia: ([r, g, b]) => [
    0.393 * r + 0.769 * g + 0.189 * b,
    0.349 * r + 0.686 * g + 0.168 * b,
    0.272 * r + 0.534 * g + 0.131 * b,
  ],
  // Black and white, with more contrast.
  mono: (colour) => {
    const v = contrast(light(colour), 1.3);
    return [v, v, v];
  },
  // More red and yellow, and dark corners.
  warm: ([r, g, b], edge) => {
    const dark = 1 - 0.45 * edge * edge;
    return [r * 1.1 * dark, g * 1.03 * dark, b * 0.86 * dark];
  },
  // More blue, and less colour in the shadows.
  cool: (colour) => {
    const shadow = Math.min(1, light(colour) / 128);
    const [r, g, b] = saturated(colour, 0.55 + 0.45 * shadow);
    return [r * 0.92, g, b * 1.12];
  },
  // Green shadows and yellow lights, as film developed in the wrong bath.
  crossed: (colour) => {
    const t = light(colour) / 255;
    const [r, g, b] = colour;
    return [
      contrast(r, 1.15) + 24 * t - 8 * (1 - t),
      contrast(g, 1.15) + 16 * t + 20 * (1 - t),
      contrast(b, 1.15) - 40 * t + 4 * (1 - t),
    ];
  },
};

/**
 * The pixels of a picture of `width` by `height` with `look` on them, as new
 * pixels: four numbers for each, red, green, blue and alpha, as a canvas has
 * them. The alpha is kept, and "none" changes nothing.
 */
export function withLook(look: Look, pixels: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels);
  if (look === "none") return out;
  const change = CHANGE[look];
  const [midX, midY] = [(width - 1) / 2, (height - 1) / 2];
  // The distance of a corner, and 1 for a picture of one pixel, which has no corner.
  const far = Math.hypot(midX, midY) || 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const edge = Math.hypot(x - midX, y - midY) / far;
      const [r, g, b] = change([pixels[at]!, pixels[at + 1]!, pixels[at + 2]!], edge);
      // The array rounds each, and keeps it from 0 to 255.
      out[at] = r;
      out[at + 1] = g;
      out[at + 2] = b;
    }
  }
  return out;
}
