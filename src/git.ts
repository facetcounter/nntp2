/**
 * Questions this tool asks git about a content repository. Command-line tool
 * only: a browser has no git.
 */
import { spawnSync } from "node:child_process";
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
