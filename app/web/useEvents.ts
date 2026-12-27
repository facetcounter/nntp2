import { useState } from "react";
import { EVENT_ANSWERS, type EventAnswer } from "../../src/events.ts";
import { isUnderTag } from "../../src/feed.ts";
import { removedNote } from "../../src/privacy.ts";
import type { EventView } from "../types.ts";
import { moveFocus } from "./focus.ts";
import { holds } from "./itemsIn.ts";
import { lastOutcome, outcomeOf } from "./lastError.ts";
import { useAnswer, useCancelEvent, useFeed, useUnanswer } from "./queries.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { useOpenItem } from "./usePage.ts";

/**
 * The events, and which of them show: those with `tag` when there is one,
 * those by the people chosen, and those that are past only when asked for.
 * One that a link or a search opened shows whatever is chosen.
 */
export function useEvents(filter: ConnectionFilter, tag: string | undefined) {
  const { data: feed, error } = useFeed();
  const [showsPast, setShowsPast] = useState(false);
  const open = useOpenItem();
  const { people } = filter;
  const events = feed?.events;
  /** Whether it is among those asked for, past or not. */
  const fits = (event: EventView) =>
    (tag === undefined || isUnderTag(event, tag)) && (people.size === 0 || people.has(event.item.author));
  const isShown = (event: EventView) =>
    (fits(event) && (showsPast || event.state !== "past")) || (open !== undefined && holds(event, open));
  return {
    /** Every event. One that does not show is hidden and not taken out, so that a reply being written to it stays. */
    events,
    isShown,
    /** Whether none shows, once there is something to know. */
    none: events !== undefined && !events.some(isShown),
    /** Whether any that was asked for is past. */
    somePast: events?.some((event) => event.state === "past" && fits(event)) ?? false,
    showsPast,
    togglePast: () => setShowsPast((now) => !now),
    error,
  };
}

/** The user's own answer to an event, if they gave one. */
export const ownAnswer = (event: EventView): EventAnswer | undefined => EVENT_ANSWERS.find((word) => event[word].mine);

/**
 * What can be done with an event: all that can be with a post, answering it,
 * and calling off your own. Answering does nothing while another change is
 * being saved: its buttons are not disabled then, and keep the focus.
 */
export function useEventActions() {
  const { actions, outcome: ofFeed, heading } = useFeedActions();
  const [said, setSaid] = useState<string>();
  const [answer, unanswer, cancel] = [useAnswer(), useUnanswer(), useCancelEvent()];
  const outcome = lastOutcome(ofFeed, outcomeOf([answer, unanswer, cancel], said));
  return {
    actions,
    /** What the last change has to say, whichever it was. */
    outcome,
    heading,
    /** Gives the answer `word`, in place of any other, or takes it back when it is the one you gave. */
    toggleAnswer: (event: EventView, word: EventAnswer) => {
      if (actions.busy) return;
      setSaid(undefined);
      const ref = event.item.key;
      if (ownAnswer(event) === word) unanswer.mutate(ref, { onSuccess: ({ sent }) => setSaid(removedNote(sent)) });
      else answer.mutate({ ref, word });
    },
    /** Calls off an event of yours. `button` asked for it and goes then, and `to` gets the focus that it had. */
    cancel: (event: EventView, button: Element | null, to: HTMLElement | null) => {
      setSaid(undefined);
      cancel.mutate(event.item.key, { onSuccess: () => moveFocus(button, to) });
    },
  };
}

export type EventActions = ReturnType<typeof useEventActions>;
