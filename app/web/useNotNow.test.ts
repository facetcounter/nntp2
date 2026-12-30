import { act } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { run } from "./testing.tsx";
import { DAY, useNotNow } from "./useNotNow.ts";

vi.mock("./api.ts");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const open = (...things: string[]) => run(() => useNotNow("a-line", things)).result;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

test("hides for a day, also after a reload, and then the line comes back by itself", async () => {
  const line = open("one", "two");
  expect(line.current.hidden).toBe(false);
  act(() => line.current.notNow());
  expect(line.current.hidden).toBe(true);
  expect(open("one", "two").current.hidden).toBe(true);
  await pass(DAY - 60_000);
  expect(line.current.hidden).toBe(true);
  await pass(120_000);
  expect(line.current.hidden).toBe(false);
});

test("something new brings the line back, and something that is gone does not", () => {
  const line = open("one", "two");
  act(() => line.current.notNow());
  expect(open("two").current.hidden).toBe(true);
  expect(open("one", "two", "three").current.hidden).toBe(false);
});

test("lasts no longer after the clock was set back, and nothing else that is kept there counts", async () => {
  const line = open("one");
  act(() => line.current.notNow());
  vi.setSystemTime(Date.now() - 2 * DAY);
  await pass(60_000);
  expect(line.current.hidden).toBe(false);
  localStorage.setItem("a-line", "one 2026-12-07T10:00:00.000Z\none");
  expect(open("one").current.hidden).toBe(false);
});
