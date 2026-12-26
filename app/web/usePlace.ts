import { useState } from "react";
import type { Feed, GroupView } from "../types.ts";
import { sameItem } from "./itemKey.ts";
import { itemsIn } from "./itemsIn.ts";
import { useFeed, useGroups } from "./queries.ts";
import { type Page, useOpenGroup, useOpenItem, usePage } from "./usePage.ts";

/** Which page shows, and which group on the page of messages. */
export interface Place {
  readonly page: Page;
  readonly group?: string | undefined;
}

/** Where an item lives: among the votes, the posts, the photos, the offers, the events or the messages of a group. */
function placeOf(ref: string, feed: Feed | undefined, groups: readonly GroupView[]): Place | undefined {
  for (const { item, thread } of itemsIn(feed?.threads ?? [])) {
    if (sameItem(item.key, ref)) return { page: thread.motion === undefined ? "feed" : "votes" };
  }
  if (feed?.photos.some(({ item }) => sameItem(item.key, ref))) return { page: "photos" };
  // Also a reply under an offer, and an offer that has ended.
  for (const { item } of itemsIn(feed?.offers ?? [])) if (sameItem(item.key, ref)) return { page: "offers" };
  // The same for an event, and for one that is past.
  for (const { item } of itemsIn(feed?.events ?? [])) if (sameItem(item.key, ref)) return { page: "events" };
  const group = groups.find((g) => g.messages.some((m) => sameItem(m.key, ref)));
  return group && { page: "messages", group: group.id };
}

/**
 * The page that shows: the one in the address, or, when that names an item, the
 * one that has the item. It stays "item" when nothing here has it. `ready` is
 * whether the user is set up, before which nothing is read.
 */
export function usePlace(ready: boolean): Place {
  const page = usePage();
  const group = useOpenGroup();
  const ref = useOpenItem();
  const asked = ready && ref !== undefined;
  const { data: feed } = useFeed(asked);
  const { data: messages } = useGroups(asked);
  const found = asked ? placeOf(ref, feed, messages?.groups ?? []) : undefined;
  const [last, setLast] = useState<{ readonly ref: string; readonly place: Place }>();
  if (found !== undefined && (last?.ref !== ref || last?.place.page !== found.page || last.place.group !== found.group))
    setLast({ ref: ref!, place: found });
  if (ref === undefined) return { page, group };
  // One that is removed while it is open leaves the page where it was, which says what became of it.
  return found ?? (last?.ref === ref ? last.place : { page });
}
