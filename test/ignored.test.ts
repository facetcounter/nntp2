/** Publishing what the user's own git settings ignore: they are for other work, and must not hold back a post. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { assertWhole, brian, inFolder, post } from "./statichost.ts";
import type { NewUser } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const { git, remoteFiles, setUpUser, tempDir } = await import("./helpers.ts");
const { discard } = await import("../src/own/discard.ts");
const { writeOwnPost } = await import("../src/own/items.ts");
const { publish, publishState } = await import("../src/own/publish.ts");
const { formatRef } = await import("../src/ref.ts");

/** Makes git ignore `patterns` in `me/`, as a user's own settings can. */
function ignore(me: string, ...patterns: string[]): void {
  const file = path.join(tempDir("settings"), "ignore");
  fs.writeFileSync(file, patterns.map((p) => `${p}\n`).join(""));
  git(me, "config", "core.excludesFile", file);
}

/** Writes a post with an image, and gives the path of each. */
async function withImage({ me, identity }: NewUser): Promise<string[]> {
  const key = await writeOwnPost(me, identity, { text: "Hello", images: [{ bytes: IMAGES.png, alt: "" }] });
  const [image] = fs.readdirSync(path.join(me, identity.publicKey, "files"));
  return [`${formatRef(key)}.txt`, `${identity.publicKey}/files/${image}`].sort();
}

test("a post and its image that git ignores are shown and published", async () => {
  const user = await setUpUser("philLapsley");
  // A file by its name, and all that is in a directory.
  ignore(user.me, "*.txt", "files/");
  const written = await withImage(user);
  const shown = await publishState(user.me, user.keyFile);
  assert.deepEqual(
    shown.changes.map((c) => [c.path, c.kind]).sort(),
    written.map((file) => [file, "new"]),
  );
  const { state } = await publish(user.me, user.keyFile, undefined, shown.hash);
  const there = remoteFiles(user.url, user.me);
  for (const file of written) assert.ok(there.includes(file), file);
  assert.deepEqual([state.changes, state.unpushed], [[], 0]);
});

test("they reach a static host too", async () => {
  const user = await brian();
  ignore(user.me, "*.png", "*.txt");
  await post(user, "Hello", [IMAGES.png]);
  assert.equal((await publish(user.me, user.keyFile)).pushed, true);
  assertWhole(user.key);
  assert.equal(inFolder(user.key).filter((file) => file.startsWith("files/")).length, 1);
});

test("a key file in the tree that git ignores still stops the publish, and nothing is sent", async () => {
  const user = await setUpUser("philLapsley");
  ignore(user.me, "*.key", "*.png");
  await withImage(user);
  fs.copyFileSync(user.keyFile, path.join(user.me, user.identity.publicKey, "my.key"));
  const now = () => [git(user.me, "rev-parse", "HEAD"), remoteFiles(user.url, user.me)];
  const before = now();
  const { changes } = await publishState(user.me, user.keyFile);
  assert.ok(!changes.some((c) => c.path.endsWith(".key")));
  await assert.rejects(publish(user.me, user.keyFile), /my\.key: the format has no file or directory by this name/);
  assert.deepEqual(now(), before);
});

test("a discard deletes a post that git ignores, and no other file that it ignores", async () => {
  const user = await setUpUser("philLapsley");
  ignore(user.me, "*.txt", "*.png", "notes");
  const written = await withImage(user);
  const notes = path.join(user.me, user.identity.publicKey, "notes");
  fs.writeFileSync(notes, "mine");
  const shown = await publishState(user.me, user.keyFile);
  assert.deepEqual(shown.discards.map((d) => d.path).sort(), written);
  await discard(user.me, user.keyFile, shown.hash);
  assert.deepEqual(
    written.filter((file) => fs.existsSync(path.join(user.me, file))),
    [],
  );
  assert.equal(fs.readFileSync(notes, "utf8"), "mine");
});
