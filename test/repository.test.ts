import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pushUrl, remoteUrl } from "../src/git.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { publish } from "../src/own/publish.ts";
import { initRepository, ownStatus } from "../src/own/repository.ts";
import { FORMAT } from "../src/signed.ts";
import { identityCreate, identitySet } from "../src/verbs/identity.ts";
import { repositoryChanges, repositoryInit, repositoryPublish } from "../src/verbs/repository.ts";
import { Refused } from "../src/verbs/verb.ts";
import { emptyRepo, git, newUser, publishedUser, remoteFiles, signedAt, tempDir } from "./helpers.ts";

test("the status names other profiles that are committed, until their removal is committed", async () => {
  const user = await newUser("brianKantor");
  const other = await newUser("philLapsley");
  const key = other.identity.publicKey;
  const others = async () => (await ownStatus(user.me, user.keyFile)).otherProfiles;
  await publish(user.me, user.keyFile);
  assert.equal(await others(), undefined);

  fs.cpSync(path.join(other.me, key), path.join(user.me, key), { recursive: true });
  const invalid = "a".repeat(64);
  fs.mkdirSync(path.join(user.me, invalid));
  fs.writeFileSync(path.join(user.me, invalid, "profile.txt"), "not a profile");
  assert.equal(await others(), undefined, "what is not committed is not published");

  git(user.me, "add", key, invalid);
  git(user.me, "commit", "-qm", "another user");
  assert.deepEqual(await others(), [key], "an invalid profile stops no one");
  fs.writeFileSync(path.join(user.me, key, "profile.txt"), await signedAt(other.identity, FORMAT + 1, []));
  git(user.me, "commit", "-qam", "upgraded");
  assert.deepEqual(await others(), [key], "one in a newer format does");

  fs.rmSync(path.join(user.me, key), { recursive: true });
  await publish(user.me, user.keyFile);
  assert.deepEqual(await others(), [key], "a publish does not commit the removal");

  git(user.me, "rm", "-rq", key);
  git(user.me, "commit", "-qm", "remove");
  assert.equal(await others(), undefined);
});

test("the status names the key that a clone belongs to, until the key file is that one", async () => {
  const brian = await publishedUser("brianKantor");
  const owner = brian.identity.publicKey;
  const me = path.join(tempDir("ws"), "me");
  const keyFile = path.join(me, "identity.key");
  const cloned = await initRepository(me, keyFile, { location: brian.url });
  assert.deepEqual([cloned.stage, cloned.committedKey, cloned.publicKey], ["no-key", owner, undefined]);

  const elsewhere = path.join(tempDir("key"), "identity.key");
  const other = await createKeyFile(emptyRepo(), elsewhere);
  const wrong = await ownStatus(me, elsewhere);
  assert.deepEqual([wrong.stage, wrong.committedKey, wrong.publicKey], ["wrong-key", owner, other.publicKey]);

  fs.writeFileSync(keyFile, brian.identity.secret);
  const right = await ownStatus(me, keyFile);
  assert.deepEqual([right.stage, right.committedKey], ["ready", undefined]);
  fs.rmSync(path.join(me, owner, "profile.txt"));
  const noProfile = await ownStatus(me, keyFile);
  assert.deepEqual([noProfile.stage, noProfile.committedKey], ["no-profile", undefined]);
});

test("an empty clone belongs to nobody, and neither does one with two users", async () => {
  const me = emptyRepo();
  const missing = path.join(me, "identity.key");
  const empty = await ownStatus(me, missing);
  assert.deepEqual([empty.stage, "committedKey" in empty], ["no-key", false]);
  for (const key of ["a".repeat(64), "b".repeat(64)]) {
    fs.mkdirSync(path.join(me, key));
    // The folder alone says whose it is, whatever is in it.
    fs.writeFileSync(path.join(me, key, "profile.txt"), "not a profile");
    git(me, "add", key);
    git(me, "commit", "-qm", "a tree");
    assert.equal((await ownStatus(me, missing)).committedKey, key.startsWith("a") ? key : undefined);
  }
  await assert.rejects(createKeyFile(me, missing), /holds 2 users' trees/);
  assert.ok(!fs.existsSync(missing));
});

const SSH = "git@github.com:brianKantor/brianKantor-nntp2.git";
const HTTPS = "https://github.com/brianKantor/brianKantor-nntp2.git";

/** Someone with nothing set up. */
function nobody() {
  const workspace = tempDir("ws");
  const meDir = path.join(workspace, "me");
  return {
    workspace,
    paths: { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") },
  };
}

test("repository init reads from one address and publishes to the other", async () => {
  const { paths } = nobody();
  const [read, push] = [tempDir("read"), tempDir("push")];
  for (const dir of [read, push]) git(dir, "init", "-q", "--bare", "-b", "main");
  const status = await repositoryInit.run(paths, repositoryInit.input({ location: read, push: ` ${push} ` }));
  assert.equal(status.location, read);
  assert.deepEqual([remoteUrl(paths.meDir), pushUrl(paths.meDir)], [read, push]);

  await identityCreate.run(paths, undefined);
  await identitySet.run(paths, { handle: "brianKantor" });
  const { hash: shown } = await repositoryChanges.run(paths, undefined);
  assert.equal((await repositoryPublish.run(paths, { confirm: true, shown })).unpushed, 0);
  assert.equal((await repositoryChanges.run(paths, undefined)).unpushed, 0);
  assert.equal(remoteFiles(push, paths.meDir).length, 3);
  assert.deepEqual(remoteFiles(read, paths.meDir), []);
});

test("repository init with one address pushes there too, and sets nothing more", async () => {
  const { paths } = nobody();
  const url = tempDir("remote");
  git(url, "init", "-q", "--bare", "-b", "main");
  await repositoryInit.run(paths, repositoryInit.input({ location: url }));
  assert.deepEqual([remoteUrl(paths.meDir), pushUrl(paths.meDir)], [url, undefined]);
});

test("repository init takes an SSH address on GitHub as the one to push to, and no other alone", () => {
  assert.deepEqual(repositoryInit.input({ location: SSH }), { location: HTTPS, push: SSH });
  for (const location of ["git@gitlab.com:a/b.git", "https://x:ghp_secret@github.com/a/b.git"]) {
    assert.throws(() => repositoryInit.input({ location }), Refused);
  }
});

test("a me/ with an SSH address on GitHub gives the one over HTTPS, and is not changed", async (t) => {
  const user = await newUser("brianKantor");
  // As people who use SSH often have it, which would turn the HTTPS address back.
  const config = path.join(tempDir("config"), "gitconfig");
  fs.writeFileSync(config, '[url "git@github.com:"]\n insteadOf = https://github.com/\n');
  const before = process.env["GIT_CONFIG_GLOBAL"];
  process.env["GIT_CONFIG_GLOBAL"] = config;
  t.after(() => {
    if (before === undefined) delete process.env["GIT_CONFIG_GLOBAL"];
    else process.env["GIT_CONFIG_GLOBAL"] = before;
  });
  const settings = () => fs.readFileSync(path.join(user.me, ".git", "config"), "utf8");
  for (const origin of [SSH, HTTPS, HTTPS.replace("//", "//x-access-token:ghp_secret@")]) {
    git(user.me, "remote", "set-url", "origin", origin);
    const was = settings();
    const status = await ownStatus(user.me, user.keyFile);
    assert.equal(status.location, HTTPS);
    assert.doesNotMatch(JSON.stringify(status), /ghp_secret/);
    assert.equal(settings(), was);
  }
});

test("a me/ with an SSH address on another host has no location, and says which address it is", async () => {
  const user = await newUser("brianKantor");
  git(user.me, "remote", "set-url", "origin", "git@gitlab.com:a/b.git");
  const status = await ownStatus(user.me, user.keyFile);
  assert.deepEqual([status.location, status.unreadableOrigin], [undefined, "git@gitlab.com:a/b.git"]);
  git(user.me, "remote", "remove", "origin");
  const none = await ownStatus(user.me, user.keyFile);
  assert.deepEqual([none.location, none.unreadableOrigin], [undefined, undefined]);
});
