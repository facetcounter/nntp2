import type { ItemView, ThreadView } from "../types.ts";
import { sameItem } from "./itemKey.ts";

/** A thread, or an offer or an event, which has replies under it too. */
type WithReplies = Pick<ThreadView, "item" | "replies">;

/** Whether the item `ref`, in any version, is `top` or a reply under it. */
export const holds = (top: WithReplies, ref: string): boolean =>
  Array.from(itemsIn([top])).some(({ item }) => sameItem(item.key, ref));

/** Every item in the threads, the offers or the events, with the one of the feed that it is in. */
export function* itemsIn<Top extends WithReplies>(threads: readonly Top[]): Generator<{ item: ItemView; thread: Top }> {
  for (const thread of threads) {
    // Its own list of what is next, because strangers decide how many replies there are and how deep.
    const next: WithReplies[] = [thread];
    for (let t = next.pop(); t !== undefined; t = next.pop()) {
      if (t.item !== undefined) yield { item: t.item, thread };
      for (const reply of t.replies) next.push(reply);
    }
  }
}
