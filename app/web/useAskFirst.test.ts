import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { remembered, run, serve, tick } from "./testing.tsx";
import { useAskFirst, useAsks } from "./useAskFirst.ts";

vi.mock("./api.ts");

/** Runs a hook in a page that has read what the user chose. */
async function open<Result>(useIt: () => Result) {
  serve();
  const { result } = run(useIt);
  await remembered();
  return result;
}

test("it asks every time, runs on yes, and stops asking only when it is told to", async () => {
  const work = vi.fn();
  const result = await open(() => useAskFirst("ghosts", work));
  act(() => result.current.start());
  expect([result.current.asking, work.mock.calls.length]).toEqual([true, 0]);
  act(() => result.current.cancel());
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 0]);
  act(() => result.current.start());
  expect(result.current.asking, "a no is not kept").toBe(true);
  act(() => result.current.go(false));
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 1]);
  act(() => result.current.start());
  expect([result.current.asking, work.mock.calls.length], "a yes alone is not kept").toEqual([true, 1]);
  act(() => result.current.go(true));
  await tick();
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 2]);
  act(() => result.current.start());
  expect([result.current.asking, work.mock.calls.length]).toEqual([false, 3]);

  const other = await open(() => useAskFirst("ghosts", work));
  act(() => other.current.start());
  expect([other.current.asking, work.mock.calls.length], "also after the page is opened again").toEqual([false, 4]);

  const about = await open(() => useAskFirst("acknowledging", work));
  act(() => about.current.start());
  expect(about.current.asking, "each question is stopped apart").toBe(true);
});

test("the choice can be turned back on, and every component sees it at once", async () => {
  const work = vi.fn();
  const result = await open(() => ({ asks: useAsks("ghosts"), first: useAskFirst("ghosts", work) }));
  expect(result.current.asks[0]).toBe(true);
  act(() => result.current.first.start());
  act(() => result.current.first.go(true));
  await tick();
  expect(result.current.asks[0]).toBe(false);
  act(() => result.current.asks[1](true));
  await tick();
  act(() => result.current.first.start());
  expect([result.current.first.asking, work.mock.calls.length]).toEqual([true, 1]);
});
