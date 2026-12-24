import { describe, expect, it } from "vitest";
import { type Look, LOOKS, withLook } from "./photoEffects.ts";

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
const GREY = [128, 128, 128];
const ORANGE = [200, 80, 40];

/** What `look` makes of one pixel of each colour, in a picture of that pixel alone. */
const of = (look: Look) =>
  [BLACK, WHITE, GREY, ORANGE].map(([r, g, b]) => [
    ...withLook(look, new Uint8ClampedArray([r!, g!, b!, 200]), 1, 1).slice(0, 3),
  ]);

describe("the looks of a photo", () => {
  it("are offered in one order, with None first", () => {
    expect(LOOKS.map((look) => look.name)).toEqual(["None", "Faded", "Sepia", "Mono", "Warm", "Cool", "Crossed"]);
  });

  it("None changes nothing, and gives new pixels", () => {
    const pixels = new Uint8ClampedArray([1, 2, 3, 4, 250, 251, 252, 253]);
    const out = withLook("none", pixels, 2, 1);
    expect([...out]).toEqual([...pixels]);
    expect(out).not.toBe(pixels);
  });

  it("Faded lifts the blacks, lowers the whites and takes a little colour out", () => {
    expect(of("faded")).toEqual([
      [32, 32, 32],
      [240, 240, 240],
      [136, 136, 136],
      [181, 102, 76],
    ]);
  });

  it("Sepia puts brown tones in place of the colours", () => {
    expect(of("sepia")).toEqual([
      [0, 0, 0],
      [255, 255, 239],
      [173, 154, 120],
      [148, 131, 102],
    ]);
  });

  it("Mono is black and white, with more contrast", () => {
    expect(of("mono")).toEqual([BLACK, WHITE, GREY, [106, 106, 106]]);
  });

  it("Warm has more red and yellow, and Cool more blue", () => {
    expect(of("warm")).toEqual([BLACK, [255, 255, 219], [141, 132, 110], [220, 82, 34]]);
    expect(of("cool")).toEqual([BLACK, [235, 255, 255], [118, 128, 143], [179, 82, 49]]);
  });

  it("Warm darkens the corners, and the edges less, and leaves the middle", () => {
    const red = (pixels: Uint8ClampedArray) => [...pixels].filter((_, i) => i % 4 === 0);
    const grey = new Uint8ClampedArray(3 * 3 * 4).fill(200);
    expect(red(withLook("warm", grey, 3, 3))).toEqual([121, 171, 121, 171, 220, 171, 121, 171, 121]);
    expect(red(withLook("cool", grey, 3, 3))).toEqual(new Array(9).fill(184));
  });

  it("Crossed has green shadows and yellow lights", () => {
    expect(of("crossed")).toEqual([
      [0, 1, 0],
      [255, 255, 234],
      [136, 146, 110],
      [217, 91, 12],
    ]);
  });

  it("every look keeps how see-through each pixel is, and the pixels it was given", () => {
    for (const { id } of LOOKS) {
      const pixels = new Uint8ClampedArray([200, 80, 40, 7, 10, 20, 30, 255]);
      const out = withLook(id, pixels, 2, 1);
      expect([out[3], out[7]], id).toEqual([7, 255]);
      expect([...pixels], id).toEqual([200, 80, 40, 7, 10, 20, 30, 255]);
    }
  });
});
