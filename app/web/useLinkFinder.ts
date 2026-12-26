import { useMemo, useRef, useState } from "react";
import { startOfText } from "../../src/links.ts";
import { search } from "../../src/search.ts";
import { blocksOf, spansOf } from "../../src/tags.ts";
import type { Feed, ItemView, SearchResult, SearchResults } from "../types.ts";
import { moveFocus } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import { itemsIn } from "./itemsIn.ts";
import { shortKey } from "./names.ts";
import { useFeed } from "./queries.ts";

/** The most items that the finder lists. */
export const MAX_FOUND = 8;

/** The most characters of an item's text that become the words of a link to it. */
const MAX_WORDS = 60;

/** What stands before the author of an item that was found. */
export const WRITTEN_BY: Readonly<Record<SearchResult["kind"], string>> = {
  post: "A post by",
  reply: "A reply by",
  offer: "An offer by",
  event: "An event by",
  photo: "A photo by",
  message: "A message by",
};

/**
 * Finding an item to link to from the text box `box`, which shows `text`. The
 * link goes where the cursor is. `offered` is false in the box of something
 * private, which cannot have a link.
 */
export function useLinkFinder({
  box,
  text,
  setText,
  offered,
}: {
  box: React.RefObject<HTMLTextAreaElement | null>;
  text: string;
  setText: (text: string) => void;
  offered: boolean;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** Whether typing `[[` opened it. Choosing an item then takes the two away. */
  const brackets = useRef(false);
  const [sought, setSought] = useState("");
  const [active, setActive] = useState(0);
  // Only what the page has already: a box that opens asks the server for nothing.
  const feed = useFeed(false).data;
  // No groups: `public` would leave out every message in them.
  const { results, found } = useMemo<SearchResults>(
    () =>
      search(
        { threads: feed?.threads ?? [], offers: feed?.offers ?? [], events: feed?.events ?? [], groups: [] },
        sought,
        { public: true, limit: MAX_FOUND },
      ),
    [feed, sought],
  );
  // The feed can be read again meanwhile, and there can be fewer.
  const at = Math.min(active, results.length - 1);

  const choose = (result: SearchResult) => {
    const area = box.current!;
    // Beside words that are selected, and not in place of them.
    const end = area.selectionEnd;
    const start = brackets.current ? end - 2 : end;
    const link = linkFor(area.value, start, end, wordsFor(result, feed), everyVersion(result));
    // Before the text is set: React leaves a box alone that has the text already, and so the cursor too.
    area.setRangeText(link.put, start, end);
    popover.current!.hidePopover();
    area.focus();
    area.setSelectionRange(start + link.from, start + link.to);
    setText(area.value);
  };

  return {
    offered,
    opener,
    popover,
    field,
    sought,
    seek: (words: string) => {
      setSought(words);
      setActive(0);
    },
    results,
    /** How many match, with those that are not listed. */
    found,
    /** Which of the results Enter chooses. -1 when there is none. */
    active: at,
    choose,
    /** For what is typed in the box. The second bracket of `[[` opens the finder. */
    typed: () => {
      const area = box.current!;
      setText(area.value);
      if (!offered || !opensFinder(text, area.value, area.selectionStart)) return;
      brackets.current = true;
      popover.current!.showPopover({ source: opener.current! });
      // At once, so that what is typed next goes in the field.
      field.current!.focus();
    },
    /** For the popover's `toggle` event. However it closes, the cursor goes back to the box, unless the user went elsewhere. */
    toggled: (event: { nativeEvent: Event }) => {
      if ((event.nativeEvent as ToggleEvent).newState === "open") {
        field.current?.focus();
        return;
      }
      brackets.current = false;
      setSought("");
      setActive(0);
      moveFocus(popover.current, box.current);
      moveFocus(opener.current, box.current);
    },
    /** For a key pressed in the field. `move` is told which result is active after an arrow. */
    pressed: (event: React.KeyboardEvent, move: (to: number) => void) => {
      // Enter and the arrows are then for whatever helps the user write their language.
      if (event.nativeEvent.isComposing) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step === undefined && event.key !== "Enter") return;
      // Also with nothing to choose: Enter would send the post around it.
      event.preventDefault();
      if (results.length === 0) return;
      if (step === undefined) return choose(results[at]!);
      const to = (at + step + results.length) % results.length;
      setActive(to);
      move(to);
    },
  };
}

/** Whether going from `was` to `now`, with the cursor then at `at`, was typing the second bracket of a `[[` that is not in code. */
export function opensFinder(was: string, now: string, at: number): boolean {
  if (!now.slice(0, at).endsWith("[[") || now[at - 3] === "[") return false;
  // One character more, and nothing else: not a paste, and not taking out what stood after two brackets.
  if (now.slice(0, at - 1) + now.slice(at) !== was) return false;
  const block = blocksOf(now).find(({ start, end }) => start < at && at <= end);
  if (block === undefined) return false;
  const inBlock = at - block.start;
  return !spansOf(now.slice(block.start, block.end)).some(({ start, end }) => start < inBlock && inBlock < end);
}

/**
 * What to put in `text`, from `start` to `end`, for a link to `ref`, and where
 * its `words` are in that. On a line with nothing else it gets a paragraph of
 * its own, which is what makes it a card.
 */
export function linkFor(
  text: string,
  start: number,
  end: number,
  words: string,
  ref: string,
): { readonly put: string; readonly from: number; readonly to: number } {
  const [before, after] = [text.slice(0, start), text.slice(end)];
  let [lead, tail] = ["", ""];
  if (/(?:^|\n)[ \t]*$/.test(before) && /^[ \t]*(?:\n|$)/.test(after)) {
    if (/\S[ \t]*\n[ \t]*$/.test(before)) lead = "\n";
    if (/^[ \t]*\n[ \t]*\S/.test(after)) tail = "\n";
  } else if (/[!\\]$/.test(before)) {
    // `![…](…)` is an image, and `\[` is a bracket.
    lead = " ";
  }
  const from = lead.length + 1;
  return { put: `${lead}[${words}](nntp2:${ref})${tail}`, from, to: from + words.length };
}

/** The words of a link to what was found: its title, or its first words, or what it is. */
function wordsFor({ kind, key, author, name, title }: SearchResult, feed: Feed | undefined): string {
  const words = title ?? firstWords(itemIn(feed, key));
  return asTyped(words.trim() === "" ? `${WRITTEN_BY[kind]} ${name ?? shortKey(author)}` : words);
}

function itemIn(feed: Feed | undefined, key: string): ItemView | undefined {
  for (const { item } of itemsIn(feed?.threads ?? [])) if (item.key === key) return item;
  // A reply under an offer or an event has no title of its own.
  for (const { item } of itemsIn(feed?.events ?? [])) if (item.key === key) return item;
  for (const { item } of itemsIn(feed?.offers ?? [])) if (item.key === key) return item;
  return undefined;
}

function firstWords(item: ItemView | undefined): string {
  if (item?.text === undefined) return "";
  const start = startOfText(item.text, item.type.split(";")[0]!.trim().toLowerCase() === "text/markdown");
  const line = [...start];
  if (line.length <= MAX_WORDS) return start;
  const cut = line.slice(0, MAX_WORDS).join("");
  return `${cut.replace(/\s+\S*$/, "")}…`;
}

/** `words` as Markdown that shows them as they are, with no mark, no end of the link and no tag in them. */
const asTyped = (words: string): string => words.replace(/[\\`*_~[\]<#]/g, "\\$&");
