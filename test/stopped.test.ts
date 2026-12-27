/** The groups a user stopped reading. They are in the user's private memory. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { newIdentity } from "../src/keys.ts";
import { memoryPath } from "../src/own/memory.ts";
import { publish } from "../src/own/publish.ts";
import { NotKept, setStopped, stoppedGroups } from "../src/own/stopped.ts";
import { encryptionOf } from "../src/seal.ts";
import { git, newUser, type NewUser, remoteFiles, signedAt, tempDir } from "./helpers.ts";

const [A, B] = ["a".repeat(64), "b".repeat(64)];
const stopped = async ({ me, identity }: NewUser) =>
  [...(await stoppedGroups(me, identity.publicKey, await encryptionOf(identity)))].sort();

test("the groups a user stopped reading are kept, and nobody can read them in what is published", async () => {
  const user = await newUser("philLapsley");
  const { me, identity, keyFile, url } = user;
  assert.deepEqual(await stopped(user), []);
  await Promise.all([setStopped(me, identity, A, true), setStopped(me, identity, B, true)]);
  await setStopped(me, identity, A, true);
  assert.deepEqual(await stopped(user), [A, B]);
  await setStopped(me, identity, A, false);
  assert.deepEqual(await stopped(user), [B]);

  await publish(me, keyFile);
  assert.ok(remoteFiles(url, me).every((file) => !file.includes("stopped")));
  assert.ok(!git(url, "show", `main:${memoryPath(identity.publicKey)}`).includes(B));
  assert.equal(git(me, "status", "--porcelain"), "");
  await assert.rejects(setStopped(me, identity, "../x", true), /bad group id/);
});

test("the file that held them before is moved into the memory, and deleted once it is there", async () => {
  const user = await newUser("philLapsley");
  const { me, identity, keyFile } = user;
  const old = path.join(me, ".git", "nntp2-stopped");
  fs.writeFileSync(old, `${A}\nnot an id\n${B}\n`);
  assert.deepEqual(await stopped(user), [A, B], "read before it is moved, with nothing written");
  assert.ok(fs.existsSync(old) && !fs.existsSync(path.join(me, memoryPath(identity.publicKey))));
  await publish(me, keyFile);
  assert.ok(!fs.existsSync(old));
  assert.deepEqual(await stopped(user), [A, B]);

  // Written since by an older nntp2, or left by a computer that stopped in between.
  fs.writeFileSync(old, `${"c".repeat(64)}\n`);
  await setStopped(me, identity, A, false);
  assert.deepEqual(await stopped(user), [B, "c".repeat(64)]);
  assert.ok(!fs.existsSync(old));
});

test("a choice that cannot be kept is refused, and says what to do", async () => {
  const user = await newUser("philLapsley");
  const file = path.join(user.me, memoryPath(user.identity.publicKey));
  const old = path.join(user.me, ".git", "nntp2-stopped");
  fs.writeFileSync(old, `${B}\n`);
  for (const [format, says] of [
    [1, /memory set/],
    [99, /Update nntp2/],
  ] as const) {
    fs.writeFileSync(file, await signedAt(user.identity, format, [["type", "x"]]));
    const refused = setStopped(user.me, user.identity, A, true);
    await assert.rejects(refused, (e) => e instanceof NotKept && says.test(e.message));
  }
  assert.ok(fs.existsSync(old), "what was not moved is still there");
});

test("without a content repository, no group is stopped", async () => {
  const identity = await newIdentity();
  assert.deepEqual([...(await stoppedGroups(tempDir("none"), identity.publicKey, await encryptionOf(identity)))], []);
});
