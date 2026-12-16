/**
 * Which page is open. It is in the address after the `#`, so a page is a
 * plain link, and the browser's back button and reload keep to it.
 */
import { useSyncExternalStore } from "react";

/** The page of ghosts is one for each connection. */
export type Page = "feed" | "profile" | "preferences" | "ghosts";

/** The address of each page that there is one of, for `href`. */
export const PAGES: Readonly<Record<Exclude<Page, "ghosts">, string>> = {
  feed: "#/",
  profile: "#/profile",
  preferences: "#/preferences",
};

/** The address of the page of one connection's ghosts, or of one ghost on it. Each is a public key. */
export const ghostsPage = (connection: string, ghost?: string): string =>
  `#/ghosts/${connection}${ghost === undefined ? "" : `/${ghost}`}`;

const GHOSTS = /^#\/ghosts\/([0-9a-f]{64})(?:\/([0-9a-f]{64}))?$/;

function useHash(): string {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener("hashchange", changed);
      return () => window.removeEventListener("hashchange", changed);
    },
    () => location.hash,
  );
}

export function usePage(): Page {
  const hash = useHash();
  if (GHOSTS.test(hash)) return "ghosts";
  // Anything else is the feed.
  return (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((page) => PAGES[page] === hash) ?? "feed";
}

/** Whose ghosts the page is about, and which one the link was to. Undefined on any other page. */
export function useGhostsPage(): { readonly connection: string; readonly ghost?: string } | undefined {
  const [, connection, ghost] = GHOSTS.exec(useHash()) ?? [];
  return connection === undefined ? undefined : { connection, ...(ghost === undefined ? {} : { ghost }) };
}
