/**
 * Puts `text` in `area` as if the user typed it there, in the place of what is
 * from `start` to `end`, or of what is selected. The box has the focus and its
 * `onChange` is told, so what the page holds follows, and undo takes it out.
 */
export function typeInto(
  area: HTMLTextAreaElement,
  text: string,
  start = area.selectionStart,
  end = area.selectionEnd,
): void {
  area.focus();
  area.setSelectionRange(start, end);
  // It types in what has the focus, and is the one way that undo knows of. It is deprecated, so a browser can lack it.
  const { execCommand } = document as { execCommand?: Document["execCommand"] };
  if (execCommand?.call(document, "insertText", false, text)) return;
  area.setRangeText(text, start, end, "end");
  // Setting the text says nothing to React, which would put back what it had.
  area.dispatchEvent(new Event("input", { bubbles: true }));
}
