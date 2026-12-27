/** What git is asked about a repository, and what is worked out from the disk in place of asking it. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  everSent,
  headCommit,
  inUnsent,
  isPublished,
  isRepository,
  keepBytes,
  ownGitFile,
  publishedBase,
  sentBase,
  unpushed,
  unpushedFiles,
  unsentCommits,
} from "../src/git.ts";
import { emptyRepo, git, tempDir } from "./helpers.ts";

const OWN_FILES = ["nntp2-lock", "nntp2-repairing", "nntp2-sending", "nntp2-stopped"];

/** A repository with a bare one as `origin`, and nothing committed. */
function withOrigin(): string {
  const bare = tempDir("origin");
  git(bare, "init", "-q", "--bare");
  const dir = emptyRepo();
  git(dir, "remote", "add", "origin", bare);
  return dir;
}

function commitFile(dir: string, name: string): string {
  fs.mkdirSync(path.join(dir, "k"), { recursive: true });
  fs.writeFileSync(path.join(dir, "k", name), name);
  git(dir, "add", "k");
  git(dir, "commit", "-q", "-m", name);
  return git(dir, "rev-parse", "HEAD").trim();
}

function worktreeOf(dir: string): string {
  const tree = path.join(tempDir("tree"), "w");
  git(dir, "worktree", "add", "-q", "-b", "other", tree);
  return tree;
}

test("a clone and a worktree are repositories, and a directory inside a clone is not", () => {
  const dir = emptyRepo();
  commitFile(dir, "a");
  assert.equal(isRepository(dir), true);
  assert.equal(isRepository(worktreeOf(dir)), true);
  assert.equal(isRepository(path.join(dir, "k")), false);
  assert.equal(isRepository(tempDir("plain")), false);
  assert.equal(isRepository(path.join(tempDir("plain"), "missing")), false);
});

test("a directory whose .git is broken is a repository, and the next git command says what is wrong", () => {
  const dir = tempDir("broken");
  fs.mkdirSync(path.join(dir, ".git"));
  assert.equal(isRepository(dir), true);
  const result = spawnSync("git", ["-C", dir, "status"], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /not a git repository/);
});

test("nntp2's own files are where git would put them, in a clone and in a worktree", () => {
  const dir = emptyRepo();
  commitFile(dir, "a");
  const tree = worktreeOf(dir);
  for (const at of [dir, tree]) {
    for (const name of OWN_FILES) {
      const fromGit = path.resolve(at, git(at, "rev-parse", "--git-path", name).trim());
      assert.equal(fs.realpathSync(path.dirname(ownGitFile(at, name))), fs.realpathSync(path.dirname(fromGit)));
      assert.equal(path.basename(ownGitFile(at, name)), name);
    }
  }
  assert.notEqual(path.dirname(ownGitFile(tree, "nntp2-lock")), path.dirname(ownGitFile(dir, "nntp2-lock")));
});

test("the attributes that keep bytes go where git reads them, in a clone and in a worktree", async () => {
  const dir = emptyRepo();
  commitFile(dir, "a");
  const tree = worktreeOf(dir);
  for (const at of [dir, tree]) {
    const fromGit = path.resolve(at, git(at, "rev-parse", "--git-path", "info/attributes").trim());
    fs.rmSync(fromGit, { force: true });
    assert.equal(await keepBytes(at), true);
    assert.match(fs.readFileSync(fromGit, "utf8"), /-text/);
    assert.equal(await keepBytes(at), false);
  }
});

test("a worktree whose .git names its git directory relative to it", () => {
  const dir = emptyRepo();
  commitFile(dir, "a");
  const tree = worktreeOf(dir);
  const gitDir = fs
    .readFileSync(path.join(tree, ".git"), "utf8")
    .replace(/^gitdir: /, "")
    .trim();
  // Git for Windows hides the file, and Windows refuses to replace a hidden file, though not to write in one.
  fs.truncateSync(path.join(tree, ".git"));
  fs.writeFileSync(path.join(tree, ".git"), `gitdir: ${path.relative(fs.realpathSync(tree), gitDir)}\n`, {
    flag: "r+",
  });
  const fromGit = path.resolve(tree, git(tree, "rev-parse", "--git-path", "nntp2-lock").trim());
  assert.equal(fs.realpathSync(path.dirname(ownGitFile(tree, "nntp2-lock"))), fs.realpathSync(path.dirname(fromGit)));
});

test("with no commit, nothing is unpushed, unsent or published", () => {
  const dir = withOrigin();
  assert.equal(headCommit(dir), undefined);
  assert.equal(unpushed(dir), 0);
  assert.deepEqual(unpushedFiles(dir), []);
  assert.deepEqual(unsentCommits(dir), []);
  assert.deepEqual(inUnsent(dir, "k"), new Set());
  assert.deepEqual(everSent(dir, "k"), new Set());
  assert.equal(publishedBase(dir), undefined);
  assert.equal(sentBase(dir), undefined);
  assert.equal(isPublished(dir, "k/a"), false);
});

test("with no commit on a branch of its own, what origin has is still sent and nothing is unsent", () => {
  const dir = withOrigin();
  commitFile(dir, "a");
  git(dir, "push", "-q", "-u", "origin", "HEAD");
  git(dir, "checkout", "-q", "--orphan", "fresh");
  assert.equal(headCommit(dir), undefined);
  assert.equal(unpushed(dir), 0);
  assert.deepEqual(unpushedFiles(dir), []);
  assert.deepEqual(unsentCommits(dir), []);
  assert.deepEqual(inUnsent(dir, "k"), new Set());
  assert.deepEqual(everSent(dir, "k"), new Set(["k/a"]));
  assert.equal(sentBase(dir), undefined);
});

test("with no upstream and nothing on origin, every commit is unpushed and unsent", () => {
  const dir = withOrigin();
  const first = commitFile(dir, "a");
  assert.equal(unpushed(dir), 1);
  assert.deepEqual(
    unpushedFiles(dir).map((files) => files.map((file) => file.path)),
    [["k/a"]],
  );
  assert.deepEqual(unsentCommits(dir), [first]);
  assert.deepEqual(inUnsent(dir, "k"), new Set(["k/a"]));
  assert.deepEqual(everSent(dir, "k"), new Set());
  assert.equal(publishedBase(dir), undefined);
  assert.equal(sentBase(dir), undefined);
  assert.equal(isPublished(dir, "k/a"), false);
});

test("with no upstream, a commit that any branch of origin has is published", () => {
  const dir = withOrigin();
  const first = commitFile(dir, "a");
  git(dir, "push", "-q", "origin", "HEAD:refs/heads/elsewhere");
  const second = commitFile(dir, "b");
  assert.equal(unpushed(dir), 1);
  assert.deepEqual(unsentCommits(dir), [second]);
  assert.deepEqual(inUnsent(dir, "k"), new Set(["k/b"]));
  assert.deepEqual(everSent(dir, "k"), new Set(["k/a"]));
  assert.equal(publishedBase(dir), first);
  assert.equal(sentBase(dir), first);
  assert.equal(isPublished(dir, "k/a"), true);
  assert.equal(isPublished(dir, "k/b"), false);
});

test("with an upstream and nothing unpushed, everything is published", () => {
  const dir = withOrigin();
  const first = commitFile(dir, "a");
  git(dir, "push", "-q", "-u", "origin", "HEAD");
  assert.equal(unpushed(dir), 0);
  assert.deepEqual(unpushedFiles(dir), []);
  assert.deepEqual(unsentCommits(dir), []);
  assert.deepEqual(inUnsent(dir, "k"), new Set());
  assert.deepEqual(everSent(dir, "k"), new Set(["k/a"]));
  assert.equal(publishedBase(dir), first);
  assert.equal(sentBase(dir), first);
  assert.equal(isPublished(dir, "k/a"), true);
});

test("with an upstream, only the upstream counts for what is unpushed, and every branch of origin for what is sent", () => {
  const dir = withOrigin();
  const first = commitFile(dir, "a");
  git(dir, "push", "-q", "-u", "origin", "HEAD");
  const second = commitFile(dir, "b");
  git(dir, "push", "-q", "origin", "HEAD:refs/heads/elsewhere");
  const third = commitFile(dir, "c");
  assert.equal(unpushed(dir), 2);
  assert.deepEqual(
    unpushedFiles(dir).map((files) => files.map((file) => file.path)),
    [["k/c"], ["k/b"]],
  );
  assert.equal(unpushed(dir, second), 1);
  assert.deepEqual(unsentCommits(dir), [third]);
  assert.deepEqual(inUnsent(dir, "k"), new Set(["k/c"]));
  assert.deepEqual(everSent(dir, "k"), new Set(["k/a", "k/b"]));
  assert.equal(publishedBase(dir), first);
  assert.equal(sentBase(dir), second);
  assert.equal(isPublished(dir, "k/a"), true);
  assert.equal(isPublished(dir, "k/b"), false);
});

test("a failure that is not about a missing commit is thrown", () => {
  const dir = withOrigin();
  const first = commitFile(dir, "a");
  commitFile(dir, "b");
  fs.rmSync(path.join(dir, ".git", "objects", first.slice(0, 2), first.slice(2)));
  assert.throws(() => unpushed(dir), /failed/);
  assert.throws(() => unsentCommits(dir), /failed/);
  assert.throws(() => inUnsent(dir, "k"), /failed/);
});

test("with no commit, nothing is unpushed or unsent in any language git speaks", (t) => {
  const dir = withOrigin();
  for (const name of ["LC_ALL", "LANG", "LANGUAGE"]) {
    const before = process.env[name];
    t.after(() => {
      if (before === undefined) delete process.env[name];
      else process.env[name] = before;
    });
  }
  process.env.LC_ALL = "de_DE.UTF-8";
  process.env.LANG = "de_DE.UTF-8";
  process.env.LANGUAGE = "de";
  assert.equal(unpushed(dir), 0);
  assert.deepEqual(unsentCommits(dir), []);
  assert.deepEqual(inUnsent(dir, "k"), new Set());
});
