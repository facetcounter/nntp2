/** A publish to a static host that stops half way. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { assertWhole, brian, host, post } from "./statichost.ts";

const { removeOwnItem } = await import("../src/own/items.ts");
const { publish, publishState } = await import("../src/own/publish.ts");
const { git, tempDir } = await import("./helpers.ts");
const { IMAGES } = await import("./images.ts");

test("a publish that stops at any step is finished by the next one", async () => {
  // As many steps as this publish has: two posts and an image are put, then the index, then two are deleted.
  const user = await brian();
  const { key } = user;
  const old = await post(user, "Old", [IMAGES.gif]);
  await publish(user.me, user.keyFile);
  await removeOwnItem(user.me, user.identity, old.id);
  await post(user, "New", [IMAGES.png]);
  const second = await post(user, "Newer");
  const start = host.folder;
  for (let stop = 0; stop < 6; stop++) {
    // Each from the same start.
    host.folder = tempDir("public");
    fs.cpSync(start, host.folder, { recursive: true });
    const me = path.join(tempDir("ws"), "me");
    fs.cpSync(user.me, me, { recursive: true });
    git(me, "config", "remote.origin.nntp2-directory", host.folder);
    const keyFile = path.join(me, "identity.key");
    let left = stop;
    host.before = () => {
      if (left-- <= 0) throw new Error("the disk is full");
    };
    await assert.rejects(publish(me, keyFile), /the upload failed: the disk is full\n.*publish" again/);
    host.before = () => undefined;
    assert.equal((await publishState(me, keyFile)).unpushed, 1, `stopped at ${stop}`);
    // Removed since, so it must not stay, whether or not it had arrived.
    if (stop % 2 === 1) await removeOwnItem(me, user.identity, second.id);
    const { state } = await publish(me, keyFile);
    assert.equal(state.unpushed, 0);
    assertWhole(key);
    assert.equal(fs.existsSync(path.join(host.folder, key, second.id)), stop % 2 === 0);
    assert.equal(fs.existsSync(path.join(host.folder, key, old.id)), false);
  }
});
