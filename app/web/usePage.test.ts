import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BRIAN, PHIL, run } from "./testing.tsx";
import {
  ADD_CONNECTION,
  ghostsPage,
  groupPage,
  PAGES,
  tagPage,
  takeAsked,
  takeTestPlace,
  TEST_PLACE,
  testConnection,
  useAskedOfConnections,
  useAskedToTestPlace,
  useGhostsPage,
  useOpenGroup,
  useOpenTag,
  usePage,
} from "./usePage.ts";

vi.mock("./api.ts");

test.each([
  ["", "feed"],
  [PAGES.feed, "feed"],
  [PAGES.profile, "profile"],
  [TEST_PLACE, "profile"],
  [PAGES.preferences, "preferences"],
  [ghostsPage(PHIL), "ghosts"],
  [ghostsPage(PHIL, BRIAN), "ghosts"],
  [PAGES.messages, "messages"],
  [groupPage(PHIL), "messages"],
  ["#/messages/phil", "feed"],
  [tagPage("bread"), "tag"],
  ["#/tag/", "feed"],
  ["#/tag/Bread", "feed"],
  ["#/tag/bread/rye", "feed"],
  [PAGES.connections, "connections"],
  [ADD_CONNECTION, "connections"],
  [testConnection(PHIL), "connections"],
  ["#/connections/phil", "feed"],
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

test("the page of a tag says which one it is of", () => {
  history.replaceState(null, "", `/${tagPage("rye-2")}`);
  expect(run(useOpenTag).result.current).toBe("rye-2");
  history.replaceState(null, "", "/#/tag/a_b");
  expect(run(useOpenTag).result.current).toBeUndefined();
});

test.each([
  [PAGES.connections, undefined],
  [ADD_CONNECTION, "add"],
  [testConnection(PHIL), PHIL],
])("the address %j asks %j of the page of connections", (hash, asked) => {
  history.replaceState(null, "", `/${hash}`);
  expect(run(useAskedOfConnections).result.current).toBe(asked);
});

test("what was asked is taken out of the address, once", () => {
  history.replaceState(null, "", `/${testConnection(PHIL)}`);
  expect(takeAsked("add"), "that was not asked").toBe(false);
  expect(takeAsked(PHIL)).toBe(true);
  expect(location.hash).toBe(PAGES.connections);
  expect(takeAsked(PHIL)).toBe(false);
});

test("the test of where you publish is asked for by its address, once", () => {
  history.replaceState(null, "", `/${PAGES.profile}`);
  expect(run(useAskedToTestPlace).result.current).toBe(false);
  expect(takeTestPlace()).toBe(false);
  history.replaceState(null, "", `/${TEST_PLACE}`);
  expect(run(useAskedToTestPlace).result.current).toBe(true);
  expect(takeTestPlace()).toBe(true);
  expect(location.hash).toBe(PAGES.profile);
});
