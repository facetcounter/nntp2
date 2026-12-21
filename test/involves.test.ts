import assert from "node:assert/strict";
import { test } from "node:test";
import { involves } from "../app/web/involves.ts";
import { lastError } from "../app/web/lastError.ts";
import type { ThreadView } from "../src/views.ts";

/** A thread by `author`, with the people who reacted to it and the replies under it. */
const thread = (author: string, reacted: readonly string[] = [], replies: readonly ThreadView[] = []): ThreadView => ({
  item: {
    key: `${author}/1/1`,
    author,
    mine: false,
    created: "2026-01-01T00:00:00Z",
    edited: false,
    type: "text/markdown",
    tags: [],
    files: [],
  },
  reactions:
    reacted.length === 0 ? [] : [{ emoji: "👍", count: reacted.length, mine: false, names: [], people: reacted }],
  replies,
});

test("a thread involves whoever posted, replied or reacted, at any depth", () => {
  const t = thread("facet", ["liker"], [thread("brian", [], [thread("phil", ["deep"])])]);
  for (const who of ["facet", "liker", "brian", "phil", "deep"]) assert.equal(involves(t, new Set([who])), true, who);
  assert.equal(involves(t, new Set(["stranger"])), false);
});

test("a thread involves whoever marked something in it as trustworthy", () => {
  const reply = { ...thread("brian"), trustmarks: [{ publicKey: "marker", mine: false }] };
  assert.equal(involves(thread("facet", [], [reply]), new Set(["marker"])), true);
});

test("with several people chosen, a thread that any one of them is in counts", () => {
  const chosen = new Set(["brian", "phil"]);
  assert.equal(involves(thread("brian"), chosen), true);
  assert.equal(involves(thread("phil"), chosen), true);
  assert.equal(involves(thread("facet"), chosen), false);
});

test("missing content counts for its author", () => {
  const t: ThreadView = { missing: { ref: "phil/1", author: "phil" }, reactions: [], replies: [thread("brian")] };
  assert.equal(involves(t, new Set(["phil"])), true);
});

test("the error shown is the one of the change that ran last", () => {
  const error = new Error("no");
  assert.equal(
    lastError([
      { submittedAt: 1, error },
      { submittedAt: 0, error: null },
    ]),
    error,
  );
  assert.equal(
    lastError([
      { submittedAt: 1, error },
      { submittedAt: 2, error: null },
    ]),
    null,
  );
});
