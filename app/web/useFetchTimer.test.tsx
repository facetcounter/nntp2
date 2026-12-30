import { act } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Connections, Status } from "../types.ts";
import { api } from "./api.ts";
import { useConnect, useFetchAll, usePublish } from "./queries.ts";
import {
  appState,
  BRIAN,
  connection,
  connections,
  prefer,
  run,
  serve,
  status,
  unpublished,
  unready,
} from "./testing.tsx";
import { useFetchTimer } from "./useFetchTimer.ts";

vi.mock("./api.ts");

const SECOND = 1000;
const MINUTE = 60 * SECOND;

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.mocked(api.refresh).mockReset().mockResolvedValue(connections());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const fetches = () => vi.mocked(api.refresh).mock.calls.length;
const doing = (event: Event) =>
  act(async () => {
    document.body.dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(0);
  });
const key = () => new KeyboardEvent("keydown", { key: "a", bubbles: true });

/** A page that was just opened, with what else a test needs to start in it. */
async function open(change: Partial<Status> = { publishes: "at-once" }) {
  serve({ status: status(change) });
  const { result } = run(() => {
    useFetchTimer();
    return { fetchAll: useFetchAll(), publish: usePublish(), connect: useConnect() };
  });
  await pass(0);
  return result;
}

/** The same, after the first fetch, which the first tick makes. */
async function opened() {
  const result = await open();
  await pass(15 * SECOND);
  expect(fetches()).toBe(1);
  return result;
}

test("fetches soon after the page opens, and then each minute", async () => {
  await opened();
  await pass(45 * SECOND);
  expect(fetches()).toBe(1);
  await pass(15 * SECOND);
  expect(fetches()).toBe(2);
  await pass(MINUTE);
  expect(fetches()).toBe(3);
});

test("never fetches with at once off, or before the user is set up", async () => {
  await open({ publishes: "on-demand" });
  await pass(30 * MINUTE);
  await open({ ...unready("not-published"), publishes: "at-once" });
  await pass(30 * MINUTE);
  expect(fetches()).toBe(0);
});

test("never fetches by itself for someone who chose that, also on a touch, and does by hand", async () => {
  prefer("fetch-never", "yes");
  const result = await open();
  await pass(30 * MINUTE);
  await doing(key());
  expect(fetches()).toBe(0);
  act(() => result.current.fetchAll.mutate());
  await pass(30 * MINUTE);
  expect(fetches()).toBe(1);
});

test("waits until it is known whether they chose never", async () => {
  serve({ status: status({ publishes: "at-once" }) });
  vi.mocked(api.memory).mockReturnValue(new Promise(() => {}));
  run(useFetchTimer);
  await pass(5 * MINUTE);
  expect(fetches()).toBe(0);
});

test("goes by the two lengths of time that the user chose", async () => {
  prefer("fetch-short", "5");
  prefer("fetch-long", "30");
  await opened();
  await pass(4 * MINUTE + 45 * SECOND);
  expect(fetches()).toBe(1);
  await pass(15 * SECOND);
  expect(fetches()).toBe(2);
  // At 5 minutes each, the last before half an hour is at 25:15.
  await pass(25 * MINUTE);
  expect(fetches()).toBe(6);
  await pass(24 * MINUTE);
  expect(fetches()).toBe(6);
  await pass(MINUTE);
  expect(fetches()).toBe(7);
});

/** Leaves the page alone for the long interval, and then for `more`. The last fetch was at 9:15. */
async function away(more: number) {
  await opened();
  await pass(9 * MINUTE + 45 * SECOND);
  expect(fetches()).toBe(10);
  await pass(more);
}

test("slows down once nothing was touched for the long interval, though the cache has forgotten the fetch", async () => {
  await away(9 * MINUTE);
  expect(fetches()).toBe(10);
  await pass(15 * SECOND);
  expect(fetches()).toBe(11);
  await pass(9 * MINUTE + 45 * SECOND);
  expect(fetches()).toBe(11);
  await pass(15 * SECOND);
  expect(fetches()).toBe(12);
});

test("a touch after that fetches at once, and then each minute again", async () => {
  await away(2 * MINUTE);
  expect(fetches()).toBe(10);
  await doing(key());
  expect(fetches()).toBe(11);
  await doing(key());
  expect(fetches(), "the next touch is no return").toBe(11);
  await pass(MINUTE + 15 * SECOND);
  expect(fetches()).toBe(12);
});

/** How many fetches there were once the page had been left alone for a while. */
let before = 0;
/** Leaves the page alone until it is slow, and more than a minute after a fetch. */
async function away2() {
  await pass(12 * MINUTE);
  before = fetches();
}

test("a hidden page goes on slowly, and coming back into view counts as a touch", async () => {
  await opened();
  hidden = true;
  await away2();
  await doing(key());
  expect(fetches(), "a hidden page has no activity").toBe(before);
  await doing(new Event("visibilitychange", { bubbles: true }));
  expect(fetches(), "nor is being hidden any").toBe(before);
  await pass(10 * MINUTE);
  expect(fetches()).toBe(before + 1);
  await away2();
  hidden = false;
  await doing(new Event("visibilitychange", { bubbles: true }));
  expect(fetches()).toBe(before + 1);
});

test("looks for a new version once in each long interval, and with each fetch by the user", async () => {
  vi.mocked(api.checkApp).mockReset().mockResolvedValue(appState());
  const looks = () => vi.mocked(api.checkApp).mock.calls.length;
  const result = await opened();
  expect(looks()).toBe(1);
  await pass(5 * MINUTE);
  expect([fetches(), looks()]).toEqual([6, 1]);
  await act(async () => result.current.fetchAll.mutateAsync());
  expect(looks(), "Fetch always looks").toBe(2);
  await pass(9 * MINUTE + 45 * SECOND);
  expect(looks(), "ten minutes from the last look, whatever made it").toBe(2);
  await pass(MINUTE + 15 * SECOND);
  await away2();
  const slow = [looks(), fetches()] as const;
  await pass(30 * MINUTE);
  expect([looks() - slow[0], fetches() - slow[1]], "each slow fetch looks").toEqual([3, 3]);
});

test("a fetch by the user starts the wait again", async () => {
  const result = await opened();
  await pass(30 * SECOND);
  await act(async () => result.current.fetchAll.mutateAsync());
  expect(fetches()).toBe(2);
  await pass(45 * SECOND);
  expect(fetches()).toBe(2);
  await pass(15 * SECOND);
  expect(fetches()).toBe(3);
});

test("skips its turn while a fetch runs, and looks again at the next tick", async () => {
  let end: (list: Connections) => void = () => undefined;
  vi.mocked(api.refresh).mockImplementationOnce(() => new Promise((resolve) => (end = resolve)));
  await opened();
  await pass(3 * MINUTE);
  expect(fetches()).toBe(1);
  await act(async () => {
    end(connections());
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(fetches()).toBe(1);
  await pass(15 * SECOND);
  expect(fetches()).toBe(2);
});

test("skips its turn while something is published", async () => {
  const result = await opened();
  let end: () => void = () => undefined;
  vi.mocked(api.publish).mockImplementationOnce(() => new Promise((resolve) => (end = () => resolve(unpublished()))));
  act(() => result.current.publish.mutate("shown"));
  await pass(2 * MINUTE);
  expect(fetches()).toBe(1);
  await act(async () => {
    end();
    await vi.advanceTimersByTimeAsync(0);
  });
  await pass(15 * SECOND);
  expect(fetches()).toBe(2);
});

test("skips its turn while a connection is added", async () => {
  const result = await opened();
  let end: () => void = () => undefined;
  vi.mocked(api.connect).mockImplementationOnce(() => new Promise((resolve) => (end = () => resolve(connections()))));
  act(() => result.current.connect.mutate({ location: connection(BRIAN).connection.location }));
  await pass(2 * MINUTE);
  expect(fetches()).toBe(1);
  await act(async () => {
    end();
    await vi.advanceTimersByTimeAsync(0);
  });
  await pass(15 * SECOND);
  expect(fetches()).toBe(2);
});

test("goes on, and slows down again, after the clock is set back", async () => {
  await opened();
  vi.setSystemTime(Date.now() - 60 * MINUTE);
  await pass(15 * SECOND);
  expect(fetches()).toBe(2);
  await pass(MINUTE);
  expect(fetches()).toBe(3);
  await away2();
  await pass(5 * MINUTE);
  expect(fetches() - before, "one at most in five minutes").toBeLessThan(2);
});

test("a fetch that fails is tried again at the next turn, with no longer wait", async () => {
  vi.mocked(api.refresh).mockRejectedValue(new Error("no network"));
  await opened();
  await pass(MINUTE);
  expect(fetches()).toBe(2);
  await pass(MINUTE);
  expect(fetches()).toBe(3);
});
