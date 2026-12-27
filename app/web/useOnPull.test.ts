import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { run } from "./testing.tsx";
import { useOnPull } from "./useOnPull.ts";

vi.mock("./api.ts");

test("a pull asks until the user chooses, and the choice is kept", () => {
  localStorage.clear();
  const { result } = run(useOnPull);
  expect(result.current[0]).toBe("ask");
  for (const choice of ["fetch", "nothing", "ask"] as const) {
    act(() => result.current[1](choice));
    expect(result.current[0]).toBe(choice);
    expect(run(useOnPull).result.current[0], "also after the page is opened again").toBe(choice);
  }
  expect(localStorage.length, "asking is what happens with nothing kept").toBe(0);
});

test("something else that is kept there asks", () => {
  localStorage.setItem("on-pull", "told");
  expect(run(useOnPull).result.current[0]).toBe("ask");
});
