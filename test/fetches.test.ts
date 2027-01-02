import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchResult, lastFetched, newMessages, withFetchWarnings } from "../app/web/fetches.ts";
import type { Connections, ConnectionView } from "../src/views.ts";

const connection = (publicKey: string, fetchedAt?: string, warnings: readonly string[] = []): ConnectionView => ({
  dir: publicKey,
  connection: { publicKey, type: "pull", location: "x", others: [] },
  cloned: fetchedAt !== undefined,
  ...(fetchedAt === undefined ? {} : { fetchedAt }),
  warnings,
});
const list = (...connections: ConnectionView[]): Connections => ({ connections, strays: [] });

const MONDAY = "2026-12-07T10:00:00.000Z";
const TUESDAY = "2026-12-08T10:00:00.000Z";

test("the last fetch is the latest of any connection's", () => {
  assert.equal(
    lastFetched(list(connection("brian", MONDAY), connection("phil", TUESDAY), connection("facet"))),
    TUESDAY,
  );
  assert.equal(lastFetched(list(connection("brian"))), undefined);
  assert.equal(lastFetched(list()), undefined);
});

test("a fetch's warning stays through later reads, once, until that person is fetched", () => {
  const fetched = list(connection("brian", MONDAY, ["could not fetch", "bad file"]), connection("phil", TUESDAY));
  const warnings = (now: Connections) => withFetchWarnings(now, fetched).connections.map((c) => c.warnings);
  assert.deepEqual(warnings(list(connection("brian", MONDAY, ["bad file"]), connection("phil", TUESDAY))), [
    ["could not fetch", "bad file"],
    [],
  ]);
  assert.deepEqual(warnings(list(connection("brian", TUESDAY))), [[]]);
  const missed = list({ ...connection("brian", MONDAY), unreachable: true });
  const reached = (now: Connections) => withFetchWarnings(now, missed).connections.map((c) => c.unreachable);
  assert.deepEqual(reached(list(connection("brian", MONDAY))), [true], "that they were not reached stays too");
  assert.deepEqual(reached(list(connection("brian", TUESDAY))), [undefined]);
  const now = list(connection("facet"));
  assert.deepEqual(withFetchWarnings(now, fetched), now, "someone the fetch did not have is as they were");
  assert.equal(withFetchWarnings(now, undefined), now);
});

test("a fetch says who could not be reached, by what you call them", () => {
  assert.equal(fetchResult(list()), "You have no connections to fetch from.");
  const brian = {
    ...connection("b".repeat(64)),
    connection: { ...connection("b".repeat(64)).connection, alias: "brian" },
  };
  assert.equal(fetchResult(list(brian)), "Fetched from all your connections.");
  assert.equal(
    fetchResult(list({ ...brian, unreachable: true }, connection("phil"))),
    "Fetched. Could not reach brian.",
  );
});

test("a fetch says how many messages it brought from others, when it knows what was there", () => {
  const message = (key: string, mine = false) => ({
    ...{ key, author: "a", mine, created: MONDAY, edited: false },
    ...{ text: "", tags: [] },
  });
  const groups = (...keys: string[]) => ({
    groups: [
      {
        id: "1",
        people: [],
        reading: true,
        warnings: [],
        messages: [message("mine", true), ...keys.map((k) => message(k))],
      },
    ],
  });
  assert.equal(newMessages(undefined, groups("a")), "Fetched your messages.");
  assert.equal(newMessages(groups("a"), groups("a")), "There are no new messages.");
  assert.equal(newMessages({ groups: [] }, groups("a", "b")), "New messages: 2.");
});
