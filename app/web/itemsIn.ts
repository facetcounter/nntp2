import type { ItemView, ThreadView } from "../types.ts";

/** A thread, or an offer, which has replies under it too. */
type WithReplies = Pick<ThreadView, "item" | "replies">;

/** Every item in the threads or the offers, with the one of the feed that it is in. */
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
