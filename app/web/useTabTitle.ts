import { useEffect } from "react";
import { useMarks } from "./useMarks.ts";
import type { Page } from "./usePage.ts";

const NAME = "nntp2";

/** Counts the pages that have a dot in the title of the browser's tab, while `open` is the page that shows. */
export function useTabTitle(open: Page): void {
  const count = useMarks(open).size;
  useEffect(() => {
    document.title = count === 0 ? NAME : `(${count.toLocaleString()}) ${NAME}`;
    return () => {
      document.title = NAME;
    };
  }, [count]);
}
