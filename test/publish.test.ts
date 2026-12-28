import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { writeOwnPost } from "../src/own/items.ts";
import { updateOwnProfile } from "../src/own/profile.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { publish, publishProfile, publishState } from "../src/own/publish.ts";
import { emptyRepo, files, git, newUser, notOnWindows, setUpUser, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const hooks = notOnWindows("the hook is a shell script");

test("publish refuses a changed image and one no post uses, and warns about a very large tree", async () => {
  const user = await newUser("philLapsley");
  const dir = path.join(user.me, user.identity.publicKey, "files");
  await writeOwnPost(user.me, user.identity, { text: "x", images: [{ bytes: IMAGES.png, alt: "" }] });
  const [name] = files(user);
  const file = path.join(dir, name!);
  fs.appendFileSync(file, "x");
  await assert.rejects(publish(user.me, user.keyFile), /do not match its name/);
  fs.writeFileSync(file, IMAGES.png);
  assert.deepEqual((await publishState(user.me, user.keyFile)).warnings, []);

  const loose = path.join(dir, `${"0".repeat(64)}.png`);
  fs.writeFileSync(loose, "");
  fs.truncateSync(loose, 500_000_001);
  const state = await publishState(user.me, user.keyFile);
  assert.ok(state.problems.some((p) => p.includes("no post of yours uses this image")));
  assert.match(state.warnings.join(), /comes to 500\.1 MB/);
  fs.rmSync(loose);
  await publish(user.me, user.keyFile);
});

test("when another computer published first, a publish gets that and then sends its own", async () => {
  const user = await setUpUser("philLapsley");
  const other = path.join(tempDir("other"), "me");
  git(user.url, "clone", "-q", user.url, other);
  const theirs = await writeOwnPost(other, user.identity, { text: "from the other one", images: [] });
  await publish(other, user.keyFile);

  const mine = await writeOwnPost(user.me, user.identity, { text: "from this one", images: [] });
  // Both wrote an index, and the publish makes a new one that names both posts.
  const { pushed, state } = await publish(user.me, user.keyFile);
  assert.deepEqual([pushed, state.problems, state.unpushed, state.warnings], [true, [], 0, []]);
  const there = git(user.url, "ls-tree", "-r", "--name-only", "main");
  const index = git(user.url, "show", `main:${user.identity.publicKey}/index.json`);
  for (const { id } of [theirs, mine]) {
    assert.ok(fs.existsSync(path.join(user.me, user.identity.publicKey, id)), id);
    assert.ok(there.includes(`${user.identity.publicKey}/${id}/`) && index.includes(id), id);
  }
});

test("a file that both computers changed stays as it is here, and the publish says so", async () => {
  const user = await setUpUser("philLapsley");
  const other = path.join(tempDir("other"), "me");
  git(user.url, "clone", "-q", user.url, other);
  await updateOwnProfile(other, user.identity, { bio: "from the other one" });
  await publish(other, user.keyFile);

  await updateOwnProfile(user.me, user.identity, { bio: "from this one" });
  const { pushed, state } = await publish(user.me, user.keyFile);
  assert.deepEqual([pushed, state.problems, state.unpushed], [true, [], 0]);
  assert.match(state.warnings.join(), /You changed a file on this computer and on another one: \S+\/profile\.txt\./);
  assert.match(git(user.url, "show", `main:${user.identity.publicKey}/profile.txt`), /from this one/);
});

test("a push that failed because git is not signed in says how to sign in", hooks, async () => {
  const user = await setUpUser("philLapsley");
  await writeOwnPost(user.me, user.identity, { text: "x", images: [] });
  const said = "fatal: could not read Username for 'https://github.com': terminal prompts disabled";
  const hook = path.join(user.me, ".git", "hooks", "pre-push");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, `#!/bin/sh\necho "${said}" >&2\nexit 1\n`, { mode: 0o755 });
  await assert.rejects(publish(user.me, user.keyFile), (e: Error) => {
    assert.match(e.message, /the push failed: .*Run "gh auth login"/s);
    assert.match(e.message, /Run "nntp2 repository publish" again to push them/);
    return true;
  });
});

test("nothing is published without a profile", async () => {
  const me = emptyRepo();
  const keyFile = path.join(me, "identity.key");
  await createKeyFile(me, keyFile);
  await assert.rejects(publish(me, keyFile), /nothing was published:\n {2}you have no profile yet/);
  await assert.rejects(publishProfile(me, keyFile), /your profile was not published:\n {2}you have no profile yet/);
  assert.equal(git(me, "rev-list", "--all", "--count").trim(), "0");
});
