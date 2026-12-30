import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACTIVITY, onActivity } from "./activity.ts";

let hidden = false;
const touched = vi.fn();
let stop: () => void;
beforeEach(() => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  touched.mockClear();
  stop = onActivity(touched);
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

const doing = (type: string, screenX = 0) =>
  document.body.dispatchEvent(new MouseEvent(type, { screenX, bubbles: true }));
const KINDS = ["keydown", "input", "click", "pointerdown", "pointermove", "wheel", "touchstart", "touchmove"];

test("the kinds that are tested are all there are", () => {
  expect(ACTIVITY).toEqual(KINDS);
});

test.each(KINDS)("%s counts, until it is stopped, and not in a hidden page", (type) => {
  hidden = true;
  doing(type);
  expect(touched).not.toHaveBeenCalled();
  hidden = false;
  doing(type);
  expect(touched).toHaveBeenCalledTimes(1);
  stop();
  doing(type, 5);
  expect(touched).toHaveBeenCalledTimes(1);
});

test("one that something in the page stops still counts, and a scroll does not", () => {
  const stopIt = (e: Event) => e.stopPropagation();
  document.body.addEventListener("keydown", stopIt);
  doing("keydown");
  document.body.removeEventListener("keydown", stopIt);
  expect(touched).toHaveBeenCalledTimes(1);
  doing("scroll");
  expect(touched).toHaveBeenCalledTimes(1);
});

test("a pointer that stays where it is does not count", () => {
  doing("pointermove", 5);
  doing("pointermove", 5);
  expect(touched).toHaveBeenCalledTimes(1);
  doing("pointermove", 6);
  expect(touched).toHaveBeenCalledTimes(2);
});

test("coming back into view counts, and going out of it does not", () => {
  hidden = true;
  doing("visibilitychange");
  expect(touched).not.toHaveBeenCalled();
  hidden = false;
  doing("visibilitychange");
  expect(touched).toHaveBeenCalledTimes(1);
});
