import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { useConnections, useDisconnect } from "./queries.ts";
import { BRIAN, connection, connections, PHIL, run, serve } from "./testing.tsx";
import { useConnectionFilter } from "./useConnectionFilter.ts";

vi.mock("./api.ts");

const brian = connection(BRIAN, "brian");
const phil = connection(PHIL, "phil");

function useFilter() {
  return { ...useConnectionFilter(), all: useConnections().data, disconnect: useDisconnect().mutate };
}

/** The filter, once the connections are read. */
async function filter() {
  serve({ connections: connections([brian, phil]) });
  const { result } = run(useFilter);
  await waitFor(() => expect(result.current.all).toBeDefined());
  return result;
}

test("nobody is chosen at first, and each is added, taken out, and cleared", async () => {
  const result = await filter();
  expect(result.current.chosen).toEqual([]);
  act(() => result.current.toggle(PHIL));
  expect(result.current.chosen).toEqual([phil]);
  act(() => result.current.toggle(BRIAN));
  expect(result.current.chosen).toEqual([brian, phil]);
  act(() => result.current.toggle(PHIL));
  expect(result.current.chosen).toEqual([brian]);
  act(() => result.current.clear());
  expect(result.current.chosen).toEqual([]);
});

test("a connection that is removed is no longer chosen", async () => {
  const result = await filter();
  act(() => result.current.toggle(BRIAN));
  act(() => result.current.toggle(PHIL));
  vi.mocked(api.disconnect).mockResolvedValue(connections([phil]));
  vi.mocked(api.connections).mockResolvedValue(connections([phil]));
  act(() => result.current.disconnect(BRIAN));
  await waitFor(() => expect(result.current.chosen).toEqual([phil]));
});
