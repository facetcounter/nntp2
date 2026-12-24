import { useRef, useState } from "react";
import { type Crop, moved, type Size, START, zoomed } from "./photoCrop.ts";

/** How far an arrow key moves the picture: this part of the square's side. */
const STEP = 0.05;

const ARROWS: Readonly<Record<string, readonly [dx: number, dy: number]>> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/**
 * Which square of a picture of `size` is kept, and the ways to change it: a
 * drag, the zoom and the arrow keys. With no size there is no picture yet,
 * and nothing moves.
 */
export function usePhotoFrame(size: Size | undefined) {
  const [crop, setCrop] = useState<Crop>(START);
  /** Where the pointer that drags was last. */
  const last = useRef<{ x: number; y: number }>(undefined);
  const move = (dx: number, dy: number, square: number) => {
    if (size !== undefined) setCrop((now) => moved(size, now, dx, dy, square));
  };
  return {
    crop,
    /** Back to the start, for another picture. */
    reset: () => setCrop(START),
    setZoom: (zoom: number) => {
      if (size !== undefined) setCrop((now) => zoomed(size, now, zoom));
    },
    /** A pointer went down at `x`, `y`. */
    grab: (x: number, y: number) => {
      last.current = { x, y };
    },
    /** The pointer is at `x`, `y` now, and the square is `square` wide on the screen, in the same unit. */
    drag: (x: number, y: number, square: number) => {
      if (last.current === undefined) return;
      move(x - last.current.x, y - last.current.y, square);
      last.current = { x, y };
    },
    drop: () => {
      last.current = undefined;
    },
    /** Moves the picture for an arrow key, and says whether `key` was one. */
    press: (key: string): boolean => {
      const arrow = ARROWS[key];
      if (arrow === undefined) return false;
      move(arrow[0], arrow[1], 1);
      return true;
    },
  };
}
