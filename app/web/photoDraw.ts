/**
 * Drawing a picture that a photo is made from: in the frame, as a small
 * square for each look, and as the file that is posted. The one file here
 * that needs a canvas, so that the hooks and the components can be tested in
 * a page that has none.
 */
import { type Crop, rectangle, savedSide, type Size } from "./photoCrop.ts";
import { type Look, withLook } from "./photoEffects.ts";

/** A picture that was opened, upright as a camera's file asks, with its size. */
export interface Picture extends Size {
  readonly bitmap: CanvasImageSource;
}

/** The pixels of the frame's canvas on a side, and of the square in its middle. */
export const FRAME = 480;
export const SQUARE = 360;

/** How much of the picture outside the square shows through. */
const DIMMED = 0.3;

/** Opens a file as a picture. Of one that moves, it has the first picture. Throws for a file no browser can show. */
export async function openPicture(file: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(file);
  return { bitmap, width: bitmap.width, height: bitmap.height };
}

/** Puts `look` on a square of the canvas. */
function look2d(draw: CanvasRenderingContext2D, look: Look, left: number, top: number, side: number): void {
  if (look === "none") return;
  const pixels = draw.getImageData(left, top, side, side);
  pixels.data.set(withLook(look, pixels.data, side, side));
  draw.putImageData(pixels, left, top);
}

/**
 * Draws the frame: the square that will be kept, with its look, in the
 * middle, and what falls outside it dimmed around it.
 */
export function drawFrame(canvas: HTMLCanvasElement, picture: Picture, crop: Crop, look: Look): void {
  const draw = canvas.getContext("2d", { willReadFrequently: true });
  if (draw === null) return;
  const { left, top, side } = rectangle(picture, crop);
  const scale = SQUARE / side;
  const edge = (FRAME - SQUARE) / 2;
  const whole = [edge - left * scale, edge - top * scale, picture.width * scale, picture.height * scale] as const;
  draw.clearRect(0, 0, FRAME, FRAME);
  draw.globalAlpha = DIMMED;
  draw.drawImage(picture.bitmap, ...whole);
  draw.globalAlpha = 1;
  draw.clearRect(edge, edge, SQUARE, SQUARE);
  draw.drawImage(picture.bitmap, left, top, side, side, edge, edge, SQUARE, SQUARE);
  look2d(draw, look, edge, edge, SQUARE);
}

/** Draws the square that will be kept, with `look`, over all of a small canvas. */
export function drawLook(canvas: HTMLCanvasElement, picture: Picture, crop: Crop, look: Look): void {
  const draw = canvas.getContext("2d", { willReadFrequently: true });
  if (draw === null) return;
  const { left, top, side } = rectangle(picture, crop);
  draw.clearRect(0, 0, canvas.width, canvas.width);
  draw.drawImage(picture.bitmap, left, top, side, side, 0, 0, canvas.width, canvas.width);
  look2d(draw, look, 0, 0, canvas.width);
}

/**
 * The photo to post: the square, at its own size or at the most a photo may
 * have, with `look` on it, as a JPEG. Drawing it again leaves out everything
 * the camera wrote in the file.
 */
export async function renderPhoto(picture: Picture, crop: Crop, look: Look): Promise<Blob> {
  const { left, top, side } = rectangle(picture, crop);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = savedSide(picture, crop);
  const draw = canvas.getContext("2d", { willReadFrequently: true });
  if (draw === null) throw new Error("this browser could not draw the photo");
  // A JPEG has no transparency. Without this, clear parts turn black.
  draw.fillStyle = "#fff";
  draw.fillRect(0, 0, canvas.width, canvas.width);
  draw.drawImage(picture.bitmap, left, top, side, side, 0, 0, canvas.width, canvas.width);
  look2d(draw, look, 0, 0, canvas.width);
  const made = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (made === null) throw new Error("this browser could not make the photo");
  return made;
}
