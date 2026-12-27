import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { testsNotOnWindows } from "./helpers.ts";

// install.sh is a bash script, which Windows does not run.
const test = testsNotOnWindows("install.sh is a bash script");

const installDir = path.resolve(import.meta.dirname, "../install");

/**
 * Runs a command in a terminal of its own, and types standard input there, a
 * line each time the command asks `[Y/n]`.
 */
const TERMINAL = `
import os, pty, sys
answers = sys.stdin.read().splitlines()
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[1], sys.argv[1:])
seen = b""
while True:
    try:
        data = os.read(fd, 4096)
    except OSError:
        break
    if not data:
        break
    os.write(1, data)
    seen += data
    while b"[Y/n] " in seen:
        seen = seen.split(b"[Y/n] ", 1)[1]
        os.write(fd, (answers.pop(0) if answers else "n").encode() + b"\\n")
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
`;

/** The files that a login bash looks for, in order. */
test("before signing in, it says where to type the code when no browser opens", () => {
  const { stdout } = run(ALL, {}, "y\ny\ny\n");
  assert.match(stdout, /If no browser opens.*\n.*https:\/\/github\.com\/login\/device on any computer/);
});

test("on Linux without libatomic, a Node that fails says which library to install", () => {
  const { status, stderr } = run(ALL, { FAIL: "install", LIBS: "\tlibc.so.6 (libc6,x86-64) => /lib/libc.so.6" });
  assert.equal(status, 1);
  assert.match(stderr, /sudo apt install libatomic1\n/);
  assert.ok(stderr.includes("Node was not installed."), stderr);
});

test("with libatomic, or on a Mac, a Node that fails does not name the library", () => {
  const lib = "\tlibatomic.so.1 (libc6,x86-64) => /lib/x86_64-linux-gnu/libatomic.so.1";
  for (const env of [{ LIBS: lib }, { MAC: "yes" }]) {
    const { status, stderr } = run(ALL, { FAIL: "install", ...env });
    assert.equal(status, 1);
    assert.doesNotMatch(stderr, /libatomic/);
  }
});

const STARTUP = [".bash_profile", ".bash_login", ".profile"];

type Files = Readonly<Record<string, string>>;

/**
 * Runs a copy of the script where the only tools are stand-ins for the ones
 * named, so that it installs nothing. Each writes down how it was called.
 * `typed` is what someone types at a terminal, a line for each question, and
 * without it there is no terminal. `rc` is what `.zshrc` holds before. With
 * `again`, what someone types then, the script runs a second time, and what
 * is returned is about that one. `files` are in the home directory before,
 * and `files` in the result says what they and the ones made since then hold.
 */
function run(
  tools: readonly string[],
  env: Record<string, string> = {},
  typed?: string,
  rc?: string,
  again?: string,
  { files = {}, brew = true, name = "nntp2-install-" }: { files?: Files; brew?: boolean; name?: string } = {},
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  try {
    const bin = path.join(dir, "bin");
    const log = path.join(dir, "log");
    fs.cpSync(installDir, path.join(dir, "install"), { recursive: true });
    // A Homebrew that is really on this computer must not be found.
    const copy = path.join(dir, "install/install.sh");
    const places = "/opt/homebrew /usr/local /home/linuxbrew/.linuxbrew";
    const text = fs.readFileSync(copy, "utf8");
    assert.ok(text.includes(places));
    fs.writeFileSync(copy, text.replace(places, "/nowhere"));
    fs.mkdirSync(bin);
    for (const [file, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), content);
    }
    fs.writeFileSync(log, "");
    const stub = (name: string, body: string): void =>
      fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    const body: Record<string, string> = {
      git: '[ "$1" = config ] && [ -n "$SIGNED_IN" ] && [ -z "$NO_HELPER" ] && echo "!gh auth git-credential"; exit 0',
      gh: `[ "$1" = --version ] && exit 0
           [ "$2" = token ] && { [ -n "$SIGNED_IN" ]; exit; }
           [ "$1" = config ] && { echo "\${PROTOCOL:-https}"; exit; }
           [ "$3" = --help ] && { [ -z "$OLD_GH" ] && echo "      --no-expiring"; exit 0; }
           echo "gh $*" >> "$LOG"
           [ "$2" = setup-git ] && { [ -z "$NO_SETUP" ]; exit; }
           [ -z "$NO_LOGIN" ]`,
      mise: `echo "mise $*" >> "$LOG"
             [ "$*" = "exec -- node --version" ] && echo v26.1.0
             case "$*" in
               "$FAIL"*) case "$*" in *--silent*) ;; *) echo "connect ECONNREFUSED" >&2 ;; esac; exit 1 ;;
             esac
             exit 0`,
    };
    const spare = path.join(dir, "spare");
    fs.mkdirSync(spare);
    // Installing with the stand-in for Homebrew makes the tools it was not told to skip.
    stub(
      "brew",
      `echo "brew $* skip=$HOMEBREW_BUNDLE_BREW_SKIP" >> "$LOG"
       for t in git gh mise; do case " $HOMEBREW_BUNDLE_BREW_SKIP " in *" $t "*) ;; *) cp "$SPARE/$t" "$BIN/$t" ;; esac; done`,
    );
    fs.copyFileSync(path.join(bin, "brew"), path.join(spare, "brew"));
    if (!brew) fs.rmSync(path.join(bin, "brew"));
    // Always here, so that no test can download the real installer of Homebrew and run it.
    // With CUT_SHORT it fails after it wrote a part, which is a script that runs.
    stub(
      "curl",
      `echo "curl $*" >> "$LOG"
       echo 'echo "Homebrew installer" >> "$LOG"; cp "$SPARE/brew" "$BIN/brew"'
       [ -z "$CUT_SHORT" ]`,
    );
    for (const [name, text] of Object.entries(body)) {
      stub(name, text);
      fs.copyFileSync(path.join(bin, name), path.join(spare, name));
      if (!tools.includes(name)) {
        // A tool that is there and does not run, so that a real one later on PATH is not found.
        stub(name, "exit 127");
      }
    }
    stub("node", "exit 127");
    if (env["MAC"] !== undefined) stub("uname", "echo Darwin");
    // On Linux, with a stand-in for ldconfig that lists the libraries named.
    if (env["LIBS"] !== undefined) {
      stub("uname", "echo Linux");
      stub("ldconfig", 'echo "$LIBS"');
    }
    const zshrc = path.join(dir, ".zshrc");
    if (rc !== undefined) fs.writeFileSync(zshrc, rc);
    const script = path.join(dir, "install/install.sh");
    const [command, args] =
      typed === undefined ? ["/bin/bash", [script]] : ["python3", ["-I", "-c", TERMINAL, "/bin/bash", script]];
    const start = (input: string) =>
      spawnSync(command, args, {
        encoding: "utf8",
        input,
        timeout: 60_000,
        env: {
          PATH: `${bin}:/usr/bin:/bin`,
          HOME: dir,
          SHELL: "/bin/zsh",
          LOG: log,
          BIN: bin,
          SPARE: spare,
          FAIL: "none",
          ...env,
        },
      });
    const first = start(typed ?? "");
    const { status, stdout, stderr } = again === undefined ? first : start(again);
    return {
      status,
      stdout: stdout.replaceAll("\r\n", "\n"),
      stderr,
      calls: fs.readFileSync(log, "utf8"),
      rc: fs.existsSync(zshrc) ? fs.readFileSync(zshrc, "utf8") : "",
      files: Object.fromEntries(
        [...Object.keys(files), ...STARTUP]
          .filter((f) => fs.existsSync(path.join(dir, f)))
          .map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]),
      ) as Files,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("install asks Homebrew for the missing tools alone, then lists what is left to do", () => {
  const { status, stdout, stderr, calls, rc } = run(["git"]);
  assert.equal(status, 0, stderr);
  assert.match(calls, /^brew bundle install --file .*\/install\/Brewfile skip=git$/m);
  assert.match(calls, /^mise install$/m);
  assert.match(calls, /^mise exec -- npm ci --loglevel=error --no-update-notifier$/m);
  assert.match(stdout, /missing {2}gh\n/);
  assert.match(stdout, /Left for you to do:\n {2}Add this line to .*\/\.zshrc.*mise activate zsh/);
  assert.match(stdout, /Sign in to GitHub: {2}gh auth login .*&& gh auth setup-git/);
  assert.equal(rc, "", "with nobody to ask, it changes no file");
  assert.doesNotMatch(calls, /^gh/m, "and signs in to nothing");
  assert.doesNotMatch(calls, /npm start/, "and starts nothing");
});

test("install leaves Homebrew alone when every tool is here, however it was installed", () => {
  const { status, stdout, stderr, calls } = run(["git", "gh", "mise"], { MISE_SHELL: "zsh", SIGNED_IN: "yes" });
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(calls, /^brew/m);
  assert.match(stdout, /^Ready\.$/m);
});

const ACTIVATE = /^eval "\$\(.*\/mise activate zsh\)"$/m;

test("at a terminal, yes to everything sets up the shell, signs in, and starts the app", () => {
  const { status, stdout, calls, rc } = run(["git", "gh", "mise"], {}, "\ny\ny\n", "alias x=y");
  assert.equal(status, 0, stdout);
  assert.match(rc, /^alias x=y\n/, "what was there stays");
  assert.match(rc, ACTIVATE);
  assert.match(stdout, /https:\/\/github\.com\/signup/);
  assert.match(
    calls,
    /^gh auth login --hostname github\.com --git-protocol https --web --no-expiring\ngh auth setup-git/m,
  );
  assert.doesNotMatch(stdout, /expiring token/);
  assert.match(stdout, /^Ready\.$/m);
  assert.match(stdout, /open a new terminal window/);
  assert.match(calls, /^mise exec -- npm start\n$/m);
});

test("no to everything changes nothing, lists what is left, and starts the app without asking", () => {
  const { status, stdout, calls, rc } = run(["git", "gh", "mise"], {}, "n\ny\nn\n", "");
  assert.equal(status, 0, stdout);
  assert.equal(rc, "");
  assert.doesNotMatch(calls, /^gh/m);
  assert.match(stdout, /Left for you to do:\n {2}Add this line.*\n {2}Sign in to GitHub/);
  assert.doesNotMatch(stdout, /Start the app now/);
  assert.match(calls, /^mise exec -- npm start$/m);
});

test("posts on another git host skip signing in to GitHub, which is not left to do", () => {
  const { status, stdout, calls } = run(["git", "gh", "mise"], { MISE_SHELL: "zsh" }, "n\n");
  assert.equal(status, 0, stdout);
  assert.match(stdout, /Will they be on GitHub\?/);
  assert.doesNotMatch(calls, /^gh auth login/m);
  assert.doesNotMatch(stdout, /github\.com\/signup|Sign in to GitHub/);
  assert.match(stdout, /The app says what your git host needs/);
  assert.match(stdout, /^Ready\.$/m);
});

test("with no terminal, the app is not started", () => {
  const { status, calls } = run(["git", "gh", "mise"], { SIGNED_IN: "yes" });
  assert.equal(status, 0);
  assert.doesNotMatch(calls, /npm start/);
});

test("a gh that cannot ask for a token that lasts signs in without asking for one", () => {
  const { status, stdout, calls } = run(["git", "gh", "mise"], { MISE_SHELL: "zsh", OLD_GH: "yes" }, "y\ny\n");
  assert.equal(status, 0, stdout);
  assert.match(calls, /^gh auth login --hostname github\.com --git-protocol https --web$/m);
});

test("a sign-in that fails is left to do, and git is not set up with it", () => {
  const env = { MISE_SHELL: "zsh", NO_LOGIN: "yes" };
  const { status, stdout, calls } = run(["git", "gh", "mise"], env, "y\ny\nn\n");
  assert.equal(status, 0, stdout);
  assert.match(calls, /^gh auth login/m);
  assert.doesNotMatch(calls, /setup-git/);
  assert.match(stdout, /Left for you to do:\n {2}Sign in to GitHub/);
});

test("run again in the same terminal, it adds no line twice", () => {
  const { status, stdout, rc } = run(["git", "gh", "mise"], { SIGNED_IN: "yes" }, "y\nn\n", "", "n\n");
  assert.equal(status, 0, stdout);
  assert.equal(rc.match(new RegExp(ACTIVATE, "gm"))?.length, 1);
  assert.match(stdout, /open a new terminal window/);
});

const ALL = ["git", "gh", "mise"];

for (const [step, said] of [
  ["exec -- npm ci", "The packages that nntp2 needs were not installed."],
  ["install", "Node was not installed."],
] as const) {
  test(`when "mise ${step}" fails, it shows the reason and says what to do`, () => {
    const { status, stdout, stderr } = run(ALL, { FAIL: step });
    assert.equal(status, 1);
    assert.match(stderr, /ECONNREFUSED/);
    assert.ok(stderr.includes(said), stderr);
    assert.match(stderr, /run this again: {2}\S*install\.sh/);
    assert.doesNotMatch(stdout, /Ready|Installed/);
  });
}

test("with bash on a Mac, the line goes into the first file that bash reads", () => {
  const added = (files: Files): string[] => {
    const after = run(ALL, { SHELL: "/bin/bash", SIGNED_IN: "yes", MAC: "yes" }, "y\nn\n", undefined, undefined, {
      files,
    }).files;
    for (const [name, text] of Object.entries(files)) assert.ok(after[name]?.startsWith(text), "what was there stays");
    return Object.keys(after).filter((name) => /mise activate bash/.test(after[name] ?? ""));
  };
  assert.deepEqual(added({ ".profile": "export A=1\n" }), [".profile"]);
  assert.deepEqual(added({ ".profile": "export A=1\n", ".bash_login": "export B=1\n" }), [".bash_login"]);
  assert.deepEqual(added({ ".profile": "export A=1\n", ".bash_profile": "export C=1\n" }), [".bash_profile"]);
  assert.deepEqual(added({}), [".bash_profile"]);
});

test("a startup file that cannot be written is left to do, and the rest goes on", () => {
  const { status, stdout, calls } = run(ALL, { ZDOTDIR: "/nowhere" }, "y\ny\ny\nn\n");
  assert.equal(status, 0, stdout);
  assert.match(stdout, /\/nowhere\/\.zshrc cannot be written to/);
  assert.match(calls, /^gh auth login/m);
  assert.match(stdout, /Left for you to do:\n {2}Add this line to \/nowhere\/\.zshrc/);
});

test("the line goes where ZDOTDIR says", { skip: !fs.existsSync("/bin/zsh") }, () => {
  const files = { ".zshenv": "echo hello\nZDOTDIR=$HOME/z\n", "z/.zshrc": "alias x=y\n" };
  const result = run(ALL, { SIGNED_IN: "yes" }, "y\nn\n", undefined, undefined, { files });
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.files["z/.zshrc"] ?? "", ACTIVATE);
  assert.equal(result.rc, "");
});

test("the line works when the path of mise has a space", () => {
  const { status, stdout, rc } = run(ALL, { SIGNED_IN: "yes" }, "y\nn\n", undefined, undefined, { name: "nntp2 in-" });
  assert.equal(status, 0, stdout);
  const command = /^eval "\$\((.*) activate zsh\)"$/m.exec(rc)?.[1];
  assert.ok(command);
  const words = spawnSync("/bin/bash", ["-c", `printf '%s\\n' ${command}`], { encoding: "utf8" }).stdout;
  assert.match(words, /^\/.*nntp2 in-.*\/mise\n$/, "it is one word to the shell");
});

test("it does not ask for Homebrew when every tool is here", () => {
  const { status, stdout, stderr } = run(ALL, { MISE_SHELL: "zsh", SIGNED_IN: "yes" }, undefined, "", undefined, {
    brew: false,
  });
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stdout + stderr, /Homebrew/);
  const without = run(["git", "gh"], {}, undefined, "", undefined, { brew: false });
  assert.equal(without.status, 1, "and it does when one is missing");
  assert.match(without.stderr, /Install Homebrew from/);
  assert.equal(without.calls, "", "and with nobody to ask, it downloads nothing");
});

test("Homebrew is downloaded and installed only after a yes", () => {
  const answer = (typed: string) => run(["git"], { MISE_SHELL: "zsh" }, typed, "", undefined, { brew: false });
  const no = answer("n\n");
  assert.equal(no.status, 1, no.stdout);
  assert.match(no.stdout, /Install Homebrew from https:\/\/brew\.sh now\?/);
  assert.equal(no.calls, "");

  const yes = answer("y\nn\n");
  assert.equal(yes.status, 0, yes.stdout);
  assert.match(
    yes.calls,
    /^curl -fsSL https:\/\/raw\.githubusercontent\.com\/Homebrew\/install\/HEAD\/install\.sh\nHomebrew installer\nbrew bundle install /,
  );
});

test("a download of Homebrew that fails part of the way is not run", () => {
  const env = { MISE_SHELL: "zsh", CUT_SHORT: "yes" };
  const { status, stdout, calls } = run(["git"], env, "y\nn\n", "", undefined, { brew: false });
  assert.equal(status, 1, stdout);
  assert.match(stdout, /Homebrew was not installed\./);
  assert.match(calls, /^curl .*\n$/, "and nothing else ran");
});

test("setting up git is left to do when it fails, and offered again the next time", () => {
  const failed = run(ALL, { MISE_SHELL: "zsh", NO_SETUP: "yes" }, "y\ny\nn\n");
  assert.equal(failed.status, 0, failed.stdout);
  assert.match(failed.stdout, /Left for you to do:\n {2}Sign git in to GitHub: {2}gh auth setup-git/);

  const env = { MISE_SHELL: "zsh", SIGNED_IN: "yes", NO_HELPER: "yes" };
  const next = run(ALL, env, "y\nn\n");
  assert.match(next.calls, /^gh auth setup-git/m);
  assert.match(next.stdout, /^Ready\.$/m);
  assert.doesNotMatch(run(ALL, env, "n\nn\n").calls, /setup-git/, "only after a yes");
  assert.match(run(ALL, { ...env, PROTOCOL: "ssh" }).stdout, /^Ready\.$/m, "someone who uses SSH is not asked");
});
