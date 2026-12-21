import { expect, test } from "vitest";
import { when } from "./common.tsx";

test("a time is shown in the reader's own time zone, whichever it was written in", () => {
  expect(when("2026-12-07T10:00:00Z")).toBe(when("2026-12-07T12:00:00+02:00"));
  expect(when("2026-12-07T10:00:00Z")).not.toBe(when("2026-12-07T11:00:00Z"));
  expect(when("2026-06-15T12:00:00Z")).toContain("2026");
});
