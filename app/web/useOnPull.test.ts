import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { prefer, remembered, run, saved, serve, tick } from "./testing.tsx";
import { useOnPull } from "./useOnPull.ts";

vi.mock("./api.ts");

/** What a pull does, in a page that is opened now. */
async function open() {
  serve();
  const { result } = run(useOnPull);
  await remembered();
  return result;
}

test("a pull asks until the user chooses, and the choice is kept", async () => {
  const result = await open();
  expect(result.current[0]).toBe("ask");
  for (const choice of ["fetch", "nothing", "ask"] as const) {
    act(() => result.current[1](choice));
    await tick();
    expect(result.current[0]).toBe(choice);
    expect((await open()).current[0], "also after the page is opened again").toBe(choice);
  }
  expect(saved(), "asking is what happens with nothing kept").toEqual({});
});

test("something else that is kept there asks", async () => {
  prefer("on-pull", "told");
  expect((await open()).current[0]).toBe("ask");
});
