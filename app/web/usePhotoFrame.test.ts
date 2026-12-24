import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { rectangle, START } from "./photoCrop.ts";
import { run } from "./testing.tsx";
import { usePhotoFrame } from "./usePhotoFrame.ts";

vi.mock("./api.ts");

const WIDE = { width: 400, height: 200 };
/** Where the square is in the picture, from its left. */
const left = (crop: Parameters<typeof rectangle>[1]) => rectangle(WIDE, crop).left;

test("a drag moves the picture with the pointer, and stops when the pointer lets go", () => {
  const { result } = run(() => usePhotoFrame(WIDE));
  expect(left(result.current.crop)).toBe(100);
  // Not grabbed yet: a pointer that only passes over moves nothing.
  act(() => result.current.drag(50, 50, 100));
  expect(left(result.current.crop)).toBe(100);

  act(() => result.current.grab(10, 10));
  // The square is 100 wide on the screen and covers 200 of the picture's pixels.
  act(() => result.current.drag(35, 10, 100));
  expect(left(result.current.crop)).toBe(50);
  act(() => result.current.drag(45, 10, 100));
  expect(left(result.current.crop), "from where the pointer was last").toBe(30);
  act(() => result.current.drag(1000, 10, 100));
  expect(left(result.current.crop), "no further than the edge").toBe(0);

  act(() => result.current.drop());
  act(() => result.current.drag(0, 10, 100));
  expect(left(result.current.crop)).toBe(0);
});

test("the arrow keys move the picture, and any other key is not taken", () => {
  const { result } = run(() => usePhotoFrame(WIDE));
  let taken = false;
  act(() => void (taken = result.current.press("ArrowLeft")));
  expect(taken).toBe(true);
  expect(left(result.current.crop), "the picture goes left, so the square shows more of its right").toBe(110);
  act(() => void result.current.press("ArrowRight"));
  act(() => void result.current.press("ArrowRight"));
  expect(left(result.current.crop)).toBe(90);
  // There is no more of a wide picture above or below.
  act(() => void result.current.press("ArrowUp"));
  act(() => void result.current.press("ArrowDown"));
  expect(rectangle(WIDE, result.current.crop).top).toBe(0);
  act(() => void (taken = result.current.press("a")));
  expect(taken).toBe(false);
  expect(left(result.current.crop)).toBe(90);
});

test("the zoom stays in its range, and a reset starts again", () => {
  const { result } = run(() => usePhotoFrame(WIDE));
  act(() => result.current.setZoom(2));
  expect(rectangle(WIDE, result.current.crop)).toEqual({ left: 150, top: 50, side: 100 });
  act(() => result.current.setZoom(40));
  expect(result.current.crop.zoom).toBe(3);
  act(() => result.current.reset());
  expect(result.current.crop).toEqual(START);
});

test("with no picture nothing moves", () => {
  const { result } = run(() => usePhotoFrame(undefined));
  act(() => result.current.grab(0, 0));
  act(() => result.current.drag(50, 50, 100));
  act(() => result.current.setZoom(2));
  act(() => void result.current.press("ArrowLeft"));
  expect(result.current.crop).toEqual(START);
});
