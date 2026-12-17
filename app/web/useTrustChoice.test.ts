import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Connections } from "../types.ts";
import { api } from "./api.ts";
import { BRIAN, connection, connections, run, serve } from "./testing.tsx";
import { useTrustChoice } from "./useTrustChoice.ts";

vi.mock("./api.ts");

const brian = connection(BRIAN, "brian");
const trusted = { ...brian, connection: { ...brian.connection, trust: "2" } };

test("it starts at what is saved, a step that means nothing is none, and saving does nothing until it differs", () => {
  serve();
  expect(run(() => useTrustChoice(trusted)).result.current.choice).toBe(2);
  const odd = { ...brian, connection: { ...brian.connection, trust: "high" } };
  const { result } = run(() => useTrustChoice(odd));
  expect([result.current.choice, result.current.changed]).toEqual([null, false]);
  act(result.current.save);
  expect(api.editConnection).not.toHaveBeenCalled();
});

test("it saves the step, or null for none, by the public key, and gives the error and whether it is saving", async () => {
  serve();
  const answer = Promise.withResolvers<Connections>();
  vi.mocked(api.editConnection).mockReturnValue(answer.promise);
  const { result } = run(() => useTrustChoice(trusted));
  act(() => result.current.choose(null));
  expect(result.current.changed).toBe(true);
  act(result.current.save);
  await waitFor(() => expect(result.current.saving).toBe(true));
  act(result.current.save);
  expect(api.editConnection).toHaveBeenCalledExactlyOnceWith({ name: BRIAN, trust: null });
  answer.reject(new Error("no"));
  await waitFor(() => expect(result.current.error?.message).toBe("no"));
  expect(result.current.saving).toBe(false);
  vi.mocked(api.editConnection).mockResolvedValue(connections([brian]));
  act(() => result.current.choose(5));
  act(result.current.save);
  await waitFor(() => expect(api.editConnection).toHaveBeenLastCalledWith({ name: BRIAN, trust: 5 }));
});
