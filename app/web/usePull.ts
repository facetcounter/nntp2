/** Pulling the page down when it is at its top already: a drag down with a finger, or a scroll up that goes past it. */
import { useEffect } from "react";
import { useLatest } from "./useLatest.ts";

/** How far a finger has to pull, in pixels. */
export const DRAG = 80;
/** How far a wheel or a trackpad has to scroll past the top: three notches of a wheel. */
export const SCROLL = 300;
/** A scroll that stops for this long has ended, in milliseconds. What a trackpad sends after the fingers left it has no such gap. */
export const PAUSE = 250;

/** A line and a page, for a wheel that does not count in pixels. */
const LINE = 33;
const pixels = (e: WheelEvent) =>
  e.deltaY *
  (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1);

/** Whether nothing of the page is above the window, also when the user made it larger with two fingers. */
const atTop = () => window.scrollY <= 0 && (window.visualViewport?.offsetTop ?? 0) <= 0;

/**
 * Whether what is under the pointer leaves a pull to the page. A list that is
 * not at its own top takes it, and so does what floats over the page, or what
 * is dragged itself, as the frame of a photo is.
 */
const leavesIt = (e: Event) =>
  // Not `target`, which for something inside the emoji picker is the picker.
  e
    .composedPath()
    .every(
      (at) =>
        !(at instanceof Element) ||
        at === document.documentElement ||
        at === document.body ||
        (at.scrollTop <= 0 && !at.hasAttribute("popover") && getComputedStyle(at).touchAction !== "none"),
    );

/**
 * Calls `pulled` for each pull. While `off`, or while a dialog is open, there
 * are none, and one that began then does not count later either.
 */
export function usePull(pulled: () => void, off: boolean): void {
  const latest = useLatest({ pulled, off });
  useEffect(() => {
    const canPull = () => !latest.current.off && atTop() && document.querySelector("dialog[open]") === null;

    // Where the finger went down, while what it does can still be a pull.
    let from: { readonly x: number; readonly y: number } | undefined;
    const down = (e: TouchEvent) => {
      const [finger, second] = e.touches;
      const can = finger !== undefined && second === undefined && canPull() && leavesIt(e);
      from = can ? { x: finger.clientX, y: finger.clientY } : undefined;
    };
    const drag = () => {
      if (!canPull()) from = undefined;
    };
    const up = (e: TouchEvent) => {
      const finger = e.changedTouches[0];
      const [began, can] = [from, canPull()];
      from = undefined;
      if (began === undefined || finger === undefined || !can) return;
      const far = finger.clientY - began.y;
      if (far >= DRAG && far > Math.abs(finger.clientX - began.x)) latest.current.pulled();
    };
    const cancel = () => (from = undefined);

    // How far the scroll that goes on has gone past the top, or undefined once it cannot be a pull.
    let past: number | undefined;
    // By the time of the event and not of the call, which comes late when the page is busy.
    let lastWheel = -Infinity;
    let lastScroll = -Infinity;
    const scrolled = (e: Event) => (lastScroll = e.timeStamp);
    const wheel = (e: WheelEvent) => {
      const begins = e.timeStamp - lastWheel > PAUSE;
      lastWheel = e.timeStamp;
      // The browser can have moved the page before this is called, so one that has just moved did not begin at its top.
      if (begins) past = e.timeStamp - lastScroll > PAUSE && leavesIt(e) ? 0 : undefined;
      // With Control it makes the page larger or smaller, as two fingers on a trackpad do.
      if (!canPull() || e.ctrlKey) past = undefined;
      if (past === undefined || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      past = e.deltaY > 0 ? 0 : past - pixels(e);
      if (past < SCROLL) return;
      past = undefined;
      latest.current.pulled();
    };

    const quiet = { passive: true };
    document.addEventListener("touchstart", down, quiet);
    document.addEventListener("touchmove", drag, quiet);
    document.addEventListener("touchend", up, quiet);
    document.addEventListener("touchcancel", cancel, quiet);
    document.addEventListener("wheel", wheel, quiet);
    document.addEventListener("scroll", scrolled, quiet);
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchmove", drag);
      document.removeEventListener("touchend", up);
      document.removeEventListener("touchcancel", cancel);
      document.removeEventListener("wheel", wheel);
      document.removeEventListener("scroll", scrolled);
    };
  }, [latest]);
}
