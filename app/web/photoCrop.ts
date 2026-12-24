/**
 * Which square of a picture a photo keeps: where its centre is, and how far
 * in. Plain numbers and no page, so the frame, the looks and the picture that
 * is saved all go by the same square.
 */
import { MAX_PHOTO_SIDE } from "../../src/photos.ts";

/** How wide and high a picture is, in its own pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The square to keep. */
export interface Crop {
  /** The centre of the square in the picture, each from 0 at the left or top to 1 at the right or bottom. */
  readonly x: number;
  readonly y: number;
  /** 1 when the short side of the picture fills the square, and up to `MAX_ZOOM`. */
  readonly zoom: number;
}

/** The most the user can zoom in: the square is then a third of the short side. */
export const MAX_ZOOM = 3;

/** What a picture starts as: its short side fills the square, and it is centred. */
export const START: Crop = { x: 0.5, y: 0.5, zoom: 1 };

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** How many of the picture's pixels a side of the square covers. */
export const sideOf = ({ width, height }: Size, zoom: number): number =>
  Math.min(width, height) / clamp(zoom, 1, MAX_ZOOM);

/** `crop` with its zoom in range, and moved so that the square shows no empty part. */
export function bounded(size: Size, crop: Crop): Crop {
  const zoom = clamp(crop.zoom, 1, MAX_ZOOM);
  const half = sideOf(size, zoom) / 2;
  return {
    x: clamp(crop.x, half / size.width, 1 - half / size.width),
    y: clamp(crop.y, half / size.height, 1 - half / size.height),
    zoom,
  };
}

/** The square to keep, in the picture's own pixels. */
export function rectangle(size: Size, crop: Crop): { left: number; top: number; side: number } {
  const { x, y, zoom } = bounded(size, crop);
  const side = sideOf(size, zoom);
  return { left: x * size.width - side / 2, top: y * size.height - side / 2, side };
}

/**
 * `crop` after the picture was dragged by `dx` and `dy`, in the same unit as
 * `square`, the side of the square on the screen. The picture follows the
 * pointer, so the square moves the other way over it.
 */
export function moved(size: Size, crop: Crop, dx: number, dy: number, square: number): Crop {
  const perUnit = sideOf(size, crop.zoom) / square;
  return bounded(size, {
    ...crop,
    x: crop.x - (dx * perUnit) / size.width,
    y: crop.y - (dy * perUnit) / size.height,
  });
}

/** `crop` at another zoom, about the same centre where that still fits. */
export const zoomed = (size: Size, crop: Crop, zoom: number): Crop => bounded(size, { ...crop, zoom });

/** How many pixels a side of the saved photo has: the square's own, and never more than a photo may have. */
export function savedSide(size: Size, crop: Crop): number {
  return Math.max(1, Math.min(MAX_PHOTO_SIDE, Math.floor(rectangle(size, crop).side)));
}
