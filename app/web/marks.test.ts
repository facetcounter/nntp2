import { expect, test, vi } from "vitest";
import type { Fetched } from "../../src/memory.ts";
import { lastBrought, markedPages, openedIn } from "./marks.ts";
import {
  BRIAN,
  connection,
  connections,
  group,
  ME,
  message,
  MONDAY,
  newest,
  person,
  PHIL,
  profileOf,
  TUESDAY,
  groups,
} from "./testing.tsx";

vi.mock("./api.ts");

const SUNDAY = "2026-12-06T10:00:00.000Z";
const WEDNESDAY = "2026-12-09T10:00:00.000Z";
/** Brian, from whom a fetch brought something on Monday and on Wednesday, and Phil, from whom none did since. */
const TIMES: Fetched = { before: MONDAY, last: WEDNESDAY };
const list = (brought: Fetched | undefined = TIMES) =>
  connections([
    connection(BRIAN, "brian", brought && { brought }),
    connection(PHIL, "phil", { brought: { last: MONDAY } }),
  ]);
const marked = (
  change: Parameters<typeof newest>[0],
  { brought = TIMES, opened = {} }: { brought?: Fetched; opened?: Record<string, string> } = {},
) => [...markedPages(list(brought), newest(change), groups(), new Map(Object.entries(opened)))];

test("what was made after the fetch before the last marks its page, and what was made before does not", () => {
  expect(marked({ posts: { [BRIAN]: TUESDAY } })).toEqual(["feed"]);
  expect(marked({ posts: { [BRIAN]: SUNDAY } })).toEqual([]);
  expect(marked({ posts: { [BRIAN]: MONDAY } })).toEqual([]);
  // As text it is after Monday at 10:00 in UTC, and it is an hour before.
  expect(marked({ posts: { [BRIAN]: "2026-12-07T11:00:00+02:00" } })).toEqual([]);
});

test.each([
  ["posts", "feed"],
  ["votes", "votes"],
  ["photos", "photos"],
  ["offers", "offers"],
  ["events", "events"],
] as const)("what is new on %s marks %s alone", (name, page) => {
  expect(marked({ [name]: { [BRIAN]: TUESDAY } })).toEqual([page]);
});

test("someone with no time, or with one, marks nothing: all that they wrote just arrived", () => {
  expect(marked({ posts: { [PHIL]: TUESDAY } })).toEqual([]);
  const none = connections([connection(BRIAN, "brian")]);
  expect(markedPages(none, newest({ posts: { [BRIAN]: TUESDAY } }), groups(), new Map()).size).toBe(0);
});

test("a message marks the messages, by when its last version was made, and one of the user's does not", () => {
  const people = [person(BRIAN, "brian")];
  const by = (...messages: Parameters<typeof group>[2] & object) => [
    ...markedPages(list(), undefined, groups(group("1", people, messages)), new Map()),
  ];
  expect(by(message(BRIAN, "new", { created: TUESDAY }))).toEqual(["messages"]);
  expect(by(message(BRIAN, "old", { created: SUNDAY }))).toEqual([]);
  expect(by(message(BRIAN, "old", { created: SUNDAY, edited: true, updated: TUESDAY }))).toEqual(["messages"]);
  expect(by(message(ME, "mine", { created: TUESDAY }))).toEqual([]);
});

test("a changed profile and someone who moved mark the connections, and someone who could not be reached does not", () => {
  const by = (change: Parameters<typeof connection>[2]) => [
    ...markedPages(
      connections([connection(BRIAN, "brian", { brought: TIMES, ...change })]),
      newest(),
      groups(),
      new Map(),
    ),
  ];
  const changed = { ...profileOf(BRIAN), updated: TUESDAY };
  expect(by({ profile: changed })).toEqual(["connections"]);
  expect(by({ profile: changed, moved: "https://example.com/a.git" })).toEqual(["connections"]);
  expect(by({ profile: { ...changed, updated: SUNDAY }, unreachable: true })).toEqual([]);
});

test("a page that was opened since the last fetch has no mark, and a later fetch marks it again", () => {
  const made = { posts: { [BRIAN]: TUESDAY }, votes: { [BRIAN]: TUESDAY } };
  expect(marked(made, { opened: { feed: WEDNESDAY } })).toEqual(["votes"]);
  expect(marked(made, { opened: { feed: MONDAY } })).toEqual(["feed", "votes"]);
  const later = { before: WEDNESDAY, last: "2026-12-10T10:00:00.000Z" };
  const more = { posts: { [BRIAN]: "2026-12-09T12:00:00Z" } };
  expect(marked(more, { opened: { feed: WEDNESDAY }, brought: later })).toEqual(["feed"]);
});

test("the last fetch that brought something is the latest of anyone's", () => {
  expect(lastBrought(list())).toBe(WEDNESDAY);
  expect(lastBrought(connections([connection(BRIAN)]))).toBeUndefined();
  expect(openedIn({ memory: {} }).size).toBe(0);
});
