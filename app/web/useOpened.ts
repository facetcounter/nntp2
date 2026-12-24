import { useLayoutEffect, useRef } from "react";
import { sameItem } from "./itemKey.ts";
import { useOpenItem } from "./usePage.ts";

/**
 * For the element that shows the item `key`: whether the address names that
 * item. When it comes to, `spot` is scrolled to and gets the focus.
 */
export function useOpened<Spot extends HTMLElement>(key: string | undefined) {
  const open = useOpenItem();
  const opened = open !== undefined && key !== undefined && sameItem(open, key);
  const spot = useRef<Spot>(null);
  useLayoutEffect(() => {
    // The page of a tag, which is hidden and not taken out, can have the same item.
    if (!opened || spot.current?.closest("[hidden]")) return;
    spot.current?.scrollIntoView({ block: "start" });
    spot.current?.focus({ preventScroll: true });
  }, [opened]);
  return { opened, spot };
}
