/** When the app fetches by itself: the lengths of time that the user can choose, and whether a fetch is due. */

const MINUTE = 60_000;

/** The minutes between fetches while the user uses the app. The first is what it starts at. */
export const SHORT = [1, 2, 5] as const;
/** The minutes with no activity after which it slows down, and the minutes between fetches from then on. */
export const LONG = [10, 30, 60] as const;

/** How often the clock looks whether a fetch is due. A hidden tab and a sleeping computer make it later, never wrong. */
export const TICK = 15_000;

/** `kept` as one of `choices`, or the first of them for anything else. */
export const minutesOf = <Choices extends readonly number[]>(choices: Choices, kept: string | null): Choices[number] =>
  choices.find((minutes) => String(minutes) === kept) ?? choices[0]!;

/** "1 minute", "5 minutes", "1 hour". */
export function inWords(minutes: number): string {
  const [count, unit] = minutes % 60 === 0 ? [minutes / 60, "hour"] : [minutes, "minute"];
  return count.toLocaleString(undefined, { style: "unit", unit, unitDisplay: "long" });
}

/** A timer can fire a little early. Without this, a tick that is due would be missed, and the next is `TICK` later. */
const EARLY = 1_000;

/**
 * Whether `minutes` have passed at `now` since `then`. Also when `then` is
 * undefined or yet to come: after the clock was set back it says nothing.
 */
export const hasPassed = (minutes: number, then: number | undefined, now: number): boolean =>
  then === undefined || then > now || now - then >= minutes * MINUTE - EARLY;

export interface Clock {
  /** All three in milliseconds, as `Date.now` gives them. */
  readonly now: number;
  /** When the user last did anything at all in the page. */
  readonly active: number;
  /** When this page last started a fetch, or undefined when it has not yet. */
  readonly fetched: number | undefined;
  /** Both in minutes. */
  readonly short: number;
  readonly long: number;
}

/** Whether nothing was done in the page for the long interval. */
export const isIdle = ({ now, active, long }: Pick<Clock, "now" | "active" | "long">): boolean =>
  now - active >= long * MINUTE;

/**
 * Whether it is time to fetch. Until the long interval has passed with no
 * activity that is each short interval after the last fetch, and from then on
 * each long one. A clock that was set back since the last fetch says nothing
 * about how long ago that was, so one is due then too.
 */
export function fetchDue(clock: Clock): boolean {
  const { now, fetched, short, long } = clock;
  return hasPassed(isIdle(clock) ? long : short, fetched, now);
}
