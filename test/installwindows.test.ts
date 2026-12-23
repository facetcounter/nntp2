/** install.cmd and install.ps1, with stand-ins for every program, so that nothing is installed. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { tempDir } from "./helpers.ts";

const onWindows = { skip: process.platform !== "win32" && "Windows PowerShell is only on Windows" };
const TOOLS = ["git", "gh", "mise"];

/** What each stand-in does. All but git write down how they were called. */
const BODIES: Readonly<Record<string, readonly string[]>> = {
  git: ['if "%1"=="config" if defined SIGNED_IN if not defined NO_HELPER echo !gh auth git-credential', "exit /b 0"],
  gh: [
    'if "%1"=="--version" exit /b 0',
    'if "%2"=="token" goto token',
    'if "%1"=="config" goto config',
    'if "%3"=="--help" goto help',
    '>>"%LOG%" echo gh %*',
    'if "%2"=="login" if defined NO_LOGIN exit /b 1',
    "exit /b 0",
    ":token",
    "if defined SIGNED_IN exit /b 0",
    // Windows PowerShell can take a line on stderr for an error of its own.
    "echo no oauth token found 1>&2",
    "exit /b 1",
    ":config",
    "echo https",
    "exit /b 0",
    ":help",
    "if not defined OLD_GH echo       --no-expiring",
    "exit /b 0",
  ],
  mise: [
    'if "%1"=="--version" exit /b 0',
    '>>"%LOG%" echo mise %*',
    'if "%*"=="exec -- node --version" echo v26.1.0',
    'if not "%*"=="%FAIL%" exit /b 0',
    "echo connect ECONNREFUSED 1>&2",
    "exit /b 1",
  ],
  // Installing copies the stand-in that works over the one that does not.
  winget: [
    '>>"%LOG%" echo winget %*',
    "if defined NO_INSTALL exit /b 1",
    'if "%4"=="Git.Git" copy /y "%SPARE%\\git.cmd" "%BIN%\\git.cmd" >nul',
    'if "%4"=="GitHub.cli" copy /y "%SPARE%\\gh.cmd" "%BIN%\\gh.cmd" >nul',
    'if "%4"=="jdx.mise" copy /y "%SPARE%\\mise.cmd" "%BIN%\\mise.cmd" >nul',
    "exit /b 0",
  ],
};

/**
 * Runs a copy of the installer where only `tools` work. `typed` is what
 * someone types at a terminal, a line for each question. Without it there is
 * no terminal.
 */
function run(tools: readonly string[], env: Record<string, string> = {}, typed?: string) {
  const dir = path.join(fs.realpathSync.native(tempDir("install")), "Phil's own nntp2");
  const [bin, spare, log] = ["bin", "spare", "log"].map((name) => path.join(dir, name)) as [string, string, string];
  for (const made of [bin, spare]) fs.mkdirSync(made, { recursive: true });
  fs.writeFileSync(log, "");
  fs.cpSync(path.join(root, "install"), path.join(dir, "install"), { recursive: true });
  if (typed !== undefined) {
    const script = path.join(dir, "install/install.ps1");
    const text = fs.readFileSync(script, "utf8");
    const check = "[Console]::IsInputRedirected";
    assert.ok(text.includes(check));
    fs.writeFileSync(script, text.replace(check, "$false"));
  }
  const write = (file: string, lines: readonly string[]) =>
    fs.writeFileSync(file, ["@echo off", ...lines, ""].join("\r\n"));
  for (const [name, lines] of Object.entries(BODIES)) {
    if (name === "winget" && env["NO_WINGET"] !== undefined) continue;
    write(path.join(spare, `${name}.cmd`), lines);
    // One that is there and does not run, so that a real one later on PATH is not found.
    write(path.join(bin, `${name}.cmd`), name === "winget" || tools.includes(name) ? lines : ["exit /b 127"]);
  }
  write(path.join(dir, "start.cmd"), ["echo the app ran", "if defined APP_FAILS exit /b 1", "exit /b 0"]);
  const system = path.join(process.env["SystemRoot"]!, "System32");
  const { status, stdout, stderr } = spawnSync("cmd.exe", ["/d", "/c", "install\\install.cmd"], {
    cwd: dir,
    env: { ...process.env, PATH: `${bin};${system}`, LOG: log, BIN: bin, SPARE: spare, ...env },
    input: typed ?? "",
    encoding: "utf8",
  });
  const calls = fs.readFileSync(log, "utf8").trim().split(/\r?\n/);
  return { dir, status, calls, said: stdout + stderr, asked: calls.filter((c) => c.startsWith("winget")) };
}

const install = (id: string) => `winget install --exact --id ${id} --source winget`;

test("Windows PowerShell 5.1 and the command prompt can read the files as they are", () => {
  const files = ["start.cmd", "nntp2.cmd", "install/install.cmd", "install/install.ps1"];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "latin1");
    assert.match(text, /^[\n\r -~]*$/, `${file} is plain ASCII`);
    if (file.endsWith(".cmd")) assert.doesNotMatch(text, /[^\r]\n/, `${file} has CRLF line endings`);
  }
});

test("it asks winget for the missing programs alone", onWindows, () => {
  const none = run(TOOLS, { SIGNED_IN: "yes" });
  assert.equal(none.status, 0, none.said);
  assert.deepEqual(none.asked, []);
  assert.match(none.said, /^Ready\.\r?$/m);
  assert.doesNotMatch(none.said, /new window/);
  assert.deepEqual(none.calls, [
    "mise trust --quiet mise.toml",
    "mise install",
    "mise exec -- node --version",
    "mise exec -- npm.cmd ci --loglevel=error --no-update-notifier",
  ]);

  const one = run(["git", "gh"], { SIGNED_IN: "yes" });
  assert.equal(one.status, 0, one.said);
  assert.deepEqual(one.asked, [install("jdx.mise")]);
  assert.match(one.said, /open a new window and run:/);

  const all = run([], { SIGNED_IN: "yes" });
  assert.equal(all.status, 0, all.said);
  assert.deepEqual(all.asked, [install("Git.Git"), install("GitHub.cli"), install("jdx.mise")]);
});

test("with no winget, it names the missing programs and where to get them", onWindows, () => {
  const { status, said, calls } = run(["git"], { NO_WINGET: "yes" });
  assert.equal(status, 2, said);
  assert.match(said, /gh {2}https:\/\/cli\.github\.com/);
  assert.match(said, /mise {2}https:\/\/mise\.jdx\.dev/);
  assert.doesNotMatch(said, /git-scm/);
  assert.deepEqual(calls, [""]);
});

test("it stops at a step that fails, and says what to do", onWindows, () => {
  const tool = run(["git", "gh"], { NO_INSTALL: "yes" });
  assert.equal(tool.status, 2, tool.said);
  assert.match(tool.said, /Not found after installing: mise\./);
  for (const FAIL of ["install", "exec -- npm.cmd ci --loglevel=error --no-update-notifier"]) {
    const { dir, status, said } = run(TOOLS, { FAIL });
    assert.equal(status, 2, said);
    assert.match(said, /ECONNREFUSED/);
    assert.ok(said.includes(`cd "${dir}"`), said);
    assert.doesNotMatch(said, /GitHub|Ready|Installed/);
  }
});

test("an app that stops with an error is not said to be the installer's fault", onWindows, () => {
  const { status, said } = run(TOOLS, { SIGNED_IN: "yes", APP_FAILS: "yes" }, "");
  assert.match(said, /the app ran/);
  assert.equal(status, 2, said);
  assert.doesNotMatch(said, /installer could not run/);
});

test("it signs in to GitHub only after a yes, and lists it otherwise", onWindows, () => {
  const login = "gh auth login --hostname github.com --git-protocol https --web --no-expiring";
  const setup = "gh auth setup-git --hostname github.com";
  const gh = (result: { calls: string[] }) => result.calls.filter((c) => c.startsWith("gh"));

  const yes = run(TOOLS, {}, "\n\n");
  assert.equal(yes.status, 0, yes.said);
  assert.deepEqual(gh(yes), [login, setup]);
  assert.match(yes.said, /^Ready\.\r?$/m);

  const old = run(TOOLS, { OLD_GH: "yes" }, "\n\n");
  assert.deepEqual(gh(old), [login.replace(" --no-expiring", ""), setup], "an older gh does not know the option");

  for (const left of [run(TOOLS), run(TOOLS, {}, "y\nn\n")]) {
    assert.equal(left.status, 0, left.said);
    assert.deepEqual(gh(left), []);
    assert.match(left.said, /Left for you to do:\r?\n {2}Sign in to GitHub: {2}gh auth login/);
  }
  const elsewhere = run(TOOLS, {}, "n\n");
  assert.deepEqual(gh(elsewhere), [], "posts on another git host need no sign-in to GitHub");
  assert.doesNotMatch(elsewhere.said, /Sign in to GitHub/);
  assert.match(elsewhere.said, /The app says what your git host needs/);
  const failed = run(TOOLS, { NO_LOGIN: "yes" }, "y\ny\nn\n");
  assert.deepEqual(gh(failed), [login]);
  assert.match(failed.said, /Left for you to do/);

  const git = run(TOOLS, { SIGNED_IN: "yes", NO_HELPER: "yes" }, "y\nn\n");
  assert.deepEqual(gh(git), [setup], "git alone is signed in when gh is already");
});

test("at a terminal it starts the app without asking, and with none it does not", onWindows, () => {
  const terminal = run(TOOLS, { SIGNED_IN: "yes" }, "");
  assert.equal(terminal.status, 0, terminal.said);
  assert.match(terminal.said, /the app ran/);
  assert.doesNotMatch(terminal.said, /Start the app now/);
  const none = run(TOOLS, { SIGNED_IN: "yes" });
  assert.doesNotMatch(none.said, /the app ran/);
});
