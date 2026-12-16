import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BRIAN, PHIL, run } from "./testing.tsx";
import { ghostsPage, groupPage, PAGES, useGhostsPage, useOpenGroup, usePage } from "./usePage.ts";

vi.mock("./api.ts");

test.each([
  ["", "feed"],
  [PAGES.feed, "feed"],
  [PAGES.profile, "profile"],
  [PAGES.preferences, "preferences"],
  [ghostsPage(PHIL), "ghosts"],
  [ghostsPage(PHIL, BRIAN), "ghosts"],
  [PAGES.messages, "messages"],
  [groupPage(PHIL), "messages"],
  ["#/messages/phil", "feed"],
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

test("the page of messages says which group is open, if one is", () => {
  history.replaceState(null, "", `/${groupPage(PHIL)}`);
  expect(run(useOpenGroup).result.current).toBe(PHIL);
  history.replaceState(null, "", `/${PAGES.messages}`);
  expect(run(useOpenGroup).result.current).toBeUndefined();
});
