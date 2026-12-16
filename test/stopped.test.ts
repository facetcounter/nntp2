/** The groups a user stopped reading. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { publish } from "../src/own/publish.ts";
import { setStopped, stoppedGroups } from "../src/own/stopped.ts";
import { git, newUser, remoteFiles, tempDir } from "./helpers.ts";

const [A, B] = ["a".repeat(64), "b".repeat(64)];

test("the groups a user stopped reading are kept, never published, and may be lost", async () => {
  const { me, keyFile, url } = await newUser("philLapsley");
  assert.deepEqual([...(await stoppedGroups(me))], []);
  await Promise.all([setStopped(me, A, true), setStopped(me, B, true)]);
  await setStopped(me, A, true);
  assert.deepEqual([...(await stoppedGroups(me))].sort(), [A, B]);
  await setStopped(me, A, false);
  assert.deepEqual([...(await stoppedGroups(me))], [B]);

  await publish(me, keyFile);
  assert.ok(remoteFiles(url, me).every((file) => !file.includes("stopped")));
  assert.equal(git(me, "status", "--porcelain"), "");

  const file = path.join(me, ".git", "nntp2-stopped");
  fs.appendFileSync(file, "not an id\n");
  assert.deepEqual([...(await stoppedGroups(me))], [B]);
  fs.rmSync(file);
  assert.deepEqual([...(await stoppedGroups(me))], []);
  await assert.rejects(setStopped(me, "../x", true), /bad group id/);
});

test("without a content repository, no group is stopped", async () => {
  assert.deepEqual([...(await stoppedGroups(tempDir("none")))], []);
});
