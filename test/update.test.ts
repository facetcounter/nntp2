/** Bringing a copy of the code up to date, in temp clones and never in this checkout. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  appState,
  applyRestart,
  applyUpdate,
  checkForUpdate,
  prepareRestart,
  prepareUpdate,
  UpdateError,
  whyNoRestart,
} from "../src/update.ts";
import { shellHere } from "../src/files.ts";
import { shellWord } from "../src/shell.ts";
import { type Code, codeFrom, git, notOnWindows, tempDir } from "./helpers.ts";

const NO_UPDATE = "the app cannot update itself on Windows";

const LOCK = "package-lock.json";

/** A small tree to update, with packages installed, and with a user's own files beside it. */
function code(): Code {
  const made = codeFrom((dir) => {
    for (const [name, text] of Object.entries({
      "main.ts": "one",
      "old.ts": "old",
      "package.json": '{"version":"1.2.3"}',
      [LOCK]: "lock one",
      "mise.toml": "node 26",
      ".gitignore": "node_modules/\n/me/\n/connections/\n/.update/\n/ignored.txt\n/ignored\n",
    })) {
      fs.writeFileSync(path.join(dir, name), text);
    }
  });
  write(made.root, "node_modules/which", "one");
  write(made.root, "me/identity.key", "secret");
  write(made.root, "connections/brianKantor/profile.txt", "Brian");
  return made;
}

function write(root: string, name: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), text);
}

/** Every file under `root` with its text, but for git's own, and the commit that is checked out. */
function snapshot(root: string): Record<string, string> {
  const all: Record<string, string> = { HEAD: git(root, "rev-parse", "HEAD") };
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name);
    const name = path.relative(root, file);
    if (entry.isFile() && !name.startsWith(`.git${path.sep}`)) all[name] = fs.readFileSync(file, "utf8");
  }
  return all;
}

/**
 * An environment whose only npm is a stand-in. It writes down its arguments,
 * where it ran and the token it was given, then installs or fails.
 */
function fakeNpm(fails = false) {
  const bin = tempDir("bin");
  const file = path.join(bin, "log");
  const install = "mkdir node_modules && cp package-lock.json node_modules/which";
  const fail = 'mkdir node_modules; echo "npm error network no answer" >&2; exit 1';
  fs.writeFileSync(
    path.join(bin, "npm"),
    `#!/bin/sh\necho "$*|$(basename "$PWD")|$NNTP2_GITHUB_TOKEN" >> "${file}"\n${fails ? fail : install}\n`,
    { mode: 0o755 },
  );
  return {
    env: { PATH: `${bin}${path.delimiter}${process.env["PATH"]}`, NNTP2_GITHUB_TOKEN: "the-token" },
    calls: () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""),
  };
}

async function update(root: string, commit: string, env: NodeJS.ProcessEnv = fakeNpm().env): Promise<void> {
  await prepareUpdate(root, commit, env);
  await applyUpdate(root, commit);
}

test("only a check sees what was pushed, and it lists the new commits, newest first, with no merges", async () => {
  const c = code();
  const before = await appState(c.root);
  assert.equal(before.commit, git(c.root, "rev-parse", "HEAD").trim());
  assert.equal(before.origin, c.url);
  assert.deepEqual([before.target, before.blocked, before.checkedAt], [undefined, undefined, undefined]);
  assert.deepEqual([before.updates, before.commands], [[], []]);

  c.push("Second", { "main.ts": "two" });
  git(c.work, "checkout", "-q", "-b", "side", "HEAD~1");
  fs.writeFileSync(path.join(c.work, "side.ts"), "side");
  git(c.work, "add", "-A");
  git(c.work, "commit", "-qm", "On the side\twith a tab");
  git(c.work, "checkout", "-q", "main");
  git(c.work, "merge", "-q", "--no-ff", "-m", "Merge the side", "side");
  git(c.work, "push", "-q", "origin", "main");
  assert.deepEqual(await appState(c.root), before);

  const files = snapshot(c.root);
  const after = await checkForUpdate(c.root);
  assert.deepEqual(after.updates.map((u) => u.subject).sort(), ["On the side\twith a tab", "Second"]);
  assert.equal(after.target, git(c.work, "rev-parse", "HEAD").trim());
  assert.ok(after.checkedAt !== undefined);
  if (process.platform !== "win32") assert.equal(after.blocked, undefined);
  assert.deepEqual(snapshot(c.root), files, "a check changes no file");
});

test("the newest commit is first", async () => {
  const c = code();
  c.push("Second", { "main.ts": "two" });
  c.push("Third", { "main.ts": "three" });
  assert.deepEqual(
    (await checkForUpdate(c.root)).updates.map((u) => u.subject),
    ["Third", "Second"],
  );
});

test("the date of a commit is in UTC, whatever offset its author's computer had", async () => {
  const c = code();
  fs.writeFileSync(path.join(c.work, "main.ts"), "late");
  git(c.work, "commit", "-qam", "Late");
  const tree = git(c.work, "rev-parse", "HEAD^{tree}").trim();
  const parent = git(c.work, "rev-parse", "HEAD~1").trim();
  const raw = [
    `tree ${tree}`,
    `parent ${parent}`,
    "author Brian <b@example.com> 1767366000 -0800",
    "committer Brian <b@example.com> 1767366000 -0800",
    "",
    "Late",
    "",
  ].join("\n");
  const file = path.join(tempDir("commit"), "commit");
  fs.writeFileSync(file, raw);
  const commit = git(c.work, "hash-object", "-t", "commit", "-w", file).trim();
  git(c.work, "reset", "-q", "--hard", commit);
  git(c.work, "push", "-q", "origin", "main");
  assert.equal((await checkForUpdate(c.root)).updates[0]!.date, "2026-01-02T15:00:00.000Z");
});

test("a check that cannot reach origin says so, and a token in its address is not shown", async () => {
  const c = code();
  git(c.root, "remote", "set-url", "origin", path.join(c.url, "gone"));
  await assert.rejects(checkForUpdate(c.root), UpdateError);
  git(c.root, "remote", "set-url", "origin", "https://brian:s3cret@example.com/nntp2.git");
  assert.equal((await appState(c.root)).origin, "https://example.com/nntp2.git");
});

/** Each reason not to update: what is done to the clone once a new version is known. */
const REASONS: Record<string, { blocked: RegExp; does: (c: Code) => void; files?: Record<string, string | null> }> = {
  "no git": { blocked: /not made with git/, does: (c) => fs.rmSync(path.join(c.root, ".git"), { recursive: true }) },
  "no origin": { blocked: /no origin/, does: (c) => git(c.root, "remote", "remove", "origin") },
  "another branch": { blocked: /branch try-1/, does: (c) => git(c.root, "checkout", "-q", "-b", "try-1") },
  "no branch": { blocked: /on no branch/, does: (c) => git(c.root, "checkout", "-q", "--detach") },
  "a changed file": { blocked: /are changed/, does: (c) => write(c.root, "old.ts", "mine") },
  "a staged file": {
    blocked: /are changed/,
    does(c) {
      write(c.root, "mine.ts", "mine");
      git(c.root, "add", "mine.ts");
    },
  },
  "a commit of its own": {
    blocked: /commits of its own/,
    does: (c) => git(c.root, "commit", "-q", "--allow-empty", "-m", "mine"),
  },
  "an ignored file in the way": {
    blocked: /adds ignored\.txt, and ignored\.txt is there already/,
    does: (c) => write(c.root, "ignored.txt", "mine"),
    files: { "ignored.txt": "theirs" },
  },
  "an ignored file where a directory goes": {
    blocked: /adds ignored\/new\.ts, and ignored is there already/,
    does: (c) => write(c.root, "ignored", "mine"),
    files: { "ignored/new.ts": "theirs" },
  },
  "an ignored directory where a file goes": {
    blocked: /adds ignored, and ignored is there already/,
    does: (c) => write(c.root, "ignored/mine.txt", "mine"),
    files: { ignored: "theirs" },
  },
  "another Node": { blocked: /needs other tools/, does: () => undefined, files: { "mise.toml": "node 27" } },
  "another tool": { blocked: /needs other tools/, does: () => undefined, files: { "install/Brewfile": "brew x" } },
};

for (const [name, { blocked, does, files = { "main.ts": "two" } }] of Object.entries(REASONS)) {
  test(`with ${name}, it says why and changes nothing`, async () => {
    const c = code();
    // The files of the user that an update could write over are ignored, so they are pushed by force.
    for (const [file, text] of Object.entries(files)) write(c.work, file, text!);
    git(c.work, "add", "-f", ...Object.keys(files));
    const commit = c.push("New", {});
    await checkForUpdate(c.root);
    does(c);
    const hasGit = fs.existsSync(path.join(c.root, ".git"));
    const before = hasGit ? snapshot(c.root) : undefined;
    const state = await appState(c.root);
    assert.match(state.blocked ?? "", blocked);
    assert.equal(state.version, "1.2.3");
    assert.equal(state.branch, name === "another branch" ? "try-1" : undefined);
    assert.equal(state.apart === true, ["another branch", "no branch", "a commit of its own"].includes(name));
    const npm = fakeNpm();
    await assert.rejects(
      prepareUpdate(c.root, commit, npm.env),
      (e) => e instanceof UpdateError && blocked.test(e.message),
    );
    await assert.rejects(applyUpdate(c.root, commit), UpdateError);
    assert.equal(npm.calls(), "");
    if (before !== undefined) assert.deepEqual(snapshot(c.root), before);
    if (name.startsWith("another ") && name !== "another branch") {
      const ours =
        shellHere() === "sh" ? ["install/install.sh", "npm start"] : ["install\\install.cmd", ".\\start.cmd"];
      assert.deepEqual(state.commands, [`cd ${shellWord(c.root, shellHere())}`, "git pull --ff-only", ...ours]);
    } else assert.deepEqual(state.commands, []);
  });
}

test("a path with a space or a quote in it is quoted in the commands", async () => {
  const c = code();
  const moved = path.join(tempDir("odd"), "my friend's copy");
  fs.renameSync(c.root, moved);
  c.push("New", { "mise.toml": "node 27" });
  const { commands } = await checkForUpdate(moved);
  assert.equal(commands[0], `cd '${moved.replace("'", shellHere() === "sh" ? `'\\''` : "''")}'`);
});

test("on Windows, the app does not update itself, and says what to run when there is something new", async (t) => {
  const c = code();
  const { platform } = process;
  t.after(() => Object.defineProperty(process, "platform", { value: platform }));
  Object.defineProperty(process, "platform", { value: "win32" });
  assert.deepEqual([(await checkForUpdate(c.root)).blocked, (await appState(c.root)).commands], [undefined, []]);
  const commit = c.push("New", { "main.ts": "two" });
  const state = await checkForUpdate(c.root);
  assert.match(state.blocked!, /cannot update itself on Windows/);
  assert.equal(state.updates.length, 1);
  assert.deepEqual(state.commands.slice(1), ["git pull --ff-only", "install\\install.cmd", ".\\start.cmd"]);
  await assert.rejects(prepareUpdate(c.root, commit, fakeNpm().env), /cannot update itself on Windows/);
});

test("an update moves to the commit, and leaves the user's files as they are", notOnWindows(NO_UPDATE), async () => {
  const c = code();
  // A directory that takes the place of a file that goes is in nobody's way.
  const commit = c.push("New", { "main.ts": "two", "old.ts": null, "old.ts/inside.ts": "new" });
  await checkForUpdate(c.root);
  const before = snapshot(c.root);
  const npm = fakeNpm();
  await update(c.root, commit, npm.env);
  const after: Record<string, string> = {
    ...before,
    HEAD: `${commit}\n`,
    "main.ts": "two",
    [path.join("old.ts", "inside.ts")]: "new",
  };
  delete after["old.ts"];
  assert.deepEqual(snapshot(c.root), after);
  assert.equal(npm.calls(), "", "the same packages are not installed again");
  const state = await appState(c.root);
  assert.deepEqual([state.commit, state.target, state.updates], [commit, undefined, []]);
  await assert.rejects(prepareUpdate(c.root, commit, npm.env), /no new version/);
});

test("a file whose name only changes case is in nobody's way", notOnWindows(NO_UPDATE), async () => {
  const c = code();
  git(c.work, "mv", "old.ts", "Old.ts");
  const commit = c.push("Rename", {});
  assert.equal((await checkForUpdate(c.root)).blocked, undefined);
  await update(c.root, commit);
  assert.ok(fs.readdirSync(c.root).includes("Old.ts"));
});

test(
  "new packages are installed beside the old ones, without the token, and then take their place",
  notOnWindows(NO_UPDATE),
  async () => {
    const c = code();
    const commit = c.push("New", { [LOCK]: "lock two" });
    await checkForUpdate(c.root);
    write(c.root, ".update/node_modules/left", "from an update that was cut short");
    const npm = fakeNpm();
    await prepareUpdate(c.root, commit, npm.env);
    assert.equal(npm.calls(), "ci --no-audit --no-fund|.update|\n");
    assert.equal(fs.readFileSync(path.join(c.root, "node_modules/which"), "utf8"), "one");
    assert.equal(fs.readFileSync(path.join(c.root, LOCK), "utf8"), "lock one");

    await applyUpdate(c.root, commit);
    assert.equal(git(c.root, "rev-parse", "HEAD").trim(), commit);
    assert.deepEqual(fs.readdirSync(path.join(c.root, "node_modules")), ["which"]);
    assert.equal(fs.readFileSync(path.join(c.root, "node_modules/which"), "utf8"), "lock two");
    assert.ok(!fs.existsSync(path.join(c.root, ".update")));
  },
);

test(
  "when the packages cannot be installed, it says what npm said and has changed nothing",
  notOnWindows(NO_UPDATE),
  async () => {
    const c = code();
    const commit = c.push("New", { [LOCK]: "lock two" });
    await checkForUpdate(c.root);
    const before = snapshot(c.root);
    await assert.rejects(prepareUpdate(c.root, commit, fakeNpm(true).env), /could not install .*: network no answer/);
    assert.deepEqual(snapshot(c.root), before);
    assert.ok(!fs.existsSync(path.join(c.root, ".update")));
    await assert.rejects(applyUpdate(c.root, commit), /not installed/);
    assert.deepEqual(snapshot(c.root), before);
  },
);

test(
  "when git cannot move the files, the old packages come back and the update is still on offer",
  notOnWindows(NO_UPDATE),
  async () => {
    const c = code();
    const commit = c.push("New", { [LOCK]: "lock two" });
    await checkForUpdate(c.root);
    await prepareUpdate(c.root, commit, fakeNpm().env);
    // Another git at work in the same checkout.
    write(c.root, ".git/index.lock", "");
    await assert.rejects(applyUpdate(c.root, commit), /could not put the new version in place/);
    fs.rmSync(path.join(c.root, ".git/index.lock"));
    assert.equal(fs.readFileSync(path.join(c.root, "node_modules/which"), "utf8"), "one");
    assert.equal((await appState(c.root)).target, commit);
    await applyUpdate(c.root, commit);
    assert.equal(fs.readFileSync(path.join(c.root, "node_modules/which"), "utf8"), "lock two");
  },
);

test("a commit that is no longer the newest one known is refused", notOnWindows(NO_UPDATE), async () => {
  const c = code();
  const seen = c.push("Seen", { "main.ts": "two" });
  await checkForUpdate(c.root);
  c.push("Not seen", { "main.ts": "three" });
  await checkForUpdate(c.root);
  const before = snapshot(c.root);
  await assert.rejects(update(c.root, seen), /another new version since you looked/);
  assert.deepEqual(snapshot(c.root), before);
});

test(
  "a restart installs packages only when the code on disk needs others, and keeps the old ones when that fails",
  notOnWindows("the app cannot restart itself on Windows"),
  async () => {
    const c = code();
    const from = git(c.root, "rev-parse", "HEAD").trim();
    const installed = () => fs.readFileSync(path.join(c.root, "node_modules/which"), "utf8");
    const commit = (name: string, text: string) => {
      write(c.root, name, text);
      git(c.root, "commit", "-qam", name);
    };
    const npm = fakeNpm();
    commit("main.ts", "two");
    await prepareRestart(c.root, from, npm.env);
    applyRestart(c.root, from);
    assert.deepEqual([npm.calls(), installed()], ["", "one"]);

    commit(LOCK, "lock two");
    await assert.rejects(prepareRestart(c.root, from, fakeNpm(true).env), /network no answer/);
    assert.equal(installed(), "one");

    const before = snapshot(c.root);
    await prepareRestart(c.root, from, npm.env);
    assert.equal(installed(), "one", "the app still runs on these");
    applyRestart(c.root, from);
    assert.match(npm.calls(), /^ci --no-audit --no-fund\|\.update\|\n$/, "npm gets no token");
    assert.deepEqual(snapshot(c.root), { ...before, "node_modules/which": "lock two" }, "nothing else changed");
  },
);

test("a restart is left to the user when the code needs other tools", async () => {
  const c = code();
  const from = git(c.root, "rev-parse", "HEAD").trim();
  if (process.platform !== "win32") assert.equal(whyNoRestart(c.root, from), undefined);
  write(c.root, "mise.toml", "node 27");
  git(c.root, "commit", "-qam", "Tools");
  const { commands } = whyNoRestart(c.root, from)!;
  assert.equal(commands[0], `cd ${shellWord(c.root, shellHere())}`);
  assert.ok(!commands.some((line) => line.includes("git")), "the code is there already");
  await assert.rejects(prepareRestart(c.root, from, fakeNpm().env), UpdateError);
});
