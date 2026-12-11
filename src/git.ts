/**
 * Everything this tool asks of git: questions about a content repository,
 * and cloning and fetching connections. Node only: a browser has no git.
 */
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function git(dir: string, args: readonly string[]): { status: number | null; stdout: string } {
  const result = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  if (result.error !== undefined) throw new Error(`could not run git: ${result.error.message}`);
  return { status: result.status, stdout: result.stdout };
}

/** Reports whether `dir` is the top of a git working tree. */
export function isRepository(dir: string): boolean {
  const { status, stdout } = git(dir, ["rev-parse", "--show-toplevel"]);
  return status === 0 && fs.realpathSync(stdout.trim()) === fs.realpathSync(dir);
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
 * Fetches the clone at `dir` and fast-forwards it. A repository with nothing
 * pushed yet has no upstream branch, and is left as it is.
 */
export async function update(dir: string): Promise<void> {
  await gitAsync(["fetch", "--quiet"], dir);
  try {
    await gitAsync(["rev-parse", "--verify", "--quiet", "@{upstream}"], dir);
  } catch {
    return;
  }
  await gitAsync(["merge", "--ff-only", "--quiet", "@{upstream}"], dir);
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
