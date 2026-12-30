/**
 * Everything this tool asks of git: questions about a content repository,
 * committing and pushing your own, and cloning and fetching connections. Node only: a browser has no git.
 */
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { githubRepository, httpsAddress, type OwnAddresses, TOKEN_HOST } from "./githubaddress.ts";
import type { Change } from "./views.ts";

/**
 * Makes git fail where it would ask for a password. What is typed would go to
 * the host that asked, and a stranger chose that host.
 */
const NEVER_ASK = {
  GIT_TERMINAL_PROMPT: "0",
  // Empty, and not left out: git then looks no further, in `core.askPass` or `SSH_ASKPASS`.
  GIT_ASKPASS: "",
  SSH_ASKPASS: "",
  // Git Credential Manager opens a window unless it is told not to.
  GCM_INTERACTIVE: "never",
} as const;

/** Given to every run of git. Without it, git on Windows stops at a path of 260 characters. */
const LONG_PATHS = ["-c", "core.longpaths=true"] as const;

function git(dir: string, args: readonly string[]): { status: number | null; stdout: string } {
  const result = spawnSync("git", [...LONG_PATHS, "-C", dir, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...NEVER_ASK },
  });
  if (result.error !== undefined) throw new Error(`could not run git: ${result.error.message}`);
  return { status: result.status, stdout: result.stdout };
}

/**
 * Where git's directory is for the working tree at `dir`, from its own `.git`:
 * that directory in a clone, or the one that a worktree's `.git` file names.
 * Undefined when `dir` has neither. Runs no git, and does not look in the
 * directories above: one there is not this tree's.
 */
function gitDirOf(dir: string): string | undefined {
  const dotGit = path.resolve(dir, ".git");
  const stat = fs.statSync(dotGit, { throwIfNoEntry: false });
  if (stat === undefined) return undefined;
  if (stat.isDirectory()) return dotGit;
  if (!stat.isFile()) return undefined;
  const first = fs.readFileSync(dotGit, "utf8").split(/\r?\n/, 1)[0] ?? "";
  if (!first.startsWith(GITDIR)) return undefined;
  return path.resolve(dir, first.slice(GITDIR.length).trim());
}

const GITDIR = "gitdir: ";

/**
 * Reports whether `dir` is the top of a git working tree: whether it has a
 * `.git` of its own. Runs no git. A `.git` that is broken still counts, and
 * the next git command fails with git's own message.
 */
export function isRepository(dir: string): boolean {
  return gitDirOf(dir) !== undefined;
}

/**
 * Where nntp2 keeps its own file `name` beside git's, for the working tree at
 * `dir`: in a worktree's own git directory, and never in one it shares. It is
 * where `git rev-parse --git-path` puts a name that git does not know. Runs no
 * git. Use `gitPath` for git's own files.
 */
export function ownGitFile(dir: string, name: string): string {
  const gitDir = gitDirOf(dir);
  if (gitDir === undefined) throw new Error(`${dir} is not a git repository`);
  return path.join(gitDir, name);
}

/**
 * Where git keeps `info/<name>` for the working tree at `dir`: in the
 * directory that a worktree shares with its clone, which the `commondir` file
 * of its own git directory names. It is where `git rev-parse --git-path`
 * puts it. Runs no git.
 */
function infoFile(dir: string, name: "attributes" | "exclude"): string {
  const gitDir = gitDirOf(dir);
  if (gitDir === undefined) throw new Error(`${dir} is not a git repository`);
  const commonDir = path.join(gitDir, "commondir");
  const common = fs.existsSync(commonDir) ? path.resolve(gitDir, fs.readFileSync(commonDir, "utf8").trim()) : gitDir;
  return path.join(common, "info", name);
}

const attributesFile = (dir: string) => infoFile(dir, "attributes");

/** Where git keeps what it ignores in `dir` that is never committed. Runs no git. */
export const excludeFile = (dir: string) => infoFile(dir, "exclude");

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
 * The environment for pushing to your own repository, signed in however git on
 * this computer is, or with the token for its host. Git must never stop to ask
 * for a password or a host key: there may be no terminal. Throws `BadTokens`
 * when `NNTP2_HOST_TOKENS` cannot be read.
 */
export function quietEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return {
    ...env,
    ...NEVER_ASK,
    // A host that has gone away is noticed after a minute. A push relies on it, as `push` says.
    GIT_SSH_COMMAND:
      env["GIT_SSH_COMMAND"] ??
      `${ownSshCommand(env) ?? "ssh"} -o BatchMode=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4`,
    ...tokenConfig(env),
  };
}

/** `NNTP2_HOST_TOKENS` cannot be read. The message never holds a token. */
export class BadTokens extends Error {}

/**
 * The token for each git host other than GitHub, by the host's name, from
 * `NNTP2_HOST_TOKENS`: `<host>=<token>`, with spaces between them. Refuses
 * a bad entry, github.com, whose token is `NNTP2_GITHUB_TOKEN`, and a host
 * that is there twice.
 */
export function hostTokens(env: NodeJS.ProcessEnv = process.env): Map<string, string> {
  const tokens = new Map<string, string>();
  const entries = (env["NNTP2_HOST_TOKENS"] ?? "").split(/\s+/).filter((entry) => entry !== "");
  entries.forEach((entry, i) => {
    const at = entry.indexOf("=");
    const [host, token] = [entry.slice(0, Math.max(at, 0)), entry.slice(at + 1)];
    const which = `NNTP2_HOST_TOKENS in .env, in its entry ${i + 1}`;
    if (at <= 0 || token === "" || !TOKEN_HOST.test(host)) {
      throw new BadTokens(
        `${which}: write each as <host>=<token>, with the host in lower case, such as codeberg.org=<token>, and spaces between them.`,
      );
    }
    if (host === "github.com") throw new BadTokens(`${which}: the token for github.com goes in NNTP2_GITHUB_TOKEN.`);
    if (tokens.has(host)) throw new BadTokens(`${which}: ${host} is there twice.`);
    tokens.set(host, token);
  });
  return tokens;
}

/**
 * The hosts that `quietEnv` has a token for. One whose tokens cannot be read
 * is left out: a push says why.
 */
export function tokenHosts(env: NodeJS.ProcessEnv = process.env): Set<string> {
  let hosts: string[] = [];
  try {
    hosts = [...hostTokens(env).keys()];
  } catch (e) {
    if (!(e instanceof BadTokens)) throw e;
  }
  return new Set([...(env["NNTP2_GITHUB_TOKEN"] ? ["github.com"] : []), ...hosts]);
}

const sshCommands = new Map<string, string | undefined>();

/**
 * The user's `core.sshCommand`, which `GIT_SSH_COMMAND` would override. On
 * Windows people set it to use the SSH keys that Windows holds. Asked once for
 * each place that settings come from, because every run of git needs it.
 */
function ownSshCommand(env: NodeJS.ProcessEnv): string | undefined {
  const from = ["HOME", "USERPROFILE", "XDG_CONFIG_HOME", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM"];
  const key = JSON.stringify(from.map((name) => env[name] ?? null));
  if (!sshCommands.has(key)) {
    // In a directory that is no repository, so that only the user's settings count.
    const asked = spawnSync("git", ["config", "--get", "core.sshCommand"], { cwd: os.tmpdir(), env, encoding: "utf8" });
    sshCommands.set(key, (asked.status === 0 && asked.stdout.trim()) || undefined);
  }
  return sshCommands.get(key);
}

/**
 * Settings, for one run of git, that make it use each token for its own host
 * and no other: `NNTP2_GITHUB_TOKEN` for github.com, and those in
 * `NNTP2_HOST_TOKENS`. Each token is put in a variable of its own, which the
 * helper for that host reads, so that it is never in a URL, in a file, in an
 * argument or in what git prints.
 */
function tokenConfig(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const others = [...hostTokens(env)];
  // Each host, and the variable that holds its token.
  const tokens: [string, string][] = [
    ...(env["NNTP2_GITHUB_TOKEN"] ? [["github.com", "NNTP2_GITHUB_TOKEN"] as [string, string]] : []),
    ...others.map(([host], i): [string, string] => [host, `NNTP2_HOST_TOKEN_${i}`]),
  ];
  if (tokens.length === 0) return {};
  const variables = Object.fromEntries(others.map(([, token], i) => [`NNTP2_HOST_TOKEN_${i}`, token]));
  const settings = tokens.flatMap(([host, variable]) => {
    const helper = `!f() { test "$1" = get && printf 'username=x-access-token\\npassword=%s\\n' "$${variable}"; }; f`;
    return [
      // Empty drops the helpers set up on this machine, which would answer first or save the token.
      [`credential.https://${host}.helper`, ""],
      [`credential.https://${host}.helper`, helper],
      // A token works only over HTTPS. Remotes and profiles keep the address they have.
      [`url.https://${host}/.insteadOf`, `git@${host}:`],
      [`url.https://${host}/.insteadOf`, `ssh://git@${host}/`],
    ] as const;
  });
  return { ...variables, ...moreConfig(env, settings) };
}

/** The variables that add `settings` to those that `env` already gives git. */
function moreConfig(env: NodeJS.ProcessEnv, settings: readonly (readonly [string, string])[]): NodeJS.ProcessEnv {
  const first = Number(env["GIT_CONFIG_COUNT"] ?? 0);
  const out: NodeJS.ProcessEnv = { GIT_CONFIG_COUNT: String(first + settings.length) };
  settings.forEach(([key, value], i) => {
    out[`GIT_CONFIG_KEY_${first + i}`] = key;
    out[`GIT_CONFIG_VALUE_${first + i}`] = value;
  });
  return out;
}

/** `text` without the tokens in `env`, also as git sends them: a host can say what it was sent. */
function withoutTokens(text: string, env: NodeJS.ProcessEnv): string {
  const tokens = Object.entries(env).flatMap(([name, value]) =>
    /^NNTP2_(GITHUB_TOKEN|HOST_TOKEN_\d+)$/.test(name) && value ? [value] : [],
  );
  return (
    tokens
      .flatMap((token) => [Buffer.from(`x-access-token:${token}`).toString("base64"), token])
      // The longest first: one can be the start of another, whose end would stay.
      .sort((a, b) => b.length - a.length)
      .reduce((all, secret) => all.replaceAll(secret, "…"), text)
  );
}

/** `env` without the tokens, which are for publishing and nothing else. */
function withoutToken(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const rest = { ...env };
  for (const name of Object.keys(rest)) if (/^NNTP2_(GITHUB_TOKEN|HOST_TOKENS?(_\d+)?)$/.test(name)) delete rest[name];
  return rest;
}

/**
 * The environment for reading `location`: with no sign-in of any kind, not even
 * one that git on this computer has. Content repositories are public. See
 * "Reading and publishing" in the README.
 */
export function anonymousEnv(location: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const quiet = quietEnv(withoutToken(env));
  const repository = githubRepository(location);
  const address = repository === undefined ? location : httpsAddress(repository);
  return {
    ...quiet,
    // `readFrom` looks for what git says in English.
    LC_ALL: "C",
    // For an SSH address on a host other than GitHub, which is read as it is written.
    GIT_SSH_COMMAND: `${quiet["GIT_SSH_COMMAND"]} -o PreferredAuthentications=none`,
    ...moreConfig(quiet, [
      // Empty drops every helper set up on this computer, also those for one host, such as gh.
      ["credential.helper", ""],
      // Git takes the longest match, so the whole address wins over any rule that would turn it into an SSH one.
      [`url.${address}.insteadOf`, location],
    ]),
  };
}

/**
 * As `anonymousEnv`, for an address that someone else's profile gave and the
 * user did not type. Only HTTPS is read. Any other way of reading could reach
 * this computer's own files or network, or run a program.
 */
function strangerEnv(location: string): NodeJS.ProcessEnv {
  const env = anonymousEnv(location);
  const never = ["ssh", "git", "http"].map((protocol) => [`protocol.${protocol}.allow`, "never"] as const);
  // `0` has git refuse a path on this computer and every helper, unless the user's own settings say otherwise.
  return { ...env, GIT_PROTOCOL_FROM_USER: "0", ...moreConfig(env, never) };
}

/** What git says when a host wants to know who is asking. GitHub also does for a repository that is not there. */
const ASKS = /could not read (Username|Password)|Authentication failed|Permission denied \(/i;

/** Runs git to read from `location`, with no sign-in. */
async function readFrom(
  location: string,
  args: readonly string[],
  cwd?: string,
  patience: Patience = SHORT,
  env = anonymousEnv(location),
  encoding: Encoding = "utf8",
): Promise<string> {
  try {
    return await gitAsync(args, cwd, env, patience, encoding);
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    if (/transport '.*' not allowed/i.test(e.message)) {
      throw new Error("That address is not an HTTPS one, and only those are read.", { cause: e });
    }
    if (!ASKS.test(e.message)) throw e;
    throw new Error("This repository asks for a sign-in. Content repositories must be public.", { cause: e });
  }
}

/** Tries to read `location`. Returns why it could not. */
export async function readProblem(location: string): Promise<string | undefined> {
  try {
    await readFrom(location, ["ls-remote", "--quiet", "--", location, "HEAD"]);
    return undefined;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Which version of git this is, in its own words. Throws when there is none. */
export async function gitVersion(): Promise<string> {
  return (await gitAsync(["--version"])).trim();
}

/** How long a run of git may take, in milliseconds. */
interface Patience {
  /** In all. A stranger's host could otherwise send a little at a time, and hold up a fetch for ever. */
  readonly total: number;
  /** With nothing printed. Only for a run with `--progress`, which prints as long as data comes. */
  readonly quiet?: number;
}

/** How what git prints becomes a string. In `latin1` each character is one byte, so any file comes through whole. */
type Encoding = "utf8" | "latin1";

const MINUTE = 60_000;
/** For what is quick, or asks a host for little. */
const SHORT: Patience = { total: MINUTE };
/** For what reads or writes every file, or sends them, and does not say how far it is. */
const LONG: Patience = { total: 30 * MINUTE };
/** For getting a whole repository, which takes as long as its size and the connection make it. */
const TRANSFER: Patience = { ...LONG, quiet: 2 * MINUTE };

/** What git prints with `--progress`, which is no part of what went wrong. */
const PROGRESS = /^(remote: )?([^:]+: +\d+(%|,|$)|Total \d|Delta compression )/;

/** Runs git without blocking. Throws an Error holding git's message on failure. */
function gitAsync(
  args: readonly string[],
  cwd?: string,
  env = quietEnv(),
  { total, quiet }: Patience = SHORT,
  encoding: Encoding = "utf8",
): Promise<string> {
  return new Promise((resolve, reject) => {
    let late: string | undefined;
    const stop = (why: string) => {
      late ??= `timed out: ${why}`;
      // A program that git started, such as ssh, can keep these open after git ends.
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.kill();
    };
    const minutes = (ms: number) => `${ms / MINUTE} minute${ms === MINUTE ? "" : "s"}`;
    const child = execFile(
      "git",
      [...LONG_PATHS, ...args],
      { cwd, env, maxBuffer: 16 * 1024 * 1024, encoding },
      (error, stdout, stderr) => {
        clearTimeout(end);
        clearTimeout(silence);
        if (error === null) {
          resolve(stdout);
          return;
        }
        const message = Buffer.from(stderr, encoding)
          .toString("utf8")
          .split(/[\r\n]+/)
          .map((l) => l.trim())
          .filter((l) => l !== "" && !l.startsWith("warning:") && !PROGRESS.test(l))
          .join(" ");
        reject(new Error(late ?? withoutTokens(message || error.message, env)));
      },
    );
    const end = setTimeout(() => stop(`it was not done after ${minutes(total)}`), total);
    let silence: NodeJS.Timeout | undefined;
    if (quiet !== undefined) {
      const listen = () => {
        clearTimeout(silence);
        silence = setTimeout(() => stop(`nothing came for ${minutes(quiet)}`), quiet);
      };
      listen();
      child.stderr?.on("data", listen);
    }
  });
}

/**
 * Tells git to keep every file as it is. A signature covers the exact bytes
 * of a file, and git can be set up to change line endings and more.
 */
const KEEP_BYTES = "* -text -filter -ident -working-tree-encoding";

/**
 * Makes git keep the exact bytes of every file in the clone at `dir`,
 * whatever the user's settings and the repository's own `.gitattributes`
 * say. Returns whether the clone was not set up that way before. If so, its
 * files may already have been changed: git now sees that they differ from
 * what is committed, and what is staged is unstaged, but no file is touched.
 *
 * A caller that repairs the files names a file as `unfinished`. It is there
 * from before anything changes until the caller deletes it, and while it is
 * there, the clone counts as not set up.
 */
export async function keepBytes(dir: string, unfinished?: string): Promise<boolean> {
  // `info/attributes` outranks every other attributes file and `core.autocrlf`, and is never published.
  const attributes = attributesFile(dir);
  const before = fs.existsSync(attributes) ? fs.readFileSync(attributes, "utf8") : "";
  const hasLine = before.split(/\r?\n/).includes(KEEP_BYTES);
  if (hasLine && (unfinished === undefined || !fs.existsSync(unfinished))) return false;
  if (unfinished !== undefined) fs.writeFileSync(unfinished, "");
  const gap = before === "" || before.endsWith("\n") ? "" : "\n";
  fs.mkdirSync(path.dirname(attributes), { recursive: true });
  if (!hasLine) fs.writeFileSync(attributes, `${before}${gap}${KEEP_BYTES}\n`);
  // The index holds sizes and times noted under the old settings, and git would trust them.
  fs.rmSync(await gitPath(dir, "index"), { force: true });
  await gitAsync(["reset", "--quiet"], dir, undefined, LONG);
  return true;
}

/** Where git keeps `name`, a path in its own directory, for the clone at `dir`. */
export async function gitPath(dir: string, name: string): Promise<string> {
  return path.resolve(dir, (await gitAsync(["rev-parse", "--git-path", name], dir)).replace(/\r?\n$/, ""));
}

/**
 * Clones `url` into `dir`, which must not exist yet or be empty. With
 * `branch`, shows what that branch holds if the repository has it, and the
 * default branch if not. Reads it with no sign-in, also when it is your own.
 * Set `httpsOnly` for an address that came from someone else's profile.
 */
export async function clone(url: string, dir: string, branch?: string, { httpsOnly = false } = {}): Promise<void> {
  await cloneWith([], httpsOnly ? strangerEnv(url) : anonymousEnv(url), url, dir, branch);
}

/** As `clone`, for an address that the user never saw: only over HTTPS, and with no history. */
export async function cloneStranger(url: string, dir: string, branch?: string): Promise<void> {
  await cloneWith(["--depth=1", "--no-single-branch", "--no-tags"], strangerEnv(url), url, dir, branch);
}

async function cloneWith(
  more: readonly string[],
  env: NodeJS.ProcessEnv,
  url: string,
  dir: string,
  branch?: string,
): Promise<void> {
  // No file may be written before `keepBytes`, or git could change its bytes.
  const args = ["clone", "--quiet", "--progress", "--no-checkout", ...more, "--", url, dir];
  await readFrom(url, args, undefined, TRANSFER, env);
  await keepBytes(dir);
  if (branch !== undefined && hasRemoteBranch(dir, branch)) {
    await gitAsync(["reset", "--hard", "--quiet", `refs/remotes/origin/${branch}`], dir, undefined, LONG);
  } else if (hasCommits(dir)) {
    await gitAsync(["reset", "--hard", "--quiet"], dir, undefined, LONG);
  }
}

/**
 * Makes an empty repository in `dir`, whose `origin` is `location`: the address of a static host, which git is never
 * asked to read or to push to.
 */
export async function makeRepository(dir: string, location: string): Promise<void> {
  await gitAsync(["init", "--quiet", "-b", "main", "--", dir]);
  await keepBytes(dir);
  await gitAsync(["remote", "add", "--", "origin", location], dir);
}

/** The most files that `peek` reads. Each can be a request of its own, and a stranger made the repository. */
const PEEK_FILES = 10;
/** The most paths that git is asked about in one run. Windows takes about 32,000 characters in all. */
const PATHS_AT_ONCE = 200;

/** A repository that is read a file at a time, as it is asked for. Nothing of it is kept once it is closed. */
export interface Peeked {
  /** The names in a directory of its tree. None when it is not there. */
  list(dir: string): Promise<string[]>;
  /** Those of `files` that are in its tree. Fetches nothing. */
  having(files: readonly string[]): Promise<string[]>;
  /** The bytes of a file, or undefined when it is not there. */
  read(file: string): Promise<Uint8Array<ArrayBuffer> | undefined>;
  /** Deletes all that was fetched. */
  close(): void;
}

/**
 * Starts to read the repository at `url` without keeping a copy of it: git
 * fetches the names of its files, and then each file that is asked for. A host
 * that cannot send one file at a time sends all of them, at depth 1. `branch`
 * is as for `clone`. With `stranger`, the address came from someone else, and
 * only HTTPS is read, as `cloneStranger` does. Call `close` when done.
 */
export async function openPeek(url: string, branch?: string, { stranger = false } = {}): Promise<Peeked> {
  const env = stranger ? strangerEnv(url) : anonymousEnv(url);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-peek-"));
  const close = () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  try {
    // The trees alone. Git asks for each file as it is read.
    const only = ["--no-checkout", "--depth=1", "--no-single-branch", "--filter=blob:none"];
    await readFrom(url, ["clone", "--quiet", ...only, "--", url, dir], undefined, SHORT, env);
  } catch (e) {
    close();
    throw e;
  }
  const empty = !hasCommits(dir);
  const ref = branch !== undefined && hasRemoteBranch(dir, branch) ? `refs/remotes/origin/${branch}` : "HEAD";
  /** The paths that `at` name in the tree, or with none, the names at its top. */
  const names = async (...at: readonly string[]) =>
    (
      await readFrom(
        url,
        ["ls-tree", "--name-only", "-z", ref, ...(at.length === 0 ? [] : ["--", ...at])],
        dir,
        SHORT,
        env,
      )
    )
      .split("\0")
      .filter((name) => name !== "");
  return {
    async list(at) {
      if (empty) return [];
      const prefix = `${at.replace(/\/+$/, "")}/`;
      if (prefix === "/") return names();
      return (await names(prefix)).flatMap((name) => (name.startsWith(prefix) ? [name.slice(prefix.length)] : []));
    },
    async having(files) {
      const found: string[] = [];
      for (let i = 0; !empty && i < files.length; i += PATHS_AT_ONCE) {
        found.push(...(await names(...files.slice(i, i + PATHS_AT_ONCE))));
      }
      return found;
    },
    async read(file) {
      if (empty || (await names(file)).length === 0) return undefined;
      // The bytes as they are: what is sealed in a private item is no text.
      const blob = ["cat-file", "blob", `${ref}:${file}`];
      return new Uint8Array(Buffer.from(await readFrom(url, blob, dir, SHORT, env, "latin1"), "latin1"));
    },
    close,
  };
}

/**
 * Reads a few files of the repository at `url` without keeping a copy of it.
 * `wanted` gives the path to read for a name at the top of the tree, if any.
 * Returns the bytes of each that is there, by the name. `branch` is as for
 * `clone`.
 */
export async function peek(
  url: string,
  wanted: (name: string) => string | undefined,
  branch?: string,
): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  const peeked = await openPeek(url, branch);
  try {
    const found = new Map<string, Uint8Array<ArrayBuffer>>();
    const files = (await peeked.list("")).flatMap((name) => {
      const file = wanted(name);
      return file === undefined ? [] : [{ name, file }];
    });
    // Only a file that is there counts: names that lead to none could otherwise hide the one that does.
    const there = new Set(await peeked.having(files.map(({ file }) => file)));
    for (const { name, file } of files.filter((f) => there.has(f.file)).slice(0, PEEK_FILES)) {
      const bytes = await peeked.read(file);
      if (bytes !== undefined) found.set(name, bytes);
    }
    return found;
  } finally {
    peeked.close();
  }
}

/** Whether `origin` had `branch` when it was last fetched. No network. */
export function hasRemoteBranch(dir: string, branch: string): boolean {
  return git(dir, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}`]).status === 0;
}

/** The branch checked out at `dir`, or undefined when there is none. */
export function currentBranch(dir: string): string | undefined {
  const { status, stdout } = git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  return status === 0 ? stdout.trim() : undefined;
}

/** Whether the clone at `dir` has any commit checked out. */
export function hasCommits(dir: string): boolean {
  return git(dir, ["rev-parse", "--verify", "--quiet", "HEAD"]).status === 0;
}

/**
 * Checks out `branch` in a fresh clone of your own repository: the one at
 * `origin` if it is there, else a new one from what is checked out.
 */
export async function checkoutBranch(dir: string, branch: string): Promise<void> {
  if (currentBranch(dir) === branch) return;
  const from = hasRemoteBranch(dir, branch) ? ["--track", `origin/${branch}`] : ["--no-track", "HEAD"];
  await gitAsync(["checkout", "--quiet", "-b", branch, ...from], dir);
}

/** Where `update` keeps what the default branch of `origin` holds, whatever that branch is called. */
const DEFAULT = "refs/nntp2/default";

/** Where `update` keeps the commit a copy was at before the last fetch that brought something. It is never pushed. */
const BEFORE_FETCH = "refs/nntp2/before-fetch";

/**
 * Fetches the clone at `dir` and resets it to what the default branch of its
 * repository holds now, even when the owner rewrote their history or renamed
 * that branch. With `branch`, it is reset to that branch if the owner has it,
 * and to the default branch if not, so a branch they deleted stops showing. A
 * file whose bytes git changed in an older copy gets the right ones. Untracked
 * files are left alone: the tool never writes them, so a person put them
 * there. A clone of a repository with nothing pushed yet is left as it is.
 * When what came is new, notes the commit it was at, for `addedByFetch`: `brings`
 * says of a file that is new or changed whether it counts. With `stranger`, which is for
 * a clone that `cloneStranger` made, it gets no history and notes nothing.
 * Throws when the repository had content and has no default branch any more.
 */
export async function update(
  dir: string,
  branch?: string,
  { stranger = false, brings = () => true }: { stranger?: boolean; brings?: (file: string) => boolean } = {},
): Promise<void> {
  const fetch = async (...more: string[]) => {
    const location = remoteUrl(dir) ?? "";
    const depth = stranger ? ["--depth=1", "--no-tags"] : [];
    const args = ["fetch", "--quiet", "--progress", "--force", "--prune", ...depth, "origin"];
    const refs = ["+refs/heads/*:refs/remotes/origin/*", ...more];
    const env = stranger ? strangerEnv(location) : anonymousEnv(location);
    await readFrom(location, [...args, ...refs], dir, TRANSFER, env);
  };
  let hasDefault = true;
  try {
    // `HEAD` there is the default branch as it is now. The upstream is the one it was when this was cloned.
    await fetch(`+HEAD:${DEFAULT}`);
  } catch (e) {
    if (!(e instanceof Error) || !/couldn't find remote ref HEAD/i.test(e.message)) throw e;
    // Git fetches nothing at all when one of them is missing.
    await fetch();
    hasDefault = false;
  }
  const named = branch !== undefined && hasRemoteBranch(dir, branch);
  if (!named && !hasDefault) {
    if (!hasCommits(dir)) return;
    throw new Error("the repository has no default branch any more, so this is the last copy. Ask its owner.");
  }
  await keepBytes(dir);
  const target = named ? `refs/remotes/origin/${branch}` : DEFAULT;
  if (!stranger && hasCommits(dir)) {
    const brought = changedBetween(dir, "HEAD", target).some((c) => c.kind !== "removed" && brings(c.path));
    if (brought) await gitAsync(["update-ref", BEFORE_FETCH, "HEAD"], dir);
  }
  await gitAsync(["reset", "--hard", "--quiet", target], dir, undefined, LONG);
}

/** What `addedByFetch` found in each copy, and the two commits it compared. */
const added = new Map<string, { readonly between: string; readonly files: ReadonlySet<string> }>();

/**
 * The files that came to the copy at `dir` since before the last fetch that brought something, by their paths in
 * the repository. Undefined when nothing came since it was cloned, and all of it is new.
 * Reads the difference once, and keeps it until the copy changes.
 */
export async function addedByFetch(dir: string): Promise<ReadonlySet<string> | undefined> {
  const listed = await gitAsync(["show-ref", "--head", BEFORE_FETCH], dir);
  // A branch of theirs can have a name that ends like this one, and is listed too.
  const commits = new Map(
    listed
      .split("\n")
      .map((line) => line.split(" ") as [string, string])
      .map(([c, r]) => [r, c]),
  );
  const [before, now] = [commits.get(BEFORE_FETCH), commits.get("HEAD")];
  if (before === undefined || now === undefined) return undefined;
  const between = `${before} ${now}`;
  const known = added.get(dir);
  if (known?.between === between) return known.files;
  const files = new Set(changedBetween(dir, before, now).flatMap((c) => (c.kind === "new" ? [c.path] : [])));
  added.set(dir, { between, files });
  return files;
}

/** The bytes of `file`, a path relative to the repository, as committed at `HEAD`. */
export function committedBytes(dir: string, file: string): Uint8Array<ArrayBuffer> {
  const bytes = fileAt(dir, "HEAD", file);
  if (bytes === undefined) throw new Error(`could not read what is committed at ${file}`);
  return bytes;
}

/** The bytes of `file`, a path relative to the repository, in `commit`, or undefined when it has no such file. */
export function fileAt(dir: string, commit: string, file: string): Uint8Array<ArrayBuffer> | undefined {
  const result = spawnSync("git", [...LONG_PATHS, "-C", dir, "cat-file", "blob", `${commit}:${file}`], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error !== undefined) throw new Error(`could not run git: ${result.error.message}`);
  return result.status === 0 ? new Uint8Array(result.stdout) : undefined;
}

/** The name of the bytes of each file under `under` in `commit`, by its path. See `blobs`. */
export function committedFiles(dir: string, under: string, commit = "HEAD"): Map<string, string> {
  if (!hasCommits(dir)) return new Map();
  const out = gitOn(dir, ["ls-tree", "-r", "-z", commit, "--", under], "").toString("utf8");
  // Each is `<mode> <type> <name>`, a tab and the path.
  const lines = out.split("\0").filter((line) => line !== "");
  return new Map(lines.map((line) => [line.slice(line.indexOf("\t") + 1), line.split(/[ \t]/)[2]!]));
}

/** Puts `file`, a path relative to the repository, back to what is committed at `HEAD`. */
export async function restore(dir: string, file: string): Promise<void> {
  await gitAsync(["checkout", "--quiet", "HEAD", "--", file], dir);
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

/**
 * The URL of the clone's `origin` remote, or undefined if it has none. It is
 * the one in the clone's own settings: `git remote get-url` would apply the
 * user's own rules for addresses, which can turn it into another.
 */
export function remoteUrl(dir: string, remote = "origin"): string | undefined {
  const { status, stdout } = git(dir, ["config", "--local", "--get", `remote.${remote}.url`]);
  return status === 0 ? stdout.trim() : undefined;
}

/** Where the clone at `dir` pushes, when that is not the URL of `origin`, or of `remote`. */
export function pushUrl(dir: string, remote = "origin"): string | undefined {
  const { status, stdout } = git(dir, ["config", "--local", "--get", `remote.${remote}.pushurl`]);
  return status === 0 ? stdout.trim() : undefined;
}

/** The setting `name` in the clone's own settings, whatever the user's other settings say. */
export function localSetting(dir: string, name: string): string | undefined {
  const { status, stdout } = git(dir, ["config", "--local", "--get", name]);
  return status === 0 ? stdout.trim() : undefined;
}

/** Puts `value` in the clone's own settings, or takes the setting out. */
export async function setLocalSetting(dir: string, name: string, value: string | undefined): Promise<void> {
  if (value !== undefined) await gitAsync(["config", "--local", "--replace-all", name, value], dir);
  // Git refuses to take out one that is not there.
  else if (localSetting(dir, name) !== undefined) await gitAsync(["config", "--local", "--unset-all", name], dir);
}

/** Makes the clone at `dir` push to `url`, and leaves where it is read from. */
export async function setPushUrl(dir: string, url: string): Promise<void> {
  await gitAsync(["remote", "set-url", "--push", "--", "origin", url], dir);
}

/** Makes `location` the address that the clone at `dir` reads from, and `push`, if it is another one, the one it pushes to. */
export async function setOrigin(dir: string, { location, push }: OwnAddresses): Promise<void> {
  // This one first. A move that is stopped after it is seen, because the profile does not name the new address yet.
  await gitAsync(["remote", "set-url", "--", "origin", location], dir);
  if (push !== undefined) await setPushUrl(dir, push);
  else if (pushUrl(dir) !== undefined) await gitAsync(["config", "--unset-all", "remote.origin.pushurl"], dir);
}

/** The remote that keeps the address from before a move, until the user ends the move. */
export const BEFORE_MOVE = "nntp2-before-move";

/** The address that people read before the move that is going on, or undefined when none is. */
export const beforeMove = (dir: string): string | undefined => remoteUrl(dir, BEFORE_MOVE);

/**
 * Keeps the addresses that `origin` has now as those from before a move, with
 * nntp2's own settings of it, such as a target. `commit` is the last that was
 * published there.
 */
export async function keepBeforeMove(dir: string, commit: string): Promise<void> {
  const location = remoteUrl(dir);
  if (location === undefined) throw new Error(`${dir} has no origin`);
  await dropBeforeMove(dir);
  await gitAsync(["remote", "add", "--", BEFORE_MOVE, location], dir);
  const push = pushUrl(dir);
  if (push !== undefined) await gitAsync(["remote", "set-url", "--push", "--", BEFORE_MOVE, push], dir);
  const { stdout } = git(dir, ["config", "--local", "-z", "--get-regexp", "^remote\\.origin\\.nntp2-"]);
  for (const entry of stdout.split("\0").filter((e) => e !== "")) {
    const [name, value] = [entry.slice(0, entry.indexOf("\n")), entry.slice(entry.indexOf("\n") + 1)];
    await gitAsync(["config", "--local", `remote.${BEFORE_MOVE}.${name.slice("remote.origin.".length)}`, value], dir);
  }
  await noteOn(dir, BEFORE_MOVE, commit);
}

/** Forgets the addresses from before a move. It changes nothing there. */
export async function dropBeforeMove(dir: string): Promise<void> {
  if (beforeMove(dir) !== undefined) await gitAsync(["remote", "remove", BEFORE_MOVE], dir);
}

const sentRef = (dir: string, remote: string): string => `refs/remotes/${remote}/${currentBranch(dir) ?? ""}`;

/** The newest commit that `remote` is known to have on the branch named as the current one. No network. */
export const sentTo = (dir: string, remote: string): string | undefined => commitAt(dir, sentRef(dir, remote))?.commit;

/** Notes that `remote` has `commit` on the branch named as the current one. No network. */
export async function noteOn(dir: string, remote: string, commit: string): Promise<void> {
  await gitAsync(["update-ref", sentRef(dir, remote), commit], dir);
}

/** The commits that `tip` has which changed `file`, newest first. No network. */
export const commitsChanging = (dir: string, tip: string, file: string): string[] =>
  listCommits(dir, [tip, "--", `:(literal)${file}`]);

/** The newest commit of the upstream branch, or undefined with none. No network. */
export const upstreamCommit = (dir: string): string | undefined => commitAt(dir, "@{upstream}")?.commit;

/** Notes that `origin` has `commit` on the branch named as the current one, and makes that the upstream. No network. */
export async function noteOnOrigin(dir: string, commit: string): Promise<void> {
  const branch = currentBranch(dir);
  if (branch === undefined) throw new Error(`${dir} is on no branch`);
  await gitAsync(["update-ref", `refs/remotes/origin/${branch}`, commit], dir);
  await follow(dir, branch);
}

/** The commit of each branch and tag at `location`, by its name, and of `HEAD`. Read with no sign-in. */
export async function refsAt(location: string): Promise<Map<string, string>> {
  const out = await readFrom(location, ["ls-remote", "--quiet", "--", location]);
  const lines = out.split("\n").filter((line) => line !== "");
  return new Map(lines.map((line) => line.split("\t") as [string, string]).map(([commit, name]) => [name, commit]));
}

/** Whether the clone at `dir` has `commit`. */
export const hasCommit = (dir: string, commit: string): boolean =>
  git(dir, ["cat-file", "-e", `${commit}^{commit}`]).status === 0;

/**
 * The paths under `paths` that differ from what is committed: changed,
 * added, deleted or untracked, each relative to the repository. A file that
 * git ignores is left out unless `wanted` gives true for its path. For the
 * user's own content use `ownChanges` in `src/tree.ts`. No network.
 */
export function changes(
  dir: string,
  paths: readonly string[],
  wanted?: (file: string) => boolean,
): Pick<Change, "path" | "kind">[] {
  // Without renames each entry is one path, and what `commit` is given has every path that changed.
  // `traditional` names each file in an ignored directory, where `matching` names only the directory.
  const ignored = wanted === undefined ? [] : ["--ignored=traditional"];
  const args = ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", ...ignored, "--", ...paths];
  const out: Pick<Change, "path" | "kind">[] = [];
  for (const entry of gitOn(dir, args, "").toString("utf8").split("\0")) {
    if (entry.length < 4) continue;
    // Two letters: the index, then the working tree, which is what gets committed.
    const status = entry.slice(0, 2);
    // Staged as new by a publish that was stopped, and deleted since: it was never committed.
    if (status === "AD") continue;
    if (status === "!!" && wanted?.(entry.slice(3)) !== true) continue;
    const kind = status[1] === "D" || status === "D " ? "removed" : /[?A!]/.test(status) ? "new" : "changed";
    out.push({ path: entry.slice(3), kind });
  }
  return out;
}

/** Who a commit is by. */
export interface Author {
  readonly name: string;
  readonly email: string;
}

const authorEnv = ({ name, email }: Author): NodeJS.ProcessEnv => ({
  ...process.env,
  GIT_AUTHOR_NAME: name,
  GIT_AUTHOR_EMAIL: email,
  GIT_COMMITTER_NAME: name,
  GIT_COMMITTER_EMAIL: email,
});

/**
 * Commits exactly `paths`, as they are in the working tree, and nothing else
 * that may be staged. It finishes what one that was stopped had staged. The
 * author and committer are `author`, whatever the user's own git
 * configuration says.
 */
export function commit(dir: string, paths: readonly string[], message: string, author: Author): void {
  const env = authorEnv(author);
  // On standard input, because there can be more paths than fit in the arguments of a program.
  const run = (args: readonly string[], input: readonly string[]) =>
    gitOn(dir, ["-c", "commit.gpgsign=false", ...args], input.map((p) => `${p}\0`).join(""), env).toString("utf8");
  // Not `git add`, which refuses a path that is gone and whose removal is staged already.
  run(["update-index", "--add", "--remove", "-z", "--stdin"], paths);
  // `git commit` refuses a path that is nowhere, and one where nothing changed.
  const staged = new Set(run(["diff", "--cached", "--name-only", "--no-renames", "-z"], []).split("\0"));
  const changed = paths.filter((p) => staged.has(p));
  if (changed.length === 0) return;
  const from = ["--pathspec-from-file=-", "--pathspec-file-nul"];
  run(["--literal-pathspecs", "commit", "--quiet", "--no-verify", "-m", message, ...from], changed);
}

/** What is known of `origin`, from one run of git. No network: it is as last fetched or pushed. */
interface Origin {
  /** The full name of the upstream branch of the one checked out, or undefined when it has none, or that branch is not here. */
  readonly upstream: string | undefined;
  /** Every branch of `origin`, by its full name. */
  readonly branches: readonly string[];
}

function originOf(dir: string): Origin {
  // `%(HEAD)` marks the branch that is checked out. Its upstream counts only when that branch is here, as `@{upstream}`.
  const format = "--format=%(HEAD)%00%(refname)%00%(upstream)";
  const out = gitOn(dir, ["for-each-ref", format, "refs/heads", "refs/remotes"], "").toString("utf8");
  const lines = out.split("\n").filter((line) => line !== "");
  const refs = lines.map((line) => line.split("\0") as [string, string, string]);
  const names = new Set(refs.map(([, name]) => name));
  const wanted = refs.find(([head]) => head === "*")?.[2];
  return {
    upstream: wanted !== undefined && names.has(wanted) ? wanted : undefined,
    branches: [...names].filter((name) => name.startsWith("refs/remotes/origin/")),
  };
}

/**
 * The commits that `origin` has, as arguments for `git rev-list`: those of the upstream branch, or with no
 * upstream yet, of every branch of `origin`. No network: they are as last fetched or pushed.
 */
function published(dir: string): string[] {
  return [originOf(dir).upstream ?? "--remotes=origin"];
}

/** How many commits that `tip` has are not published. No network. */
export function unpushed(dir: string, tip = "HEAD"): number {
  return unpushedCommits(dir, tip).length;
}

function unpushedCommits(dir: string, tip = "HEAD"): string[] {
  if (tip !== "HEAD" && !hasCommits(dir)) return [];
  return orNone(() => listCommits(dir, [tip, "--not", ...published(dir)]), []);
}

/**
 * What `ask` gives, or `none` when it failed because `HEAD` has no commit.
 * Asking straight away is one run of git, where asking first whether there is
 * a commit is two. Any other failure is thrown. `ask` runs git with
 * `IN_ENGLISH`, so that the message can be read.
 */
function orNone<T>(ask: () => T, none: T): T {
  try {
    return ask();
  } catch (e) {
    if (e instanceof Error && NO_HEAD.test(e.message)) return none;
    throw e;
  }
}

/** What `git rev-list` and `git log` say, with `IN_ENGLISH`, when `HEAD` has no commit. */
const NO_HEAD = /bad revision 'HEAD'|argument 'HEAD': unknown revision/;

/** Git's messages in English, whatever language the user's are in. It changes no output that is read. */
const IN_ENGLISH = (): NodeJS.ProcessEnv => ({ ...process.env, ...NEVER_ASK, LC_ALL: "C" });

function listCommits(dir: string, range: readonly string[]): string[] {
  const out = gitOn(dir, ["rev-list", ...range], "", IN_ENGLISH()).toString("utf8");
  return out.split("\n").filter((line) => line !== "");
}

/** The commit checked out at `dir`, by its hash, or undefined when there is none. */
export function headCommit(dir: string): string | undefined {
  const { status, stdout } = git(dir, ["rev-parse", "--verify", "--quiet", "HEAD"]);
  return status === 0 ? stdout.trim() : undefined;
}

/**
 * The newest commit that both `HEAD` and `origin` have, or undefined when
 * there is none. It is not always the upstream branch, which can have
 * commits that are not here.
 */
export function publishedBase(dir: string): string | undefined {
  const refs = publishedRefs(dir);
  if (refs.length === 0) return undefined;
  const { status, stdout } = git(dir, ["merge-base", "HEAD", ...refs]);
  if (status !== 0 && status !== 1) throw new Error(`could not compare ${dir} with what is published`);
  return status === 0 ? stdout.trim() : undefined;
}

/** The names that `published` stands for: the upstream branch, or every branch of `origin`. */
function publishedRefs(dir: string): readonly string[] {
  const { upstream, branches } = originOf(dir);
  return upstream !== undefined ? [upstream] : branches;
}

/** Every branch of `origin`, as last fetched or pushed to. */
function originRefs(dir: string): readonly string[] {
  return originOf(dir).branches;
}

/** Whether `origin` had `file`, a path relative to the repository, when it was last fetched or pushed to. No network. */
export function isPublished(dir: string, file: string): boolean {
  return publishedRefs(dir).some((ref) => git(dir, ["cat-file", "-e", `${ref}:${file}`]).status === 0);
}

/**
 * The commits that `HEAD` has and no branch of `origin` is known to have had,
 * newest first. Stricter than `unpushed`, which looks at one branch: a commit
 * that is on any of them reached the host, and must never be replaced. No network.
 */
export function unsentCommits(dir: string): string[] {
  return orNone(() => listCommits(dir, ["HEAD", "--not", "--remotes=origin"]), []);
}

/** `HEAD`, and the commits it was at before, that no branch of `origin` is known to have had, newest first. No network. */
export function neverSent(dir: string): string[] {
  const seen = orNone(() => listCommits(dir, ["--walk-reflogs", "HEAD"]), []);
  // With no such branch, `rev-list` would be asked about nothing.
  const sent = new Set(originRefs(dir).length === 0 ? [] : listCommits(dir, ["--remotes=origin"]));
  // A commit made with the log turned off is not in it.
  return [...new Set([...unsentCommits(dir), ...seen])].filter((commit) => !sent.has(commit));
}

/** The newest commit of `HEAD` that `origin` is known to have had, or undefined when there is none. No network. */
export function sentBase(dir: string): string | undefined {
  const refs = originRefs(dir);
  if (refs.length === 0 || !hasCommits(dir)) return undefined;
  const { status, stdout } = git(dir, ["merge-base", "HEAD", ...refs]);
  if (status !== 0 && status !== 1) throw new Error(`could not compare ${dir} with what is published`);
  return status === 0 ? stdout.trim() : undefined;
}

/** The path of every file under `under` that a commit which `origin` is known to have had changed. No network. */
export function everSent(dir: string, under: string): Set<string> {
  return namesIn(dir, ["--remotes=origin"], under);
}

/** The path of every file under `under` that one of `unsentCommits` changed. */
export function inUnsent(dir: string, under: string): Set<string> {
  return orNone(() => namesIn(dir, ["HEAD", "--not", "--remotes=origin"], under), new Set<string>());
}

function namesIn(dir: string, range: readonly string[], under: string): Set<string> {
  // With no such branch, `--remotes` names nothing, and `git log` would fall back to `HEAD`.
  if (range[0] !== "HEAD" && originRefs(dir).length === 0) return new Set();
  const args = ["-c", "log.showSignature=false", "log", "--format=", "--name-only", "--no-renames", "-m", "-z"];
  const out = gitOn(dir, [...args, ...range, "--", `:(literal)${under}`], "", IN_ENGLISH()).toString("utf8");
  return new Set(out.split("\0").filter((name) => name !== ""));
}

/** Where `fetchOwnBranch` keeps the commit that it found. It is never pushed. */
const ON_HOST = "refs/nntp2/on-host";

/**
 * Asks the host which commit it has on the branch that is checked out at
 * `dir`, with no sign-in, and fetches it. Returns undefined when it has no
 * such branch. Changes no file and not `HEAD`. What `origin` is known to have
 * is brought up to date, and never goes back to an older commit: one that was
 * there once was published. Throws when the host cannot be read.
 */
export async function fetchOwnBranch(dir: string): Promise<string | undefined> {
  const branch = currentBranch(dir);
  if (branch === undefined) throw new Error(`${dir} is on no branch`);
  const location = remoteUrl(dir);
  if (location === undefined) throw new Error(`${dir} has no origin`);
  // An empty `--refmap` keeps git from moving its own note of the branch, also to an older commit.
  const args = ["fetch", "--quiet", "--progress", "--no-tags", "--refmap=", "origin"];
  try {
    await readFrom(location, [...args, `+refs/heads/${branch}:${ON_HOST}`], dir, TRANSFER);
  } catch (e) {
    if (e instanceof Error && /couldn't find remote ref/i.test(e.message)) return undefined;
    throw e;
  }
  const found = (await gitAsync(["rev-parse", "--verify", ON_HOST], dir)).trim();
  const known = `refs/remotes/origin/${branch}`;
  if (!hasRemoteBranch(dir, branch) || isAhead(dir, known, found)) await gitAsync(["update-ref", known, found], dir);
  return found;
}

/** Whether `commit` was checked out at `dir` at some time, as far as git remembers. */
export function wasHere(dir: string, commit: string): boolean {
  const { status, stdout } = git(dir, ["rev-list", "--walk-reflogs", "HEAD"]);
  return status === 0 && stdout.split("\n").includes(commit);
}

/**
 * Makes one commit of what `HEAD` has, straight after `base`, and puts the
 * branch on it, in place of the commits since. Each path in `back` is as it
 * is in `base`. With nothing that differs from `base`, the branch goes back to
 * that. Changes no file. The caller makes sure that the host has no commit
 * that this takes away. One that is stopped leaves the old commits or the new one.
 */
export function replaceCommits(
  dir: string,
  base: string | undefined,
  back: readonly string[],
  message: string,
  author: Author,
): void {
  const head = headCommit(dir);
  if (head === undefined || head === base) return;
  const [, ...parents] = gitOn(dir, ["rev-list", "--parents", "-n", "1", head], "").toString("utf8").trim().split(" ");
  // It is one commit already.
  if (back.length === 0 && parents.join() === (base ?? "")) return;

  const was = base === undefined ? new Map<string, string>() : filesAt(dir, base);
  // Each is `<mode> <name>`, a tab and the path. The mode 0 takes the path out.
  const entries = back.map((file) => `${was.get(file) ?? `0 ${"0".repeat(head.length)}`}\t${file}\0`).join("");
  const own = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-index-")), "index");
  const env = { ...authorEnv(author), GIT_INDEX_FILE: own };
  const ask = (args: readonly string[], input = "") => gitOn(dir, args, input, env).toString("utf8").trim();
  try {
    ask(["read-tree", head]);
    ask(["update-index", "-z", "--index-info"], entries);
    const tree = ask(["write-tree"]);
    const same = base !== undefined && tree === ask(["rev-parse", `${base}^{tree}`]);
    const after = base === undefined ? [] : ["-p", base];
    const next = same ? base : ask(["-c", "commit.gpgsign=false", "commit-tree", tree, ...after], `${message}\n`);
    ask(["update-ref", "-m", "nntp2: replace what was not published", "HEAD", next, head]);
  } finally {
    fs.rmSync(path.dirname(own), { recursive: true, force: true, maxRetries: 5 });
  }
  // Or git would go on listing them as staged.
  gitOn(dir, ["update-index", "-z", "--index-info"], entries);
}

/** The mode and the name of the bytes of each file in `commit`, by its path. */
function filesAt(dir: string, commit: string): Map<string, string> {
  const lines = gitOn(dir, ["ls-tree", "-r", "-z", commit], "").toString("utf8").split("\0");
  return new Map(
    lines
      .filter((line) => line !== "")
      .map((line) => {
        const tab = line.indexOf("\t");
        const [mode, , name] = line.slice(0, tab).split(" ");
        return [line.slice(tab + 1), `${mode} ${name}`];
      }),
  );
}

/** Puts the branch checked out at `dir` on `commit`. Changes no file, and nothing that is staged. */
export async function moveBranch(dir: string, commit: string): Promise<void> {
  await gitAsync(["update-ref", "-m", "nntp2: discard what was not published", "HEAD", commit], dir);
}

/** Takes back what is staged under `paths`. Changes no file. */
export async function unstage(dir: string, paths: readonly string[]): Promise<void> {
  await gitAsync(["reset", "--quiet", "HEAD", "--", ...paths.map((p) => `:(literal)${p}`)], dir, undefined, LONG);
}

/** Runs git on `input`, and gives the bytes it prints. */
function gitOn(
  dir: string,
  args: readonly string[],
  input: string,
  env: NodeJS.ProcessEnv = { ...process.env, ...NEVER_ASK },
): Buffer {
  const result = spawnSync("git", [...LONG_PATHS, "-C", dir, ...args], { input, env, maxBuffer: 1024 * 1024 * 1024 });
  if (result.error !== undefined) throw new Error(`could not run git: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed in ${dir}: ${result.stderr.toString().trim()}`);
  }
  return result.stdout;
}

/** A file that a commit changed. */
export interface Committed {
  /** Relative to the repository. */
  readonly path: string;
  /** Names the bytes it has after the commit, or had before one that removed it. See `blobs`. */
  readonly blob: string;
  /** Whether the commit removed it. */
  readonly removed: boolean;
}

/** The files that each unpushed commit of `tip` changed. A commit that changed none has an empty list. */
export function unpushedFiles(dir: string, tip = "HEAD"): Committed[][] {
  return filesOf(dir, unpushedCommits(dir, tip));
}

/** The files that each published commit changed. No network. */
export function publishedFiles(dir: string): Committed[][] {
  return filesOf(dir, listCommits(dir, published(dir)));
}

function filesOf(dir: string, commits: readonly string[]): Committed[][] {
  const files = new Map<string, Committed[]>(commits.map((commit) => [commit, []]));
  if (files.size === 0) return [];
  const args = ["diff-tree", "--stdin", "--root", "--raw", "--no-abbrev", "--no-renames", "-r", "-m", "-z"];
  let of: Committed[] | undefined;
  const parts = gitOn(dir, args, [...files.keys(), ""].join("\n"))
    .toString("utf8")
    .split("\0");
  // Each commit, then for each file `:<modes> <before> <after> <status>` and its path.
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (!part.startsWith(":")) {
      of = files.get(part) ?? of;
      continue;
    }
    const [, , before, after, status] = part.split(" ") as [string, string, string, string, string];
    const removed = status === "D";
    of?.push({ path: parts[++i]!, blob: removed ? before : after, removed });
  }
  return [...files.values()];
}

/**
 * The names that git gives to a file with these bytes: one for each kind of
 * repository, by the hash that it uses. Worked out here and not by git, so
 * that a secret can be looked for without giving it to another program.
 */
export function blobNames(bytes: Uint8Array): string[] {
  return ["sha1", "sha256"].map((hash) =>
    createHash(hash).update(`blob ${bytes.length}\0`).update(bytes).digest("hex"),
  );
}

/** The bytes that each of `names` stands for. All in one run of git, because there can be many. */
export function blobs(dir: string, names: readonly string[]): Map<string, Uint8Array<ArrayBuffer>> {
  const found = new Map<string, Uint8Array<ArrayBuffer>>();
  if (names.length === 0) return found;
  const out = gitOn(dir, ["cat-file", "--batch"], [...new Set(names), ""].join("\n"));
  // Each is `<name> blob <size>`, a line end, the bytes and a line end.
  for (let at = 0; at < out.length;) {
    const end = out.indexOf("\n", at);
    const [name, type, size] = out.toString("utf8", at, end).split(" ");
    at = end + 1;
    if (type !== "blob") continue;
    found.set(name!, new Uint8Array(out.subarray(at, at + Number(size))));
    at += Number(size) + 1;
  }
  return found;
}

/**
 * The names of the bytes that `file` had in the commits that `HEAD` reaches,
 * newest first, from at most `most` commits that changed it, with none for one
 * that removed it. Read them with `blobs`. Throws when there is no `HEAD`.
 */
export function versionsOf(dir: string, file: string, most: number): string[] {
  const args = ["log", `-n${most}`, "--format=", "--raw", "--no-abbrev", "--no-renames", "-z", "HEAD", "--"];
  const out = gitOn(dir, [...args, `:(literal)${file}`], "", IN_ENGLISH()).toString("utf8");
  // For each commit, `:<modes> <before> <after> <status>` and the path.
  return out
    .split("\0")
    .filter((part) => part.startsWith(":"))
    .map((part) => part.split(" ") as [string, string, string, string, string])
    .filter(([, , , , status]) => status !== "D")
    .map(([, , , after]) => after);
}

/**
 * The largest push, in bytes, that git sends over HTTPS with its length given
 * first. Git's own limit is 1 MiB, which one image can pass. It sends more than
 * that in chunks, and a server or a proxy on the way can refuse those with
 * "HTTP 400".
 */
const POST_BUFFER = 500_000_000;

/** Makes git give up on a push over HTTPS when less than one byte a second went either way for two minutes. */
const GIVE_UP = ["-c", "http.lowSpeedLimit=1", "-c", "http.lowSpeedTime=120"] as const;

/**
 * Pushes `commit` to the branch of `origin` named as the current one, and
 * makes that the upstream. It takes a hash, and not whatever `HEAD` is by
 * now, so that what is pushed is what the caller checked.
 */
export async function push(dir: string, commit: string): Promise<void> {
  await follow(dir, await pushTo(dir, "origin", commit));
}

/**
 * Pushes `commit` to `to`, a remote or an address, on the branch named as
 * the current one. Never forces. Returns the name of the branch.
 */
export async function pushTo(dir: string, to: string, commit: string): Promise<string> {
  const branch = currentBranch(dir);
  if (branch === undefined) throw new Error(`${dir} is on no branch`);
  // Over HTTPS git prints nothing while it sends, so silence does not say that a push has stopped.
  const settings = ["-c", `http.postBuffer=${POST_BUFFER}`, ...GIVE_UP];
  await gitAsync([...settings, "push", "--quiet", "--", to, `${commit}:refs/heads/${branch}`], dir, undefined, LONG);
  return branch;
}

/** A branch that no content repository has, so that the host is asked about a new one. */
const TEST_BRANCH = "nntp2-test";

/**
 * Asks `origin` whether this computer may push to it, signed in as `push` is.
 * Sends nothing and makes no branch there. Returns why not. The host does not
 * run its hooks or its rules for a branch, so a push can still be refused.
 */
export async function pushProblem(dir: string): Promise<string | undefined> {
  try {
    const commit = headCommit(dir) ?? looseCommit(dir);
    const args = ["push", "--dry-run", "--quiet", "--", "origin", `${commit}:refs/heads/${TEST_BRANCH}`];
    await gitAsync([...GIVE_UP, ...args], dir);
    return undefined;
  } catch (e) {
    // The address to push to is as the user typed it, and git can print it.
    return (e instanceof Error ? e.message : String(e)).replace(/:\/\/[^/\s]*@/g, "://");
  }
}

/** An empty commit that is on no branch. With nothing committed, git would refuse a push before it asks the host. */
function looseCommit(dir: string): string {
  const tree = gitOn(dir, ["mktree"], "").toString("utf8").trim();
  const author = authorEnv({ name: "nntp2", email: "test@nntp2.invalid" });
  return gitOn(dir, ["commit-tree", tree], "Test\n", author).toString("utf8").trim();
}

/** Makes `branch` of `origin` the upstream of the one here, as `push -u` does. That does nothing when it is given a hash. */
async function follow(dir: string, branch: string): Promise<void> {
  await gitAsync(["config", `branch.${branch}.remote`, "origin"], dir);
  await gitAsync(["config", `branch.${branch}.merge`, `refs/heads/${branch}`], dir);
}

/**
 * What to do about a push that failed with `message`, after it, or nothing:
 * what signs in at the host that git is not signed in to. Signed in to `gh` is
 * not yet signed in for git.
 */
export function signInHint(message: string): string {
  const host = /could not read Username for 'https:\/\/([^/':]+)/.exec(message)?.[1]?.toLowerCase();
  if (host === undefined) return "";
  if (host === "github.com") return `\nGit is not signed in to GitHub. Run "gh auth login", then "gh auth setup-git".`;
  return (
    `\nGit is not signed in to ${host}. Run "nntp2 sign-in set ${host}" to give a token for it, ` +
    "or add an SSH key to your account there and push to the repository's SSH address."
  );
}

/**
 * Deletes `branch` from `origin`, if it is there. Refuses the default
 * branch, which is what everyone else reads. Returns whether it deleted one.
 */
export async function deleteRemoteBranch(dir: string, branch: string): Promise<boolean> {
  const head = await gitAsync(["ls-remote", "--symref", "origin", "HEAD"], dir);
  if (head.split("\n").some((l) => l.startsWith(`ref: refs/heads/${branch}\t`))) {
    throw new Error(`${branch} is the default branch of ${remoteUrl(dir)}. Not deleting it.`);
  }
  if ((await gitAsync(["ls-remote", "origin", `refs/heads/${branch}`], dir)).trim() === "") return false;
  await gitAsync(["push", "--quiet", "origin", "--delete", `refs/heads/${branch}`], dir);
  return true;
}

// The rest is for the code repository, which `src/update.ts` brings up to date.

/** Where `origin` had `main` when it was last fetched. */
export const ORIGIN_MAIN = "refs/remotes/origin/main";

/**
 * Fetches `main` from `origin`, and nothing else. Changes no file that is
 * checked out. This is code and no content, and a fork of it can be private, so
 * it may use the sign-in that git has, but not the token.
 */
export async function fetchMain(dir: string): Promise<void> {
  // Both names, so that it works whatever the clone is set up to fetch.
  await gitAsync(
    ["fetch", "--quiet", "--no-tags", "origin", `+refs/heads/main:${ORIGIN_MAIN}`],
    dir,
    quietEnv(withoutToken(process.env)),
  );
}

/** When anything was last fetched into the clone at `dir`, as an ISO time. A fetch that failed does not count. */
export async function lastFetchOf(dir: string): Promise<string | undefined> {
  const stat = fs.statSync(await gitPath(dir, "FETCH_HEAD"), { throwIfNoEntry: false });
  return stat === undefined || stat.size === 0 ? undefined : stat.mtime.toISOString();
}

/** One commit, as its log has it. */
export interface Logged {
  readonly commit: string;
  readonly subject: string;
  /** When it was committed, as an ISO time in UTC. */
  readonly date: string;
}

/** Undefined when git knows no such commit. */
function log(dir: string, args: readonly string[]): Logged[] | undefined {
  const format = "--format=%H%x09%cI%x09%s";
  // A setting of the user's can add lines about signatures.
  const { status, stdout } = git(dir, ["-c", "log.showSignature=false", "log", format, ...args, "--"]);
  if (status !== 0) return undefined;
  return stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const [commit, date, ...subject] = line.split("\t");
      // Git gives the offset of whoever made the commit.
      return { commit: commit!, subject: subject.join("\t"), date: new Date(date!).toISOString() };
    });
}

/** The commit that `ref` names, or undefined when there is none. */
export const commitAt = (dir: string, ref: string): Logged | undefined => log(dir, ["-1", ref])?.[0];

/** The commits that `to` has and `from` does not, newest first, without merge commits. */
export function commitsBetween(dir: string, from: string, to: string): Logged[] {
  const commits = log(dir, ["--no-merges", `${from}..${to}`]);
  if (commits === undefined) throw new Error(`could not read the log of ${dir}`);
  return commits;
}

/** Whether `to` has every commit that `from` has, so that going from one to the other loses nothing. */
export function isAhead(dir: string, from: string, to: string): boolean {
  return git(dir, ["merge-base", "--is-ancestor", from, to]).status === 0;
}

/** The newest commit that both `one` and `other` come from, or undefined when they share none. */
export function commonBase(dir: string, one: string, other: string): string | undefined {
  const { status, stdout } = git(dir, ["merge-base", one, other]);
  return status === 0 && stdout.trim() !== "" ? stdout.trim() : undefined;
}

/** The files that differ between two commits. A file that moved is one removed and one added. */
export function changedBetween(dir: string, from: string, to: string): Pick<Change, "path" | "kind">[] {
  const { status, stdout } = git(dir, ["diff-tree", "-r", "--no-renames", "--name-status", "-z", from, to]);
  if (status !== 0) throw new Error(`could not compare ${from} and ${to} in ${dir}`);
  const out: Pick<Change, "path" | "kind">[] = [];
  const parts = stdout.split("\0");
  // A letter, then the path it is about.
  for (let i = 0; i + 1 < parts.length; i += 2) {
    out.push({ path: parts[i + 1]!, kind: parts[i] === "A" ? "new" : parts[i] === "D" ? "removed" : "changed" });
  }
  return out;
}

/** Whether any file that git tracks differs from what is committed, staged or not. Writes nothing. */
export function hasTrackedChanges(dir: string): boolean {
  // Without the first option, git may write down the sizes and times that it looked up.
  const { status, stdout } = git(dir, ["--no-optional-locks", "status", "--porcelain", "--untracked-files=no"]);
  if (status !== 0) throw new Error(`could not read the status of ${dir}`);
  return stdout !== "";
}

/** Whether there is any file under `file`, a path relative to the repository, that git does not track, ignored or not. */
export function hasUntracked(dir: string, file: string): boolean {
  const { status, stdout } = git(dir, ["ls-files", "--others", "-z", "--", `:(literal)${file}`]);
  if (status !== 0) throw new Error(`could not list the files in ${dir}`);
  return stdout !== "";
}

/** Moves the branch checked out at `dir` forward to `commit`, with its files. Refuses to do anything else. */
export async function fastForward(dir: string, commit: string): Promise<void> {
  await gitAsync(["merge", "--quiet", "--ff-only", commit], dir);
}
