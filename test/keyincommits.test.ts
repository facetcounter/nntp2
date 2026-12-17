import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { blobNames } from "../src/git.ts";
import { newIdentity } from "../src/keys.ts";
import { writeOwnPost } from "../src/own/items.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { git, type NewUser, newUser, tempDir } from "./helpers.ts";

const secretOf = (user: NewUser) => fs.readFileSync(user.keyFile, "utf8").trim();

/** Whether any object at all in the user's remote holds `secret`, reachable or not. */
function wasSent(user: NewUser, secret = secretOf(user)): boolean {
  const run = spawnSync("git", ["-C", user.url, "cat-file", "--batch-all-objects", "--batch"], {
    encoding: "latin1",
    maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.includes(secret);
}

function commitFile(user: NewUser, name = "identity.key"): void {
  git(user.me, "add", "-f", "--", name);
  git(user.me, "commit", "-qm", "oops", "--", name);
}

const post = (user: NewUser, text: string) => writeOwnPost(user.me, user.identity, { text });

/** Publishing refuses with `message`, sends no key and never prints one. Gives the command in the message. */
async function refused(user: NewUser, message: RegExp, secret = secretOf(user)): Promise<string> {
  const { problems } = await publishState(user.me, user.keyFile);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0]!, message);
  const before = git(user.me, "rev-list", "--all");
  await assert.rejects(publish(user.me, user.keyFile), (e: Error) => {
    assert.match(e.message, message);
    assert.ok(!e.message.includes(secret) && !e.message.includes(secretOf(user)), "the secret must not be printed");
    return true;
  });
  assert.equal(git(user.me, "rev-list", "--all"), before, "a refused publish commits nothing");
  assert.ok(!wasSent(user, secret), "the key was sent");
  return /cd '.*$/.exec(problems[0]!)![0];
}

/** Runs a command from a message in some other directory, as a terminal could. */
function runCommand(command: string): void {
  const run = spawnSync("sh", ["-c", command], { cwd: os.tmpdir(), encoding: "utf8" });
  assert.equal(run.status, 0, `${command}: ${run.stderr}`);
}

const NOT_PUBLISHED = /A commit that is not published yet holds your private key/;

for (const published of [false, true]) {
  const when = published ? "after a publish" : "before the first publish";

  for (const removal of ["is not committed", "is committed"]) {
    test(`a key committed ${when} and removed, where the removal ${removal}, is not sent, and the command puts it right`, async () => {
      const made = await newUser("philLapsley");
      // A path that a shell would take apart. Windows allows no `"` in a name.
      const me = path.join(path.dirname(made.me), process.platform === "win32" ? "Phil's own me" : `Phil's "own" me`);
      fs.renameSync(made.me, me);
      const user = { ...made, me, keyFile: path.join(me, "identity.key") };
      if (published) await publish(user.me, user.keyFile);
      await post(user, "First.");
      git(user.me, "add", "-A");
      git(user.me, "commit", "-qm", "by hand");
      commitFile(user);
      git(user.me, "rm", "-q", "--cached", "identity.key");
      if (removal === "is committed") git(user.me, "commit", "-qm", "remove");
      // Changed after the commit by hand, so the index, the commit and the file can all differ.
      fs.appendFileSync(path.join(user.me, ".gitignore"), "notes\n");
      await post(user, "Second.");

      const key = fs.readFileSync(user.keyFile);
      runCommand(await refused(user, NOT_PUBLISHED));
      assert.deepEqual(fs.readFileSync(user.keyFile), key);
      const { pushed, state } = await publish(user.me, user.keyFile);
      assert.ok(pushed);
      assert.deepEqual([state.problems, state.warnings, state.changes, state.unpushed], [[], [], [], 0]);
      assert.ok(!wasSent(user));
      const sent = git(user.url, "ls-tree", "-r", "--name-only", "main").split("\n");
      assert.equal(sent.filter((f) => f.endsWith("/1.txt")).length, 2, "both posts are published");
    });
  }
}

test("a repository with nothing but the removed key in it is put right", async () => {
  const user = await newUser("philLapsley");
  commitFile(user);
  git(user.me, "rm", "-q", "--cached", "identity.key");
  runCommand(await refused(user, NOT_PUBLISHED));
  await publish(user.me, user.keyFile);
  assert.ok(!wasSent(user));
});

test("a key committed under another name, or kept outside the content repository, is not sent", async () => {
  const user = await newUser("philLapsley");
  fs.copyFileSync(user.keyFile, path.join(user.me, "backup.txt"));
  commitFile(user, "backup.txt");
  await refused(user, NOT_PUBLISHED);
  const keyFile = path.join(tempDir("key"), "identity.key");
  fs.renameSync(user.keyFile, keyFile);
  await refused({ ...user, keyFile }, NOT_PUBLISHED);
});

test("a key committed with other line endings is not sent", async () => {
  for (const end of ["", "\n", "\r\n"]) {
    const user = await newUser("philLapsley");
    fs.writeFileSync(path.join(user.me, "copy"), secretOf(user) + end);
    commitFile(user, "copy");
    await refused(user, NOT_PUBLISHED);
  }
});

test("an older key that was committed at the key file's path is not sent, even when it was renamed later", async () => {
  for (const renamed of [false, true]) {
    const user = await newUser("philLapsley");
    const older = secretOf(user);
    commitFile(user);
    git(user.me, "mv", "identity.key", "old");
    if (renamed) git(user.me, "commit", "-qm", "rename");
    else git(user.me, "rm", "-qf", "old");
    fs.rmSync(path.join(user.me, "old"), { force: true });
    const identity = await newIdentity();
    fs.writeFileSync(user.keyFile, identity.secret + "\n");
    fs.rmSync(path.join(user.me, user.identity.publicKey), { recursive: true });
    await updateOwnProfile(user.me, identity, { handle: "philLapsley" });
    await refused({ ...user, identity }, NOT_PUBLISHED, older);
  }
});

test("a key that is staged and in no commit is not sent, and the command puts it right", async () => {
  const user = await newUser("philLapsley");
  git(user.me, "add", "-f", "identity.key");
  await assert.rejects(createKeyFile(user.me, path.join(user.me, "identity.key")), /already exists/);
  runCommand(await refused(user, /Git tracks your key file/));
  assert.ok(fs.existsSync(user.keyFile));
  await publish(user.me, user.keyFile);
  assert.ok(!wasSent(user));
});

test("the command does not undo what another computer published", async () => {
  const user = await newUser("philLapsley");
  await publish(user.me, user.keyFile);
  const other = path.join(tempDir("other"), "me");
  git(user.url, "clone", "-q", user.url, other);
  fs.writeFileSync(path.join(other, "theirs"), "x");
  git(other, "add", "-A");
  git(other, "commit", "-qm", "theirs");
  git(other, "push", "-q");
  git(user.me, "fetch", "-q");
  commitFile(user);
  runCommand(await refused(user, NOT_PUBLISHED));
  await post(user, "Mine.");
  // Behind, as before: the push is refused, and nothing of theirs is removed.
  await assert.rejects(publish(user.me, user.keyFile), /the push failed/);
  assert.match(git(user.url, "ls-tree", "--name-only", "main"), /^theirs$/m);
});

test("with no upstream, the command keeps the commits that a branch of origin has", async () => {
  const user = await newUser("philLapsley");
  await publish(user.me, user.keyFile);
  const base = git(user.me, "rev-parse", "HEAD");
  git(user.me, "checkout", "-q", "--no-track", "-b", "try");
  commitFile(user);
  runCommand(await refused(user, NOT_PUBLISHED));
  assert.equal(git(user.me, "rev-parse", "HEAD"), base);
  await post(user, "On a branch.");
  await publish(user.me, user.keyFile);
  assert.equal(git(user.url, "rev-parse", "try^"), base);
  assert.equal(git(user.me, "rev-parse", "--abbrev-ref", "@{upstream}").trim(), "origin/try", "push sets the upstream");
  assert.ok(!wasSent(user));
});

test("a key committed between the first check and the push is not sent", async () => {
  const user = await newUser("philLapsley");
  const hook = path.join(user.me, ".git", "hooks", "post-commit");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(
    hook,
    `#!/bin/sh
unset GIT_INDEX_FILE
rm "$0"
git add -f identity.key && git -c user.name=t -c user.email=t@t commit -qm oops -- identity.key
`,
    { mode: 0o755 },
  );
  await assert.rejects(publish(user.me, user.keyFile), NOT_PUBLISHED);
  assert.match(git(user.me, "log", "--format=%s"), /^oops$/m, "the hook ran");
  assert.ok(!wasSent(user));
});

test("a key that was already published gives a warning, and publishing still works", async () => {
  const user = await newUser("philLapsley");
  commitFile(user);
  git(user.me, "push", "-q", "-u", "origin", "HEAD");
  for (const text of ["Tracked.", "Removed."]) {
    await post(user, text);
    const { state, pushed } = await publish(user.me, user.keyFile);
    assert.ok(pushed);
    assert.equal(state.warnings.length, 1);
    assert.match(state.warnings[0]!, /Your private key has been published/);
    assert.ok(!state.warnings[0]!.includes(secretOf(user)));
    git(user.me, "rm", "-q", "--cached", "--ignore-unmatch", "identity.key");
    if (text === "Tracked.") git(user.me, "commit", "-qm", "remove");
  }
  // A new identity is what the warning asks for, so it does not go on about the old one.
  fs.writeFileSync(user.keyFile, (await newIdentity()).secret + "\n");
  assert.deepEqual((await publishState(user.me, user.keyFile)).warnings, []);
});

test("a list of files longer than 1 MB is searched to the end", async () => {
  const user = await newUser("philLapsley");
  commitFile(user);
  const blob = git(user.me, "hash-object", "-w", ".gitignore").trim();
  const entries = Array.from({ length: 20_000 }, (_, i) => `100644 ${blob}\t${"x".repeat(40)}${i}\n`).join("");
  const run = spawnSync("git", ["-C", user.me, "update-index", "--index-info"], { input: entries });
  assert.equal(run.status, 0);
  git(user.me, "rm", "-q", "--cached", "identity.key");
  git(user.me, "commit", "-qm", "many");
  await refused(user, NOT_PUBLISHED);
});

test("when git fails while it searches, nothing is published", async () => {
  const user = await newUser("philLapsley");
  commitFile(user);
  const tree = git(user.me, "rev-parse", "HEAD^{tree}").trim();
  git(user.me, "rm", "-q", "--cached", "identity.key");
  git(user.me, "commit", "-qm", "remove", "--allow-empty");
  fs.rmSync(path.join(user.me, ".git", "objects", tree.slice(0, 2), tree.slice(2)));
  await assert.rejects(publishState(user.me, user.keyFile), /git .* failed/);
  await assert.rejects(publish(user.me, user.keyFile));
  assert.ok(!wasSent(user));
});

test("a file has the name that git gives it, in both kinds of repository", () => {
  const bytes = Buffer.from("not a key\r\n");
  const names = ["sha1", "sha256"].map((format) => {
    const dir = tempDir(format);
    git(dir, "init", "-q", `--object-format=${format}`);
    fs.writeFileSync(path.join(dir, "file"), bytes);
    return git(dir, "hash-object", "--no-filters", "file").trim();
  });
  assert.deepEqual(blobNames(bytes), names);
});

test("a key file that git does not ignore stops a publish, which commits and sends nothing", async () => {
  const user = await newUser("philLapsley");
  fs.writeFileSync(path.join(user.me, ".gitignore"), "");
  await post(user, "First.");
  const { problems } = await publishState(user.me, user.keyFile);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0]!, /git does not ignore .*identity\.key\. Add it to .*\.gitignore/);
  const before = git(user.me, "rev-list", "--all");
  await assert.rejects(publish(user.me, user.keyFile), /git does not ignore/);
  assert.equal(git(user.me, "rev-list", "--all"), before, "a refused publish commits nothing");
  assert.ok(!wasSent(user));
});

test("a key file that appears while another is made is kept, and the second fails", async (t) => {
  const keyFile = path.join(tempDir("keys"), "brian", "identity.key");
  const other = (await newIdentity()).secret + "\n";
  const mkdir = fsp.mkdir;
  // Another `identity create` writes its key just after this one looked for one.
  t.mock.method(fsp, "mkdir", async (dir: string, options: fs.MakeDirectoryOptions) => {
    const made = await mkdir.call(fsp, dir, options);
    if (dir === path.dirname(keyFile)) fs.writeFileSync(keyFile, other);
    return made;
  });
  await assert.rejects(createKeyFile(tempDir("me"), keyFile), /EEXIST/);
  assert.equal(fs.readFileSync(keyFile, "utf8"), other);
});
