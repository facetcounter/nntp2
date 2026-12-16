import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { root } from "../src/config.ts";
import { git, tempDir } from "./helpers.ts";

/**
 * A main checkout with the code in it, and an origin on this disk. `gh` and
 * `lsof` are stand-ins that print what the test gives them.
 */
function setup(t: TestContext) {
  const dir = fs.realpathSync(tempDir("workstatus"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = (...names: string[]): string => path.join(dir, ...names);
  const [bin, origin, main] = [at("bin"), at("origin.git"), at("work", "nntp2")];
  fs.mkdirSync(bin);
  const stub = (name: string, script: string): void =>
    fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  stub("gh", `case "$*" in *"--state open"*) cat "${at("open.json")}" ;; *) cat "${at("all.json")}" ;; esac`);
  stub("lsof", `cat "${at("lsof.txt")}"`);
  fs.writeFileSync(at("lsof.txt"), "");

  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  fs.mkdirSync(main, { recursive: true });
  for (const name of ["src", "config", "package.json"]) {
    fs.cpSync(path.join(root, name), path.join(main, name), {
      recursive: true,
      filter: (file) => path.basename(file) !== "local.json",
    });
  }
  fs.mkdirSync(path.join(main, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/work-status.ts"), path.join(main, "scripts/work-status.ts"));
  fs.symlinkSync(path.join(root, "node_modules"), path.join(main, "node_modules"));
  fs.writeFileSync(path.join(main, ".gitignore"), "/node_modules\n/me/\n");
  git(main, "init", "-q", "-b", "main");
  git(main, "remote", "add", "origin", origin);
  git(main, "add", "-A");
  git(main, "commit", "-qm", "first");
  git(main, "push", "-q", "-u", "origin", "main");

  const tree = (branch: string): string => at("work", "nntp2-worktrees", branch);
  /** A worktree on a new branch, with one commit that writes `file`. */
  const branch = (name: string, file = `${name}.txt`): string => {
    git(main, "worktree", "add", "-q", "-b", name, tree(name), "origin/main");
    fs.writeFileSync(path.join(tree(name), file), name);
    git(tree(name), "add", "-A");
    git(tree(name), "commit", "-qm", name);
    git(tree(name), "push", "-q", "-u", "origin", name);
    return git(tree(name), "rev-parse", "HEAD").trim();
  };
  /** Merges a branch on the origin, as GitHub does. */
  const merge = (name: string): void => {
    const clone = at(`merge-${name}`);
    git(dir, "clone", "-q", origin, clone);
    git(clone, "merge", "-q", "--no-ff", "-m", `Merge ${name}`, `origin/${name}`);
    git(clone, "push", "-q", "origin", "main");
    fs.rmSync(clone, { recursive: true });
  };
  const pulls: Record<string, unknown>[] = [];
  const pull = (headRefName: string, headRefOid: string, state: string, more: Record<string, unknown> = {}): void => {
    pulls.push({
      number: pulls.length + 1,
      title: headRefName,
      state,
      headRefName,
      headRefOid,
      isCrossRepository: false,
      body: "What it does",
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: [],
      ...more,
    });
  };
  const run = (...args: string[]) => {
    fs.writeFileSync(at("all.json"), JSON.stringify(pulls));
    fs.writeFileSync(at("open.json"), JSON.stringify(pulls.filter((p) => p["state"] === "OPEN")));
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [path.join(main, "scripts/work-status.ts"), ...args],
      { cwd: main, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env["PATH"]}` } },
    );
    /** What is under one title. */
    const section = (title: string): string => {
      const start = stdout.indexOf(title);
      assert.notEqual(start, -1, `no "${title}" in: ${stdout}${stderr}`);
      return stdout.slice(start, stdout.indexOf("\n\n", start));
    };
    return { status, stdout, stderr, section };
  };
  return { at, main, origin, tree, branch, merge, pull, run, stub };
}

test("a merged branch is safe to remove, and the commands it prints remove it", (t) => {
  const { main, tree, branch, merge, pull, run } = setup(t);
  // One name before main and one after it, as the order of the branches must not matter.
  for (const name of ["done", "zeta"]) {
    pull(name, branch(name), "MERGED");
    merge(name);
  }
  git(main, "push", "-q", "origin", "--delete", "done");

  const first = run();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.section("Safe to remove"), /done: #1 is merged/);
  assert.match(first.section("Safe to remove"), /zeta on GitHub: #2 is merged/);
  assert.ok(fs.existsSync(tree("done")), "it removed something itself");

  const commands = first.stdout.slice(first.stdout.indexOf("\ncd ") + 1);
  const pasted = spawnSync("/bin/sh", ["-e", "-c", commands], { encoding: "utf8" });
  assert.equal(pasted.status, 0, pasted.stderr);
  assert.equal(git(main, "branch", "--format=%(refname:short)").trim(), "main");
  assert.equal(fs.existsSync(tree("done")), false);
  assert.match(run().stdout, /Safe to remove: nothing/);
});

test("a merged branch with work that would be lost is not safe to remove", (t) => {
  const { tree, branch, merge, pull, run } = setup(t);
  for (const name of ["edited", "more"]) {
    pull(name, branch(name), "MERGED");
    merge(name);
  }
  fs.writeFileSync(path.join(tree("edited"), "new.txt"), "");
  fs.writeFileSync(path.join(tree("edited"), ".DS_Store"), "");
  git(tree("more"), "commit", "-q", "--allow-empty", "-m", "after the merge");
  const { section } = run();
  assert.doesNotMatch(section("Safe to remove"), /(edited|more):/);
  assert.match(section("Unfinished"), /edited: 1 uncommitted file: new\.txt; #1 is merged/);
  assert.match(section("Needs a pull request"), /more: 1 commit not in main; 1 not pushed/);
});

test("a merged branch that a process is running in needs a look", (t) => {
  const { at, tree, branch, merge, pull, run } = setup(t);
  pull("served", branch("served"), "MERGED");
  merge("served");
  const server = spawn("sleep", ["60"]);
  t.after(() => server.kill());
  fs.writeFileSync(at("lsof.txt"), `p${server.pid}\nfcwd\nn${tree("served")}/app\n`);
  const { section } = run();
  assert.match(section("Needs a look"), new RegExp(`served: #1 is merged; in use by process ${server.pid}, sleep 60`));
  assert.match(section("Needs a look"), /which is gone/);
  assert.doesNotMatch(section("Safe to remove"), /served:/);
});

test("work with no pull request needs one, and work that was turned down needs a look", (t) => {
  const { main, branch, run, pull, merge } = setup(t);
  branch("waiting");
  pull("refused", branch("refused"), "CLOSED");
  // Someone else's branch of the same name, in their fork.
  pull("waiting", "0".repeat(40), "OPEN", { isCrossRepository: true });
  branch("clash", "same.txt");
  branch("other", "same.txt");
  merge("other");
  git(main, "branch", "empty", "origin/main");
  const { section } = run();
  assert.match(section("Needs a pull request"), /waiting: 1 commit not in main$/m);
  assert.match(section("Needs a pull request"), /clash: .*CONFLICTS with main/);
  assert.match(section("Needs a look"), /refused: .*#1 was closed without merging/);
  assert.match(section("Needs a look"), /empty: nothing in it that is not in main/);
});

test("an open pull request says what stops it", (t) => {
  const { tree, branch, pull, run } = setup(t);
  pull("good", branch("good"), "OPEN");
  pull("bad", branch("bad"), "OPEN", {
    title: "bad \u001b[2J",
    body: "…the page",
    statusCheckRollup: [{ conclusion: "SUCCESS" }, { conclusion: "FAILURE" }],
  });
  git(tree("bad"), "commit", "-q", "--allow-empty", "-m", "more");
  const { section, stdout } = run();
  assert.match(section("Open pull requests"), /#1 good: ready to merge/);
  assert.match(section("Open pull requests"), /#2 bad .*a check FAILS; the description is only the end of its title/);
  assert.match(section("Unfinished"), /bad: #2 is open; 2 commits not in main; 1 not pushed/);
  assert.ok(!stdout.includes("\u001b"), "a title reached the terminal as it was");
});

test("another clone and a content repository are read, and never changed", (t) => {
  const { at, main, origin, branch, merge, pull, run } = setup(t);
  const [clone, me] = [at("elsewhere", "nntp2"), path.join(main, "me")];
  git(at(), "clone", "-q", origin, clone);
  git(at(), "init", "-q", "--bare", at("me.git"));
  git(at(), "init", "-q", "-b", "main", me);
  git(me, "remote", "add", "origin", at("me.git"));
  fs.writeFileSync(path.join(me, "post.txt"), "1");
  git(me, "add", "-A");
  git(me, "commit", "-qm", "post");
  pull("done", branch("done"), "MERGED");
  merge("done");

  const files = (): string[] =>
    (fs.readdirSync(clone, { recursive: true }) as string[])
      .filter((file) => !file.startsWith("node_modules"))
      .map((file) => `${file} ${fs.statSync(path.join(clone, file)).mtimeMs}`)
      .sort();
  // So that git would want to save what it finds out about this file.
  fs.utimesSync(path.join(clone, "package.json"), new Date(), new Date());
  const before = files();
  const { section } = run(at("elsewhere"));
  assert.deepEqual(files(), before);
  assert.match(section("Needs a look"), /elsewhere\/nntp2: another clone, 2 commits behind GitHub/);
  assert.match(section("Unfinished"), /nntp2\/me: 1 commit not published/);

  // An experiment publishes to a branch of its own.
  git(me, "push", "-q", "origin", "main:try-1");
  assert.match(run().stdout, /Unfinished: nothing/);
});

test("it says so when GitHub cannot be asked, or an argument is wrong", (t) => {
  const { run, stub } = setup(t);
  assert.equal(run("--wrong").status, 2);
  assert.equal(run("/no/such/place").status, 2);
  stub("gh", "echo 'not signed in' >&2; exit 4");
  const { status, stdout, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /could not ask GitHub for the pull requests: not signed in/);
  assert.equal(stdout, "");
});
