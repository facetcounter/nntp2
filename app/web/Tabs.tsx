import { useLayoutEffect, useRef } from "react";
import { Act } from "./ui/Act.tsx";
import { NewMark } from "./ui/NewMark.tsx";
import { useMarks } from "./useMarks.ts";
import { type Aside, PAGES, useBeforeAside } from "./usePage.ts";
import type { Place } from "./usePlace.ts";

/**
 * The pages of what you read and write. Your profile, the hosting, the connections and the settings are not among
 * them: while one of those is open, `ClosePage` is in the place of this row.
 */
const HOMES = [
  ["feed", "Posts"],
  ["votes", "Votes"],
  ["messages", "Messages"],
  ["photos", "Photo feed"],
  ["offers", "Offers"],
  ["events", "Events"],
] as const;

/**
 * A link to each of those pages, right above the one that is open. On any other page none is the open one. A dot is on
 * each where a fetch brought something that the user has not looked at.
 */
export function Tabs({ page }: { page: Place["page"] }) {
  const open = useRef<HTMLAnchorElement>(null);
  const marks = useMarks(page);
  // In a narrow window the row scrolls by itself, and the open tab may be out of view in it.
  // Not `scrollIntoView`, which can scroll the page too.
  useLayoutEffect(() => {
    const row = open.current?.parentElement;
    if (row) row.scrollLeft = open.current!.offsetLeft - (row.clientWidth - open.current!.offsetWidth) / 2;
  }, [page]);
  return (
    <nav className="tabs" aria-label="Posts, votes, messages, photos, offers and events">
      {HOMES.map(([home, name]) => (
        <a
          key={home}
          ref={page === home ? open : undefined}
          href={PAGES[home]}
          // The page of photos has colours of its own, and so has its tab while it is open.
          className={home === "photos" && page === home ? "photos-page" : undefined}
          aria-current={page === home ? "page" : undefined}
        >
          {name}
          {marks.has(home) && <NewMark />}
        </a>
      ))}
    </nav>
  );
}

/** What each of those pages is called, and the words that close it. Whole, so that each can be translated. */
const CLOSES: Readonly<Record<Aside, readonly [name: string, close: string]>> = {
  profile: ["Profile", "Close profile"],
  hosting: ["Publishing and hosting", "Close publishing and hosting"],
  connections: ["Connections", "Close connections"],
  preferences: ["Settings", "Close settings"],
};

/** In the place of the tabs while one of those pages is open: the way back to the page that was open before. */
export function ClosePage({ page }: { page: Aside }) {
  const [name, close] = CLOSES[page];
  return (
    <nav className="close-page" aria-label={name}>
      <Act href={useBeforeAside()}>{close}</Act>
    </nav>
  );
}
