/**
 * Brings this copy of the code up to date with `main` at its `origin`. It
 * only ever moves `main` forward: it never merges, rebases, resets, stashes
 * or switches branch, so it cannot lose work. Node only. It takes the root of
 * the checkout as an argument, so that a test can point it at another one.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  changedBetween,
  commitAt,
  commitsBetween,
  currentBranch,
  fastForward,
  fetchMain,
  fileAt,
  hasTrackedChanges,
  hasUntracked,
  isAhead,
  isRepository,
  lastFetchOf,
  ORIGIN_MAIN,
  remoteUrl,
} from "./git.ts";
import { shellHere } from "./files.ts";
import { installCommand, shellWord, startCommand } from "./shell.ts";
import type { AppState, ServerState } from "./views.ts";

/** Why an update was refused or failed. The message says what to do, and nothing was changed. */
export class UpdateError extends Error {}

/** Holds the packages of the new version until they are put in place. It can be deleted at any time. */
const STAGING = ".update";
const MODULES = "node_modules";
const LOCK = "package-lock.json";

/** Files that name the tools nntp2 runs on, which the running app cannot install. */
const TOOLS = ["mise.toml", "install/Brewfile"];

/** What is checked out at `root`, and what is new at `origin` as last fetched. Reads only the disk. */
export async function appState(root: string): Promise<AppState> {
  const version = versionOf(root);
  const none = { root, shell: shellHere(), updates: [], commands: [], ...(version === undefined ? {} : { version }) };
  if (!isRepository(root)) {
    return { ...none, blocked: "This copy of nntp2 was not made with git, so it cannot be updated from here." };
  }
  const head = commitAt(root, "HEAD");
  const branch = currentBranch(root);
  const origin = remoteUrl(root);
  const checkedAt = await lastFetchOf(root);
  const latest = origin === undefined ? undefined : commitAt(root, ORIGIN_MAIN);
  const isNew = head !== undefined && latest !== undefined && !isAhead(root, latest.commit, head.commit);
  return {
    ...none,
    ...(branch === undefined || branch === "main" ? {} : { branch }),
    ...(origin === undefined ? {} : { origin: withoutPassword(origin) }),
    ...(head === undefined ? {} : { commit: head.commit, date: head.date }),
    ...(checkedAt === undefined ? {} : { checkedAt }),
    ...(isNew ? { updates: commitsBetween(root, head.commit, latest.commit), target: latest.commit } : {}),
    ...whyBlocked(root, origin, head?.commit, latest?.commit),
  };
}

/** The number in `package.json`, which is there also when the code is not in a git repository. */
function versionOf(root: string): string | undefined {
  const file = read(path.join(root, "package.json"));
  return file === undefined ? undefined : (JSON.parse(file.toString()) as { version?: string }).version;
}

/** What stops an update of `root` from `head` to `latest`, if anything does. */
function whyBlocked(
  root: string,
  origin: string | undefined,
  head: string | undefined,
  latest: string | undefined,
): Partial<Pick<AppState, "blocked" | "apart" | "commands">> {
  if (origin === undefined) {
    return { blocked: "This copy of nntp2 has no origin, so there is nowhere to get updates from." };
  }
  const branch = currentBranch(root);
  if (branch !== "main") {
    const on = branch === undefined ? "on no branch" : `on the branch ${branch}`;
    return { blocked: `This copy of nntp2 is ${on}, and only main is updated from here.`, apart: true };
  }
  if (hasTrackedChanges(root)) {
    return { blocked: "Files of nntp2 itself are changed in this copy. Commit them on a branch or undo them first." };
  }
  if (head === undefined || latest === undefined) return {};
  if (!isAhead(root, head, latest)) {
    return {
      blocked: "The main branch of this copy has commits of its own that its origin does not have.",
      apart: true,
    };
  }
  const changed = changedBetween(root, head, latest);
  const inTheWay = fileInTheWay(root, changed);
  if (inTheWay !== undefined) {
    return {
      blocked: `The new version adds ${inTheWay.added}, and ${inTheWay.found} is there already. Move yours away first.`,
    };
  }
  if (changed.some(({ path }) => TOOLS.includes(path))) {
    return {
      blocked: "The new version needs other tools, which the app cannot install while it runs. Stop the app first.",
      commands: byHand(root),
    };
  }
  // Windows has no way to put a new program in place of one that runs, and can refuse to move the packages it uses.
  if (process.platform === "win32" && head !== latest) {
    return { blocked: "The app cannot update itself on Windows. Stop the app first.", commands: byHand(root) };
  }
  return {};
}

/** The commands that do what an update from the app does. Without `pull`, only what a restart does. */
function byHand(root: string, pull = true): string[] {
  const shell = shellHere();
  const get = pull ? ["git pull --ff-only"] : [];
  return [`cd ${shellWord(root, shell)}`, ...get, installCommand(shell), startCommand(shell)];
}

/** What stops an app that started from the commit `from` from starting again with what is on disk, if anything does. */
export function whyNoRestart(root: string, from: string): ServerState["blocked"] {
  if (process.platform === "win32") {
    return { why: "The app cannot restart itself on Windows. Stop the app first.", commands: byHand(root, false) };
  }
  const head = commitAt(root, "HEAD")?.commit;
  if (head !== undefined && changedBetween(root, from, head).some(({ path }) => TOOLS.includes(path))) {
    return {
      why: "The code needs other tools now, which the app cannot install while it runs. Stop the app first.",
      commands: byHand(root, false),
    };
  }
  return undefined;
}

/**
 * The first file that an update would add where there is one that git does not
 * track. Git refuses to write over an untracked file, and writes over an
 * ignored one without a word.
 */
function fileInTheWay(
  root: string,
  changed: ReturnType<typeof changedBetween>,
): { added: string; found: string } | undefined {
  const removed = new Set(changed.filter((c) => c.kind === "removed").map((c) => c.path));
  for (const { path: added, kind } of changed) {
    if (kind !== "new") continue;
    const parts = added.split("/");
    for (let depth = 1; depth <= parts.length; depth++) {
      const at = parts.slice(0, depth).join("/");
      const stat = fs.lstatSync(path.join(root, at), { throwIfNoEntry: false });
      if (stat === undefined) break;
      if (stat.isDirectory()) {
        // A directory can become a file only when the update takes away all that is in it.
        if (depth === parts.length && hasUntracked(root, at)) return { added, found: at };
        continue;
      }
      // One that the update takes away makes room. It can be the same file, when only its case changes.
      if (!removed.has(at) && !removed.has(nameOnDisk(root, at))) return { added, found: at };
      break;
    }
  }
  return undefined;
}

/** The path of a file that is there, as the disk has it, where case does not tell two names apart. */
function nameOnDisk(root: string, file: string): string {
  const { dir, base } = path.posix.parse(file);
  const names = fs.readdirSync(path.join(root, dir));
  if (names.includes(base)) return file;
  return path.posix.join(dir, names.find((name) => name.toLowerCase() === base.toLowerCase()) ?? base);
}

/** Asks `origin` for what is new. Changes no file that the user sees. */
export async function checkForUpdate(root: string): Promise<AppState> {
  const { blocked, origin } = await appState(root);
  if (origin === undefined) throw new UpdateError(blocked);
  try {
    await fetchMain(root);
  } catch (e) {
    throw new UpdateError(`could not look for a new version at ${origin}: ${message(e)}`, { cause: e });
  }
  return appState(root);
}

/** Refuses unless `root` can be updated, and `commit` is the newest that is known. */
async function refuseUnlessReady(root: string, commit: string): Promise<void> {
  const { blocked, target } = await appState(root);
  if (blocked !== undefined) throw new UpdateError(blocked);
  if (target === undefined) throw new UpdateError("there is no new version to update to");
  // The new code can read the key file, so the user gets what they were shown and nothing newer.
  if (target !== commit) {
    throw new UpdateError("there is another new version since you looked. See what is in it, then update.");
  }
}

/**
 * Does everything for an update to `commit` that can fail for an ordinary
 * reason, with the old code still in place. `env` is for npm.
 */
export async function prepareUpdate(root: string, commit: string, env: NodeJS.ProcessEnv): Promise<void> {
  await refuseUnlessReady(root, commit);
  await stagePackages(root, needsPackages(root, commit), (file) => fileAt(root, commit, file)!, env);
}

/** Empties the staging directory, and if they are `needed` installs there the packages that the files `from` gives name. */
async function stagePackages(
  root: string,
  needed: boolean,
  from: (file: string) => Uint8Array,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const staging = path.join(root, STAGING);
  fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 });
  if (!needed) return;
  try {
    fs.mkdirSync(staging);
    for (const file of ["package.json", LOCK]) fs.writeFileSync(path.join(staging, file), from(file));
    await npmCi(staging, env);
  } catch (e) {
    fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 });
    throw new UpdateError(`could not install what the new version needs: ${message(e)}`, { cause: e });
  }
}

/** Puts the code of `commit` in place, with the packages that `prepareUpdate` installed for it. */
export async function applyUpdate(root: string, commit: string): Promise<void> {
  await refuseUnlessReady(root, commit);
  // The packages go first. If this stops half-way, the old commit is still checked out and the update still on offer.
  const putBack = needsPackages(root, commit) ? switchPackages(root, fileAt(root, commit, LOCK)) : undefined;
  try {
    await fastForward(root, commit);
  } catch (e) {
    putBack?.();
    throw new UpdateError(`could not put the new version in place: ${message(e)}`, { cause: e });
  }
  emptyStaging(root);
}

/** Puts the packages that are staged for `lock` in place of the old ones. Returns what undoes that. */
function switchPackages(root: string, lock: Uint8Array | undefined): () => void {
  const staging = path.join(root, STAGING);
  const current = path.join(root, MODULES);
  const next = path.join(staging, MODULES);
  const old = path.join(staging, "old");
  if (!(fs.existsSync(next) && sameBytes(read(path.join(staging, LOCK)), lock))) {
    throw new UpdateError("what the new version needs is not installed. Try again.");
  }
  // There are none when the user deleted them.
  const had = fs.existsSync(current);
  if (had) fs.renameSync(current, old);
  try {
    fs.renameSync(next, current);
  } catch (e) {
    if (had) fs.renameSync(old, current);
    throw e;
  }
  return () => {
    fs.renameSync(current, next);
    if (had) fs.renameSync(old, current);
  };
}

function emptyStaging(root: string): void {
  try {
    fs.rmSync(path.join(root, STAGING), { recursive: true, force: true, maxRetries: 5 });
  } catch {
    // What it was for is done, and the next one empties it.
  }
}

/** Whether the packages on disk may not be those that the code there needs: they were right for the commit `from`. */
const lacksPackages = (root: string, from: string) => !sameBytes(fileAt(root, from, LOCK), read(path.join(root, LOCK)));

/**
 * Does what can fail before an app that started from the commit `from` starts
 * again with what is on disk, while it still runs. It gets no code and runs
 * nothing of git's that changes a file, so it works on any branch.
 */
export async function prepareRestart(root: string, from: string, env: NodeJS.ProcessEnv): Promise<void> {
  const blocked = whyNoRestart(root, from);
  if (blocked !== undefined) throw new UpdateError(blocked.why);
  await stagePackages(root, lacksPackages(root, from), (file) => fs.readFileSync(path.join(root, file)), env);
}

/** Puts the packages that `prepareRestart` installed in place, if there are any. */
export function applyRestart(root: string, from: string): void {
  if (lacksPackages(root, from)) switchPackages(root, read(path.join(root, LOCK)));
  emptyStaging(root);
}

/** Whether the packages that `commit` needs are not those of what is checked out. */
const needsPackages = (root: string, commit: string) =>
  !sameBytes(fileAt(root, "HEAD", LOCK), fileAt(root, commit, LOCK));

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file) : undefined);

const sameBytes = (a: Uint8Array | undefined, b: Uint8Array | undefined) =>
  a === undefined || b === undefined ? a === b : Buffer.compare(a, b) === 0;

/** Long enough for a slow connection. Without an end, a download that hangs could never be tried again. */
const NPM_TIMEOUT = 10 * 60_000;

function npmCi(dir: string, env: NodeJS.ProcessEnv): Promise<void> {
  // A package can run a script when it is installed, and has no business with the token.
  const without = { ...env, NNTP2_GITHUB_TOKEN: undefined, NNTP2_HOST_TOKENS: undefined };
  const options = { cwd: dir, env: without, timeout: NPM_TIMEOUT, maxBuffer: 64 * 1024 * 1024 };
  return new Promise((resolve, reject) => {
    execFile("npm", ["ci", "--no-audit", "--no-fund"], options, (error, _stdout, stderr) => {
      if (error === null) resolve();
      else if (error.killed) reject(new Error("npm took too long"));
      else reject(new Error(npmError(stderr) || error.message));
    });
  });
}

/** What went wrong, from all that npm says when it fails. */
function npmError(stderr: string): string {
  const lines = stderr.split("\n").flatMap((line) => /^npm (?:error|ERR!) (.+)/.exec(line)?.[1] ?? []);
  return (lines.length > 0 ? lines : stderr.trim().split("\n")).slice(0, 5).join(" ");
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** An address to show. One over HTTPS can hold a name and a token. */
function withoutPassword(address: string): string {
  if (!/^https?:/i.test(address) || !URL.canParse(address)) return address;
  const url = new URL(address);
  if (url.username === "" && url.password === "") return address;
  url.username = "";
  url.password = "";
  return url.href;
}
