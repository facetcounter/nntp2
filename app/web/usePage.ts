/**
 * Which page is open. It is in the address after the `#`, so a page is a
 * plain link, and the browser's back button and reload keep to it.
 */
import { useSyncExternalStore } from "react";
import { isOfferWord } from "../../src/offers.ts";
import { isTag } from "../../src/tags.ts";

/**
 * The page of ghosts is one for each connection, that of a tag one for each
 * tag, and that of a search one for each thing searched for. "item" is the
 * address of one item, which `usePlace` turns into the page that has it.
 */
export type Page =
  | "feed"
  | "votes"
  | "profile"
  | "hosting"
  | "preferences"
  | "messages"
  | "photos"
  | "offers"
  | "events"
  | "connections"
  | "ghosts"
  | "tag"
  | "tags"
  | "search"
  | "item";

/** The address of each page that there is one of, for `href`. */
export const PAGES: Readonly<Record<Exclude<Page, "ghosts" | "tag" | "search" | "item">, string>> = {
  feed: "#/",
  votes: "#/votes",
  profile: "#/profile",
  hosting: "#/hosting",
  preferences: "#/preferences",
  messages: "#/messages",
  photos: "#/photos",
  offers: "#/offers",
  events: "#/events",
  connections: "#/connections",
  tags: "#/tags",
};

/** The address that opens the page of connections at the form that adds one. */
export const ADD_CONNECTION = `${PAGES.connections}/add`;

/** The address that opens the page of connections and tests one of them, by its public key. */
export const testConnection = (publicKey: string): string => `${PAGES.connections}/${publicKey}`;

/** The address that opens the page of connections at one of them, by its public key, and does nothing else. */
export const seeConnection = (publicKey: string): string => `${testConnection(publicKey)}/see`;

/** The address that opens the page of hosting and tests where the user publishes. */
export const TEST_PLACE = `${PAGES.hosting}/test`;

const ASKED = /^#\/connections\/(add|[0-9a-f]{64}(?:\/see)?)$/;

/** The address of the page of one connection's ghosts, or of one ghost on it. Each is a public key. */
export const ghostsPage = (connection: string, ghost?: string): string =>
  `#/ghosts/${connection}${ghost === undefined ? "" : `/${ghost}`}`;

const GHOSTS = /^#\/ghosts\/([0-9a-f]{64})(?:\/([0-9a-f]{64}))?$/;

/** The address of one group on the page of messages. `id` is the group's own. */
export const groupPage = (id: string): string => `${PAGES.messages}/${id}`;

const GROUP = /^#\/messages\/([0-9a-f]{64})$/;

/** The address that opens the chat with the author of the offer or the event `ref`, with words about it in the box. */
export const messageAbout = (ref: string): string => `${PAGES.messages}/about/${ref}`;

const ABOUT = /^#\/messages\/about\/([0-9a-f]{64}\/[0-9a-f]{32})$/;

const TAG = "#/tag/";

/** The address of the page of one tag. */
export const tagPage = (tag: string): string => `${TAG}${tag}`;

/** The tag whose page `hash` is the address of, if it is of one. */
function tagOf(hash: string): string | undefined {
  const tag = hash.startsWith(TAG) ? hash.slice(TAG.length) : "";
  return isTag(tag) ? tag : undefined;
}

const PHOTOS = "#/photos/";

/** The address of the photos that have one tag: the page of photos, with fewer of them. */
export const photosPage = (tag: string): string => `${PHOTOS}${tag}`;

/** The tag that the page of photos at `hash` shows only, if it is of one. */
function photoTagOf(hash: string): string | undefined {
  const tag = hash.startsWith(PHOTOS) ? hash.slice(PHOTOS.length) : "";
  return isTag(tag) ? tag : undefined;
}

/** What the page of offers shows only, if anything: one kind, or one tag. */
export interface OffersShown {
  readonly kind?: string;
  readonly tag?: string;
}

/** The address of the offers of one kind: the page of offers, with fewer of them. */
export const offersPage = (kind: string): string => `${PAGES.offers}/${kind}`;

/** The address of the offers that have one tag. A kind is one word as a tag is, so a tag has a part of its own. */
export const offersTagged = (tag: string): string => `${PAGES.offers}/tag/${tag}`;

/** What the page of offers at `hash` shows only. Undefined for any other page. */
function offersOf(hash: string): OffersShown | undefined {
  if (hash === PAGES.offers) return {};
  if (!hash.startsWith(`${PAGES.offers}/`)) return undefined;
  const [first = "", tag, ...rest] = hash.slice(PAGES.offers.length + 1).split("/");
  if (tag === undefined) return isOfferWord(first) ? { kind: first } : undefined;
  return first === "tag" && isTag(tag) && rest.length === 0 ? { tag } : undefined;
}

/** The address of the events that have one tag. */
export const eventsTagged = (tag: string): string => `${PAGES.events}/tag/${tag}`;

function eventTagOf(hash: string): string | undefined {
  const start = eventsTagged("");
  if (!hash.startsWith(start)) return undefined;
  const tag = hash.slice(start.length);
  return isTag(tag) ? tag : undefined;
}

/** The address that opens the box for a private event with the people of one group ticked. `id` is the group's own. */
export const eventWith = (id: string): string => `${PAGES.events}/with/${id}`;

const EVENT_WITH = /^#\/events\/with\/([0-9a-f]{64})$/;

/** The id of the group that the link to the page of events was for. */
export const useAskedToInvite = (): string | undefined => EVENT_WITH.exec(useHash())?.[1];

/** Takes that out of the address, as `takeAsked` does, and returns whether it was still there. */
export function takeInvite(id: string): boolean {
  if (location.hash !== eventWith(id)) return false;
  location.replace(PAGES.events);
  return true;
}

/** The address of one item, `<public key>/<contentid>`, where it is among the others. */
export const itemPage = (ref: string): string => `#/item/${ref}`;

const ITEM = /^#\/item\/([0-9a-f]{64}\/[0-9a-f]{32})$/;

const SEARCH = "#/search/";

/** The address of what a search for `words` finds. */
export const searchPage = (words: string): string => `${SEARCH}${encodeURIComponent(words.toWellFormed())}`;

/** What `hash` searches for, if it is the address of a search. */
function wordsOf(hash: string): string | undefined {
  if (!hash.startsWith(SEARCH)) return undefined;
  const words = hash.slice(SEARCH.length);
  try {
    return decodeURIComponent(words) || undefined;
  } catch {
    // Someone typed a "%" in the address.
    return words;
  }
}

/**
 * What to tell of a new address. One listener tells them all: React draws
 * after each listener of the browser's own, so with one for each component an
 * item would be told to show before the page that it is on.
 */
const watching = new Set<() => void>();
window.addEventListener("hashchange", () => {
  noteBeforeAside();
  for (const changed of watching) changed();
});

/**
 * The pages about the user and the app, which the menu under the gear and the link over the connections open. They
 * are not among the tabs, so each has a link that closes it in their place.
 */
export const ASIDE = ["profile", "hosting", "connections", "preferences"] as const;
export type Aside = (typeof ASIDE)[number];

/** Whether `page` is one of those. */
export const isAside = (page: Page): page is Aside => (ASIDE as readonly Page[]).includes(page);

/** The last address that was none of those, for the link that closes them. The feed, when one was opened first. */
let beforeAside = PAGES.feed;
function noteBeforeAside(): void {
  if (!isAside(pageOf(location.hash))) beforeAside = location.hash || PAGES.feed;
}

function watch(changed: () => void): () => void {
  watching.add(changed);
  return () => watching.delete(changed);
}

const useHash = (): string => useSyncExternalStore(watch, () => location.hash);

/** The page that `hash` is the address of. */
function pageOf(hash: string): Page {
  if (GHOSTS.test(hash)) return "ghosts";
  if (GROUP.test(hash) || ABOUT.test(hash)) return "messages";
  if (tagOf(hash) !== undefined) return "tag";
  if (photoTagOf(hash) !== undefined) return "photos";
  if (offersOf(hash) !== undefined) return "offers";
  if (eventTagOf(hash) !== undefined || EVENT_WITH.test(hash)) return "events";
  if (wordsOf(hash) !== undefined) return "search";
  if (ITEM.test(hash)) return "item";
  if (ASKED.test(hash)) return "connections";
  if (hash === TEST_PLACE) return "hosting";
  // Anything else is the feed.
  return (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((page) => PAGES[page] === hash) ?? "feed";
}
noteBeforeAside();

export const usePage = (): Page => pageOf(useHash());

/** The address that was open before the profile, the hosting, the connections or the settings, which closing them goes back to. */
export const useBeforeAside = (): string => useSyncExternalStore(watch, () => beforeAside);

/** Whose ghosts the page is about, and which one the link was to. Undefined on any other page. */
export function useGhostsPage(): { readonly connection: string; readonly ghost?: string } | undefined {
  const [, connection, ghost] = GHOSTS.exec(useHash()) ?? [];
  return connection === undefined ? undefined : { connection, ...(ghost === undefined ? {} : { ghost }) };
}

/** The tag whose page is open. Undefined on any other page. */
export const useOpenTag = (): string | undefined => tagOf(useHash());

/** The tag that the page of photos shows only. Undefined when it shows them all, and on any other page. */
export const usePhotoTag = (): string | undefined => photoTagOf(useHash());

/** What the page of offers shows only. Nothing when it shows them all, and on any other page. */
export const useOffersShown = (): OffersShown => offersOf(useHash()) ?? {};

/** The tag that the page of events shows only. Undefined when it shows them all, and on any other page. */
export const useEventTag = (): string | undefined => eventTagOf(useHash());

/** What is searched for. Undefined on any other page. */
export const useSearchWords = (): string | undefined => wordsOf(useHash());

/** The item that the address names, `<public key>/<contentid>`. Undefined when it names none. */
export const useOpenItem = (): string | undefined => ITEM.exec(useHash())?.[1];

/** The id of the group that is open. Undefined when none is. */
export const useOpenGroup = (): string | undefined => GROUP.exec(useHash())?.[1];

/** The offer or the event that the link to the page of messages was about, `<public key>/<contentid>`. */
export const useAskedAbout = (): string | undefined => ABOUT.exec(useHash())?.[1];

/** Takes that out of the address, for the one of the chat, `to`. Returns whether it was still there, as `takeAsked` does. */
export function takeAbout(ref: string, to: string): boolean {
  if (location.hash !== messageAbout(ref)) return false;
  location.replace(to);
  return true;
}

/**
 * What the link to the page of connections asked of it: "add", or the public
 * key of the one to test, with `/see` after it when it is only to be shown.
 */
export const useAskedOfConnections = (): string | undefined => ASKED.exec(useHash())?.[1];

/**
 * Takes what was asked of the page of connections out of the address, so that a
 * reload or the back button does not ask again and the same link does. Returns
 * whether it was still there: React can run an effect twice.
 */
export function takeAsked(asked: string): boolean {
  if (ASKED.exec(location.hash)?.[1] !== asked) return false;
  location.replace(PAGES.connections);
  return true;
}

/** Whether the link to the page of hosting asked for a test of where the user publishes. */
export const useAskedToTestPlace = (): boolean => useHash() === TEST_PLACE;

/** Takes that out of the address, as `takeAsked` does, and returns whether it was still there. */
export function takeTestPlace(): boolean {
  if (location.hash !== TEST_PLACE) return false;
  location.replace(PAGES.hosting);
  return true;
}
