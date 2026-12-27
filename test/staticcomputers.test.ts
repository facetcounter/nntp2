/** A static host that has something else than this computer last knew of. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { assertWhole, brian, computer, host, inFolder, post } from "./statichost.ts";

const { discard } = await import("../src/own/discard.ts");
const { removeOwnItem } = await import("../src/own/items.ts");
const { publish, publishState } = await import("../src/own/publish.ts");
const { ownStatus } = await import("../src/own/repository.ts");
const { changeOwnMemory, readOwnMemory } = await import("../src/own/memory.ts");
const { encryptionOf } = await import("../src/seal.ts");
const { git } = await import("./helpers.ts");
const { IMAGES } = await import("./images.ts");

test("a discard after an upload that was cut short keeps what arrived", async () => {
  const user = await brian();
  const { me, keyFile, key } = user;
  const old = await post(user, "Old");
  await publish(me, keyFile);
  await removeOwnItem(me, user.identity, old.id);
  const arrived = await post(user, "Arrived");
  host.before = (step) => {
    if (step.startsWith("delete")) throw new Error("the disk is full");
  };
  await assert.rejects(publish(me, keyFile), /the disk is full/);
  host.before = () => undefined;
  const later = await post(user, "Later");
  await discard(me, keyFile, (await publishState(me, keyFile)).hash);
  const has = (id: string) => fs.existsSync(path.join(me, key, id));
  assert.deepEqual([has(arrived.id), has(later.id), has(old.id)], [true, false, false]);
  await publish(me, keyFile);
  assertWhole(key);
});

test("another computer carries on with the key, and one that is behind uploads nothing", async () => {
  const user = await brian();
  await post(user, "Hello", [IMAGES.png]);
  await publish(user.me, user.keyFile);
  const other = await computer(user.keyFile);
  const status = await ownStatus(other.me, other.keyFile);
  assert.equal(status.stage, "ready");
  assert.equal(status.profile?.handle, "brianKantor");
  assert.equal(git(other.me, "status", "--porcelain", "--", user.key), "");
  const there = { ...user, ...other };
  await post(there, "From the other one");
  await publish(other.me, other.keyFile);

  const files = inFolder(user.key);
  await post(user, "From the first one");
  host.steps = [];
  for (let i = 0; i < 2; i++) {
    await assert.rejects(publish(user.me, user.keyFile), /published from another computer since. Nothing was uploaded/);
  }
  assert.deepEqual(host.steps, []);
  assert.deepEqual(inFolder(user.key), files);
  assertWhole(user.key);
});

test("someone who sets nntp2 up again from the host and their key has their private memory", async () => {
  const user = await brian();
  await changeOwnMemory(user.me, user.identity, (parts) => new Map([...parts, ["preferences", { look: "dark" }]]));
  await publish(user.me, user.keyFile);
  const remembered = async (me: string) => {
    const { parts, problem } = await readOwnMemory(me, user.key, await encryptionOf(user.identity));
    return [Object.fromEntries(parts), problem];
  };
  const again = await computer(user.keyFile);
  assert.deepEqual(await remembered(again.me), [{ preferences: { look: "dark" } }, undefined]);
  await publish(again.me, again.keyFile);
  assert.deepEqual(await remembered(again.me), [{ preferences: { look: "dark" } }, undefined]);
  assertWhole(user.key);
  const third = await computer(user.keyFile);
  assert.deepEqual(await remembered(third.me), [{ preferences: { look: "dark" } }, undefined], "it is on the host");
});
