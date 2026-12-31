/** A static host that has something else than this computer last knew of. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { assertWhole, brian, computer, host, inFolder, post } from "./statichost.ts";

const { discard } = await import("../src/own/discard.ts");
const { removeOwnItem } = await import("../src/own/items.ts");
const { repositoryTest } = await import("../src/verbs/repository.ts");
const { publish, publishMemory, publishProfile, publishState } = await import("../src/own/publish.ts");
const { ownStatus } = await import("../src/own/repository.ts");
const { changeOwnMemory, readOwnMemory } = await import("../src/own/memory.ts");
const { choicesOf, setChoices } = await import("../src/own/choice.ts");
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

test("the memory alone goes to a static host, and what an upload that was cut short put there goes and waits", async () => {
  const user = await brian();
  const { me, keyFile, key } = user;
  await publish(me, keyFile);
  const waits = await post(user, "Waits");
  host.before = (step) => {
    if (step === "put index.json") throw new Error("the disk is full");
  };
  await assert.rejects(publish(me, keyFile), /the disk is full/);
  assert.ok(inFolder(key).includes(`${waits.id}/1.txt`));
  host.before = () => undefined;
  host.steps = [];
  const { state } = await publishMemory(me, keyFile);
  assert.deepEqual(host.steps, ["put private-memory.txt", `delete ${waits.id}/1.txt`]);
  assertWhole(key);
  assert.deepEqual([state.changes.map((c) => c.path), state.unpushed], [[`${key}/${waits.id}/1.txt`], 0]);
  await publish(me, keyFile);
  assert.ok(inFolder(key).includes(`${waits.id}/1.txt`));
  assertWhole(key);
});

test("a choice that went out alone reaches another computer with its next publish, and is not undone", async (t) => {
  const user = await brian();
  await setChoices(user.me, user.identity, { publishes: "at-once" });
  await publish(user.me, user.keyFile);
  const there = { ...user, ...(await computer(user.keyFile)) };
  const when = async (who: { me: string }) => (await choicesOf(who.me, user.identity)).publishes;
  assert.equal(await when(there), "at-once");

  // The index stays the same, so nothing but the memory tells the other computer.
  await setChoices(user.me, user.identity, { publishes: "on-demand" });
  await publishMemory(user.me, user.keyFile);
  // As a fetch does, so the rest of this memory is the later one: a publish gives its own the next whole second.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 5000 });
  await changeOwnMemory(there.me, user.identity, (parts) => new Map([...parts, ["preferences", { look: "dark" }]]));
  const { id } = await post(there, "From the other one");
  const { state, pushed } = await publish(there.me, there.keyFile);
  assert.deepEqual([pushed, state.chosenElsewhere, state.changes, state.unpushed], [true, "on-demand", [], 0]);
  assert.equal(await when(there), "on-demand");
  assert.ok(inFolder(user.key).includes(`${id}/1.txt`), "what was done before it was known goes out");
  assertWhole(user.key);
  const third = await computer(user.keyFile);
  assert.equal(await when(third), "on-demand", "the host has it");
  const { parts } = await readOwnMemory(third.me, user.key, await encryptionOf(user.identity));
  assert.deepEqual(parts.get("preferences"), { look: "dark" });

  // The first is refused by now, because there is a post that it does not have, and keeps its choice.
  await assert.rejects(publish(user.me, user.keyFile), /published from another computer since/);
  assert.equal(await when(user), "on-demand");
});

test("a memory alone, also of a profile, takes the one that another computer put there", async () => {
  for (const send of [publishMemory, publishProfile]) {
    const user = await brian();
    const other = await computer(user.keyFile);
    await setChoices(user.me, user.identity, { publishes: "at-once" });
    await publishMemory(user.me, user.keyFile);
    const { checks } = await repositoryTest.run({ meDir: other.me, keyFile: other.keyFile } as never);
    assert.match(checks.map((c) => c.detail).join("\n"), /private memory there is newer\. Your next publish takes it/);
    const { state } = await send(other.me, other.keyFile);
    assert.equal(state.chosenElsewhere, "at-once");
    // The first has the same index as before, and takes the memory back in the same way.
    host.steps = [];
    assert.equal((await publishMemory(user.me, user.keyFile)).state.chosenElsewhere, undefined);
    assert.deepEqual(host.steps, ["put private-memory.txt"], "one upload");
    assertWhole(user.key);
  }
});

test("a computer whose own memory cannot be used does not put an older one over that of another", async () => {
  const user = await brian();
  const other = await computer(user.keyFile);
  await setChoices(user.me, user.identity, { publishes: "at-once" });
  await publishMemory(user.me, user.keyFile);
  const file = path.join(host.folder, user.key, "private-memory.txt");
  const there = fs.readFileSync(file);
  fs.writeFileSync(path.join(other.me, user.key, "private-memory.txt"), "not a memory");
  await post({ ...user, ...other }, "x");
  await assert.rejects(publish(other.me, other.keyFile), /another computer published your private memory since/);
  assert.deepEqual(fs.readFileSync(file), there);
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
