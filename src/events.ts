/**
 * Events: what makes a post an event, its state and the order. See "Events"
 * in docs/format.md. The writer and the reader share it, so that nothing is
 * signed that a reader would show as a post. No Node code.
 */

import type { AnswerWord } from "./answer.ts";
import { titleLength } from "./offers.ts";

/** The `feed` of an event. */
export const EVENTS_FEED = "events";

/** The words that an event is answered with, in the order they are shown. See "Answers" in docs/format.md. */
export const EVENT_ANSWERS = ["yes", "maybe", "no"] as const satisfies readonly AnswerWord[];

export type EventAnswer = (typeof EVENT_ANSWERS)[number];

/** `word` as one of the three, or undefined for any other. */
export const eventAnswer = (word: string): EventAnswer | undefined => EVENT_ANSWERS.find((known) => known === word);

/** The most characters the title of an event may have, in our tool. */
export const MAX_EVENT_TITLE = 100;

/** How an event stands. See "Events" in the README. */
export type EventState = "coming" | "cancelled" | "past";

/** The parts of an item that decide whether it is an event. */
interface Candidate {
  readonly type: string;
  readonly feed?: string | undefined;
  readonly when?: string | undefined;
  readonly title?: string | undefined;
  readonly refs: readonly unknown[];
  /** Set on a private item. */
  readonly to?: readonly string[] | undefined;
}

/**
 * Whether an item is an event of its own, for a reader with a list of events.
 * One that is not is an ordinary post or reply, and never invalid. An event
 * with a `ref`, which is a date of an offer, is a reply until there are dates.
 */
export function isEvent(item: Candidate): boolean {
  if (item.feed !== EVENTS_FEED || item.when === undefined) return false;
  if (item.type.split(";")[0]!.trim().toLowerCase() !== "text/markdown") return false;
  return item.title !== undefined && item.title.trim() !== "" && item.refs.length === 0 && item.to === undefined;
}

/** Whether `ends` is a later moment than `when`. An event with any other `ends` has none. */
export const isLater = (ends: string, when: string): boolean => Date.parse(ends) > Date.parse(when);

/** The parts of an event that its state comes from. */
interface Timed {
  readonly when: string;
  readonly ends?: string | undefined;
  readonly cancelled?: boolean | undefined;
}

/**
 * The state of an event, from its latest version and `clock`, in milliseconds
 * as `Date.now` gives them. It is past once its end, or its start when it has
 * no end, is before the clock, whether it was cancelled or not.
 */
export function eventState({ when, ends, cancelled }: Timed, clock: number): EventState {
  if (Date.parse(ends ?? when) < clock) return "past";
  return cancelled === true ? "cancelled" : "coming";
}

/** As much of an event as its place in the list needs. */
interface Placed {
  readonly id: string;
  readonly when: string;
  /** When its first version was made. */
  readonly created: string;
  readonly state: EventState;
}

/**
 * Orders events: those to come first, the soonest first, and then those that
 * are past, the latest first. Two at one time go by when they were made, and
 * then by id, so that every reader has the same order.
 */
export function inOrder(a: Placed, b: Placed): number {
  if ((a.state === "past") !== (b.state === "past")) return a.state === "past" ? 1 : -1;
  const soonest = Date.parse(a.when) - Date.parse(b.when);
  if (soonest !== 0) return a.state === "past" ? -soonest : soonest;
  return Date.parse(a.created) - Date.parse(b.created) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Why `title` cannot be the title of an event in our tool, or `undefined` when it can. */
export function eventTitleProblem(title: string): string | undefined {
  if (title.trim() === "") return "an event needs a title";
  if (titleLength(title.trim()) > MAX_EVENT_TITLE)
    return `the title of an event has at most ${MAX_EVENT_TITLE} characters`;
  return undefined;
}

/**
 * Throws unless an item with `feed: events` keeps the rules for writers, and
 * unless only such an item has the headers of an event. An item with another
 * `feed`, or none, and none of those headers passes. That each time is one is
 * for the caller to check.
 */
export function checkEvent(
  item: Candidate & {
    readonly thread?: unknown;
    readonly ends?: string | undefined;
    readonly cancelled?: boolean | undefined;
  },
): void {
  if (item.feed !== EVENTS_FEED) {
    if (item.when !== undefined || item.ends !== undefined || item.cancelled !== undefined) {
      throw new Error("only an event has a start, an end or a cancellation");
    }
    return;
  }
  if (item.to !== undefined) throw new Error("an event is never private");
  if (item.when === undefined) throw new Error("an event needs a start");
  if (item.ends !== undefined && !isLater(item.ends, item.when)) throw new Error("an event ends after it starts");
  if (item.title === undefined || item.title.trim() === "") throw new Error("an event needs a title");
  if (item.refs.length > 0 || item.thread !== undefined) throw new Error("an event answers nothing");
  // Only `yes` is written: an event with no such header is not cancelled.
  if (item.cancelled === false) throw new Error("an event that is not cancelled says nothing about it");
}
