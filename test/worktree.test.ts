import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { root } from "../src/config.ts";
import { git, tempDir } from "./helpers.ts";

/**
 * A main checkout with the script in it, and an origin on this disk. `mise`
 * is a stand-in that installs nothing. `npm ci` fails when FAIL is set, and
 * says why unless it is told to be silent. When SLOW is set it never ends.
 */
function setup(t: TestContext) {
  const dir = fs.realpathSync(tempDir("worktree"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const [bin, origin, main] = ["bin", "origin", "nntp2"].map((n) => path.join(dir, n)) as [string, string, string];
  fs.mkdirSync(bin);
  fs.writeFileSync(
    path.join(bin, "mise"),
    `#!/bin/bash
     case "$*" in
       trust*) exit 0 ;;
       *"npm ci"*)
         [ -n "$SLOW" ] && echo installing >&2 && exec sleep 60
         [ -z "$FAIL" ] && exit 0
         case "$*" in *--silent*) ;; *) echo "connect ECONNREFUSED" >&2 ;; esac
         exit 1 ;;
     esac
     exit 1
`,
    { mode: 0o755 },
  );
  fs.mkdirSync(path.join(origin, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(origin, "config"));
  fs.copyFileSync(path.join(root, "scripts/worktree.ts"), path.join(origin, "scripts/worktree.ts"));
  fs.writeFileSync(path.join(origin, "config/default.json"), "{}\n");
  fs.writeFileSync(path.join(origin, ".gitignore"), "/me/\n/connections/\n/config/local.json\n");
  git(origin, "init", "-q", "-b", "main");
  git(origin, "add", "-A");
  git(origin, "commit", "-qm", "first");
  git(dir, "clone", "-q", origin, main);
  const user = (at: string): string => {
    for (const name of ["me", "connections"]) fs.mkdirSync(path.join(at, name), { recursive: true });
    return at;
  };
  user(main);
  const script = path.join(main, "scripts/worktree.ts");
  const stubs = { PATH: `${bin}:${process.env["PATH"]}` };
  const run = (args: string[], { cwd = main, env = {} }: { cwd?: string; env?: Record<string, string> } = {}) =>
    spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, ...stubs, ...env },
    });
  /** Starts it with an install that never ends, and resolves once that is running. */
  const startSlow = async (branch: string) => {
    const started = spawn(process.execPath, [script, branch], {
      cwd: main,
      env: { ...process.env, ...stubs, SLOW: "yes" },
    });
    t.after(() => started.kill("SIGKILL"));
    await once(started.stderr, "data");
    return started;
  };
  const settings = (branch: string): unknown =>
    JSON.parse(fs.readFileSync(path.join(dir, "nntp2-worktrees", branch, "config/local.json"), "utf8"));
  const local = (value: unknown): void => fs.writeFileSync(path.join(main, "config/local.json"), JSON.stringify(value));
  return { dir, main, user, run, startSlow, settings, local };
}

test("a worktree acts as the main checkout does, with its key file and its branch", (t) => {
  const { dir, main, user, run, settings, local } = setup(t);
  const plain = run(["plain"]);
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(settings("plain"), {
    me: { dir: path.join(main, "me") },
    connections: { dir: path.join(main, "connections") },
  });

  const brian = user(path.join(dir, "nntp2-sim/brianKantor"));
  local({
    me: { dir: "../nntp2-sim/brianKantor/me" },
    identity: { keyFile: "other.key" },
    branch: "try",
    simulation: { dir: "others" },
  });
  const same = run(["same"]);
  assert.equal(same.status, 0, same.stderr);
  assert.deepEqual(settings("same"), {
    me: { dir: path.join(brian, "me") },
    connections: { dir: path.join(main, "connections") },
    // Relative to me.dir, and to the directory beside the main checkout, in every checkout.
    identity: { keyFile: "other.key" },
    branch: "try",
    simulation: { dir: "others" },
  });
});

test("a user directory that is named wins over the main checkout's settings", (t) => {
  const { dir, user, run, settings, local } = setup(t);
  local({ identity: { keyFile: "other.key" }, branch: "try" });
  const brian = user(path.join(dir, "nntp2-sim/brianKantor"));
  assert.equal(run(["as-brian", "../nntp2-sim/brianKantor"]).status, 0);
  assert.deepEqual(settings("as-brian"), {
    me: { dir: path.join(brian, "me") },
    connections: { dir: path.join(brian, "connections") },
  });

  const phil = user(path.join(dir, "nntp2-experiments/try/philLapsley"));
  const own = {
    me: { dir: path.join(phil, "me") },
    connections: { dir: path.join(phil, "connections") },
    identity: { keyFile: "/keys/phil.key" },
    branch: "try",
  };
  fs.writeFileSync(path.join(phil, "local.json"), JSON.stringify(own));
  assert.equal(run(["as-phil", phil]).status, 0);
  assert.deepEqual(settings("as-phil"), own);
});

test("a user with no me/ is refused before anything is made", (t) => {
  const { dir, main, run, local } = setup(t);
  local({ me: { dir: "../gone/me" } });
  const { status, stderr } = run(["wt"]);
  assert.equal(status, 1);
  assert.match(stderr, /no me\/ for this user: .*\/gone\/me is missing/);
  assert.equal(git(main, "branch", "--list", "wt"), "");
  assert.equal(fs.existsSync(path.join(dir, "nntp2-worktrees")), false);
});

test("when the packages cannot be installed, it says why, and running it again works", (t) => {
  const { dir, main, run } = setup(t);
  const { status, stderr } = run(["wt"], { env: { FAIL: "yes" } });
  assert.equal(status, 1);
  assert.match(stderr, /ECONNREFUSED/);
  assert.match(stderr, /The worktree was not made/);
  assert.equal(git(main, "branch", "--list", "wt"), "");
  assert.equal(fs.existsSync(path.join(dir, "nntp2-worktrees/wt")), false);
  const again = run(["wt"]);
  assert.equal(again.status, 0, again.stderr);
});

test("when it is stopped, it takes away what it made", async (t) => {
  const { dir, main, run, startSlow } = setup(t);
  const started = await startSlow("wt");
  assert.ok(fs.existsSync(path.join(dir, "nntp2-worktrees/wt")));
  started.kill("SIGTERM");
  assert.deepEqual(await once(started, "close"), [1, null]);
  assert.equal(git(main, "branch", "--list", "wt"), "");
  assert.equal(fs.existsSync(path.join(dir, "nntp2-worktrees/wt")), false);
  assert.equal(run(["wt"]).status, 0);
});

test("a branch that was there before is refused, and kept", (t) => {
  const { dir, main, run } = setup(t);
  git(main, "branch", "mine");
  assert.equal(run(["mine"]).status, 1);
  assert.match(git(main, "branch", "--list", "mine"), /mine/);
  assert.equal(fs.existsSync(path.join(dir, "nntp2-worktrees/mine")), false);
});

test("wrong arguments say how to use it, and make nothing", (t) => {
  const { dir, run } = setup(t);
  for (const args of [[], ["a", ".", "b"], ["--wrong"], ["a", "/no/such/place"]]) {
    const { status, stderr } = run(args);
    assert.equal(status, 2);
    assert.match(stderr, /usage: npm run worktree/);
  }
  assert.equal(fs.existsSync(path.join(dir, "nntp2-worktrees")), false);
});

test("it works on its own repository, from any directory", (t) => {
  const { dir, main, run } = setup(t);
  const other = path.join(dir, "other/code");
  fs.mkdirSync(other, { recursive: true });
  git(other, "init", "-q", "-b", "main");
  const { status, stderr } = run(["wt"], { cwd: other });
  assert.equal(status, 0, stderr);
  assert.match(git(main, "branch", "--list", "wt"), /wt/);
  assert.equal(git(other, "branch", "--list", "wt"), "");
});
