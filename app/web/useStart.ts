import { useEffect, useLayoutEffect, useRef } from "react";

/** A message to start for the user: to whom, and words for the box, which they can change. Nothing is sent. */
export interface Start {
  /** The public key of whom it is to. */
  readonly to: string;
  readonly words: string;
  /** The id of the group with exactly that person, when there is one. */
  readonly group?: string;
}

/** `text` with `words` at its end, in a paragraph of their own when there is something before them, and only once. */
export function withWords(text: string, words: string): string {
  if (words === "" || text.trimEnd().endsWith(words.trimEnd())) return text;
  return text.trim() === "" ? words : `${text.trimEnd()}\n\n${words}`;
}

/**
 * For a box to write a message in: hands each new `start` to `begin`, once,
 * and then gives the box the focus, with the cursor at the end, as soon as it
 * is `shown`.
 */
export function useStart(start: Start | undefined, shown: boolean, begin: (start: Start) => void) {
  const box = useRef<HTMLTextAreaElement>(null);
  const begun = useRef<Start>(undefined);
  const focused = useRef<Start>(undefined);
  const latest = useRef(begin);
  useLayoutEffect(() => {
    latest.current = begin;
  });
  useEffect(() => {
    if (start === undefined || begun.current === start) return;
    begun.current = start;
    latest.current(start);
  }, [start]);
  // After the one above, and after the page has moved the focus for its new address.
  useEffect(() => {
    if (start === undefined || !shown || focused.current === start) return;
    focused.current = start;
    const area = box.current;
    area?.focus();
    // The words are drawn after this, and the cursor belongs after them.
    requestAnimationFrame(() => area?.setSelectionRange(area.value.length, area.value.length));
  }, [start, shown]);
  return box;
}
