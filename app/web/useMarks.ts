import { useEffect, useRef } from "react";
import { onActivity } from "./activity.ts";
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

/** How long after the user did something they are still taken to look at the page, in milliseconds. */
const LOOKING = 60_000;

/**
 * Takes the mark off the page that is open, once for the whole page. Keeps
 * nothing for one that has no mark. What arrives while nobody is there, as with
 * a fetch on a timer, is seen once the user does something in the page again.
 */
export function useSeen(open: Page): void {
  const isMarked = useNew().has(open);
  const { data: list } = useConnections();
  const last = list && lastBrought(list);
  const { mutate } = useOpenedPage();
  const active = useRef(-Infinity);
  // Before the next one, which goes by it. Opening a page is doing something.
  useEffect(() => {
    active.current = Date.now();
    return onActivity(() => (active.current = Date.now()));
  }, [open]);
  // When it cannot be kept, nothing here changes, so it is not tried again until the page is opened again.
  useEffect(() => {
    if (!isMarked || last === undefined) return;
    const seen = () => mutate({ page: open, last });
    if (!document.hidden && Date.now() - active.current < LOOKING) return seen();
    const stop = onActivity(() => {
      stop();
      seen();
    });
    return stop;
  }, [open, isMarked, last, mutate]);
}
