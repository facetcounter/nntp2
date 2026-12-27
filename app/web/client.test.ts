import { onlineManager } from "@tanstack/react-query";
import { act, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { useConnections, useDisconnect } from "./queries.ts";
import { BRIAN, connection, connections, run, serve } from "./testing.tsx";

vi.mock("./api.ts");

afterEach(() => onlineManager.setOnline(true));

test("the server is on this computer, so a browser that is offline still reads and changes", async () => {
  onlineManager.setOnline(false);
  serve({ connections: connections([connection(BRIAN, "brian")]) });
  vi.mocked(api.disconnect).mockResolvedValue(connections());
  const { result } = run(() => ({ list: useConnections(), disconnect: useDisconnect() }));
  await waitFor(() => expect(result.current.list.data?.connections).toHaveLength(1));
  act(() => result.current.disconnect.mutate(BRIAN));
  await waitFor(() => expect(result.current.disconnect.isSuccess).toBe(true));
});
