/** What git is asked to do when a repository is large, a host is slow, or a run before was stopped. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { changes, clone, commit, push, signInHint, update } from "../src/git.ts";
import { removeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { refreshConnections } from "../src/connections.ts";
import {
  emptyRepo,
  git,
  type NewUser,
  newUser,
  notOnWindows,
  publishedUser,
  publishProfile,
  remoteFiles,
  tempDir,
} from "./helpers.ts";

const AUTHOR = { name: "philLapsley", email: "phil@nntp2.invalid" };

test("any number of files is listed and committed", () => {
  const dir = emptyRepo();
  // More than 2 MB of paths, which is over what the arguments of a program can hold on macOS and Linux.
  const deep = path.join("tree", ...["a", "b", "c", "d"].map((c) => c.repeat(200)));
  fs.mkdirSync(path.join(dir, deep), { recursive: true });
  for (let i = 0; i < 2600; i++) fs.writeFileSync(path.join(dir, deep, `${i}.txt`), "");
  const changed = changes(dir, ["tree"]);
  assert.equal(changed.length, 2600);
  commit(
    dir,
    changed.map((c) => c.path),
    "many",
    AUTHOR,
  );
  assert.deepEqual(changes(dir, ["tree"]), []);
  assert.equal(git(dir, "log", "--format=%an %ae").trim(), "philLapsley phil@nntp2.invalid");
});

test("a commit takes only the paths it is given, whatever else is staged", () => {
  const dir = emptyRepo();
  // Windows allows no `*` in a name, and `[mo]ther` is a pattern too, which matches `other`.
  const pattern = process.platform === "win32" ? "[mo]ther" : "*";
  for (const name of ["mine", pattern, "other"]) fs.writeFileSync(path.join(dir, name), "x");
  git(dir, "add", "other");
  commit(dir, [pattern], "one", AUTHOR);
  assert.equal(git(dir, "ls-tree", "--name-only", "HEAD"), `${pattern}\n`, "a name is never a pattern");
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "other\n");
});

/** Makes a publish stop between staging and the commit. */
async function stoppedPublish(user: NewUser): Promise<void> {
  const hook = path.join(user.me, ".git", "hooks", "prepare-commit-msg");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  await assert.rejects(publish(user.me, user.keyFile), /commit/);
  fs.rmSync(hook);
}

test("a publish that was stopped after a removal was staged is finished by the next one", async () => {
  const user = await newUser("philLapsley");
  const key = await writeOwnPost(user.me, user.identity, { text: "x", images: [] });
  await publish(user.me, user.keyFile);
  await removeOwnItem(user.me, user.identity, key.id);
  await stoppedPublish(user);

  const { state } = await publish(user.me, user.keyFile);
  assert.deepEqual(state.changes, []);
  assert.ok(!remoteFiles(user.url, user.me).some((f) => f.includes(key.id)));
});

test("a post that was staged by a stopped publish and then removed is nothing to publish", async () => {
  const user = await newUser("philLapsley");
  await publish(user.me, user.keyFile);
  const key = await writeOwnPost(user.me, user.identity, { text: "x", images: [] });
  await stoppedPublish(user);
  await removeOwnItem(user.me, user.identity, key.id);

  assert.deepEqual((await publishState(user.me, user.keyFile)).changes, []);
  await publish(user.me, user.keyFile);
  const sent = git(user.url, "show", "--format=", "--name-only", "main").trim();
  assert.equal(sent, `${user.identity.publicKey}/private-memory.txt`, "nothing but the memory");
});

test("a change that was staged by a stopped publish and then undone is nothing to commit", () => {
  const dir = emptyRepo();
  const file = path.join(dir, "a");
  fs.writeFileSync(file, "1");
  commit(dir, ["a"], "one", AUTHOR);
  fs.writeFileSync(file, "2");
  git(dir, "add", "a");
  fs.writeFileSync(file, "1");
  commit(dir, ["a"], "two", AUTHOR);
  assert.deepEqual(changes(dir, ["a"]), []);
  assert.equal(git(dir, "log", "--format=%s"), "one\n");
});

for (const old of ["deleted", "kept"] as const) {
  test(`a fetch follows a renamed default branch when the old one is ${old}`, async () => {
    const brian = await publishedUser("brianKantor");
    const connection = {
      publicKey: brian.identity.publicKey,
      type: "pull",
      location: brian.url,
      alias: "brian",
      others: [],
    };
    const dir = tempDir("connections");
    await refreshConnections(dir, [connection]);
    git(brian.url, "branch", old === "deleted" ? "-m" : "-c", "main", "trunk");
    git(brian.url, "symbolic-ref", "HEAD", "refs/heads/trunk");
    fs.writeFileSync(path.join(brian.work, "new"), "new");
    git(brian.work, "add", "new");
    git(brian.work, "commit", "-qm", "new");
    git(brian.work, "push", "-q", "origin", "main:trunk");

    const { connections } = await refreshConnections(dir, [connection]);
    assert.deepEqual(connections[0]?.warnings, []);
    assert.equal(fs.readFileSync(path.join(dir, "brian", "new"), "utf8"), "new");
  });
}

test("a repository that lost its default branch is a warning, and the copy stays", async () => {
  const brian = await publishedUser("brianKantor");
  const copy = path.join(tempDir("copy"), "brian");
  await clone(brian.url, copy);
  git(brian.url, "branch", "-m", "main", "trunk");
  // Renaming a branch takes `HEAD` along, and deleting the default one does not.
  git(brian.url, "symbolic-ref", "HEAD", "refs/heads/main");
  await assert.rejects(update(copy), /no default branch any more/);
  assert.ok(fs.existsSync(path.join(copy, brian.identity.publicKey, "profile.txt")));
  // The branch in the settings is still read.
  await update(copy, "trunk");
});

test("a repository that was empty when it was copied is filled by a later fetch", async () => {
  const brian = await publishedUser("brianKantor");
  const url = tempDir("empty");
  git(url, "init", "-q", "--bare", "-b", "main");
  const copy = path.join(tempDir("copy"), "brian");
  await clone(url, copy);
  await update(copy);
  git(brian.work, "remote", "set-url", "origin", url);
  await publishProfile(brian, "brianKantor", "a later profile");
  await update(copy);
  assert.ok(fs.existsSync(path.join(copy, brian.identity.publicKey, "profile.txt")));
});

const MINUTE = 60_000;

/**
 * An SSH host that waits until it is told to go on, and a clock that only
 * `tick` moves. `say` makes the host print a line, and waits until it has.
 */
function slowHost(t: TestContext) {
  const bin = tempDir("bin");
  const [started, line, go] = ["started", "line", "go"].map((n) => path.join(bin, n)) as [string, string, string];
  const script = `#!/bin/bash
touch '${started}'
while [ ! -e '${go}' ]; do
  if [ -e '${line}' ]; then echo "remote: Counting objects:  50% (1/2)" >&2; rm '${line}'; fi
  sleep 0.02
done
eval "\${@: -1}"
`;
  fs.writeFileSync(path.join(bin, "ssh-stand-in"), script, { mode: 0o755 });
  const set = { GIT_SSH_COMMAND: path.join(bin, "ssh-stand-in"), GIT_SSH_VARIANT: "ssh" };
  const before = Object.keys(set).map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, set);
  const real = setTimeout;
  const wait = (ms: number) => new Promise((resolve) => real(resolve, ms));
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 500 && !done(); i++) await wait(20);
    assert.ok(done(), "the host did nothing");
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const finish = () => fs.writeFileSync(go, "");
  t.after(() => {
    finish();
    for (const [k, v] of before) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  return {
    started: () => until(() => fs.existsSync(started)),
    say: async () => {
      fs.writeFileSync(line, "");
      await until(() => !fs.existsSync(line));
      // For what was printed to arrive here.
      await wait(200);
    },
    tick: (ms: number) => t.mock.timers.tick(ms),
    finish,
  };
}

test(
  "a clone goes on for as long as something comes",
  notOnWindows("the stand-in for an SSH host is a bash script"),
  async (t) => {
    const brian = await publishedUser("brianKantor");
    const host = slowHost(t);
    const copy = path.join(tempDir("copy"), "brian");
    const cloning = clone(`ssh://stand-in${brian.url}`, copy);
    await host.started();
    for (let i = 0; i < 4; i++) {
      host.tick(1.5 * MINUTE);
      await host.say();
    }
    host.finish();
    await cloning;
    assert.ok(fs.existsSync(path.join(copy, brian.identity.publicKey, "profile.txt")));
  },
);

test(
  "a clone that stops says so, and so does one that never ends",
  notOnWindows("the stand-in for an SSH host is a bash script"),
  async (t) => {
    const brian = await publishedUser("brianKantor");
    const host = slowHost(t);
    const cloning = () => clone(`ssh://stand-in${brian.url}`, path.join(tempDir("copy"), "brian"));
    const silent = assert.rejects(cloning(), { message: "timed out: nothing came for 2 minutes" });
    await host.started();
    host.tick(2 * MINUTE);
    await silent;

    const endless = assert.rejects(cloning(), { message: "timed out: it was not done after 30 minutes" });
    for (let i = 0; i < 20; i++) {
      await host.say();
      host.tick(1.5 * MINUTE);
    }
    await endless;
  },
);

test(
  "a push may take longer than a minute",
  notOnWindows("the stand-in for an SSH host is a bash script"),
  async (t) => {
    const user = await newUser("philLapsley");
    await publish(user.me, user.keyFile);
    git(user.me, "commit", "-q", "--allow-empty", "-m", "more");
    git(user.me, "remote", "set-url", "origin", `ssh://stand-in${user.url}`);
    const host = slowHost(t);
    const tip = git(user.me, "rev-parse", "HEAD").trim();
    const pushing = push(user.me, tip);
    await host.started();
    host.tick(10 * MINUTE);
    host.finish();
    await pushing;
    assert.equal(git(user.url, "rev-parse", "main").trim(), tip);
  },
);

test(
  "what git says went wrong has no progress in it",
  notOnWindows("the stand-in for an SSH host is a bash script"),
  async (t) => {
    const host = slowHost(t);
    const missing = path.join(tempDir("missing"), "none");
    const failing = assert.rejects(clone(`ssh://stand-in${missing}`, path.join(tempDir("copy"), "x")), (e: Error) => {
      assert.match(e.message, /does not appear to be a git repository/);
      assert.doesNotMatch(e.message, /50%/);
      return true;
    });
    await host.started();
    await host.say();
    host.finish();
    await failing;
  },
);

test("a push that git could not sign in for says what signs in at that host", () => {
  const failed = (host: string) => `fatal: could not read Username for 'https://${host}': terminal prompts disabled`;
  assert.match(signInHint(failed("github.com")), /gh auth login/);
  const codeberg = signInHint(failed("codeberg.org"));
  assert.match(codeberg, /not signed in to codeberg\.org/);
  assert.match(codeberg, /nntp2 sign-in set codeberg\.org/);
  assert.match(codeberg, /SSH key/);
  assert.doesNotMatch(codeberg, /gh auth/);
  assert.equal(signInHint("fatal: the remote end hung up"), "");
});
