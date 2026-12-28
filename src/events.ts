/**
 * Events: what makes a post an event, its state and the order. See "Events"
 * in docs/format.md. The writer and the reader share it, so that nothing is
 * signed that a reader would show as a post. No Node code.
 */

import type { AnswerWord } from "./answer.ts";
import { isOffer, titleLength } from "./offers.ts";
import type { Ref } from "./ref.ts";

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
  /** Set on a private item whose `member` lines are right: see `checkMembers` in `src/message.ts`. */
  readonly members?: readonly unknown[] | undefined;
}

/** Whether an item has what every event has, whatever it answers. */
function isTitledTime(item: Candidate): boolean {
  if (item.feed !== EVENTS_FEED || item.when === undefined) return false;
  if (item.type.split(";")[0]!.trim().toLowerCase() !== "text/markdown") return false;
  if (item.title === undefined || item.title.trim() === "") return false;
  // A private one is for a list of people, answers nothing, and says where each of them publishes.
  return item.to === undefined || (item.to.length > 0 && item.members !== undefined && item.refs.length === 0);
}

/** An event that is a private item. Its people are its author and everyone in its `to`. */
interface PrivateEvent {
  readonly key: { readonly author: string };
  readonly to: readonly string[];
}

/** The public key of each of the people of a private event. */
export const peopleOfEvent = ({ key, to }: PrivateEvent): string[] => [key.author, ...to];

/**
 * Whether an item is an event on its own, which answers nothing. One that is
 * neither this nor an event of an offer is an ordinary post or reply, and never
 * invalid. Use `isAnyEvent` for whether an item is an event at all.
 */
export const isEvent = (item: Candidate): boolean => isTitledTime(item) && item.refs.length === 0;

/** The parts of an item that decide whether it is an event of an offer. */
interface EventCandidate extends Candidate {
  readonly key: { readonly author: string };
  readonly refs: readonly Ref[];
  readonly thread?: Ref | undefined;
}

/** Whether `refs` and `thread` are those of an event of an offer by `author`: one offer of their own, named by both with no version. */
function namesOwnOffer(author: string, refs: readonly Ref[], thread: Ref | undefined): boolean {
  const [ref, ...more] = refs;
  if (ref === undefined || more.length > 0 || thread === undefined) return false;
  if (ref.version !== undefined || thread.version !== undefined || ref.author !== author) return false;
  return thread.author === ref.author && thread.id === ref.id;
}

/**
 * The offer that an item is an event of, if what it names is an offer to teach.
 * Undefined for an item that is no such event, whatever it names, and for a
 * private item: an event of an offer is public.
 */
export const offerOfEvent = (item: EventCandidate): Ref | undefined =>
  isTitledTime(item) && namesOwnOffer(item.key.author, item.refs, item.thread) ? item.refs[0] : undefined;

/** What becomes of the events to come of an offer that is removed. `coming` is how many there are, at least one. */
export const eventsStay = (coming: number): string =>
  coming === 1
    ? "This offer has an event to come. The event stays, on its own, until you cancel or remove it."
    : `This offer has ${coming} events to come. They stay, each on its own, until you cancel or remove them.`;

/** How many of the events of an offer are to come. One that is cancelled is not. */
export const comingEvents = (events: readonly { readonly state: EventState }[] = []): number =>
  events.filter(({ state }) => state === "coming").length;

/** Whether an offer of this kind can have events: only teaching, where each is a real chance to learn it. */
export const takesEvents = (kind: string): boolean => kind === "teach";

/**
 * Whether an item is an event, on its own or as one of an offer. `latestOf`
 * gives the latest version of what the item names. When that is not here, the
 * item is an event all the same: nothing says that it is anything else.
 */
export function isAnyEvent(
  item: EventCandidate,
  latestOf: (ref: Ref) => (Candidate & { readonly offer?: string | undefined }) | undefined,
): boolean {
  const ref = offerOfEvent(item);
  if (ref === undefined) return isEvent(item);
  const named = latestOf(ref);
  return named === undefined || (isOffer(named) && takesEvents(named.offer!));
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
 * `feed`, or none, and none of those headers passes. That each time is one,
 * and that what an event names is an offer to teach, is for the caller to check.
 */
export function checkEvent(
  item: EventCandidate & {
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
  if (item.when === undefined) throw new Error("an event needs a start");
  if (item.ends !== undefined && !isLater(item.ends, item.when)) throw new Error("an event ends after it starts");
  if (item.title === undefined || item.title.trim() === "") throw new Error("an event needs a title");
  const isAlone = item.refs.length === 0 && item.thread === undefined;
  if (item.to !== undefined) {
    if (!isAlone) throw new Error("a private event answers nothing: an event of an offer is public");
    if (item.to.length === 0) throw new Error("a private event is for at least one other person");
    if (item.members === undefined) throw new Error("a private event says where each of its people publishes");
  }
  if (!isAlone && !namesOwnOffer(item.key.author, item.refs, item.thread)) {
    throw new Error("an event answers nothing, but for an event of an offer of the same author, which names it twice");
  }
  // Only `yes` is written: an event with no such header is not cancelled.
  if (item.cancelled === false) throw new Error("an event that is not cancelled says nothing about it");
}
