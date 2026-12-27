import { useLayoutEffect, useRef } from "react";
import { sameItem } from "./itemKey.ts";
import { useOpenItem } from "./usePage.ts";

/**
 * For the element that shows the item `key`: whether the address names that
 * item. When it comes to, and each time a link to the open address is pressed
 * after that, `spot` is scrolled to and gets the focus.
 */
export function useOpened<Spot extends HTMLElement>(key: string | undefined) {
  const open = useOpenItem();
  const opened = open !== undefined && key !== undefined && sameItem(open, key);
  const spot = useRef<Spot>(null);
  useLayoutEffect(() => {
    if (!opened) return;
    const go = () => {
      // The page of a tag, which is hidden and not taken out, can have the same item.
      if (spot.current?.closest("[hidden]")) return;
      spot.current?.scrollIntoView({ block: "start" });
      spot.current?.focus({ preventScroll: true });
    };
    go();
    // The browser says nothing of a link to the address that is open already.
    const pressed = (e: MouseEvent) => {
      // With one of these keys the link opens elsewhere, as in another tab.
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if ((e.target as Element).closest("a")?.href === location.href) go();
    };
    document.addEventListener("click", pressed);
    return () => document.removeEventListener("click", pressed);
  }, [opened]);
  return { opened, spot };
}
