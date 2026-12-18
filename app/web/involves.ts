import type { ThreadView } from "../types.ts";

/**
 * Whether any of `people` wrote, replied, reacted or marked something as
 * trustworthy anywhere in the thread.
 * Something of theirs that is missing counts: it is still what they wrote.
 */
export function involves(thread: ThreadView, people: ReadonlySet<string>): boolean {
  return (
    people.has(thread.item?.author ?? thread.missing!.author) ||
    thread.reactions.some((r) => r.people.some((p) => people.has(p))) ||
    (thread.trustmarks ?? []).some((m) => people.has(m.publicKey)) ||
    thread.replies.some((r) => involves(r, people))
  );
}
