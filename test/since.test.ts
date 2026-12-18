/** Since when someone has followed each of their connections, from the history of their profile. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { type Identity, newIdentity } from "../src/keys.ts";
import { type Connection, writeProfile } from "../src/profile.ts";
import { followedSince } from "../src/since.ts";
import { git, tempDir } from "./helpers.ts";

const line = (who: Identity, trust?: string): Connection => ({
  publicKey: who.publicKey,
  type: "pull",
  location: `https://example.com/${who.publicKey.slice(0, 8)}.git`,
  ...(trust === undefined ? {} : { trust }),
  others: [],
});

/** A repository with Phil's profile in it, and a way to write the next version and commit it. */
async function history() {
  const phil = await newIdentity();
  const repo = tempDir("since");
  git(repo, "init", "-q", "-b", "main");
  const file = path.join(repo, phil.publicKey, "profile.txt");
  fs.mkdirSync(path.dirname(file));
  const write = async (updated: string, connections: Connection[], bio = "") =>
    fs.writeFileSync(file, await writeProfile(phil, { handle: "philLapsley", updated, connections, bio }));
  const commit = async (updated: string, connections: Connection[], bio = "") => {
    await write(updated, connections, bio);
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", updated);
  };
  return { phil, repo, file, write, commit, since: () => followedSince(repo, phil.publicKey) };
}

test("the time is that of the version that first had the line, and a change to the bio or the trust does not move it", async () => {
  const [brian, someone] = [await newIdentity(), await newIdentity()];
  const { commit, since } = await history();
  await commit("2026-05-01T10:00:00Z", []);
  await commit("2026-05-03T10:00:00Z", [line(brian)]);
  await commit("2026-05-09T10:00:00Z", [line(brian), line(someone)]);
  await commit("2026-06-01T10:00:00Z", [line(brian, "4"), line(someone)], "New bio.");
  assert.deepEqual(
    await since(),
    new Map([
      [brian.publicKey, "2026-05-03T10:00:00Z"],
      [someone.publicKey, "2026-05-09T10:00:00Z"],
    ]),
  );
});

test("someone removed and added again counts from the second time, and versions go by their time and not by their commit", async () => {
  const brian = await newIdentity();
  const { commit, since } = await history();
  await commit("2026-05-03T10:00:00Z", [line(brian)]);
  await commit("2026-05-04T10:00:00Z", []);
  await commit("2026-07-01T10:00:00Z", [line(brian)]);
  // Committed last and signed as older: it goes between the first two.
  await commit("2026-05-02T10:00:00Z", [line(brian)]);
  assert.deepEqual(await since(), new Map([[brian.publicKey, "2026-07-01T10:00:00Z"]]));
});

test("a version with a bad signature is left out, and so is its line", async () => {
  const brian = await newIdentity();
  const { repo, file, write, commit, since } = await history();
  await commit("2026-05-01T10:00:00Z", []);
  // Brian's line in a version that does not verify does not count.
  await write("2026-05-03T10:00:00Z", [line(brian)]);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("2026-05-03", "2026-05-04"));
  git(repo, "commit", "-q", "-am", "forged");
  await commit("2026-05-05T10:00:00Z", [line(brian)]);
  assert.deepEqual(await since(), new Map([[brian.publicKey, "2026-05-05T10:00:00Z"]]));
});

test("a line that is not published yet has a time, and with no history there is none", async () => {
  const brian = await newIdentity();
  const { write, commit, since, repo, phil } = await history();
  assert.deepEqual(await since(), new Map(), "no commit");
  await commit("2026-05-01T10:00:00Z", []);
  assert.deepEqual(await since(), new Map());
  await write("2026-05-02T10:00:00Z", [line(brian)]);
  assert.deepEqual(await since(), new Map([[brian.publicKey, "2026-05-02T10:00:00Z"]]), "read again from disk");

  const plain = tempDir("no-git");
  fs.cpSync(repo, plain, { recursive: true });
  fs.rmSync(path.join(plain, ".git"), { recursive: true });
  assert.deepEqual(await followedSince(plain, phil.publicKey), new Map(), "not a repository");
  assert.deepEqual(await followedSince(tempDir("gone"), phil.publicKey), new Map(), "nothing there");
});

test("of two versions written in the same second, the one on disk is the newest, and then the one committed last", async () => {
  const [brian, someone] = [await newIdentity(), await newIdentity()];
  const { write, commit, since } = await history();
  const second = "2026-05-03T10:00:00Z";
  await commit(second, []);
  await commit(second, [line(brian)]);
  assert.deepEqual(await since(), new Map([[brian.publicKey, second]]));
  await write(second, [line(brian), line(someone)]);
  assert.deepEqual(
    await since(),
    new Map([
      [brian.publicKey, second],
      [someone.publicKey, second],
    ]),
  );
});
