/** Commits that a publish made and could not push: what the next publish does with them, and what is said of them. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { editOwnItem, removeOwnItem, writeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { patience, sending } from "../src/own/lock.ts";
import { updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishProfile, publishState } from "../src/own/publish.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate, reactionRemove } from "../src/verbs/reaction.ts";
import type { Paths, Verb } from "../src/verbs/verb.ts";
import { git, type NewUser, newUser, remoteFiles, setUpUser, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const head = (dir: string) => git(dir, "rev-parse", "HEAD").trim();
const onHost = (user: NewUser) => git(user.url, "rev-parse", "main").trim();
const count = (dir: string) => Number(git(dir, "rev-list", "--count", "HEAD"));

/** Runs the host out of reach for a push, and for a fetch too with `all`, until `back` is called. */
function cutOff(user: NewUser, all = false) {
  if (all) git(user.me, "remote", "set-url", "origin", "/nowhere");
  else git(user.me, "remote", "set-url", "--push", "origin", "/nowhere");
  return {
    back: () =>
      all
        ? git(user.me, "remote", "set-url", "origin", user.url)
        : git(user.me, "config", "--unset", "remote.origin.pushurl"),
  };
}

/** Publishes with a push that fails. Gives the commit that was left. */
async function failedPublish(user: NewUser): Promise<string> {
  const host = cutOff(user);
  await assert.rejects(publish(user.me, user.keyFile), /the push failed/);
  host.back();
  return head(user.me);
}

/** Has the host get `commit` without this computer hearing of it, as when the answer to a push is lost. */
const arrives = (user: NewUser, commit: string) => git(user.url, "fetch", "-q", user.me, `+${commit}:refs/heads/main`);

/** Whether any object that the host was sent has `text` in it, reachable or not. */
function wasSent(user: NewUser, text: string): boolean {
  const all = ["cat-file", "--batch-all-objects", "--batch"];
  const run = spawnSync("git", ["-C", user.url, ...all], { encoding: "latin1", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.includes(text);
}

const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});
const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

test("what was removed or replaced after a push failed is never sent", async () => {
  const user = await setUpUser("philLapsley");
  const { me, keyFile, identity, url } = user;
  const published = await writeOwnItem(me, identity, { body: bytes("stays") });
  await publish(me, keyFile);
  const before = onHost(user);
  const gone = await writeOwnPost(me, identity, { text: "regretted", images: [{ bytes: IMAGES.png, alt: "" }] });
  await editOwnItem(me, identity, published.id, { body: bytes("bad edit") });
  const kept = await writeOwnItem(me, identity, { body: bytes("kept") });
  await failedPublish(user);
  await removeOwnItem(me, identity, gone.id);
  fs.rmSync(path.join(me, identity.publicKey, published.id, "2.txt"));
  await writeOwnItem(me, identity, { body: bytes("new") });

  const { pushed, state } = await publish(me, keyFile);
  assert.deepEqual([pushed, state.changes, state.unpushed, state.discards], [true, [], 0, []]);
  assert.equal(git(url, "rev-parse", "main^").trim(), before, "one commit, after the one that was there");
  for (const text of ["regretted", "bad edit", gone.id]) assert.ok(!wasSent(user, text), text);
  assert.ok(!remoteFiles(url, me).some((f) => f.includes("/files/")));
  assert.ok(remoteFiles(url, me).some((f) => f.includes(kept.id)));
  assert.equal(git(me, "status", "--porcelain"), "");
});

test("several publishes that failed go out as one commit, the first publish too", async () => {
  const user = await newUser("philLapsley");
  for (const text of ["one", "two", "three"]) {
    await writeOwnItem(user.me, user.identity, { body: bytes(text) });
    await failedPublish(user);
  }
  assert.equal(count(user.me), 1);
  await publish(user.me, user.keyFile);
  assert.equal(git(user.url, "rev-list", "--count", "main").trim(), "1");
  assert.equal(remoteFiles(user.url, user.me).filter((f) => f.endsWith("/1.txt")).length, 3);
});

test("with everything in it removed, a commit that did not arrive is dropped, and only the memory is sent", async () => {
  const user = await setUpUser("philLapsley");
  const before = onHost(user);
  const key = await writeOwnItem(user.me, user.identity, { body: bytes("regretted") });
  await failedPublish(user);
  await removeOwnItem(user.me, user.identity, key.id);
  const { pushed, state } = await publish(user.me, user.keyFile);
  assert.deepEqual([pushed, state.changes, state.unpushed], [true, [], 0]);
  assert.deepEqual([head(user.me), git(user.url, "rev-parse", "main^").trim()], [onHost(user), before]);
  assert.equal(
    git(user.url, "diff", "--name-only", before, "main").trim(),
    `${user.identity.publicKey}/private-memory.txt`,
  );
  assert.ok(!wasSent(user, "regretted"));
});

test("a commit that did arrive stays, and what was removed since is a commit after it", async () => {
  const user = await setUpUser("philLapsley");
  const key = await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  const sent = await failedPublish(user);
  arrives(user, sent);
  await removeOwnItem(user.me, user.identity, key.id);
  await publish(user.me, user.keyFile);
  assert.equal(git(user.url, "rev-parse", "main^").trim(), sent);
  assert.ok(!remoteFiles(user.url, user.me).some((f) => f.includes(key.id)));

  // With nothing to add, only the memory is sent, in a commit after it.
  await writeOwnItem(user.me, user.identity, { body: bytes("y") });
  const again = await failedPublish(user);
  arrives(user, again);
  const { pushed, state } = await publish(user.me, user.keyFile);
  assert.deepEqual([pushed, state.unpushed, head(user.me)], [true, 0, onHost(user)]);
  assert.equal(git(user.url, "rev-parse", "main^").trim(), again);
  assert.equal(
    git(user.url, "diff", "--name-only", again, "main").trim(),
    `${user.identity.publicKey}/private-memory.txt`,
  );
});

for (const only of [undefined, "profile"] as const) {
  test(`with the host out of reach, nothing is committed or replaced (${only ?? "everything"})`, async () => {
    const user = await setUpUser("philLapsley");
    const key = await writeOwnItem(user.me, user.identity, { body: bytes("x") });
    const left = await failedPublish(user);
    await removeOwnItem(user.me, user.identity, key.id);
    await updateOwnProfile(user.me, user.identity, { bio: "new" });
    const host = cutOff(user, true);
    await assert.rejects(
      publish(user.me, user.keyFile, undefined, undefined, only),
      /^Error: (nothing was|your profile was not) published: an earlier publish may have arrived\. This needs the network/,
    );
    assert.equal(head(user.me), left);
    host.back();
    // It may well have arrived, and is then kept.
    arrives(user, left);
    await publish(user.me, user.keyFile, undefined, undefined, only);
    assert.equal(git(user.url, "rev-parse", "main^").trim(), left);
  });
}

test("with commits on the host that are not here, what waits goes after them, and nothing of either is lost", async () => {
  for (const after of ["what this computer knows", "what it sent"]) {
    const user = await setUpUser("philLapsley");
    const { id } = await writeOwnItem(user.me, user.identity, { body: bytes("x") });
    const left = await failedPublish(user);
    if (after === "what it sent") arrives(user, left);
    const other = path.join(tempDir("other"), "me");
    git(user.url, "clone", "-q", user.url, other);
    git(other, "commit", "-q", "--allow-empty", "-m", "theirs");
    git(other, "push", "-q");
    const theirs = onHost(user);
    assert.equal((await publish(user.me, user.keyFile)).pushed, true, after);
    assert.equal(head(user.me), onHost(user), after);
    assert.equal(git(user.url, "merge-base", "main", theirs).trim(), theirs, after);
    assert.match(git(user.url, "ls-tree", "-r", "--name-only", "main"), new RegExp(id), after);
  }
});

test("a commit that arrives after it was replaced is kept, and what replaced it goes after it", async () => {
  const user = await setUpUser("philLapsley");
  const key = await writeOwnItem(user.me, user.identity, { body: bytes("late") });
  const late = await failedPublish(user);
  await removeOwnItem(user.me, user.identity, key.id);
  await writeOwnItem(user.me, user.identity, { body: bytes("next") });
  await failedPublish(user);
  arrives(user, late);

  await publish(user.me, user.keyFile);
  assert.equal(git(user.url, "rev-parse", "main^").trim(), late);
  assert.ok(!remoteFiles(user.url, user.me).some((f) => f.includes(key.id)));
  assert.equal((await publishState(user.me, user.keyFile)).unpushed, 0);
});

test("a commit that was on the host once is never replaced, also when the host went back", async () => {
  const user = await setUpUser("philLapsley");
  const first = onHost(user);
  await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  await publish(user.me, user.keyFile);
  const second = onHost(user);
  git(user.url, "update-ref", "refs/heads/main", first);
  await writeOwnItem(user.me, user.identity, { body: bytes("y") });
  await failedPublish(user);
  await publish(user.me, user.keyFile);
  assert.deepEqual(git(user.url, "rev-list", "main").trim().split("\n").slice(1), [second, first]);
});

test("the profile takes what an earlier publish had along, without what was removed since or written since", async () => {
  const user = await setUpUser("philLapsley");
  const { me, keyFile, identity } = user;
  const gone = await writeOwnItem(me, identity, { body: bytes("regretted") });
  const kept = await writeOwnItem(me, identity, { body: bytes("kept") });
  await failedPublish(user);
  await removeOwnItem(me, identity, gone.id);
  const waits = await writeOwnItem(me, identity, { body: bytes("waits") });
  // With no change to the profile, as "Try again" does.
  await publishProfile(me, keyFile);
  const index = git(user.url, "show", `main:${identity.publicKey}/index.json`);
  for (const [key, there] of [
    [gone, false],
    [kept, true],
    [waits, false],
  ] as const) {
    assert.equal(
      remoteFiles(user.url, me).some((f) => f.includes(key.id)),
      there,
    );
    assert.equal(index.includes(key.id), there);
  }
  assert.ok(!wasSent(user, "regretted") && !wasSent(user, gone.id));
  assert.deepEqual(
    (await publishState(me, keyFile)).changes.map((c) => [c.kind, c.path.split("/")[1]]),
    [["new", waits.id]],
  );
});

test("what is staged or committed by hand outside the user's tree is as it was", async () => {
  const user = await setUpUser("philLapsley");
  fs.writeFileSync(path.join(user.me, "README"), "by hand");
  git(user.me, "add", "README");
  git(user.me, "commit", "-qm", "by hand");
  fs.writeFileSync(path.join(user.me, "notes"), "staged");
  git(user.me, "add", "notes");
  await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  await publish(user.me, user.keyFile);
  assert.ok(remoteFiles(user.url, user.me).includes("README"));
  assert.equal(git(user.me, "status", "--porcelain"), "A  notes\n");
});

test("one publish waits for another to be sent, and is refused when that takes too long", async (t: TestContext) => {
  const user = await setUpUser("philLapsley");
  const limit = patience.limit;
  t.after(() => (patience.limit = limit));
  const [held, go] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const first = sending(user.me, () => {
    held.resolve();
    return go.promise;
  });
  await held.promise;
  patience.limit = 50;
  await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  const before = head(user.me);
  await assert.rejects(publish(user.me, user.keyFile), /Another publish of yours is still running/);
  assert.equal(head(user.me), before);
  patience.limit = limit;
  const second = publish(user.me, user.keyFile);
  go.resolve();
  await first;
  assert.equal((await second).pushed, true);
});

test("removing says whether it was published, for every state that it can be in", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const post = async (text: string) => (await run(postCreate, paths, { text })).key;
  const sentNow = async (key: string) => {
    const { threads } = await run(feedShow, paths);
    return threads.find((t) => t.item?.key.startsWith(key.slice(0, -1)))?.item?.sent;
  };
  const whole = (key: string) => key.slice(0, -2);

  const [published, edited] = [await post("published"), await post("edited")];
  await run(reactionCreate, paths, { ref: edited, emoji: "👍" });
  await publish(user.me, user.keyFile);
  const unsure = await post("unsure");
  await run(reactionCreate, paths, { ref: edited, emoji: "🎉" });
  await failedPublish(user);
  const never = await post("never");
  await run(reactionCreate, paths, { ref: edited, emoji: "🔥" });
  await run(itemEdit, paths, { ref: whole(edited), text: "edited again" });

  for (const [key, sent] of [
    [published, "yes"],
    [edited, "yes"],
    [unsure, "maybe"],
    [never, "no"],
  ] as const) {
    assert.equal(await sentNow(key), sent);
  }
  assert.equal((await run(itemRemove, paths, { ref: `${whole(edited)}/2` })).sent, "no", "that version");
  for (const [emoji, sent] of [
    ["👍", "yes"],
    ["🎉", "maybe"],
    ["🔥", "no"],
  ]) {
    assert.equal((await run(reactionRemove, paths, { ref: edited, emoji })).sent, sent);
  }
  for (const [key, sent] of [
    [published, "yes"],
    [edited, "yes"],
    [unsure, "maybe"],
    [never, "no"],
  ] as const) {
    assert.equal((await run(itemRemove, paths, { ref: whole(key) })).sent, sent);
  }
});
