/** What counts as the user doing something in the page. */

/**
 * Not `scroll`, which also comes when a fetch brings something in above what is
 * on the screen: the wheel, a finger, a key and the press on a scrollbar are
 * what scrolls. `click` and `input` are also what speech and other aids send.
 */
export const ACTIVITY = [
  "keydown",
  "input",
  "click",
  "pointerdown",
  "pointermove",
  "wheel",
  "touchstart",
  "touchmove",
] as const;

/**
 * Calls `touched` each time the user does something in the page or comes back
 * to it, until the function that it returns is called. A page that is hidden
 * has no activity.
 */
export function onActivity(touched: () => void): () => void {
  let pointer: string | undefined;
  const acted = (event: Event) => {
    if (document.hidden) return;
    if (event.type === "pointermove") {
      // A browser can say that the pointer moved when only the page under it did.
      const { screenX, screenY } = event as PointerEvent;
      const at = `${screenX} ${screenY}`;
      if (at === pointer) return;
      pointer = at;
    }
    touched();
  };
  const shown = () => {
    if (!document.hidden) touched();
  };
  // Before anything in the page can stop the event.
  const options = { capture: true, passive: true };
  for (const type of ACTIVITY) window.addEventListener(type, acted, options);
  document.addEventListener("visibilitychange", shown);
  return () => {
    for (const type of ACTIVITY) window.removeEventListener(type, acted, options);
    document.removeEventListener("visibilitychange", shown);
  };
}
