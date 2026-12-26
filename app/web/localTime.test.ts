import { expect, test } from "vitest";
import { during } from "./common.tsx";
import { localOf, unreadable, utcOf, zoneNote } from "./localTime.ts";

test("utcOf gives the time in a box in UTC to the second, and nothing for an empty box", () => {
  expect(utcOf("")).toBeUndefined();
  expect(utcOf("nonsense")).toBeUndefined();
  expect(utcOf("2099-01-02T03:04")).toBe(new Date("2099-01-02T03:04").toISOString().replace(".000Z", "Z"));
});

test("a time with a year of five digits is said to be wrong, and an empty box is not", () => {
  for (const far of ["12999-01-09T12:00", "120270-01-09T12:00"]) {
    expect(utcOf(far), far).toBeUndefined();
    expect(unreadable(far), far).toMatch(/four digits/);
  }
  expect([unreadable(""), unreadable("2999-01-09T12:00")]).toEqual([undefined, undefined]);
});

test("localOf gives a moment as the box takes it, and utcOf leads back", () => {
  for (const local of ["2099-01-02T03:04", "2099-07-12T13:00"]) expect(localOf(utcOf(local)!)).toBe(local);
});

test("the note under a box names the zone of the browser", () => {
  expect(zoneNote()).toContain(new Intl.DateTimeFormat().resolvedOptions().timeZone);
});

test("a time with an end says the day once, or twice when it ends on another", () => {
  const now = new Date("2027-01-01T12:00:00");
  const count = (text: string, word: string) => text.split(word).length - 1;
  const [starts, ends, next] = ["2027-01-09T10:00", "2027-01-09T12:00", "2027-01-10T09:00"].map((t) => utcOf(t)!);
  const weekday = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long" });
  const [saturday, sunday] = [weekday(starts!), weekday(next!)];
  const same = during(starts!, ends, now);
  expect([count(same, saturday), count(same, "2027")]).toEqual([1, 0]);
  expect(same).toContain("10:00");
  expect(same).toContain("12:00");
  const over = during(starts!, next, now);
  expect([count(over, saturday), count(over, sunday)]).toEqual([1, 1]);
  expect(during(starts!, undefined, new Date("2026-12-25T12:00:00")), "another year").toContain("2027");
  expect(during(starts!, undefined, now)).not.toContain("12:00");
});
