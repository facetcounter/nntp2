import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { remembered, run, saved, serve, setSystem, tick } from "./testing.tsx";
import { chooseTheme, useTheme } from "./useTheme.ts";

vi.mock("./api.ts");

const nothing = { look: null, light: null, dark: null };
test.each([
  ["nothing kept, on a light system", nothing, false, "github-light-default"],
  ["nothing kept, on a dark system", nothing, true, "catppuccin-mocha"],
  ["a look wins over the system", { ...nothing, look: "light" }, true, "github-light-default"],
  ["a look that is neither follows the system", { ...nothing, look: "sepia" }, true, "catppuccin-mocha"],
  ["each scheme has its own theme", { look: null, light: "zenbones", dark: "vesper" }, true, "vesper"],
  ["and the other", { look: null, light: "zenbones", dark: "vesper" }, false, "zenbones"],
  ["an id that is gone", { ...nothing, dark: "dracula" }, true, "catppuccin-mocha"],
  ["a dark theme for the light look", { ...nothing, light: "vesper" }, false, "github-light-default"],
])("%s", (_, kept, systemIsDark, id) => {
  expect(chooseTheme(kept, systemIsDark).id).toBe(id);
});

const on = () => document.documentElement.dataset["theme"];

test("the page follows the system, and follows it again when it changes", () => {
  setSystem("light");
  const { result } = run(useTheme);
  expect(on()).toBe("github-light-default");
  act(() => setSystem("dark"));
  expect(on()).toBe("catppuccin-mocha");
  act(() => result.current.setLook("light"));
  expect(on()).toBe("github-light-default");
  act(() => setSystem("light"));
  act(() => result.current.setLook("dark"));
  expect(on()).toBe("catppuccin-mocha");
});

test("a choice is kept for a page opened later, and a default is not kept", async () => {
  serve();
  const first = run(useTheme).result;
  await remembered();
  act(() => first.current.setLook("dark"));
  act(() => first.current.setTheme("dark", "aura"));
  await tick();
  expect(saved()).toEqual({ look: "dark", "dark-theme": "aura" });
  const later = run(useTheme).result;
  await waitFor(() => expect(later.current.showing.name).toBe("Aura"));
  act(() => first.current.setTheme("dark", "catppuccin-mocha"));
  act(() => first.current.setLook("system"));
  await waitFor(() => expect(saved()).toEqual({}));
});

test("the page starts with the theme that the browser has a copy of", () => {
  localStorage.setItem("dark-theme", "vesper");
  serve();
  run(useTheme);
  expect(on(), "before the server has answered").toBe("vesper");
});
