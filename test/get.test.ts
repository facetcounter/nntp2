import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test as anywhere } from "node:test";
import { testsNotOnWindows } from "./helpers.ts";

// get.sh is a bash script, which Windows does not run. The last test only reads it.
const test = testsNotOnWindows("get.sh is a bash script");

const script = path.resolve(import.meta.dirname, "../install/get.sh");
const REPO = "https://github.com/facetcounter/nntp2.git";

/**
 * A home directory, and a repository on this disk that git uses in place of
 * the one on GitHub. Its install.sh only says which version it is and where.
 */
function setup(t: TestContext) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-get-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, "home");
  const origin = path.join(dir, "origin");
  const bin = path.join(dir, "bin");
  fs.mkdirSync(home);
  fs.mkdirSync(bin);
  fs.mkdirSync(path.join(origin, "install"), { recursive: true });
  const env = {
    PATH: `${bin}:${process.env["PATH"]}`,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `url.${origin}.insteadOf`,
    GIT_CONFIG_VALUE_0: REPO,
  };
  const git = (cwd: string, ...args: string[]): string => {
    const who = ["-c", "user.name=Brian", "-c", "user.email=brian@example.com"];
    const { status, stdout, stderr } = spawnSync("git", [...who, ...args], { cwd, env, encoding: "utf8" });
    assert.equal(status, 0, stderr);
    return stdout.trim();
  };
  const release = (version: string): void => {
    const file = path.join(origin, "install/install.sh");
    fs.writeFileSync(file, `#!/bin/bash\necho "${version} in $(cd "$(dirname "$0")/.." && pwd)"\n`, { mode: 0o755 });
    git(origin, "add", "-A");
    git(origin, "commit", "-qm", version);
  };
  git(origin, "init", "-q", "-b", "main");
  release("first");
  /** Runs the text of the script, as the line in the README does. */
  const get = (more: Record<string, string> = {}, text = fs.readFileSync(script, "utf8")) =>
    spawnSync("/bin/bash", ["-c", text], { cwd: home, env: { ...env, ...more }, encoding: "utf8", input: "" });
  return { home, bin, git, release, get };
}

test("it gets the code into ~/nntp2 and runs install.sh there", (t) => {
  const { home, get } = setup(t);
  const { status, stdout, stderr } = get();
  assert.equal(status, 0, stderr);
  assert.match(stdout, new RegExp(`^first in ${home}/nntp2$`, "m"));
});

test("NNTP2_DIR chooses another folder, also one with a space", (t) => {
  const { home, get } = setup(t);
  const { status, stdout, stderr } = get({ NNTP2_DIR: path.join(home, "my apps/nntp2") });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^first in .*\/my apps\/nntp2$/m);
  assert.equal(fs.existsSync(path.join(home, "nntp2")), false);
});

test("run again, it gets the newest code and leaves me/ alone", (t) => {
  const { home, release, get } = setup(t);
  get();
  const key = path.join(home, "nntp2/me/identity.key");
  fs.mkdirSync(path.dirname(key));
  fs.writeFileSync(key, "a secret");
  release("second");
  const { status, stdout, stderr } = get();
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^second in /m);
  assert.equal(fs.readFileSync(key, "utf8"), "a secret");
});

test("a checkout that cannot move forward is left as it is, and still set up", (t) => {
  const { home, git, release, get } = setup(t);
  get();
  const dir = path.join(home, "nntp2");
  const changed = path.join(dir, "install/install.sh");
  fs.appendFileSync(changed, "echo mine\n");
  release("second");
  const dirty = get();
  assert.equal(dirty.status, 0, dirty.stderr);
  assert.match(dirty.stdout, /could not be updated[^]*^first in [^]*^mine$/m);

  git(dir, "checkout", "-q", "--", ".");
  git(dir, "checkout", "-qb", "work");
  const branch = get();
  assert.equal(branch.status, 0, branch.stderr);
  assert.match(branch.stdout, /could not be updated[^]*^first in /m);
  assert.equal(git(dir, "branch", "--show-current"), "work");
});

test("a folder that is something else is refused and not changed", (t) => {
  const { home, get } = setup(t);
  const dir = path.join(home, "nntp2");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
  const { status, stdout, stderr } = get();
  assert.equal(status, 1);
  assert.match(stderr, /is not nntp2\. Nothing was changed/);
  assert.equal(stdout, "");
  assert.deepEqual(fs.readdirSync(dir), ["notes.txt"]);
});

test("an empty folder inside a checkout is refused, and that checkout is not updated", (t) => {
  const { home, git, release, get } = setup(t);
  get();
  const outer = path.join(home, "nntp2");
  const before = git(outer, "rev-parse", "HEAD");
  const dir = path.join(outer, "empty");
  fs.mkdirSync(dir);
  release("second");
  const { status, stderr } = get({ NNTP2_DIR: dir });
  assert.equal(status, 1);
  assert.match(stderr, /is not nntp2\. Nothing was changed/);
  assert.equal(git(outer, "rev-parse", "HEAD"), before);
});

test("a clone whose files were never all written is finished, and nothing there is overwritten", (t) => {
  const { home, git, release, get } = setup(t);
  get();
  const dir = path.join(home, "nntp2");
  fs.rmSync(path.join(dir, "install"), { recursive: true });
  fs.rmSync(path.join(dir, ".git/index"));
  fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
  const same = get();
  assert.equal(same.status, 0, same.stderr);
  assert.match(same.stdout, /^first in /m);

  fs.rmSync(path.join(dir, "install"), { recursive: true });
  fs.rmSync(path.join(dir, ".git/index"));
  release("second");
  const newer = get();
  assert.equal(newer.status, 0, newer.stderr);
  assert.match(newer.stdout, /^second in /m);
  assert.equal(fs.readFileSync(path.join(dir, "notes.txt"), "utf8"), "mine");

  fs.rmSync(path.join(dir, "install"), { recursive: true });
  git(dir, "update-ref", "-d", "HEAD");
  const broken = get();
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /not complete\. Move that folder/);
});

test("with no git and nobody at a terminal, it says how to get git and stops", (t) => {
  const { home, bin, get } = setup(t);
  fs.writeFileSync(path.join(bin, "git"), "#!/bin/bash\nexit 127\n", { mode: 0o755 });
  const { status, stderr } = get();
  assert.equal(status, 1);
  assert.match(stderr, /nntp2 needs git/);
  assert.deepEqual(fs.readdirSync(home), []);
});

test("a download that was cut short runs nothing", (t) => {
  const { home, get } = setup(t);
  const text = fs.readFileSync(script, "utf8");
  get({}, text.slice(0, text.lastIndexOf("main")));
  assert.deepEqual(fs.readdirSync(home), []);
});

anywhere("the README and the script give the same line", () => {
  const line = /^#? *(bash -c "\$\(curl .*\)")$/m;
  const readme = fs.readFileSync(path.resolve(import.meta.dirname, "../README.md"), "utf8");
  const inScript = line.exec(fs.readFileSync(script, "utf8"))?.[1];
  assert.ok(inScript);
  assert.equal(line.exec(readme)?.[1], inScript);
});
