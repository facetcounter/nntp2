import { expect, test } from "vitest";
import { alertText } from "./alertText.ts";
import type { Arrival, Arrived } from "./arrived.ts";
import { itemPage, PAGES } from "./usePage.ts";

const BRIAN = "b".repeat(64);
const PHIL = "c".repeat(64);
const by = (publicKey: string, name: string, id = "1"): Arrival => ({
  from: { publicKey, name },
  made: "2026-12-07T10:00:00Z",
  ref: `${publicKey}/${id.repeat(32)}`,
});
const brian = by(BRIAN, "Brian");
const phil = by(PHIL, "Phil");
const text = (change: Partial<Arrived>) => alertText({ messages: [], replies: [], invitations: [], ...change });

test("one of each kind names who it is from, and opens its page", () => {
  expect(text({ messages: [brian] })).toEqual({ text: "Message from Brian", page: PAGES.messages });
  expect(text({ replies: [phil] })).toEqual({ text: "Phil replied to you", page: itemPage(phil.ref) });
  expect(text({ invitations: [brian] })).toEqual({ text: "Brian invited you to an event", page: PAGES.events });
});

test("several of one kind are counted", () => {
  expect(text({ messages: [brian, brian, phil] })?.text).toBe("3 new messages");
  expect(text({ replies: [phil, brian] })).toEqual({ text: "2 new replies", page: itemPage(phil.ref) });
  expect(text({ invitations: [brian, phil] })?.text).toBe("2 new invitations");
});

test("several kinds are in one alert, which opens the first of them", () => {
  expect(text({ messages: [brian, phil], replies: [phil] })).toEqual({
    text: "2 new messages and 1 reply",
    page: PAGES.messages,
  });
  expect(text({ replies: [phil], invitations: [brian] })).toEqual({
    text: "1 new reply and 1 invitation",
    page: itemPage(phil.ref),
  });
  expect(text({ messages: [brian], replies: [phil], invitations: [brian] })?.text).toBe(
    "1 new message, 1 reply, and 1 invitation",
  );
});

test("nothing says nothing", () => {
  expect(text({})).toBeUndefined();
});

test("someone whom the user has no name for is named as elsewhere in the app", () => {
  const from = { publicKey: PHIL, followed: { publicKey: BRIAN, name: "Brian", handle: "phil" } };
  expect(text({ messages: [{ ...phil, from }] })?.text).toBe("Message from phil (as Brian follows them)");
  expect(text({ messages: [{ ...phil, from: { publicKey: PHIL } }] })?.text).toBe("Message from cccccccc…");
});
