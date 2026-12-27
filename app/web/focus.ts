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

/** The page that is showing, without the header and the connections. */
export function content(): HTMLElement | null {
  return document.querySelector("main:not([hidden])");
}
