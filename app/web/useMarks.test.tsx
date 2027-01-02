import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Fetched } from "../../src/memory.ts";
import type { Feed, MemoryView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import {
  BRIAN,
  connection,
  connections,
  feed,
  group,
  item,
  message,
  MONDAY,
  newest,
  person,
  profileOf,
  serve,
  show,
  thread,
  tick,
  TUESDAY,
} from "./testing.tsx";
import { PAGES } from "./usePage.ts";

vi.mock("./api.ts");

const WEDNESDAY = "2026-12-09T10:00:00.000Z";
const TIMES: Fetched = { before: MONDAY, last: WEDNESDAY };
const list = (brought: Fetched | undefined = TIMES, updated = MONDAY) =>
  connections([connection(BRIAN, "brian", { brought, profile: { ...profileOf(BRIAN), updated } })]);
const withNewest = (change: Parameters<typeof newest>[0]): Feed => ({
  ...feed(thread(item(BRIAN, "theirs"))),
  newest: newest(change),
});
const BOTH = withNewest({ posts: { [BRIAN]: TUESDAY }, votes: { [BRIAN]: TUESDAY } });

/** Opens the app at `hash`, once it has read all that the marks go by. */
async function open(hash: string, disk: Parameters<typeof serve>[0] = {}) {
  history.replaceState(null, "", hash);
  serve({ connections: list(), feed: BOTH, ...disk });
  const page = show(<App />);
  await screen.findByRole("navigation", { name: /^Posts/ });
  await waitFor(() => {
    for (const read of [api.memory, api.feed, api.groups, api.connections]) expect(read).toHaveResolved();
  });
  await tick();
  return page;
}
const tabs = () =>
  within(screen.getByRole("navigation", { name: /^Posts/ }))
    .getAllByRole("link")
    .map((a) => a.textContent);
const tab = (name: string) => within(screen.getByRole("navigation", { name: /^Posts/ })).getByRole("link", { name });
const sets = () => vi.mocked(api.setMemory).mock.calls.map(([request]) => request);
const PLAIN = ["Posts", "Votes", "Messages", "Photo feed", "Offers", "Events"];

test("a tab with something new is named so, and the page that is open is seen at once", async () => {
  await open(PAGES.votes);
  expect(tabs()).toEqual(["Posts, new", ...PLAIN.slice(1)]);
  expect(tab("Posts, new").querySelector("[aria-hidden]")).not.toBeNull();
  await waitFor(() => expect(sets()).toEqual([{ part: "opened", value: { votes: WEDNESDAY } }]));
});

test("opening a tab takes its mark away, also after a reload, until a later fetch brings something there", async () => {
  const { user, unmount } = await open(PAGES.photos);
  expect(tabs()).toEqual(["Posts, new", "Votes, new", ...PLAIN.slice(2)]);
  expect(sets(), "a tab with no mark keeps nothing").toEqual([]);
  await user.click(tab("Votes, new"));
  await waitFor(() => expect(sets()).toEqual([{ part: "opened", value: { votes: WEDNESDAY } }]));
  expect(tabs()).toEqual(["Posts, new", ...PLAIN.slice(1)]);
  expect(screen.getByTestId("operations").textContent, "the user did not ask for it").toBe("Nothing is running.");
  unmount();

  const again = await open(PAGES.photos);
  expect(tabs()).toEqual(["Posts, new", ...PLAIN.slice(1)]);

  // A fetch that brings nothing leaves the marks, and one that brings a vote puts its mark back.
  vi.mocked(api.refresh).mockResolvedValue(list());
  await again.user.click(screen.getByRole("button", { name: "Fetch" }));
  await waitFor(() => expect(api.pullGroups).toHaveResolved());
  await tick();
  expect(tabs()).toEqual(["Posts, new", ...PLAIN.slice(1)]);
  const later = list({ before: WEDNESDAY, last: "2026-12-10T10:00:00.000Z" });
  serve({ connections: later, feed: withNewest({ votes: { [BRIAN]: "2026-12-10T09:00:00Z" } }) });
  vi.mocked(api.refresh).mockResolvedValue(later);
  await again.user.click(screen.getByRole("button", { name: "Fetch" }));
  await waitFor(() => expect(tabs()).toEqual(["Posts", "Votes, new", ...PLAIN.slice(2)]));
});

test("a changed profile marks the link to the connections, until their page opens", async () => {
  const { user } = await open(PAGES.photos, { connections: list(TIMES, TUESDAY), feed: feed() });
  const side = within(screen.getByRole("complementary", { name: "Connections" }));
  await user.click(side.getByRole("link", { name: "Connections, new" }));
  await waitFor(() => expect(sets()).toEqual([{ part: "opened", value: { connections: WEDNESDAY } }]));
  expect(side.getByRole("link", { name: "Connections" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Close connections" }), "in the place of the tabs").toBeDefined();
});

test("a message marks its tab before the messages were ever opened", async () => {
  const sent = message(BRIAN, "hello", { created: TUESDAY });
  await open(PAGES.photos, { feed: feed(), groups: [group("1", [person(BRIAN, "brian")], [sent])] });
  expect(tabs()).toEqual(["Posts", "Votes", "Messages, new", ...PLAIN.slice(3)]);
});

test("what other tabs were opened up to stays, and so does a later time", async () => {
  const memory: MemoryView = { memory: { opened: { feed: MONDAY, events: MONDAY }, preferences: {} } };
  const { user } = await open(PAGES.photos, { memory });
  await user.click(tab("Posts, new"));
  await waitFor(() => expect(sets()).toEqual([{ part: "opened", value: { feed: WEDNESDAY, events: MONDAY } }]));
});

test("with a memory that cannot be used nothing is marked and nothing is sent", async () => {
  const { user } = await open(PAGES.photos, { memory: { memory: {}, problem: "It cannot be used." } });
  expect(tabs()).toEqual(PLAIN);
  await user.click(tab("Posts"));
  await tick();
  expect(sets()).toEqual([]);
});

test("a mark that could not be taken away is back once the tab closes, and it says so once", async () => {
  const { user } = await open(PAGES.photos);
  vi.mocked(api.setMemory).mockRejectedValue(new Error("The disk is full."));
  await user.click(tab("Posts, new"));
  await screen.findByText("The disk is full.");
  await tick();
  expect(sets(), "it is not tried again and again").toHaveLength(1);
  await user.click(tab("Photo feed"));
  expect(tab("Posts, new")).toBeDefined();
});

/** Has a later fetch bring a vote to the page of votes, which is open, with nothing done by the user. */
async function voteArrives() {
  serve({
    connections: list({ before: WEDNESDAY, last: "2026-12-10T10:00:00.000Z" }),
    feed: withNewest({ votes: { [BRIAN]: "2026-12-10T09:00:00Z" } }),
  });
  act(() => void window.dispatchEvent(new Event("focus")));
  await tick();
}
const SEEN = [{ part: "opened", value: { votes: "2026-12-10T10:00:00.000Z" } }];

test("what arrives on the open page while nobody touches it is seen at the next touch", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    await open(PAGES.votes, { feed: feed() });
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await voteArrives();
    expect(sets()).toEqual([]);
    act(() => void document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    await waitFor(() => expect(sets()).toEqual(SEEN));
  } finally {
    vi.useRealTimers();
  }
});

test("what arrives on the open page just after a touch is seen, but not while the page is hidden", async () => {
  await open(PAGES.votes, { feed: feed() });
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  await voteArrives();
  expect(sets()).toEqual([]);
  hidden.mockRestore();
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await waitFor(() => expect(sets()).toEqual(SEEN));
});
