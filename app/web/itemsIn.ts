import type { ItemView, ThreadView } from "../types.ts";

/** Every item in the threads, with the thread of the feed that it is in. */
export function* itemsIn(threads: readonly ThreadView[]): Generator<{ item: ItemView; thread: ThreadView }> {
  for (const thread of threads) {
    // Its own list of what is next, because strangers decide how many replies there are and how deep.
    const next = [thread];
    for (let t = next.pop(); t !== undefined; t = next.pop()) {
      if (t.item !== undefined) yield { item: t.item, thread };
      for (const reply of t.replies) next.push(reply);
    }
  }
}
