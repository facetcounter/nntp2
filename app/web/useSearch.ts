/** Searching: what is typed in the box, and what matches it in the feed and the groups that the page has. */
import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_RESULTS, parseQuery, search, SEARCH_KINDS } from "../../src/search.ts";
import type { SearchKind, SearchResult } from "../types.ts";
import { itemsIn } from "./itemsIn.ts";
import { useFeed, useGroups, useStatus } from "./queries.ts";
import { PAGES, searchPage, useSearchWords } from "./usePage.ts";

/** How long the user pauses before what they typed is searched for, in milliseconds. */
const PAUSE = 200;

/**
 * The words in the box, and a function for each change of them. They go into
 * the address after a pause, or at once with `now`. With none left, the page
 * goes back to where the user was when they began.
 */
export function useSearchBox() {
  const words = useSearchWords();
  // What was typed, until something else changes the address.
  const [typed, setTyped] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The address that typing led to last, and the one from before the search. */
  const sent = useRef<string>(undefined);
  const before = useRef<string>(PAGES.feed);
  useEffect(() => {
    const changed = () => {
      if (location.hash === sent.current) return;
      clearTimeout(timer.current);
      setTyped(undefined);
    };
    window.addEventListener("hashchange", changed);
    return () => {
      window.removeEventListener("hashchange", changed);
      clearTimeout(timer.current);
    };
  }, []);

  const go = (text: string) => {
    clearTimeout(timer.current);
    const searching = location.hash.startsWith(searchPage(""));
    const empty = text.trim() === "";
    if (empty && !searching) return;
    if (!empty && !searching) before.current = location.hash || PAGES.feed;
    const to = empty ? before.current : searchPage(text);
    if (to === location.hash) return;
    sent.current = to;
    // The results start at the top, however far down the last page was.
    if (!empty) document.documentElement.scrollTop = 0;
    // One step back leaves the search, however many pauses there were in the typing.
    if (searching) location.replace(to);
    else location.hash = to;
  };
  const value = typed ?? words ?? "";
  return {
    value,
    type: (text: string) => {
      setTyped(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => go(text), PAUSE);
    },
    now: () => go(value),
  };
}

/** One result, with the tags of the item. */
export interface Result extends SearchResult {
  readonly tags: readonly string[];
}

/**
 * What matches `words` among what the page has, and how many of each kind.
 * `by` leaves only what those people wrote, unless it is empty. `kind` leaves
 * only that kind, unless nothing of it matches. It asks the server for nothing
 * but the feed and the groups, once.
 */
export function useResults(words: string, by: readonly string[], kind: SearchKind | undefined) {
  const { data: feed, error: noFeed } = useFeed();
  const { data: messages, error: noGroups } = useGroups();
  const handle = useStatus().data?.profile?.handle;
  // The posts do not wait for the messages, which take longer to read the first time.
  const groups = messages?.groups ?? NONE;
  const all = useMemo(() => {
    if (feed === undefined || parseQuery(words).length === 0) return undefined;
    const searched = {
      threads: feed.threads,
      photos: feed.photos,
      offers: feed.offers,
      events: feed.events,
      groups,
      ...(handle === undefined ? {} : { handle }),
    };
    // All of them, to count each kind.
    return search(searched, words, { limit: Infinity }).results;
  }, [feed, groups, handle, words]);
  const tags = useMemo(() => {
    const items = [
      ...itemsIn(feed?.threads ?? []),
      ...itemsIn(feed?.offers ?? []),
      ...itemsIn(feed?.events ?? []),
      ...(feed?.photos ?? []),
    ].map(({ item }) => item);
    return new Map([...items, ...groups.flatMap((group) => group.messages)].map((one) => [one.key, one.tags]));
  }, [feed, groups]);
  const theirs = all?.filter((r) => by.length === 0 || by.includes(r.author));
  const kinds = SEARCH_KINDS.map((k) => ({ kind: k, count: theirs?.filter((r) => r.kind === k).length ?? 0 })).filter(
    ({ count }) => count > 0,
  );
  const only = kinds.find((k) => k.kind === kind)?.kind;
  const matched = theirs?.filter((r) => only === undefined || r.kind === only);
  return {
    kinds,
    /** The kind that is shown alone, if one is. */
    only,
    /** The latest of them. Undefined until there is something to search, and with nothing to search for. */
    results: matched?.slice(0, MAX_RESULTS).map((r): Result => ({ ...r, tags: tags.get(r.key) ?? [] })),
    /** How many there are of that kind, or of every kind. */
    found: matched?.length ?? 0,
    /** Whether the messages are not read, or cannot be, so that finding nothing says nothing. */
    reading: messages === undefined,
    error: noFeed ?? noGroups,
  };
}

const NONE: readonly never[] = [];

/** The words of a search with `#tag` added, or undefined when it is there already. */
export function withTagAdded(words: string, tag: string): string | undefined {
  if (parseQuery(words).some((term) => term.kind === "tag" && term.tag === tag)) return undefined;
  // A quote that is not closed would take the tag into the phrase.
  const closed = words.split('"').length % 2 === 0 ? `${words}"` : words;
  return `${closed.trimEnd()} #${tag}`;
}
