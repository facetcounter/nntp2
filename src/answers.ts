/**
 * How often one person answered another: plain counts, worked out from the
 * items on disk, and never written or published. Runs in a browser.
 */
import { contentKey } from "./feed.ts";
import type { Item } from "./item.ts";
import { isMessage } from "./message.ts";
import { isSealed } from "./private.ts";
import { isTrustmark } from "./trustmark.ts";
import type { Answers } from "./views.ts";

/** The newest version of each piece of content. */
export function latestOf(items: readonly Item[]): Item[] {
  const latest = new Map<string, Item>();
  for (const item of items) {
    const id = contentKey(item.key);
    if (item.key.version > (latest.get(id)?.key.version ?? 0)) latest.set(id, item);
  }
  return [...latest.values()];
}

/** How many items there are, with the first and the latest time that one was made. */
export function tally(items: readonly Item[]): Answers {
  const times = items.map((item) => item.created).sort((a, b) => Date.parse(a) - Date.parse(b));
  const [first, latest] = [times[0], times.at(-1)];
  return first === undefined || latest === undefined ? { count: 0 } : { count: times.length, first, latest };
}

/**
 * The replies and reactions by `from` whose first `ref` is an item by `to`,
 * each piece of content once, by its latest version. A private one counts when
 * it opened. A group message and a trust mark do not count, and nor
 * does what was removed, which is not on disk.
 */
export function answersBetween(items: readonly Item[], from: string, to: string): Answers {
  return tally(
    latestOf(items.filter((item) => item.key.author === from)).filter(
      (item) => item.refs[0]?.author === to && !isSealed(item) && !isMessage(item) && !isTrustmark(item),
    ),
  );
}
