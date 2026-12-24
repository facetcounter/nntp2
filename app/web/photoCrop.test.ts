import { describe, expect, it } from "vitest";
import { bounded, type Crop, MAX_ZOOM, moved, rectangle, savedSide, START, zoomed } from "./photoCrop.ts";

const WIDE = { width: 400, height: 200 };
const TALL = { width: 200, height: 400 };
const SQUARE = { width: 300, height: 300 };

describe("the square of a picture that a photo keeps", () => {
  it("starts centred, with the short side filling it", () => {
    expect(rectangle(WIDE, START)).toEqual({ left: 100, top: 0, side: 200 });
    expect(rectangle(TALL, START)).toEqual({ left: 0, top: 100, side: 200 });
    expect(rectangle(SQUARE, START)).toEqual({ left: 0, top: 0, side: 300 });
  });

  it("stops at each edge of the picture", () => {
    const at = (crop: Partial<Crop>) => rectangle(WIDE, { ...START, ...crop });
    expect(at({ x: -1 }).left).toBe(0);
    expect(at({ x: 2 }).left).toBe(200);
    expect(at({ y: -1 }).top).toBe(0);
    expect(at({ y: 2 }).top).toBe(0);
    const tall = (crop: Partial<Crop>) => rectangle(TALL, { ...START, ...crop });
    expect(tall({ y: -1 }).top).toBe(0);
    expect(tall({ y: 2 }).top).toBe(200);
  });

  it("is a third as wide at three times the zoom, and no smaller", () => {
    expect(rectangle(SQUARE, zoomed(SQUARE, START, 3)).side).toBeCloseTo(100);
    expect(zoomed(SQUARE, START, 9).zoom).toBe(MAX_ZOOM);
    expect(zoomed(SQUARE, START, 0.2).zoom).toBe(1);
  });

  it("comes back inside the picture when a zoom out no longer fits where it was", () => {
    const corner = bounded(SQUARE, { x: 1, y: 1, zoom: 3 });
    expect(rectangle(SQUARE, corner)).toMatchObject({ left: 200, top: 200 });
    expect(rectangle(SQUARE, zoomed(SQUARE, corner, 1))).toEqual({ left: 0, top: 0, side: 300 });
  });

  it("follows a drag: the picture goes with the pointer, by the pixels the square shows", () => {
    // The square is 100 wide on the screen and covers 200 of the picture's pixels.
    const right = moved(WIDE, START, 25, 0, 100);
    expect(rectangle(WIDE, right).left).toBe(50);
    expect(rectangle(WIDE, moved(WIDE, right, -500, 0, 100)).left).toBe(200);
    // Up and down there is nothing more of a wide picture to show.
    expect(moved(WIDE, START, 0, 40, 100)).toEqual(START);
  });

  it("is saved at its own size, and never over 1080 pixels on a side", () => {
    expect(savedSide(WIDE, START)).toBe(200);
    expect(savedSide({ width: 4000, height: 3000 }, START)).toBe(1080);
    expect(savedSide({ width: 4000, height: 3000 }, { ...START, zoom: 3 })).toBe(1000);
    expect(savedSide(SQUARE, { ...START, zoom: 3 })).toBe(100);
    expect(savedSide({ width: 1, height: 1 }, { ...START, zoom: 3 })).toBe(1);
  });
});
