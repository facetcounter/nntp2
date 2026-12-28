import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Status } from "../types.ts";
import { api } from "./api.ts";
import { useStatus } from "./queries.ts";
import { BRIAN, ME, prefer, remembered, run, serve, status, tick } from "./testing.tsx";
import { useAskBeforePublishing } from "./useAskBeforePublishing.ts";
import { useKeepInStep } from "./useStored.ts";

vi.mock("./api.ts");

function useAsk() {
  useKeepInStep();
  const [ask, setAsk] = useAskBeforePublishing("public");
  // Two components use the choice: the profile page and the bar that publishes.
  const [elsewhere] = useAskBeforePublishing("public");
  const [askPrivate, setAskPrivate] = useAskBeforePublishing("private");
  return { ask, setAsk, elsewhere, askPrivate, setAskPrivate, known: useStatus().data !== undefined };
}

/** The choice, in a page opened by whoever `who` says. */
async function ask(who: Status = status()) {
  serve({ status: who });
  const { result } = run(useAsk);
  await waitFor(() => expect(result.current.known).toBe(true));
  await remembered();
  return result;
}

test("it asks until it is told not to, and then everywhere and in a page opened later", async () => {
  const first = await ask();
  expect(first.current.ask).toBe(true);
  act(() => first.current.setAsk(false));
  await tick();
  expect(first.current).toMatchObject({ ask: false, elsewhere: false });
  expect((await ask()).current.ask).toBe(false);

  act(() => first.current.setAsk(true));
  await tick();
  expect(first.current).toMatchObject({ ask: true, elsewhere: true });
  expect((await ask()).current.ask).toBe(true);
});

test("the choice is for one identity on one branch", async () => {
  const trial = await ask(status({ branch: "try-1" }));
  act(() => trial.current.setAsk(false));
  await tick();
  expect((await ask(status({ branch: "try-1" }))).current.ask).toBe(false);
  expect((await ask(status())).current.ask, "the default branch").toBe(true);
  expect((await ask(status({ branch: "try-2" }))).current.ask, "another branch").toBe(true);
  expect((await ask(status({ branch: "try-1", publicKey: BRIAN }))).current.ask, "another identity").toBe(true);
});

test("a choice made in another window shows here once the user comes back", async () => {
  const here = await ask();
  act(() => here.current.setAsk(false));
  await tick();
  // Another window turns the question on again.
  prefer(`publish-without-asking ${ME} `, null);
  act(() => void window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(here.current.ask).toBe(true));
});

test("the two questions are apart", async () => {
  prefer(`publish-without-asking ${ME} `, "yes");
  const both = await ask();
  expect(both.current).toMatchObject({ ask: false, askPrivate: true });
  act(() => both.current.setAskPrivate(false));
  await tick();
  act(() => both.current.setAsk(true));
  await tick();
  expect(both.current).toMatchObject({ ask: true, askPrivate: false });
});

test("an old answer in the browser turns no question off, once the memory has preferences or when it cannot be used", async () => {
  const mine = `publish-without-asking ${ME} `;
  const brians = `publish-without-asking ${BRIAN} `;
  const old = () => [mine, brians].forEach((key) => localStorage.setItem(key, "yes"));
  old();
  prefer("look", "dark");
  expect((await ask()).current.ask).toBe(true);
  expect(Object.keys(localStorage).sort(), "only that of another identity stays").toEqual(["look", brians]);

  old();
  serve({ memory: { memory: {}, problem: "Your private memory cannot be used" } });
  const { result } = run(useAsk);
  await waitFor(() => expect(result.current.known).toBe(true));
  await remembered();
  await tick();
  expect(result.current.ask, "with a memory that cannot be used").toBe(true);
  // While another choice is being saved, too.
  vi.mocked(api.setMemory).mockReturnValue(new Promise(() => undefined));
  act(() => result.current.setAskPrivate(false));
  await tick();
  expect(result.current).toMatchObject({ ask: true, askPrivate: false });
});
