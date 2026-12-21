/** get.ps1, with a repository on this disk in place of GitHub and a stand-in for winget. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { tempDir } from "./helpers.ts";

const onWindows = { skip: process.platform !== "win32" && "Windows PowerShell is only on Windows" };
const script = path.join(root, "install/get.ps1");
const REPO = "https://github.com/facetcounter/nntp2.git";
const LINE = /^#? *(irm https:\S+ \| iex)$/m;

/**
 * A user folder, and a repository that git uses in place of the one on
 * GitHub. Its install.cmd only says which version it is and where. Nothing but
 * Windows itself and `bin` is on the PATH.
 */
function setup() {
  const dir = fs.realpathSync.native(tempDir("getwindows"));
  const [home, origin, bin, spare] = ["Phil's own home", "origin", "bin", "spare"].map((name) =>
    path.join(dir, name),
  ) as [string, string, string, string];
  for (const made of [home, bin, spare, path.join(origin, "install")]) fs.mkdirSync(made, { recursive: true });
  const system = path.join(process.env["SystemRoot"]!, "System32");
  const env = {
    ...process.env,
    PATH: `${bin};${system}`,
    USERPROFILE: home,
    BIN: bin,
    SPARE: spare,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `url.${origin.replaceAll("\\", "/")}.insteadOf`,
    GIT_CONFIG_VALUE_0: REPO,
  };
  const git = (cwd: string, ...args: string[]): string => {
    const who = ["-c", "user.name=Brian", "-c", "user.email=brian@example.com"];
    const { status, stdout, stderr } = spawnSync("git", [...who, ...args], {
      cwd,
      env: { ...env, PATH: process.env["PATH"] },
      encoding: "utf8",
    });
    assert.equal(status, 0, stderr);
    return stdout.trim();
  };
  const real = spawnSync("where.exe", ["git.exe"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0]!;
  const works = `@"${real}" %*\r\n`;
  fs.writeFileSync(path.join(bin, "git.cmd"), works);
  fs.writeFileSync(path.join(spare, "git.cmd"), works);
  const release = (version: string): void => {
    fs.writeFileSync(path.join(origin, "install/install.cmd"), `@echo ${version} in %~dp0\r\n`);
    git(origin, "add", "-A");
    git(origin, "commit", "-qm", version);
  };
  git(origin, "init", "-q", "-b", "main");
  release("first");
  /** Runs the text as the line in the README does, then shows that the window it was pasted into is still there. */
  const get = (more: Record<string, string> = {}, text = fs.readFileSync(script, "utf8")): string => {
    const file = path.join(dir, "download");
    fs.writeFileSync(file, text);
    const { stdout, stderr } = spawnSync(
      path.join(system, "WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-Command", "[IO.File]::ReadAllText($env:DOWNLOAD) | iex; Write-Host 'still open'"],
      { cwd: home, env: { ...env, DOWNLOAD: file, ...more }, encoding: "utf8", input: "" },
    );
    const said = stdout + stderr;
    assert.match(said, /^still open\r?$/m);
    return said;
  };
  return { dir, home, bin, git, release, get, ours: path.join(home, "nntp2") };
}

test("it gets the code into the user folder and runs install.cmd there", onWindows, () => {
  const { ours, get } = setup();
  const said = get();
  assert.ok(said.includes(`first in ${ours}\\install\\`), said);
});

test("NNTP2_DIR chooses another folder", onWindows, () => {
  const { home, ours, get } = setup();
  const other = path.join(home, "my apps\\nntp2");
  const said = get({ NNTP2_DIR: `${other}\\` });
  assert.ok(said.includes(`first in ${other}\\install\\`), said);
  assert.equal(fs.existsSync(ours), false);
});

test("run again, it gets the newest code and leaves me/ alone", onWindows, () => {
  const { ours, release, get } = setup();
  get();
  const key = path.join(ours, "me/identity.key");
  fs.mkdirSync(path.dirname(key));
  fs.writeFileSync(key, "a secret");
  release("second");
  assert.match(get(), /^second in /m);
  assert.equal(fs.readFileSync(key, "utf8"), "a secret");
});

test("a checkout that cannot move forward is left as it is, and still set up", onWindows, () => {
  const { ours, git, release, get } = setup();
  get();
  fs.appendFileSync(path.join(ours, "install/install.cmd"), "@echo mine\r\n");
  release("second");
  assert.match(get(), /could not be updated[^]*^first in [^]*^mine\r?$/m);

  git(ours, "checkout", "-q", "--", ".");
  git(ours, "checkout", "-qb", "work");
  assert.match(get(), /could not be updated[^]*^first in /m);
  assert.equal(git(ours, "branch", "--show-current"), "work");
});

test("a folder that is something else is refused and not changed", onWindows, () => {
  const { ours, git, release, get } = setup();
  fs.mkdirSync(ours);
  fs.writeFileSync(path.join(ours, "notes.txt"), "mine");
  const said = get();
  assert.match(said, /is not nntp2\. Nothing was changed/);
  assert.doesNotMatch(said, /first in/);
  assert.deepEqual(fs.readdirSync(ours), ["notes.txt"]);

  // An empty folder inside a checkout: that checkout is not updated.
  fs.rmSync(ours, { recursive: true });
  get();
  const before = git(ours, "rev-parse", "HEAD");
  const empty = path.join(ours, "empty");
  fs.mkdirSync(empty);
  release("second");
  assert.match(get({ NNTP2_DIR: empty }), /is not nntp2\. Nothing was changed/);
  assert.equal(git(ours, "rev-parse", "HEAD"), before);
});

test("a clone whose files were never all written is finished, and nothing there is overwritten", onWindows, () => {
  const { ours, git, get } = setup();
  get();
  const stop = () => {
    fs.rmSync(path.join(ours, "install"), { recursive: true });
    fs.rmSync(path.join(ours, ".git/index"), { force: true });
  };
  stop();
  fs.writeFileSync(path.join(ours, "notes.txt"), "mine");
  assert.match(get(), /Putting them back[^]*^first in /m);
  assert.equal(fs.readFileSync(path.join(ours, "notes.txt"), "utf8"), "mine");

  stop();
  git(ours, "update-ref", "-d", "HEAD");
  assert.match(get(), /not complete\. Move that folder/);
});

test("with no git, it installs it and goes on in the same window", onWindows, () => {
  const { home, bin, get } = setup();
  fs.writeFileSync(path.join(bin, "git.cmd"), "@exit /b 127\r\n");
  assert.match(get(), /winget, which would install it, is not here/);

  const winget = path.join(bin, "winget.cmd");
  fs.writeFileSync(winget, "@exit /b 1\r\n");
  assert.match(get(), /Git was not found after installing/);
  assert.deepEqual(fs.readdirSync(home), []);

  fs.writeFileSync(winget, '@echo winget %*\r\n@copy /y "%SPARE%\\git.cmd" "%BIN%\\git.cmd" >nul\r\n');
  assert.match(get(), /^winget install --exact --id Git\.Git --source winget\r?\n[^]*^first in /m);
});

test("with no network it says so, and leaves no folder behind", onWindows, () => {
  const { dir, home, get } = setup();
  fs.rmSync(path.join(dir, "origin"), { recursive: true });
  assert.match(get(), /could not be downloaded/);
  assert.deepEqual(fs.readdirSync(home), []);
});

test("a download that was cut short runs nothing", onWindows, () => {
  const { home, get } = setup();
  const text = fs.readFileSync(script, "utf8");
  get({}, text.slice(0, text.lastIndexOf("}")));
  assert.deepEqual(fs.readdirSync(home), []);
});

test("the script never closes the window, and Windows PowerShell 5.1 can read it", () => {
  const text = fs.readFileSync(script, "latin1");
  assert.match(text, /^[\n\r -~]*$/);
  assert.doesNotMatch(text.replace(/^\s*#.*$/gm, ""), /\bexit\b/i);
});

test("the README, the site and the script give the same line", () => {
  const inScript = LINE.exec(fs.readFileSync(script, "utf8"))?.[1];
  assert.ok(inScript);
  for (const file of ["README.md", "site/index.html"]) {
    assert.ok(fs.readFileSync(path.join(root, file), "utf8").includes(inScript), file);
  }
});
