/**
 * Makes a worktree for a new branch, ready to work in.
 *
 *     npm run worktree -- <branch> [<user dir>]
 *
 * Its `config/local.json` points at a user outside it, so the key file is
 * never copied: the one the main checkout acts as, or the one in the user
 * directory you name. If a step fails, the worktree and its branch are taken
 * away again. See the branches-and-worktrees skill.
 *
 * It uses nothing but Node. `src/config.ts` would need the packages to be
 * installed, and would read the settings of the checkout this runs in, which
 * can be another worktree.
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `usage: npm run worktree -- <branch> [<user dir>]
  <user dir> holds me/ and connections/; the default is the user the main checkout acts as`;

class UsageError extends Error {}

let child: ChildProcess | undefined;
let isStopped = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    isStopped = true;
    child?.kill(signal);
  });
}

/** Runs a command, which says on the terminal what goes wrong. Resolves once it has ended, also when it was stopped. */
async function run(command: string, args: readonly string[], cwd: string): Promise<void> {
  const status = await new Promise<number | null>((resolve, reject) => {
    child = spawn(command, args, { cwd, stdio: ["inherit", "ignore", "inherit"] });
    child.on("error", (e) => reject(new Error(`could not run ${command}: ${e.message}`)));
    child.on("close", resolve);
  });
  child = undefined;
  if (isStopped) throw new Error("stopped");
  if (status !== 0) throw new Error(`${path.basename(command)} ${args.join(" ")} failed`);
}

/**
 * The checkout that holds the shared `.git` directory. It is found from this
 * script, and not from the directory it is run in.
 */
function mainCheckout(): string {
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { status, stdout } = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: here,
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`${here} is not a git checkout`);
  return path.dirname(stdout.trim());
}

function findMise(): string {
  const found = (process.env["PATH"] ?? "")
    .split(path.delimiter)
    .map((dir) => path.join(dir, "mise"))
    .find((file) => fs.existsSync(file));
  return found ?? path.join(os.homedir(), ".local/bin/mise");
}

/** The settings in `config/local.json` that hold a path. The others are copied as they are. */
interface Settings {
  me?: { dir?: string };
  connections?: { dir?: string };
  walkthrough?: { chrome?: string };
}

function readSettings(file: string): Settings {
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Settings;
  } catch (e) {
    throw new Error(`cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
  }
}

/**
 * The worktree's settings. A path that starts at the root of a checkout is
 * written in full, because the worktree has another root.
 */
function settingsFor(main: string, user: string | undefined): Settings {
  // A user in an experiment has settings too: they name the branch and the key file.
  const settings = readSettings(
    user === undefined ? path.join(main, "config/local.json") : path.join(user, "local.json"),
  );
  const full = (p: string): string => (p === "~" || p.startsWith("~/") ? p : path.resolve(user ?? main, p));
  for (const name of ["me", "connections"] as const) {
    const dir = full(settings[name]?.dir ?? name);
    if (!fs.existsSync(dir.replace(/^~/, os.homedir())))
      throw new Error(`no ${name}/ for this user: ${dir} is missing`);
    settings[name] = { ...settings[name], dir };
  }
  if (settings.walkthrough?.chrome) settings.walkthrough.chrome = full(settings.walkthrough.chrome);
  return settings;
}

function readArguments(): { branch: string; user: string | undefined } {
  let given: string[];
  try {
    given = parseArgs({ allowPositionals: true }).positionals;
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
  const [branch, user, ...more] = given;
  if (!branch || more.length > 0) throw new UsageError("give a branch, and at most one user directory");
  if (user !== undefined && !fs.existsSync(user)) throw new UsageError(`there is no directory ${path.resolve(user)}`);
  return { branch, user: user === undefined ? undefined : path.resolve(user) };
}

async function makeWorktree(): Promise<void> {
  const { branch, user } = readArguments();
  const main = mainCheckout();
  const dir = path.join(path.dirname(main), "nntp2-worktrees", branch.replaceAll("/", "-"));
  if (fs.existsSync(dir)) throw new Error(`already exists: ${dir}`);
  const settings = settingsFor(main, user);
  const mise = findMise();

  await run("git", ["fetch", "--quiet", "origin", "main"], main);
  // Not undone when it fails: the branch could be one that was there before.
  await run("git", ["worktree", "add", "--quiet", "-b", branch, dir, "origin/main"], main);
  try {
    fs.writeFileSync(path.join(dir, "config/local.json"), JSON.stringify(settings, null, 2) + "\n");
    await run(mise, ["trust", "--quiet", path.join(dir, "mise.toml")], main);
    // Not --silent, which hides errors too.
    await run(mise, ["exec", "--", "npm", "ci", "--loglevel=error"], dir);
  } catch (e) {
    // Both were made just now and hold no work, so running this again can start afresh.
    for (const args of [
      ["worktree", "remove", "--force", dir],
      ["branch", "--quiet", "-D", branch],
    ])
      spawnSync("git", args, { cwd: main, stdio: "inherit" });
    const reason = e instanceof Error ? e.message : String(e);
    throw new Error(`${reason}. The worktree was not made. Fix what it says above, then run this again.`, { cause: e });
  }
  console.log(`worktree: ${dir}`);
  console.log(`branch:   ${branch}, from origin/main`);
  console.log(`user:     ${user ?? `as ${main} acts`}`);
}

try {
  await makeWorktree();
} catch (e) {
  console.error(`worktree: ${e instanceof Error ? e.message : String(e)}`);
  if (e instanceof UsageError) console.error(USAGE);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
