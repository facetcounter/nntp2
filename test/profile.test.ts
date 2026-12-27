import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addOwnConnection,
  LineChanged,
  moveOwnConnection,
  readOwnProfile,
  removeOwnConnection,
  updateOwnProfile,
  writeOwnProfile,
} from "../src/own/profile.ts";
import { type Connection, readProfile, writeProfile } from "../src/profile.ts";
import { newUser, signedAt } from "./helpers.ts";

const connection = (digit: string, others: Connection["others"] = []): Connection => ({
  publicKey: digit.repeat(64),
  type: "pull",
  location: `https://example.com/${digit}.git`,
  others,
});

test("every change to the profile keeps the rest, with headers and connection fields this code does not know", async () => {
  const { me, identity } = await newUser("brianKantor");
  const kept = connection("a", [["from-the-future", "y"]]);
  const added = connection("b");
  const others = [{ key: "from-the-future", value: "x" }];
  const updated = "2026-12-09T00:00:00Z";
  const location = "https://codeberg.org/brianKantor/brianKantor-nntp2.git";
  const start = { handle: "brianKantor", bio: "Hello.", location, connections: [kept], others };
  const changes = [
    {
      change: () => updateOwnProfile(me, identity, { handle: "brian" }),
      after: { ...start, handle: "brian" },
    },
    { change: () => updateOwnProfile(me, identity, { bio: "" }), after: { ...start, bio: "" } },
    {
      change: () => addOwnConnection(me, identity, added),
      after: { ...start, connections: [kept, added] },
    },
    {
      before: { ...start, connections: [kept, added] },
      change: () => removeOwnConnection(me, identity, added.publicKey),
      after: start,
    },
    {
      before: { ...start, connections: [kept, added] },
      change: () => moveOwnConnection(me, identity, kept.publicKey, kept.location, "https://example.com/new.git"),
      after: { ...start, connections: [{ ...kept, location: "https://example.com/new.git" }, added] },
    },
  ];
  for (const { before = start, change, after } of changes) {
    await writeOwnProfile(me, identity, { ...before, updated });
    await change();
    const {
      handle,
      bio,
      location: at,
      connections,
      others: headers,
      updated: time,
    } = (await readOwnProfile(me, identity.publicKey))!;
    assert.deepEqual({ handle, bio, location: at, connections, others: headers }, after);
    assert.ok(time > updated, "a reader keeps the newest profile, so each change has a new time");
  }
});

test("a line that changed while its new address was read is left alone", async () => {
  const { me, identity } = await newUser("brianKantor");
  const line = connection("a");
  await writeOwnProfile(me, identity, { connections: [line] });
  const { publicKey, location } = line;
  await assert.rejects(moveOwnConnection(me, identity, publicKey, "https://example.com/else.git", "x"), LineChanged);
  await removeOwnConnection(me, identity, publicKey);
  await assert.rejects(moveOwnConnection(me, identity, publicKey, location, "x"), LineChanged);
  assert.deepEqual((await readOwnProfile(me, identity.publicKey))!.connections, []);
});

test("a location that is malformed or there twice is ignored, and the rest of the profile still reads", async () => {
  const { identity } = await newUser("philLapsley");
  const good = "https://codeberg.org/philLapsley/philLapsley-nntp2.git";
  const reads = async (...locations: string[]) => {
    const headers = [
      ["handle", "philLapsley"],
      ["updated", "2026-12-09T00:00:00Z"],
    ] as [string, string][];
    const raw = await signedAt(identity, 1, [...headers, ...locations.map((l): [string, string] => ["location", l])]);
    const { handle, location, others } = await readProfile(raw, identity.publicKey);
    assert.deepEqual([handle, others], ["philLapsley", []]);
    return location;
  };
  assert.equal(await reads(), undefined);
  assert.equal(await reads(good), good);
  for (const bad of [[""], ["two words"], ["https://a.example/\u001b[2J"], [good, good], [good, "two words"]]) {
    assert.equal(await reads(...bad), undefined, JSON.stringify(bad));
  }
  await assert.rejects(writeProfile(identity, { location: "two words" }), /bad location/);
});

test("an item does not pass as a profile, also with every header that a profile needs", async () => {
  const { identity } = await newUser("philLapsley");
  const headers: [string, string][] = [
    ["handle", "philLapsley"],
    ["updated", "2026-12-09T00:00:00Z"],
  ];
  await readProfile(await signedAt(identity, 1, headers), identity.publicKey);
  const item = await signedAt(identity, 1, [["id", "b".repeat(32)], ...headers]);
  await assert.rejects(readProfile(item, identity.publicKey), /this is an item, not a profile/);
});
