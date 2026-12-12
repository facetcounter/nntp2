/**
 * Everything this tool asks of git: questions about a content repository,
 * committing and pushing your own, and cloning and fetching connections. Node only: a browser has no git.
 */
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Change } from "./views.ts";

function git(dir: string, args: readonly string[]): { status: number | null; stdout: string } {
  const result = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  if (result.error !== undefined) throw new Error(`could not run git: ${result.error.message}`);
  return { status: result.status, stdout: result.stdout };
}

/** Reports whether `dir` is the top of a git working tree. */
export function isRepository(dir: string): boolean {
  const { status, stdout } = git(dir, ["rev-parse", "--show-toplevel"]);
  // `native` gives the name as the disk has it, where case does not tell two names apart.
  return status === 0 && fs.realpathSync.native(stdout.trim()) === fs.realpathSync.native(dir);
}

/** Reports whether git ignores `file`, a path relative to the repository at `dir`. */
export function isIgnored(dir: string, file: string): boolean {
  // --no-index answers for the path as a pattern match, even if it is tracked.
  return git(dir, ["check-ignore", "-q", "--no-index", "--", file]).status === 0;
}

/** Reports whether git tracks `file`, a path relative to the repository at `dir`. */
export function isTracked(dir: string, file: string): boolean {
  return git(dir, ["ls-files", "--error-unmatch", "--", file]).status === 0;
}

/**
 * Git must never stop to ask for a password or a host key: there may be no
 * terminal, and a connection's repository that needs one is simply unreachable.
 */
function quietEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_SSH_COMMAND: process.env["GIT_SSH_COMMAND"] ?? "ssh -o BatchMode=yes",
  };
}

/** Runs git without blocking. Throws an Error holding git's message on failure. */
function gitAsync(args: readonly string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, env: quietEnv(), timeout: 60_000 }, (error, stdout, stderr) => {
      if (error === null) {
        resolve(stdout);
        return;
      }
      const message = stderr.trim().split("\n").filter((l) => !l.startsWith("warning:")).join(" ");
      reject(new Error(message || error.message));
    });
  });
}

/** Clones `url` into `dir`, which must not exist yet. */
export async function clone(url: string, dir: string): Promise<void> {
  await gitAsync(["clone", "--quiet", "--", url, dir]);
}

/**
 * Fetches the clone at `dir` and resets it to what its upstream branch
 * holds now, even when the owner rewrote their history. Untracked files are
 * left alone: the tool never writes them, so a person put them there. A
 * repository with nothing pushed yet has no upstream branch, and is left as
 * it is.
 */
export async function update(dir: string): Promise<void> {
  await gitAsync(["fetch", "--quiet", "--force"], dir);
  try {
    await gitAsync(["rev-parse", "--verify", "--quiet", "@{upstream}"], dir);
  } catch {
    return;
  }
  await gitAsync(["reset", "--hard", "--quiet", "@{upstream}"], dir);
}

/**
 * The names at the top of the tree committed at `HEAD`, or none when the
 * repository has no commits yet. Only what is committed counts, so ignored
 * and untracked files, such as a key file, are not listed.
 */
export function committedTopLevel(dir: string): string[] {
  if (git(dir, ["rev-parse", "--verify", "--quiet", "HEAD"]).status !== 0) return [];
  const { status, stdout } = git(dir, ["ls-tree", "--name-only", "-z", "HEAD"]);
  if (status !== 0) throw new Error(`could not list the files in ${dir}`);
  return stdout.split("\0").filter((n) => n !== "");
}

/** The URL of the clone's `origin` remote, or undefined if it has none. */
export function remoteUrl(dir: string): string | undefined {
  const { status, stdout } = git(dir, ["remote", "get-url", "origin"]);
  return status === 0 ? stdout.trim() : undefined;
}

/**
 * The paths under `paths` that differ from what is committed: changed,
 * added, deleted or untracked, each relative to the repository. Ignored
 * files are left out. No network.
 */
export function changes(dir: string, paths: readonly string[]): Pick<Change, "path" | "kind">[] {
  const { status, stdout } = git(dir, ["status", "--porcelain", "-z", "--untracked-files=all", "--", ...paths]);
  if (status !== 0) throw new Error(`could not read the status of ${dir}`);
  const out: Pick<Change, "path" | "kind">[] = [];
  const parts = stdout.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    if (entry.length < 4) continue;
    // Two letters: the index, then the working tree, which is what gets committed.
    const status = entry.slice(0, 2);
    const kind = status[1] === "D" || status === "D " ? "removed" : /[?ARC]/.test(status) ? "new" : "changed";
    out.push({ path: entry.slice(3), kind });
    // A rename or copy is followed by the path it came from.
    if (entry[0] === "R" || entry[0] === "C") {
      const from = parts[++i];
      if (entry[0] === "R" && from !== undefined && from !== "") out.push({ path: from, kind: "removed" });
    }
  }
  return out;
}

/** Who a commit is by. */
export interface Author {
  readonly name: string;
  readonly email: string;
}

/**
 * Commits exactly `paths`, as they are in the working tree, and nothing else
 * that may be staged. The author and committer are `author`, whatever the
 * user's own git configuration says.
 */
export function commit(dir: string, paths: readonly string[], message: string, author: Author): void {
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: author.name,
    GIT_COMMITTER_EMAIL: author.email,
  };
  const run = (args: readonly string[]) => {
    const result = spawnSync("git", ["-C", dir, "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", env });
    if (result.error !== undefined) throw new Error(`could not run git: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr.trim()}`);
  };
  run(["add", "-A", "--", ...paths]);
  run(["commit", "--quiet", "--no-verify", "-m", message, "--", ...paths]);
}

/**
 * How many commits the upstream branch does not have. With no upstream yet,
 * every commit counts. No network: the upstream is as last fetched or pushed.
 */
export function unpushed(dir: string): number {
  if (git(dir, ["rev-parse", "--verify", "--quiet", "HEAD"]).status !== 0) return 0;
  const hasUpstream = git(dir, ["rev-parse", "--verify", "--quiet", "@{upstream}"]).status === 0;
  const { status, stdout } = git(dir, ["rev-list", "--count", hasUpstream ? "@{upstream}..HEAD" : "HEAD"]);
  if (status !== 0) throw new Error(`could not count the commits in ${dir}`);
  return Number(stdout.trim());
}

/** Pushes the current branch to `origin`, and makes it the upstream. */
export async function push(dir: string): Promise<void> {
  await gitAsync(["push", "--quiet", "-u", "origin", "HEAD"], dir);
}
