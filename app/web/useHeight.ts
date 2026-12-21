/** How tall something that stays in view is, for what sticks under it. */
import { useCallback } from "react";

/**
 * A ref that keeps the height of its element in the custom property `name` on
 * `:root`. It changes with the width of the window, the size of the text and
 * what there is to say, so no fixed value would be right.
 */
export const useHeight = (name: `--${string}`) =>
  useCallback(
    (element: HTMLElement | null) => {
      if (element === null) return;
      const { style } = document.documentElement;
      const observer = new ResizeObserver(() => style.setProperty(name, `${element.offsetHeight}px`));
      observer.observe(element);
      return () => {
        observer.disconnect();
        style.removeProperty(name);
      };
    },
    [name],
  );
