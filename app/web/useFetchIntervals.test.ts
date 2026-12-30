import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { prefer, remembered, run, saved, serve, tick } from "./testing.tsx";
import { useFetchIntervals } from "./useFetchIntervals.ts";

vi.mock("./api.ts");

/** The two lengths of time, in a page that is opened now. */
async function open() {
  serve();
  const { result } = run(useFetchIntervals);
  await remembered();
  return result;
}

test("they start at 1 and 10 minutes, and a choice is kept", async () => {
  const result = await open();
  expect(result.current).toMatchObject({ short: 1, long: 10 });
  act(() => result.current.setShort(2));
  act(() => result.current.setLong(30));
  await tick();
  expect(saved()).toEqual({ "fetch-short": "2", "fetch-long": "30" });
  expect((await open()).current, "also after the page is opened again").toMatchObject({ short: 2, long: 30 });
});

test("going back to what they start at keeps nothing", async () => {
  prefer("fetch-short", "5");
  prefer("fetch-long", "60");
  const result = await open();
  expect(result.current).toMatchObject({ short: 5, long: 60 });
  act(() => result.current.setShort(1));
  act(() => result.current.setLong(10));
  await tick();
  expect(result.current).toMatchObject({ short: 1, long: 10 });
  expect(saved()).toEqual({});
});

test("fetching never is kept, and only a yes counts", async () => {
  const result = await open();
  expect(result.current.never).toBe(false);
  act(() => result.current.setNever(true));
  await tick();
  expect(saved()).toEqual({ "fetch-never": "yes" });
  expect((await open()).current.never).toBe(true);
  prefer("fetch-never", "maybe");
  expect((await open()).current.never).toBe(false);
});

test("something else that is kept there counts as what they start at", async () => {
  prefer("fetch-short", "0");
  prefer("fetch-long", "soon");
  expect((await open()).current).toMatchObject({ short: 1, long: 10 });
});
