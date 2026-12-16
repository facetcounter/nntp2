import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { run } from "./testing.tsx";
import { useToldOnce } from "./useToldOnce.ts";

vi.mock("./api.ts");

test("it says it before the first time, runs on yes, and then never says it again", () => {
  const work = vi.fn();
  const { result } = run(() => useToldOnce("key", work));
  act(() => result.current.start());
  expect([result.current.asking, work.mock.calls.length]).toEqual([true, 0]);
  act(() => result.current.cancel());
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 0]);
  act(() => result.current.start());
  expect(result.current.asking, "a no is not kept").toBe(true);
  act(() => result.current.go());
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 1]);
  act(() => result.current.start());
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 2]);

  const other = run(() => useToldOnce("key", work)).result;
  act(() => other.current.start());
  expect([other.current.asking, work.mock.calls.length], "also after the page is opened again").toEqual([false, 3]);
});
