import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BRIAN, PHIL, run } from "./testing.tsx";
import {
  ADD_CONNECTION,
  eventsTagged,
  ghostsPage,
  groupPage,
  itemPage,
  messageAbout,
  offersPage,
  offersTagged,
  PAGES,
  searchPage,
  tagPage,
  takeAsked,
  takeTestPlace,
  TEST_PLACE,
  testConnection,
  useAskedOfConnections,
  useAskedToTestPlace,
  useEventTag,
  useGhostsPage,
  useOffersShown,
  useOpenGroup,
  useOpenItem,
  useOpenTag,
  usePage,
  useSearchWords,
} from "./usePage.ts";

vi.mock("./api.ts");

test.each([
  ["", "feed"],
  [PAGES.feed, "feed"],
  [PAGES.profile, "profile"],
  [PAGES.hosting, "hosting"],
  [TEST_PLACE, "hosting"],
  [PAGES.preferences, "preferences"],
  [ghostsPage(PHIL), "ghosts"],
  [ghostsPage(PHIL, BRIAN), "ghosts"],
  [PAGES.messages, "messages"],
  [groupPage(PHIL), "messages"],
  ["#/messages/phil", "feed"],
  [tagPage("bread"), "tag"],
  ["#/tag/", "feed"],
  [PAGES.tags, "tags"],
  ["#/tags/bread", "feed"],
  ["#/tag/Bread", "feed"],
  ["#/tag/bread/rye", "feed"],
  [PAGES.connections, "connections"],
  [ADD_CONNECTION, "connections"],
  [testConnection(PHIL), "connections"],
  ["#/connections/phil", "feed"],
  [PAGES.offers, "offers"],
  [offersPage("lend"), "offers"],
  [offersTagged("bread"), "offers"],
  ["#/offers/tag/", "feed"],
  ["#/offers/tag/Bread", "feed"],
  ["#/offers/lend/2", "feed"],
  ["#/offersfoo", "feed"],
  [PAGES.events, "events"],
  [eventsTagged("bread"), "events"],
  ["#/events/tag/Bread", "feed"],
  ["#/events/bread", "feed"],
  [messageAbout(`${PHIL}/${"1".repeat(32)}`), "messages"],
  ["#/messages/about/phil", "feed"],
  [searchPage("prov"), "search"],
  ["#/search/", "feed"],
  [itemPage(`${PHIL}/${"1".repeat(32)}`), "item"],
  [itemPage(`${PHIL}/${"1".repeat(32)}/2`), "feed"],
  ["#/item/phil/1", "feed"],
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

test("everything on the page is told of a new address in one go, so that an item and its page are drawn together", () => {
  const listens = vi.spyOn(window, "addEventListener");
  run(() => [usePage(), useOpenItem(), useOpenTag()]);
  expect(listens.mock.calls.filter(([type]) => type === "hashchange")).toEqual([]);
  listens.mockRestore();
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

test("the page of offers says what it shows only, and a tag is not a kind", () => {
  for (const [hash, only] of [
    [PAGES.offers, {}],
    [offersPage("teach"), { kind: "teach" }],
    // "tag" is a word too, and with nothing after it the kind of someone's offers.
    [offersPage("tag"), { kind: "tag" }],
    [offersTagged("teach"), { tag: "teach" }],
    [PAGES.feed, {}],
  ] as const) {
    history.replaceState(null, "", `/${hash}`);
    expect(run(useOffersShown).result.current, hash).toEqual(only);
  }
});

test("the page of events says which tag it shows only", () => {
  history.replaceState(null, "", `/${eventsTagged("bread")}`);
  expect(run(useEventTag).result.current).toBe("bread");
  history.replaceState(null, "", `/${PAGES.events}`);
  expect(run(useEventTag).result.current).toBeUndefined();
});

test("the page of a tag says which one it is of", () => {
  history.replaceState(null, "", `/${tagPage("rye-2")}`);
  expect(run(useOpenTag).result.current).toBe("rye-2");
  history.replaceState(null, "", "/#/tag/a_b");
  expect(run(useOpenTag).result.current).toBeUndefined();
});

test("the page of an item says which one it is of", () => {
  const ref = `${PHIL}/${"1".repeat(32)}`;
  history.replaceState(null, "", `/${itemPage(ref)}`);
  expect(run(useOpenItem).result.current).toBe(ref);
  history.replaceState(null, "", "/#/item/phil/1");
  expect(run(useOpenItem).result.current).toBeUndefined();
});

test.each(['"proving over" #bread', "50% / 50?", "crème", "パン "])(
  "a search for %j has them in its address",
  (words) => {
    history.replaceState(null, "", `/${searchPage(words)}`);
    expect(run(useSearchWords).result.current).toBe(words);
  },
);

test("an address of a search that someone typed is taken as it is when it cannot be read", () => {
  history.replaceState(null, "", "/#/search/50%");
  expect(run(useSearchWords).result.current).toBe("50%");
  expect(searchPage("half a character: \ud83c")).toContain("half");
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
  history.replaceState(null, "", `/${PAGES.hosting}`);
  expect(run(useAskedToTestPlace).result.current).toBe(false);
  expect(takeTestPlace()).toBe(false);
  history.replaceState(null, "", `/${TEST_PLACE}`);
  expect(run(useAskedToTestPlace).result.current).toBe(true);
  expect(takeTestPlace()).toBe(true);
  expect(location.hash).toBe(PAGES.hosting);
});
