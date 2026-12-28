import { useEffect } from "react";
import { lastBrought, markedPages, openedIn } from "./marks.ts";
import { useConnections, useFeed, useGroups, useMemory, useOpenedPage } from "./queries.ts";
import type { Page } from "./usePage.ts";

const NONE: ReadonlySet<Page> = new Set();

function useNew(): ReadonlySet<Page> {
  const { data: list } = useConnections();
  const { data: feed } = useFeed();
  const { data: groups } = useGroups();
  const { data: memory } = useMemory();
  // With a problem, that a page was opened cannot be kept, so no mark would ever go.
  if (list === undefined || memory === undefined || memory.problem !== undefined) return NONE;
  return markedPages(list, feed?.newest, groups, openedIn(memory));
}

/** The pages whose tab has a mark, while `open` is the one that shows. What is on that one is in view. */
export function useMarks(open: Page): ReadonlySet<Page> {
  return new Set([...useNew()].filter((page) => page !== open));
}

/** Takes the mark off the page that is open, once for the whole page. Keeps nothing for one that has no mark. */
export function useSeen(open: Page): void {
  const isMarked = useNew().has(open);
  const { data: list } = useConnections();
  const last = list && lastBrought(list);
  const { mutate } = useOpenedPage();
  // When it cannot be kept, nothing here changes, so it is not tried again until the page is opened again.
  useEffect(() => {
    if (isMarked && last !== undefined) mutate({ page: open, last });
  }, [open, isMarked, last, mutate]);
}
