/** Which pages have a mark on their tab: those where the last fetch brought something that the user has not looked at. */
import type { Connections, FeedPage, Groups, MemoryView, Newest } from "../types.ts";
import type { Page } from "./usePage.ts";

/** The pages that can have a mark. Those of the feed are under the name that `Newest` has for them. */
const IN_FEED = {
  feed: "posts",
  votes: "votes",
  photos: "photos",
  offers: "offers",
  events: "events",
} as const satisfies Partial<Record<Page, FeedPage>>;
type MarkedPage = keyof typeof IN_FEED | "messages" | "connections";

/** Whether the time `a` is after `b`. Anything is after nothing. */
export const isAfter = (a: string, b: string | undefined): boolean => b === undefined || Date.parse(a) > Date.parse(b);

/** By page, the last fetch that had brought something when the user opened it. See "Private memory" in docs/format.md. */
export const openedIn = ({ memory }: MemoryView): ReadonlyMap<string, string> =>
  new Map(Object.entries((memory["opened"] ?? {}) as Readonly<Record<string, string>>));

/** When a fetch last brought something from anyone. */
export const lastBrought = ({ connections }: Connections): string | undefined =>
  connections
    .flatMap((c) => c.brought?.last ?? [])
    .reduce<string | undefined>((a, b) => (isAfter(b, a) ? b : a), undefined);

/** By public key, when the newest message of each was made. An edit was made when its version was. */
function newestMessages({ groups }: Groups): Readonly<Record<string, string>> {
  const newest: Record<string, string> = {};
  for (const { mine, author, created, updated = created } of groups.flatMap((g) => g.messages)) {
    if (!mine && isAfter(updated, newest[author])) newest[author] = updated;
  }
  return newest;
}

/**
 * The pages to mark. Something by a connection is new when it was made after
 * the fetch before the last one that brought something from them, and that last
 * one came after what the user had seen when they opened the page. With no
 * fetch before the last, all they wrote just arrived, and nothing is marked.
 */
export function markedPages(
  { connections }: Connections,
  newest: Newest | undefined,
  groups: Groups | undefined,
  opened: ReadonlyMap<string, string>,
): ReadonlySet<Page> {
  const messages = groups && newestMessages(groups);
  const times: readonly (readonly [MarkedPage, (publicKey: string) => string | undefined])[] = [
    ...Object.entries(IN_FEED).map(
      ([page, name]) => [page as MarkedPage, (key: string) => newest?.[name][key]] as const,
    ),
    ["messages", (key) => messages?.[key]],
    // Someone who moved says so in their profile, so its time is that of the move too.
    ["connections", (key) => connections.find((c) => c.connection.publicKey === key)?.profile?.updated],
  ];
  const isNew = (page: MarkedPage, made: (publicKey: string) => string | undefined) =>
    connections.some(({ connection: { publicKey }, brought }) => {
      const at = made(publicKey);
      if (at === undefined || brought?.before === undefined) return false;
      return isAfter(at, brought.before) && isAfter(brought.last, opened.get(page));
    });
  return new Set(times.filter(([page, made]) => isNew(page, made)).map(([page]) => page));
}
