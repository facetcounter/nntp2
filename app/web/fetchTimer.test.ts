import { expect, test } from "vitest";
import { fetchDue, hasPassed, inWords, isIdle, LONG, minutesOf, SHORT, TICK } from "./fetchTimer.ts";

const MINUTE = 60_000;
/** A clock with 1 and 10 minutes, at `now` minutes, with the last activity and the last fetch in minutes too. */
const due = (now: number, active: number, fetched: number | undefined) =>
  fetchDue({ now: now * MINUTE, active: active * MINUTE, fetched: fetched && fetched * MINUTE, short: 1, long: 10 });

test("while the user is active, a fetch is due each short interval after the last one", () => {
  expect(due(100.5, 100, 100)).toBe(false);
  expect(due(101, 100, 100)).toBe(true);
});

test("doing nothing for less than the long interval still fetches on the short one", () => {
  expect(due(109, 100, 108)).toBe(true);
  expect(due(109.5, 100, 109)).toBe(false);
});

test("once the long interval has passed with no activity, it fetches on the long one", () => {
  expect(due(111, 100, 110)).toBe(false);
  expect(due(119.5, 100, 110)).toBe(false);
  expect(due(120, 100, 110)).toBe(true);
});

test("activity after that makes a fetch due at once when the short interval has passed", () => {
  expect(due(115, 100, 110)).toBe(false);
  expect(due(115, 115, 110)).toBe(true);
  expect(due(110.5, 110.5, 110)).toBe(false);
});

test("a fetch is due when nothing was fetched yet", () => {
  expect(due(100, 100, undefined)).toBe(true);
});

test("a fetch is due when the clock was set back since the last one", () => {
  expect(due(40, 40, 100)).toBe(true);
});

test("a tick that comes a moment early still counts, and one that is a tick early does not", () => {
  expect(hasPassed(1, 0, MINUTE - 5)).toBe(true);
  expect(hasPassed(1, 0, MINUTE - TICK)).toBe(false);
  expect(hasPassed(1, undefined, 0)).toBe(true);
});

test("idle is the long interval with no activity", () => {
  expect(isIdle({ now: 10 * MINUTE - 1, active: 0, long: 10 })).toBe(false);
  expect(isIdle({ now: 10 * MINUTE, active: 0, long: 10 })).toBe(true);
});

test("what is kept is one of the choices, or the first of them", () => {
  expect(minutesOf(SHORT, null)).toBe(1);
  expect(minutesOf(SHORT, "5")).toBe(5);
  expect(minutesOf(SHORT, "3")).toBe(1);
  expect(minutesOf(LONG, "60")).toBe(60);
  expect(minutesOf(LONG, "soon")).toBe(10);
});

test("every long choice is longer than every short one", () => {
  expect(Math.min(...LONG)).toBeGreaterThan(Math.max(...SHORT));
});

test("a length of time in words", () => {
  expect([1, 5, 60].map(inWords)).toEqual(["1 minute", "5 minutes", "1 hour"]);
});
