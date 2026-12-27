import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { writeOwnPost } from "../src/own/items.ts";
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

test("when another computer published first, the message does not say that publishing again is enough", async () => {
  const user = await setUpUser("philLapsley");
  const other = path.join(tempDir("other"), "me");
  git(user.url, "clone", "-q", user.url, other);
  await writeOwnPost(other, user.identity, { text: "from the other one", images: [] });
  await publish(other, user.keyFile);

  await writeOwnPost(user.me, user.identity, { text: "from this one", images: [] });
  await assert.rejects(publish(user.me, user.keyFile), (e: Error) => {
    assert.match(e.message, /the push failed: .*\nYour changes are committed\. But your repository has commits/s);
    assert.match(e.message, /Bring this one up to date with git first\./);
    assert.doesNotMatch(e.message, /again to push them/);
    return true;
  });
  await assert.rejects(publish(user.me, user.keyFile), /Bring this one up to date with git first\./);

  // What it says to do works. Both wrote an index, and the next publish makes a new one.
  git(user.me, "pull", "-q", "--rebase", "-X", "theirs");
  const { pushed, state } = await publish(user.me, user.keyFile);
  assert.deepEqual([pushed, state.problems, state.unpushed], [true, [], 0]);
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
