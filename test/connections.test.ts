import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { dirName, listConnections, refreshConnections } from "../src/connections.ts";
import { newIdentity } from "../src/keys.ts";
import type { Connection } from "../src/profile.ts";
import { git, publishedUser, publishProfile, type RemoteUser, tempDir } from "./helpers.ts";

const pull = (user: RemoteUser, more: Partial<Connection> = {}): Connection => ({
  publicKey: user.identity.publicKey,
  type: "pull",
  location: user.url,
  others: [],
  ...more,
});

test("a connection's folder is its alias, else its handle, else the start of its key", () => {
  const c = { publicKey: "ab".repeat(32), type: "pull", location: "x", others: [] };
  assert.equal(dirName({ ...c, handle: "philLapsley", alias: "phil" }), "phil");
  assert.equal(dirName({ ...c, handle: "philLapsley" }), "philLapsley");
  assert.equal(dirName(c), "ab".repeat(8));
});

test("fetching copies a connection that has no copy yet, and shows their profile", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { handle: "philLapsley" })];

  const before = await listConnections(dir, connections);
  assert.equal(before.connections[0]?.cloned, false);

  const { connections: [view] } = await refreshConnections(dir, connections);
  assert.equal(view?.dir, "philLapsley");
  assert.equal(view?.cloned, true);
  assert.equal(view?.profile?.handle, "philLapsley");
  assert.deepEqual(view?.warnings, []);
  assert.ok(view?.fetchedAt);
});

test("fetching picks up a connection's new content", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  await refreshConnections(dir, connections);

  await publishProfile(phil, "philLapsley", "Now with a bio.");
  const { connections: [view] } = await refreshConnections(dir, connections);
  assert.equal(view?.profile?.bio, "Now with a bio.");
});

test("a connection that cannot be reached is reported, and the others still load", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const gone: Connection = {
    publicKey: (await newIdentity()).publicKey,
    type: "pull",
    location: path.join(tempDir("nothing"), "missing.git"),
    alias: "gone",
    others: [],
  };
  const { connections: views } = await refreshConnections(dir, [gone, pull(phil, { alias: "phil" })]);

  assert.equal(views[0]?.cloned, false);
  assert.match(views[0]?.warnings.join(" ") ?? "", /could not fetch/);
  assert.equal(views[1]?.profile?.handle, "philLapsley");
});

test("a repository with a profile for a different public key is a warning", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const wrong: Connection = { ...pull(phil, { alias: "phil" }), publicKey: (await newIdentity()).publicKey };
  const { connections: [view] } = await refreshConnections(dir, [wrong]);

  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no profile for this public key, but the repository has one for/);
});

test("a tampered profile is treated as missing", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  await refreshConnections(dir, connections);

  const file = path.join(dir, "phil", phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("philLapsley", "philLapsleY"));
  const { connections: [view] } = await listConnections(dir, connections);
  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no valid profile/);
});

test("anything in the folder that no connection accounts for is a stray, and nothing is read from it", async () => {
  const brian = await publishedUser("brianKantor");
  const dir = tempDir("connections");
  git(dir, "clone", "-q", brian.url, "brian");
  fs.writeFileSync(path.join(dir, "notes.txt"), "");
  fs.writeFileSync(path.join(dir, ".gitkeep"), "");

  const list = await listConnections(dir, []);
  assert.deepEqual(list.connections, []);
  assert.deepEqual(list.strays, ["brian", "notes.txt"]);

  await refreshConnections(dir, []);
  assert.deepEqual((await listConnections(dir, [])).strays, ["brian", "notes.txt"], "fetching leaves strays alone");
});

test("two connections that would share a folder get a warning, and only the first is read", async () => {
  const a = await publishedUser("sam");
  const b = await publishedUser("sam");
  const dir = tempDir("connections");
  const { connections: views } = await refreshConnections(dir, [pull(a, { handle: "sam" }), pull(b, { handle: "sam" })]);

  assert.equal(views[0]?.profile?.publicKey, a.identity.publicKey);
  assert.equal(views[1]?.cloned, false);
  assert.match(views[1]?.warnings.join(" ") ?? "", /give one of them an alias/);
});

test("an empty repository with nothing pushed fetches without error", async () => {
  const url = tempDir("empty-remote");
  git(url, "init", "-q", "--bare");
  const dir = tempDir("connections");
  const c: Connection = { publicKey: (await newIdentity()).publicKey, type: "pull", location: url, alias: "empty", others: [] };

  const { connections: [view] } = await refreshConnections(dir, [c]);
  assert.equal(view?.cloned, true);
  assert.deepEqual(view?.warnings, ["no valid profile published"]);
});
