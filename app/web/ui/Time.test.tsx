import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { when } from "../common.tsx";
import { MONDAY, show } from "../testing.tsx";
import { shortTime, Time } from "./Time.tsx";

vi.mock("../api.ts");

/** Written with no zone, so that the day is the same wherever the tests run. */
const at = (local: string) => new Date(local).toISOString();
const now = new Date("2026-12-07T18:00:00");

test("today shows the time alone, with no seconds", () => {
  const text = shortTime(at("2026-12-07T10:05:33"), now);
  expect(text).toContain("05");
  expect(text).not.toContain("33");
  expect(text).not.toContain("7");
});

test("less than a day ago shows the time alone, also when that was yesterday", () => {
  const text = shortTime(at("2026-12-06T18:05:33"), now);
  expect(text).toContain("05");
  expect(text).not.toContain("6,");
  expect(text).not.toContain("Dec");
  expect(shortTime(at("2026-12-08T10:05:33"), now), "tomorrow is not less than a day ago").toContain("8");
});

test("another day shows the day, and another year the year", () => {
  const yesterday = shortTime(at("2026-12-06T10:05:33"), now);
  expect(yesterday).toContain("6");
  expect(yesterday).toContain("05");
  expect(yesterday).not.toContain("33");
  expect(yesterday).not.toContain("2026");
  expect(shortTime(at("2025-12-07T10:05:33"), now), "the same day a year ago").toContain("2025");
});

test("the whole moment is on hover, and in the element for a script", () => {
  show(<Time at={MONDAY} />);
  const time = screen.getByTitle<HTMLTimeElement>(when(MONDAY));
  expect(time.dateTime).toBe(MONDAY);
  expect(time.textContent).toBe(shortTime(MONDAY));
});
