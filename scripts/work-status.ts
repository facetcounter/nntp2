/**
 * Says what is merged, what needs a pull request and what is unfinished, in
 * every checkout on this machine. It deletes nothing and changes no file: all
 * it writes is what `git fetch` does in this repository.
 *
 *     npm run work-status -- [--no-fetch] [--check] [<directory>...]
 *
 * It looks in the directory that holds the main checkout, and in each one
 * named. It only reads another clone or a content repository, and never
 * fetches there. See the branches-and-worktrees skill.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { root } from "../src/config.ts";
import { ORIGIN_MAIN, quietEnv } from "../src/git.ts";

const USAGE = `usage: npm run work-status -- [--no-fetch] [--check] [<directory>...]
  --no-fetch    use what the last fetch brought
  --check       run "npm run check" in each worktree with work in it, which takes minutes
  <directory>   look for checkouts here too`;

class UsageError extends Error {}

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function run(command: string, args: readonly string[], cwd: string): Run {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: { ...quietEnv(), GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1" },
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error !== undefined) throw new Error(`could not run ${command}: ${result.error.message}`);
  return result;
}

/** Runs git without the locks it takes to save what it worked out, so that reading a checkout writes nothing to it. */
const tryGit = (dir: string, ...args: string[]): Run => run("git", ["--no-optional-locks", ...args], dir);

function git(dir: string, ...args: string[]): string {
  const { status, stdout, stderr } = tryGit(dir, ...args);
  if (status !== 0) throw new Error(`git ${args.join(" ")} in ${dir}: ${stderr.trim()}`);
  return stdout;
}

const count = (dir: string, ...range: string[]): number => Number(git(dir, "rev-list", "--count", ...range));
const isIn = (dir: string, commit: string, of: string): boolean =>
  tryGit(dir, "merge-base", "--is-ancestor", commit, of).status === 0;
const some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const isInside = (dir: string, file: string): boolean => file === dir || file.startsWith(dir + path.sep);
/** For a command to paste. A branch name may hold anything a shell acts on. */
const quoted = (word: string): string => (/^[\w./@+-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);
/** Anyone can write the title of a pull request here, and a control character could act on the terminal. */
const plain = (text: string): string => text.replace(/\p{Cc}/gu, " ");

/** The files with changes that are not committed. */
function uncommitted(dir: string): string[] {
  return git(dir, "status", "--porcelain", "-z", "--no-renames")
    .split("\0")
    .filter((line) => line !== "")
    .map((line) => line.slice(3))
    .filter((file) => path.basename(file) !== ".DS_Store");
}

function naming(files: readonly string[]): string {
  const more = files.length > 3 ? ` and ${files.length - 3} more` : "";
  return `${some(files.length, "uncommitted file")}: ${files.slice(0, 3).map(plain).join(", ")}${more}`;
}

interface Worktree {
  readonly dir: string;
  readonly branch: string | undefined;
  /** Its directory is gone, and git still has a record of it. */
  readonly isGone: boolean;
}

function worktrees(dir: string): Worktree[] {
  return git(dir, "worktree", "list", "--porcelain", "-z")
    .split("\0\0")
    .filter((record) => record !== "")
    .map((record) => {
      const fields = new Map(
        record.split("\0").map((line) => {
          const [name = "", ...value] = line.split(" ");
          return [name, value.join(" ")];
        }),
      );
      return {
        dir: fields.get("worktree") ?? "",
        branch: fields.get("branch")?.replace("refs/heads/", ""),
        isGone: fields.has("prunable"),
      };
    });
}

interface PullRequest {
  readonly number: number;
  readonly title: string;
  readonly state: "OPEN" | "MERGED" | "CLOSED";
  readonly headRefName: string;
  readonly headRefOid: string;
  readonly isCrossRepository: boolean;
}

interface OpenPullRequest extends PullRequest {
  readonly body: string;
  readonly isDraft: boolean;
  readonly mergeable: string;
  /** A check has a conclusion, and a status from another service has a state. */
  readonly statusCheckRollup: readonly { readonly conclusion?: string; readonly state?: string }[];
}

function pullRequests<T extends PullRequest>(dir: string, state: string, more: string): T[] {
  const fields = `number,title,state,headRefName,headRefOid,isCrossRepository${more}`;
  const { status, stdout, stderr } = run(
    "gh",
    ["pr", "list", "--state", state, "--limit", "1000", "--json", fields],
    dir,
  );
  if (status !== 0) throw new Error(`could not ask GitHub for the pull requests: ${stderr.trim()}`);
  return JSON.parse(stdout) as T[];
}

interface Process {
  readonly pid: number;
  readonly command: string;
  readonly dir: string;
}

/** A hook that waits for messages to a Claude session. It does no work in the directory it is in. */
const WAITING = / hooks claude inbox-wait$/;
const SHELL = /^-?(\S*\/)?(zsh|bash|fish|sh)( -\w+)*$/;

/** Every process and the directory it is in, but not this one or those that started it. Undefined without `lsof`. */
function processes(): Process[] | undefined {
  // It exits with 1 when there is a process it may not read, and lists the others.
  const { error, stdout } = spawnSync("lsof", ["-a", "-d", "cwd", "-Fpn"], { encoding: "utf8" });
  if (error !== undefined) return undefined;
  const running = new Map<number, { parent: number; command: string }>();
  for (const line of run("ps", ["-axo", "pid=,ppid=,command="], root).stdout.split("\n")) {
    const [, pid, parent, command] = /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(line) ?? [];
    if (command !== undefined) running.set(Number(pid), { parent: Number(parent), command });
  }
  const own = new Set<number>();
  for (let pid = process.pid; pid > 0 && !own.has(pid); pid = running.get(pid)?.parent ?? 0) own.add(pid);

  const found: Process[] = [];
  let pid = 0;
  for (const line of stdout.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    const command = running.get(pid)?.command;
    if (!line.startsWith("n") || command === undefined || own.has(pid) || WAITING.test(command)) continue;
    found.push({ pid, command: plain(command).slice(0, 60), dir: line.slice(1).replace(/ \(deleted\)$/, "") });
  }
  return found;
}

/** The top of each repository in `dir`. One can hold others: the main checkout holds `me/` and `connections/`. */
function repositories(dir: string, depth = 6): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const here = entries.some((e) => e.name === ".git") ? [dir] : [];
  if (depth === 0) return here;
  const inside = entries.filter((e) => e.isDirectory() && e.name !== ".git" && e.name !== "node_modules");
  return [...here, ...inside.flatMap((e) => repositories(path.join(dir, e.name), depth - 1))];
}

const commonDir = (dir: string): string =>
  fs.realpathSync(git(dir, "rev-parse", "--path-format=absolute", "--git-common-dir").trim());

class Report {
  readonly safe: string[] = [];
  readonly needsPullRequest: string[] = [];
  readonly open: string[] = [];
  readonly unfinished: string[] = [];
  readonly look: string[] = [];
  /** What removes everything in `safe`, to run in the main checkout. */
  readonly commands: string[] = [];

  print(main: string): void {
    const sections = [
      ["Safe to remove", this.safe],
      ["Needs a pull request", this.needsPullRequest],
      ["Open pull requests", this.open],
      ["Unfinished", this.unfinished],
      ["Needs a look", this.look],
    ] as const;
    for (const [title, items] of sections) {
      console.log(`${title}${items.length === 0 ? ": nothing" : ""}`);
      for (const [i, item] of items.entries()) console.log(`  ${i + 1}. ${item}`);
      console.log();
    }
    if (this.commands.length > 0)
      console.log(["To remove what is safe to remove:", "", `cd ${quoted(main)}`, ...this.commands].join("\n"));
  }
}

/** Reports whether merging `commit` into `main` would conflict. */
const conflicts = (dir: string, commit: string): boolean =>
  tryGit(dir, "merge-tree", "--write-tree", ORIGIN_MAIN, commit).status === 1;

function passesCheck(dir: string): string {
  console.error(`Running npm run check in ${dir}`);
  return run("npm", ["run", "check"], dir).status === 0 ? "npm run check passes" : "npm run check FAILS";
}

interface Context {
  readonly main: string;
  readonly report: Report;
  readonly running: readonly Process[];
  readonly check: boolean;
}

/** The branches, worktrees and pull requests of this repository. */
function reportBranches({ main, report, running, check }: Context): void {
  const all = pullRequests(main, "all", "");
  const trees = worktrees(main);
  const local = new Set<string>();
  /** Run before `removals`, whichever order the branches come in. */
  const first: string[] = [];
  const removals: string[] = [];

  const refs = git(main, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/remotes/origin")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.split(" ") as [string, string]);
  const remote = new Map(
    refs
      .filter(([ref]) => ref.startsWith("refs/remotes/origin/"))
      .map(([ref, commit]) => [ref.slice("refs/remotes/origin/".length), commit]),
  );

  for (const [ref, commit] of refs) {
    if (!ref.startsWith("refs/heads/")) continue;
    const branch = ref.slice("refs/heads/".length);
    const tree = trees.find((t) => t.branch === branch && !t.isGone);
    const changed = tree === undefined ? [] : uncommitted(tree.dir);
    local.add(branch);

    if (branch === "main") {
      const ahead = count(main, `${ORIGIN_MAIN}..${commit}`);
      const behind = count(main, `${commit}..${ORIGIN_MAIN}`);
      if (ahead > 0) report.look.push(`main has ${some(ahead, "commit")} that GitHub does not`);
      if (behind > 0) report.look.push(`main is ${some(behind, "commit")} behind GitHub`);
      if (changed.length > 0) report.unfinished.push(`main: ${naming(changed)}`);
      // `git branch -d` compares with what is checked out here, so that has to be up to date.
      if (behind > 0 && ahead === 0 && tree?.dir === main) first.push("git merge --ff-only origin/main");
      continue;
    }

    const own = all.filter((p) => p.headRefName === branch && !p.isCrossRepository);
    const open = own.find((p) => p.state === "OPEN");
    const merged = own.find(
      (p) => p.state === "MERGED" && (p.headRefOid === commit || isIn(main, commit, p.headRefOid)),
    );
    const closed = own.find((p) => p.state === "CLOSED" && p.headRefOid === commit);
    const ahead = count(main, `${ORIGIN_MAIN}..${commit}`);
    const unpushed = count(main, commit, "--not", "--remotes=origin");
    const there = tree === undefined ? [] : running.filter((p) => isInside(tree.dir, p.dir));
    const busy = there.filter((p) => !SHELL.test(p.command));

    const notes: string[] = [];
    if (changed.length > 0) notes.push(naming(changed));
    if (merged !== undefined) notes.push(`#${merged.number} is merged`);
    if (open !== undefined) notes.push(`#${open.number} is open`);
    if (ahead > 0) notes.push(`${some(ahead, "commit")} not in main`);
    if (ahead > 0 && unpushed > 0) notes.push(`${unpushed} not pushed`);
    if (ahead > 0 && conflicts(main, commit)) notes.push("CONFLICTS with main");
    for (const p of busy) notes.push(`in use by process ${p.pid}, ${p.command}`);
    if (busy.length < there.length) notes.push("a terminal is open in it");
    const say = (more?: string): string => `${branch}: ${[...notes, ...(more === undefined ? [] : [more])].join("; ")}`;
    const checked = (): string | undefined => (check && tree !== undefined ? passesCheck(tree.dir) : undefined);

    if (changed.length > 0 || (open !== undefined && unpushed > 0)) report.unfinished.push(say(checked()));
    else if (open !== undefined) continue;
    else if (ahead > 0) {
      if (closed !== undefined) report.look.push(say(`#${closed.number} was closed without merging`));
      else if (merged !== undefined) report.look.push(say("it was merged into another branch"));
      else report.needsPullRequest.push(say(checked()));
    } else if (merged === undefined) report.look.push(say("nothing in it that is not in main, and no pull request"));
    else if (busy.length > 0) report.look.push(say());
    else if (tree?.dir === main) report.look.push(say("it is checked out in the main checkout"));
    else {
      report.safe.push(say());
      if (tree !== undefined) removals.push(`git worktree remove ${quoted(path.relative(main, tree.dir))}`);
      removals.push(`git branch -d ${quoted(branch)}`);
    }
  }

  for (const [branch, commit] of remote) {
    if (branch === "main" || branch === "HEAD") continue;
    const own = all.filter((p) => p.headRefName === branch && !p.isCrossRepository);
    if (own.some((p) => p.state === "OPEN")) continue;
    if (isIn(main, commit, ORIGIN_MAIN)) {
      const merged = own.find((p) => p.state === "MERGED");
      const name = `${branch} on GitHub`;
      if (merged === undefined) report.look.push(`${name}: nothing in it that is not in main, and no pull request`);
      else {
        report.safe.push(`${name}: #${merged.number} is merged`);
        removals.push(`git push origin --delete ${quoted(branch)}`);
      }
    } else if (!local.has(branch)) {
      const closed = own.find((p) => p.state === "CLOSED" && p.headRefOid === commit);
      const ahead = some(count(main, `${ORIGIN_MAIN}..${commit}`), "commit");
      const said = `${branch} on GitHub, with no branch here: ${ahead} not in main`;
      if (closed === undefined) report.needsPullRequest.push(said);
      else report.look.push(`${said}; #${closed.number} was closed without merging`);
    }
  }

  for (const tree of trees) {
    if (tree.isGone) {
      report.safe.push(`the record of the worktree ${tree.dir}, which is gone`);
      // First, because a branch cannot be deleted while a record says it is checked out.
      if (!first.includes("git worktree prune")) first.push("git worktree prune");
    } else if (tree.branch === undefined) {
      const changed = uncommitted(tree.dir);
      report.look.push(`${tree.dir}: on no branch${changed.length > 0 ? `; ${naming(changed)}` : ""}`);
    }
  }
  if (report.safe.length > 0) report.commands.push(...first, ...removals);

  for (const p of pullRequests<OpenPullRequest>(main, "open", ",body,isDraft,mergeable,statusCheckRollup")) {
    const results = p.statusCheckRollup.map((c) => c.conclusion || c.state || "");
    const notes: string[] = [];
    if (p.isDraft) notes.push("a draft");
    // GitHub works this out only after it is asked, and says UNKNOWN until then.
    const isHere = tryGit(main, "cat-file", "-e", `${p.headRefOid}^{commit}`).status === 0;
    if (p.mergeable === "CONFLICTING" || (isHere && conflicts(main, p.headRefOid))) notes.push("CONFLICTS with main");
    if (results.some((r) => /^(FAILURE|ERROR|TIMED_OUT|CANCELLED|ACTION_REQUIRED|STARTUP_FAILURE)$/.test(r)))
      notes.push("a check FAILS");
    if (p.body.trim() === "") notes.push("no description");
    // GitHub puts the end of a long commit message in the description, after this.
    else if (p.body.startsWith("…")) notes.push("the description is only the end of its title");
    report.open.push(`#${p.number} ${plain(p.title)}: ${notes.length === 0 ? "ready to merge" : notes.join("; ")}`);
  }
}

/** Another clone of the code, or a content repository. */
function reportOther(dir: string, { main, report, running }: Context): void {
  const url = (at: string): string =>
    tryGit(at, "remote", "get-url", "origin")
      .stdout.trim()
      .replace(/^(git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/([^/@]*@)?github\.com\/)/, "github.com/")
      .replace(/\.git$/, "");
  const isClone = url(dir) !== "" && url(dir) === url(main);
  const notes: string[] = [];
  const changed = uncommitted(dir);
  if (changed.length > 0) notes.push(naming(changed));
  const head = tryGit(dir, "rev-parse", "--verify", "--quiet", "HEAD").stdout.trim();
  // Against every branch of the origin: an experiment publishes to one of its own.
  const unpushed = head === "" ? 0 : count(dir, "--branches", "HEAD", "--not", "--remotes");
  if (unpushed > 0) notes.push(`${some(unpushed, "commit")} not ${isClone ? "pushed" : "published"}`);
  if (notes.length > 0) report.unfinished.push(`${dir}: ${notes.join("; ")}`);

  // Counted in the main checkout, which has the commits that this clone has not fetched.
  if (!isClone || tryGit(main, "cat-file", "-e", `${head}^{commit}`).status !== 0) return;
  const behind = count(main, `${head}..${ORIGIN_MAIN}`);
  const used = running.filter((p) => p.dir === dir && !SHELL.test(p.command)).map((p) => p.command);
  const use = used.length > 0 ? `; in use by ${[...new Set(used)].join(", ")}` : "";
  if (behind > 0) report.look.push(`${dir}: another clone, ${some(behind, "commit")} behind GitHub${use}`);
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: { "no-fetch": { type: "boolean" }, check: { type: "boolean" } },
    });
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
}

function main(): void {
  const given = readArguments();
  const mainCheckout = path.dirname(commonDir(root));
  const places = [path.dirname(mainCheckout)];
  for (const named of given.positionals) {
    if (!fs.existsSync(named)) throw new UsageError(`there is no directory ${named}`);
    places.push(fs.realpathSync(named));
  }

  if (!given.values["no-fetch"]) git(mainCheckout, "fetch", "--prune", "--quiet", "origin");
  const running = processes();
  const report = new Report();
  const context: Context = {
    main: mainCheckout,
    report,
    running: running ?? [],
    check: given.values.check === true,
  };
  if (running === undefined) report.look.push("lsof is not installed, so this cannot say which worktrees are in use");

  reportBranches(context);
  const shared = commonDir(mainCheckout);
  const stashes = new Map<string, string>([[shared, mainCheckout]]);
  for (const dir of new Set(places.flatMap((place) => repositories(place)))) {
    const common = commonDir(dir);
    if (common === shared) continue;
    if (!stashes.has(common)) stashes.set(common, dir);
    reportOther(dir, context);
  }
  for (const dir of stashes.values()) {
    const n = git(dir, "stash", "list").split("\n").length - 1;
    if (n > 0) report.unfinished.push(`${dir}: ${some(n, "stash", "stashes")}`);
  }
  for (const p of context.running) {
    if (places.some((place) => isInside(place, p.dir)) && !fs.existsSync(p.dir))
      report.look.push(`process ${p.pid}, ${p.command}, is running in ${p.dir}, which is gone`);
  }
  report.print(mainCheckout);
}

try {
  main();
} catch (e) {
  console.error(`work-status: ${e instanceof Error ? e.message : String(e)}`);
  if (e instanceof UsageError) console.error(USAGE);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
