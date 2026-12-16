import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Troubleshooting } from "../types.ts";
import { api } from "./api.ts";
import { useConnections, useDisconnect } from "./queries.ts";
import { BRIAN, connection, connections, ME, PHIL, run, serve } from "./testing.tsx";
import { useTests } from "./useTests.ts";

vi.mock("./api.ts");

const brian = connection(BRIAN, "brian");
const phil = connection(PHIL, "phil");
const facet = connection(ME, "facet");
const sound = ({ connection: { location } }: typeof brian): Troubleshooting => ({ location, checks: [] });

function useIt() {
  const list = useConnections().data?.connections ?? [];
  return { list, tests: useTests(list), remove: useDisconnect().mutate };
}
async function start() {
  serve({ connections: connections([brian, phil, facet]) });
  const { result } = run(useIt);
  await waitFor(() => expect(result.current.list).toHaveLength(3));
  return result;
}

test("one that fails does not stop the rest, and one that is removed meanwhile is left out", async () => {
  const result = await start();
  const first = Promise.withResolvers<Troubleshooting>();
  vi.mocked(api.troubleshoot).mockReturnValueOnce(first.promise).mockResolvedValue(sound(facet));
  act(() => void result.current.tests.testAll());
  await waitFor(() => expect(result.current.tests.of(brian).running).toBe(true));
  expect(result.current.tests.busy).toBe(true);

  vi.mocked(api.disconnect).mockResolvedValue(connections([brian, facet]));
  serve({ connections: connections([brian, facet]) });
  act(() => result.current.remove(PHIL));
  await waitFor(() => expect(result.current.list).toHaveLength(2));
  first.reject(new Error("no answer"));
  await waitFor(() => expect(result.current.tests.busy).toBe(false));
  expect(vi.mocked(api.troubleshoot).mock.calls).toEqual([[BRIAN], [ME]]);
  expect(result.current.tests.of(brian)).toMatchObject({ running: false, error: new Error("no answer"), open: false });
  expect(result.current.tests.of(facet)).toMatchObject({ result: sound(facet), error: null });
});

test("a result of an address that the connection no longer has does not show", async () => {
  const result = await start();
  vi.mocked(api.troubleshoot).mockResolvedValue(sound(brian));
  await act(() => result.current.tests.test(BRIAN));
  await waitFor(() => expect(result.current.tests.of(brian)).toMatchObject({ result: sound(brian), open: true }));
  act(() => result.current.tests.show(BRIAN, false));
  expect(result.current.tests.of(brian).open).toBe(false);
  const moved = { ...brian, connection: { ...brian.connection, location: "https://codeberg.org/brian/nntp2.git" } };
  expect(result.current.tests.of(moved).result).toBeUndefined();
});
