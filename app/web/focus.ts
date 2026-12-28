/** Where the focus goes when a panel opens or closes, and when what had it is gone. */
import { useLayoutEffect, useRef } from "react";

/**
 * For a panel that opens in the page: `box` gets the focus when it opens, and
 * `opener`, the button that opened it, gets it back when it closes, unless the
 * user has gone on to something else. The button may be out of the page while
 * the panel is open.
 */
export function usePanelFocus<Box extends HTMLElement>(open: boolean) {
  const opener = useRef<HTMLButtonElement>(null);
  const box = useRef<Box>(null);
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (open) box.current?.focus();
    // What had it is out of the page by now, or in a panel that is only hidden.
    else moveFocus(document.activeElement?.closest("[hidden]") ?? null, opener.current);
  }, [open]);
  return { opener, box };
}

/**
 * Gives `to` the focus if `from`, which is closing or going, has it, or if
 * nothing does. Someone who has gone on to something else keeps their place.
 */
export function moveFocus(from: Element | null, to: HTMLElement | null): void {
  const at = document.activeElement;
  if (at === null || at === document.body || from?.contains(at)) to?.focus();
}

/**
 * For a button that goes away when it is pressed, with nothing near it that
 * stays: gives the focus to the top of the page that is showing. `from` is that
 * button. Call it in the press, or once the change that takes it away is done.
 */
export function moveFocusToTop(from: Element | null): void {
  const page = content();
  const headings = page?.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6") ?? [];
  // One that does not show cannot have the focus.
  const top = [...headings].find((h) => h.closest("[hidden], dialog, [popover]") === null);
  // Only what has a `tabindex` can be given the focus.
  if (top?.hasAttribute("tabindex") === false) top.tabIndex = -1;
  moveFocus(from, top ?? page);
}

/** For the `onClick` of a button that goes away as it is pressed: does `press`, then `moveFocusToTop`. */
export const thenToTop = (press: () => void) => (event: React.MouseEvent) => {
  press();
  moveFocusToTop(event.currentTarget);
};

/** What got the focus last, which may be out of the page by now. */
let last: Element | null = null;
document.addEventListener("focusin", ({ target }) => (last = target as Element));

/**
 * For a part of the page that is drawn again once a change is saved: calls
 * `give`, which gives the focus to what stays, when `value` changes and what had
 * the focus has gone. Not when it had it nowhere, or a fetch could scroll the page
 * under someone who reads. Undefined is a `value` that is not known yet.
 */
export function useFocusAfter(value: string | boolean | undefined, give: () => void): void {
  const was = useRef(value);
  useLayoutEffect(() => {
    if (was.current === value) return;
    const known = was.current !== undefined;
    was.current = value;
    if (known && last?.isConnected === false) give();
  });
}

/** The page that is showing, without the header and the connections. */
export function content(): HTMLElement | null {
  return document.querySelector("main:not([hidden])");
}
