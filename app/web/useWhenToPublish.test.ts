import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Publishes } from "../types.ts";
import { api } from "./api.ts";
import { connections, run, serve, status, unpublished } from "./testing.tsx";
import { useWhenToPublish } from "./useWhenToPublish.ts";

vi.mock("./api.ts");

const WAITS = unpublished({ hash: "seen" });

async function start(publishes: Publishes) {
  serve({ publish: WAITS, status: status({ publishes }) });
  vi.mocked(api.refresh).mockResolvedValue(connections());
  vi.mocked(api.choosePublish).mockImplementation((choice) => {
    serve({ publish: WAITS, status: status({ publishes: choice.publish }) });
    return Promise.resolve(status({ publishes: choice.publish }));
  });
  const { result } = run(() => useWhenToPublish());
  await waitFor(() => expect(result.current).toMatchObject({ ready: true, atOnce: publishes === "at-once" }));
  return result;
}

test("at once asks with what waits, and cancel chooses nothing", async () => {
  const result = await start("on-demand");
  expect(result.current.asking).toBeUndefined();
  act(() => result.current.confirm());
  act(() => result.current.set(true));
  expect(result.current.asking).toEqual(WAITS);
  act(() => result.current.cancel());
  expect(result.current.asking).toBeUndefined();
  expect(api.choosePublish).not.toHaveBeenCalled();
});

test("yes chooses it, with what was shown", async () => {
  const result = await start("on-demand");
  act(() => result.current.set(true));
  act(() => result.current.confirm());
  expect(result.current.asking).toBeUndefined();
  await waitFor(() => expect(result.current.atOnce).toBe(true));
  expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "at-once", confirm: true, shown: "seen" });
});

test("going back asks nothing", async () => {
  const result = await start("at-once");
  act(() => result.current.set(false));
  expect(result.current.asking).toBeUndefined();
  await waitFor(() => expect(result.current.atOnce).toBe(false));
  expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "on-demand" });
});

test("a choice that is refused gives the error", async () => {
  const result = await start("on-demand");
  vi.mocked(api.choosePublish).mockRejectedValue(new Error("it changed"));
  act(() => result.current.set(true));
  act(() => result.current.confirm());
  await waitFor(() => expect(result.current.error?.message).toBe("it changed"));
  expect(result.current.atOnce).toBe(false);
});

test("is not ready while what waits is not known", async () => {
  serve();
  vi.mocked(api.publishState).mockRejectedValue(new Error("not a repository"));
  const { result } = run(() => useWhenToPublish());
  await waitFor(() => expect(api.publishState).toHaveBeenCalled());
  act(() => result.current.set(true));
  expect(result.current).toMatchObject({ ready: false, asking: undefined });
});
