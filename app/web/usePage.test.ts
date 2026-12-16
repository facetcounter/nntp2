import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BRIAN, PHIL, run } from "./testing.tsx";
import { ghostsPage, PAGES, useGhostsPage, usePage } from "./usePage.ts";

vi.mock("./api.ts");

test.each([
  ["", "feed"],
  [PAGES.feed, "feed"],
  [PAGES.profile, "profile"],
  [PAGES.preferences, "preferences"],
  [ghostsPage(PHIL), "ghosts"],
  [ghostsPage(PHIL, BRIAN), "ghosts"],
  ["#/ghosts/phil", "feed"],
  ["#/nowhere", "feed"],
])("the address %j is the page %s", (hash, page) => {
  history.replaceState(null, "", `/${hash}`);
  expect(run(usePage).result.current).toBe(page);
});

test("the page follows the address, also back", async () => {
  const { result } = run(usePage);
  act(() => {
    location.hash = PAGES.profile;
  });
  await waitFor(() => expect(result.current).toBe("profile"));
  act(() => history.back());
  await waitFor(() => expect(result.current).toBe("feed"));
});

test("the page of ghosts says whose they are, and which one the link was to", () => {
  history.replaceState(null, "", `/${ghostsPage(PHIL, BRIAN)}`);
  expect(run(useGhostsPage).result.current).toEqual({ connection: PHIL, ghost: BRIAN });
  history.replaceState(null, "", `/${ghostsPage(PHIL)}`);
  expect(run(useGhostsPage).result.current).toEqual({ connection: PHIL });
  history.replaceState(null, "", "/#/profile");
  expect(run(useGhostsPage).result.current).toBeUndefined();
});
