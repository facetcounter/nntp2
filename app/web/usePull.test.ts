import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { run } from "./testing.tsx";
import { DRAG, PAUSE, SCROLL, usePull } from "./usePull.ts";

vi.mock("./api.ts");

const pulled = vi.fn();
let now = 0;
let list: HTMLElement;

const scrollY = (y: number) => Object.defineProperty(window, "scrollY", { value: y, configurable: true });

/** Sends an event that happens `after` milliseconds after the last. */
function send(event: Event, at: EventTarget = document.body, after = 10) {
  now += after;
  Object.defineProperty(event, "timeStamp", { value: now });
  at.dispatchEvent(event);
}
const touch = (type: string, x: number, y: number, fingers = 1) => {
  const finger = { clientX: x, clientY: y };
  const event = new Event(type, { bubbles: true, composed: true });
  return Object.assign(event, { touches: Array(fingers).fill(finger), changedTouches: [finger] });
};
/** A drag of one finger, down by `far` and to the side by `aside`. */
function drag(far: number, { at, aside = 0, during }: { at?: EventTarget; aside?: number; during?: () => void } = {}) {
  send(touch("touchstart", 50, 100), at);
  send(touch("touchmove", 50, 110), at);
  during?.();
  send(touch("touchmove", 50 + aside, 100 + far), at);
  send(touch("touchend", 50 + aside, 100 + far), at);
}
const roll = (deltaY: number, more: WheelEventInit = {}) =>
  new WheelEvent("wheel", { deltaY, bubbles: true, composed: true, ...more });
const pause = () => (now += PAUSE + 1);

beforeEach(() => {
  now += 10_000;
  scrollY(0);
  list = document.body.appendChild(document.createElement("ul"));
});
afterEach(() => {
  list.remove();
  scrollY(0);
});

const start = (off = false) => {
  const { unmount } = run(() => usePull(pulled, off));
  return unmount;
};

test("a drag down at the top is a pull when the finger leaves, and only when it went far enough", () => {
  const stop = start();
  drag(DRAG - 1);
  expect(pulled).not.toHaveBeenCalled();
  drag(DRAG, { during: () => expect(pulled).not.toHaveBeenCalled() });
  expect(pulled).toHaveBeenCalledTimes(1);
  drag(-DRAG);
  drag(DRAG, { aside: DRAG + 1 });
  expect(pulled, "up, or more to the side than down").toHaveBeenCalledTimes(1);
  stop();
  drag(DRAG);
  expect(pulled, "nothing listens any more").toHaveBeenCalledTimes(1);
});

test("a drag that starts below the top, or leaves it on the way, is none", () => {
  start();
  scrollY(1);
  drag(DRAG, { during: () => scrollY(0) });
  const away = () => {
    scrollY(5);
    send(touch("touchmove", 50, 90));
    scrollY(0);
  };
  drag(DRAG, { during: away });
  expect(pulled).not.toHaveBeenCalled();
});

test("two fingers, or a drag that the browser takes over, are none", () => {
  start();
  send(touch("touchstart", 50, 100));
  send(touch("touchstart", 50, 100, 2));
  send(touch("touchend", 50, 300));
  send(touch("touchstart", 50, 100));
  send(touch("touchcancel", 50, 200));
  send(touch("touchend", 50, 300));
  expect(pulled).not.toHaveBeenCalled();
});

test("a scroll up at the top is a pull once it went far enough, and one pull however far it goes on", () => {
  start();
  send(roll(-(SCROLL - 1)));
  expect(pulled).not.toHaveBeenCalled();
  send(roll(-1));
  expect(pulled).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 10; i++) send(roll(-SCROLL));
  expect(pulled).toHaveBeenCalledTimes(1);
  pause();
  send(roll(-SCROLL));
  expect(pulled, "after a pause it is another").toHaveBeenCalledTimes(2);
  pause();
  send(roll(-(SCROLL - 1)));
  pause();
  send(roll(-1));
  expect(pulled, "two short ones are not added up").toHaveBeenCalledTimes(2);
});

test("a wheel that counts in lines goes as far as one that counts in pixels", () => {
  start();
  const notch = () => send(roll(-3, { deltaMode: WheelEvent.DOM_DELTA_LINE }));
  notch();
  notch();
  notch();
  expect(pulled).not.toHaveBeenCalled();
  notch();
  expect(pulled).toHaveBeenCalledTimes(1);
});

test("a scroll that arrives at the top is no pull, however far it goes on", () => {
  start();
  scrollY(200);
  send(roll(-200));
  scrollY(0);
  for (let i = 0; i < 10; i++) send(roll(-SCROLL), document.body, PAUSE);
  expect(pulled).not.toHaveBeenCalled();

  // The browser moved the page to the top before the first event arrived.
  pause();
  send(new Event("scroll"), document);
  send(roll(-SCROLL));
  expect(pulled).not.toHaveBeenCalled();
});

test("a scroll down, to the side, or with Control is none, and going back down starts again", () => {
  start();
  send(roll(SCROLL));
  pause();
  send(roll(-SCROLL, { deltaX: SCROLL + 1 }));
  pause();
  send(roll(-SCROLL, { ctrlKey: true }));
  pause();
  send(roll(-(SCROLL - 1)));
  send(roll(5));
  send(roll(-10));
  expect(pulled).not.toHaveBeenCalled();
});

test("one that starts in a list is a pull only when the list is at its own top", () => {
  start();
  const entry = list.appendChild(document.createElement("li"));
  list.scrollTop = 40;
  drag(DRAG, { at: entry });
  send(roll(-SCROLL), entry);
  list.scrollTop = 0;
  send(roll(-SCROLL), entry);
  expect(pulled, "the same scroll went on after the list came to its top").not.toHaveBeenCalled();
  pause();
  send(roll(-SCROLL), entry);
  drag(DRAG, { at: entry });
  expect(pulled).toHaveBeenCalledTimes(2);
});

test("one in what floats over the page, or in what is dragged itself, is none", () => {
  start();
  list.setAttribute("popover", "auto");
  drag(DRAG, { at: list });
  send(roll(-SCROLL), list);
  list.removeAttribute("popover");
  const real = getComputedStyle;
  vi.stubGlobal("getComputedStyle", (at: Element) => (at === list ? { touchAction: "none" } : real(at)));
  drag(DRAG, { at: list });
  expect(pulled).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test("there is none while a dialog is open, and a scroll that goes on after it closes is none either", () => {
  start();
  const dialog = list.appendChild(document.createElement("dialog"));
  dialog.open = true;
  drag(DRAG);
  send(roll(-SCROLL));
  dialog.open = false;
  send(roll(-SCROLL));
  expect(pulled).not.toHaveBeenCalled();
  pause();
  send(roll(-SCROLL));
  expect(pulled).toHaveBeenCalledTimes(1);
});

test("there is none while it is off", () => {
  start(true);
  drag(DRAG);
  send(roll(-SCROLL));
  expect(pulled).not.toHaveBeenCalled();
});
