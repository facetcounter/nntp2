import { useRef } from "react";
import type { PublishState } from "../types.ts";
import { useAtOnce, useSettledPublishState } from "./queries.ts";
import { useLatest } from "./useLatest.ts";
import type { useStartPublish } from "./useStartPublish.ts";

/** Whether the items with these keys are among what waits, and whether nothing else is. */
export function waiting(state: PublishState, keys: readonly string[]): "none" | "only" | "more" {
  const theirs = state.changes.filter((c) => keys.some((key) => c.path === `${key}.txt`)).length;
  if (theirs === 0) return "none";
  const more =
    theirs < state.changes.length || state.unpushed > 0 || state.moving?.behind === true || state.olderCopies === true;
  return more ? "more" : "only";
}

/**
 * Publishes a message that was sent with Return, once it is saved. It starts
 * as a press on "Publish" does when nothing else waits, and otherwise asks
 * every time, with all of it: the user asked for the message alone. One that
 * is sent while another is being published waits for that, and goes together with
 * any that were sent in the same way meanwhile.
 */
export function usePublishSent(start: ReturnType<typeof useStartPublish>["start"]): (key: string) => Promise<void> {
  const latest = useLatest({ start, atOnce: useAtOnce() });
  const settled = useSettledPublishState();
  const sent = useRef<readonly string[]>([]);
  return async (key) => {
    sent.current = [...sent.current, key];
    const state = await settled();
    const keys = sent.current;
    // An earlier one took this one along.
    if (keys.length === 0) return;
    sent.current = [];
    // Published at once, it is on its way already. One that something stops has no "Publish" to press either.
    if (state === undefined || latest.current.atOnce || state.problems.length > 0) return;
    const what = waiting(state, keys);
    // Not there any more: a press on "Publish" was quicker.
    if (what !== "none") latest.current.start("publish", state, what === "more");
  };
}
