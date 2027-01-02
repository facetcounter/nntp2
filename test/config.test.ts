import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { resolvePath, root } from "../src/config.ts";
import { git, importable, notOnWindows, ownCode, tempDir } from "./helpers.ts";

test("relative paths resolve against the base, not the current directory", () => {
  assert.equal(resolvePath("/repo", "me"), path.resolve("/repo", "me"));
  assert.equal(resolvePath("/repo", "/elsewhere/me"), path.resolve("/elsewhere/me"));
});

test("a leading ~ means the home directory", () => {
  assert.equal(resolvePath("/repo", "~/keys/id.key"), path.join(os.homedir(), "keys/id.key"));
  assert.equal(resolvePath("/repo", "~"), os.homedir());
  assert.equal(resolvePath("/repo", "~user/x"), path.resolve("/repo", "~user/x"));
  // On other systems a `\` is a letter like any other.
  const keys = process.platform === "win32" ? path.join(os.homedir(), "keys") : "/repo/~\\keys";
  assert.equal(resolvePath("/repo", "~\\keys"), keys);
});

// Loads the config in a fresh process, so the test controls the environment
// and the directory the tool is run from.
function load(env: Record<string, string>, cwd: string): Record<string, string> {
  const result = loading(env, cwd);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout) as Record<string, string>;
}

function loading(env: Record<string, string>, cwd = os.tmpdir()) {
  const script = `import { config } from ${importable(path.join(root, "src/config.ts"))};
    console.log(JSON.stringify(config));`;
  return spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd,
    env: { PATH: process.env["PATH"] ?? "", ...env },
    encoding: "utf8",
  });
}

// A copy of the committed config files alone, so a config/local.json on this
// machine, such as the one in every worktree, cannot change the result.
function committed(): string {
  const dir = tempDir("config");
  for (const file of ["default.json", "custom-environment-variables.json"]) {
    fs.copyFileSync(path.join(root, "config", file), path.join(dir, file));
  }
  return dir;
}

test("defaults are found when run from another directory", () => {
  assert.deepEqual(load({ NODE_CONFIG_DIR: committed() }, os.tmpdir()), {
    meDir: path.join(root, "me"),
    connectionsDir: path.join(root, "connections"),
    ghostsDir: path.join(root, "ghosts"),
    membersDir: path.join(root, "members"),
    // For every checkout of whoever uses the computer.
    hostingDir: path.join(os.homedir(), ".nntp2"),
    keyFile: path.join(root, "me", "identity.key"),
  });
});

test("the repository's config directory is used by default", () => {
  const config = load({}, os.tmpdir());
  for (const key of ["meDir", "connectionsDir", "ghostsDir", "membersDir", "hostingDir", "keyFile"]) {
    assert.ok(path.isAbsolute(config[key] ?? ""), key);
  }
});

test("whoever acts as another user has the sign-in for hosting beside their own me/, and not in the home directory", () => {
  const dir = committed();
  const me = path.join(tempDir("sim"), "philLapsley", "me");
  // As `npm run worktree` and the experiments of before write it.
  fs.writeFileSync(path.join(dir, "local.json"), JSON.stringify({ me: { dir: me } }));
  const beside = path.join(path.dirname(me), "hosting");
  assert.equal(load({ NODE_CONFIG_DIR: dir }, os.tmpdir())["hostingDir"], beside);
  assert.equal(load({ NODE_CONFIG_DIR: committed(), NNTP2_ME_DIR: me }, os.tmpdir())["hostingDir"], beside);
  // One that is set wins, also the one in the home directory.
  const set = load({ NODE_CONFIG_DIR: dir, NNTP2_HOSTING_DIR: "~/.nntp2" }, os.tmpdir());
  assert.equal(set["hostingDir"], path.join(os.homedir(), ".nntp2"));
});

test("environment variables override the files", () => {
  const config = load(
    {
      NODE_CONFIG_DIR: committed(),
      NNTP2_ME_DIR: "/tmp/elsewhere",
      NNTP2_KEY_FILE: "~/id.key",
      NNTP2_HOSTING_DIR: "/tmp/hosting",
    },
    os.tmpdir(),
  );
  assert.equal(config["meDir"], path.resolve("/tmp/elsewhere"));
  assert.equal(config["hostingDir"], path.resolve("/tmp/hosting"));
  assert.equal(config["keyFile"], path.join(os.homedir(), "id.key"));
  assert.equal(config["connectionsDir"], path.join(root, "connections"));
});

test("the key file follows your content repository", () => {
  const config = load({ NODE_CONFIG_DIR: committed(), NNTP2_ME_DIR: "/tmp/elsewhere" }, os.tmpdir());
  assert.equal(config["keyFile"], path.resolve("/tmp/elsewhere/identity.key"));
  assert.equal(config["connectionsDir"], path.join(root, "connections"));
});

test("a connections directory where a fetch would delete something else is refused", () => {
  const user = tempDir("user");
  const me = path.join(user, "me");
  const keys = path.join(user, "keys");
  fs.mkdirSync(me);
  fs.mkdirSync(keys);
  const link = path.join(tempDir("links"), "user");
  fs.symlinkSync(user, link, "junction");
  const toCode = path.join(tempDir("links"), "src");
  fs.symlinkSync(path.join(root, "src"), toCode, "junction");
  const keyFile = path.join(keys, "id.key");
  const refused: [dir: string, names: string][] = [
    ["", "the nntp2 code"],
    [root, "the nntp2 code"],
    // Often the home directory, which on Windows also holds the temporary one, with `me` in it.
    [path.dirname(root), "is or holds"],
    [me, "your content repository"],
    [user, "your content repository"],
    [link, "your content repository"],
    [keys, "your key file"],
    [path.join(me, "0".repeat(64)), "is inside your content repository"],
    [path.join(link, "me", "new"), "is inside your content repository"],
    ["src", "is inside the nntp2 code"],
    [".git", "is inside the nntp2 code"],
    ["not-made-yet", "is inside the nntp2 code"],
    [toCode, "is inside the nntp2 code"],
  ];
  for (const [dir, names] of refused) {
    // Through a file, because an empty environment variable counts as not set.
    const NODE_CONFIG_DIR = committed();
    fs.writeFileSync(path.join(NODE_CONFIG_DIR, "local.json"), JSON.stringify({ connections: { dir } }));
    const result = loading({ NODE_CONFIG_DIR, NNTP2_ME_DIR: me, NNTP2_KEY_FILE: keyFile });
    assert.notEqual(result.status, 0, `${JSON.stringify(dir)} was accepted`);
    assert.ok(result.stderr.includes(`bad connections.dir ${JSON.stringify(dir)}`), result.stderr);
    assert.ok(result.stderr.includes(names), result.stderr);
  }
});

test("a connections directory beside your content repository is accepted, also one not made yet", () => {
  const user = tempDir("user");
  for (const name of ["connections", "me-connections", "..connections"]) {
    const dir = path.join(user, name);
    const env = { NODE_CONFIG_DIR: committed(), NNTP2_ME_DIR: path.join(user, "me"), NNTP2_CONNECTIONS_DIR: dir };
    assert.equal(load(env, os.tmpdir())["connectionsDir"], dir);
  }
});

test("a directory of ghost copies that is, holds or is inside anything else of yours is refused", () => {
  const user = tempDir("user");
  const [me, connections, keys] = ["me", "connections", "keys"].map((name) => path.join(user, name)) as [
    string,
    string,
    string,
  ];
  for (const dir of [me, connections, keys]) fs.mkdirSync(dir);
  const link = path.join(tempDir("links"), "connections");
  fs.symlinkSync(connections, link, "junction");
  const env = { NNTP2_ME_DIR: me, NNTP2_CONNECTIONS_DIR: connections, NNTP2_KEY_FILE: path.join(keys, "id.key") };
  const withDir = (dir: string) => {
    const NODE_CONFIG_DIR = committed();
    fs.writeFileSync(path.join(NODE_CONFIG_DIR, "local.json"), JSON.stringify({ ghosts: { dir } }));
    return loading({ ...env, NODE_CONFIG_DIR });
  };
  const refused: [dir: string, names: string][] = [
    ["", "is or holds the nntp2 code"],
    [me, "is or holds your content repository"],
    [user, "is or holds your content repository"],
    [path.join(me, "ghosts"), "is inside your content repository"],
    [connections, "is or holds your connections directory"],
    [path.join(connections, "ghosts"), "is inside your connections directory"],
    [link, "is or holds your connections directory"],
    [keys, "is or holds your key file"],
    ["src", "is inside the nntp2 code"],
    ["connections", "is inside the nntp2 code"],
  ];
  for (const [dir, names] of refused) {
    const result = withDir(dir);
    assert.notEqual(result.status, 0, `${JSON.stringify(dir)} was accepted`);
    assert.ok(result.stderr.includes(`bad ghosts.dir ${JSON.stringify(dir)}`), result.stderr);
    assert.ok(result.stderr.includes(names), result.stderr);
  }
  for (const dir of ["ghosts", path.join(user, "ghosts")]) assert.equal(withDir(dir).status, 0, dir);
  const set = load({ ...env, NODE_CONFIG_DIR: committed(), NNTP2_GHOSTS_DIR: path.join(user, "g") }, os.tmpdir());
  assert.equal(set["ghostsDir"], path.join(user, "g"));
});

test("a directory for the copies of people in groups that holds or is in something else is refused", () => {
  const user = tempDir("user");
  const [me, connections, ghosts] = ["me", "connections", "ghosts"].map((name) => path.join(user, name)) as [
    string,
    string,
    string,
  ];
  for (const dir of [me, connections, ghosts]) fs.mkdirSync(dir);
  const NODE_CONFIG_DIR = committed();
  const env = { NODE_CONFIG_DIR, NNTP2_ME_DIR: me, NNTP2_CONNECTIONS_DIR: connections, NNTP2_GHOSTS_DIR: ghosts };
  for (const [dir, names] of [
    [me, "is or holds your content repository"],
    [path.join(me, "members"), "is inside your content repository"],
    [connections, "is or holds your connections directory"],
    [path.join(ghosts, "members"), "is inside your ghosts directory"],
    [path.join(root, "src"), "is inside the nntp2 code"],
  ] as const) {
    const { status, stderr } = loading({ ...env, NNTP2_MEMBERS_DIR: dir });
    assert.notEqual(status, 0, dir);
    assert.ok(stderr.includes(`bad members.dir ${JSON.stringify(dir)}`) && stderr.includes(names), stderr);
  }
  const set = load({ ...env, NNTP2_MEMBERS_DIR: path.join(user, "m") }, os.tmpdir());
  assert.equal(set["membersDir"], path.join(user, "m"));
});

test("a fetch with an empty connections.dir deletes nothing", () => {
  const code = ownCode();
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [path.join(code.root, "src/cli.ts"), ...args], {
      env: { PATH: process.env["PATH"] ?? "" },
      encoding: "utf8",
    });
  const me = path.join(code.root, "me");
  fs.mkdirSync(me);
  git(me, "init", "--quiet");
  for (const args of [
    ["identity", "create"],
    ["identity", "set", "--handle", "brianKantor", "--yes"],
  ]) {
    const run = cli(...args);
    assert.equal(run.status, 0, run.stderr);
  }
  const before = fs.readdirSync(code.root).sort();
  const local = path.join(code.root, "config/local.json");
  fs.writeFileSync(local, JSON.stringify({ connections: { dir: "" } }));

  const pull = cli("connection", "pull");
  assert.deepEqual(fs.readdirSync(code.root).sort(), before);
  assert.ok(fs.existsSync(path.join(me, "identity.key")));
  assert.equal(pull.status, 1);
  assert.match(pull.stderr, /bad connections\.dir ""/);
});

// What the server and the scripts ask for, in a fresh process as above.
function serverSettings(env: Record<string, string>): unknown {
  const script = `import * as c from ${importable(path.join(root, "src/config.ts"))};
    console.log(JSON.stringify([c.appPort(), c.walkthroughPort(), c.chromeSetting() ?? null,
      c.simulationDirIn("/beside"), c.experimentsDirIn("/beside")]));`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: os.tmpdir(),
    env: { PATH: process.env["PATH"] ?? "", NODE_CONFIG_DIR: committed(), ...env },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("the server and the scripts have defaults, and the environment overrides them", () => {
  // The settings are read in a process that runs in the temp directory, which on Windows can be on another drive.
  const at = (p: string) => path.resolve(os.tmpdir(), p);
  assert.deepEqual(serverSettings({}), [11119, 4200, null, at("/beside/nntp2-sim"), at("/beside/nntp2-experiments")]);
  assert.deepEqual(
    serverSettings({ PORT: "4100", CHROME: "/chrome", NNTP2_SIM_DIR: "/sim", NNTP2_EXPERIMENTS_DIR: "/experiments" }),
    [4100, 4100, path.resolve(root, "/chrome"), at("/sim"), at("/experiments")],
  );
});

// Where the walkthrough writes its logs, in a fresh process, with `local` as config/local.json.
function walkthroughLog(env: Record<string, string>, local?: object): string {
  const dir = committed();
  if (local !== undefined) fs.writeFileSync(path.join(dir, "local.json"), JSON.stringify(local));
  const script = `import { walkthroughLogDir } from ${importable(path.join(root, "src/config.ts"))};
    console.log(walkthroughLogDir());`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: os.tmpdir(),
    env: {
      PATH: process.env["PATH"] ?? "",
      HOME: "/home/phil",
      USERPROFILE: "/home/phil",
      NODE_CONFIG_DIR: dir,
      ...env,
    },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test("the walkthrough's logs are in the checkout, unless the setting or its variable puts them elsewhere", () => {
  assert.equal(walkthroughLog({}), path.join(root, "walkthrough-runs"));
  assert.equal(walkthroughLog({}, { walkthrough: { log: "~/runs" } }), path.resolve(root, "/home/phil/runs"));
  assert.equal(walkthroughLog({}, { walkthrough: { log: "../runs" } }), path.resolve(root, "../runs"));
  assert.equal(
    walkthroughLog({ NNTP2_WALKTHROUGH_LOG: "/shared/runs" }, { walkthrough: { log: "~/runs" } }),
    path.resolve(root, "/shared/runs"),
  );
});

test("a bad port stops what uses it, and no other command", () => {
  for (const PORT of ["abc", "0", "65536", "40.5"]) {
    assert.throws(() => serverSettings({ PORT }), /bad port/, PORT);
  }
  assert.equal(load({ NODE_CONFIG_DIR: committed(), PORT: "abc" }, os.tmpdir())["meDir"], path.join(root, "me"));
});

// Neither run gets as far as starting a server.
test("sim.sh takes its settings from the same files", notOnWindows("sim.sh is a bash script"), () => {
  const dir = committed();
  fs.writeFileSync(path.join(dir, "local.json"), JSON.stringify({ simulation: { dir: "/no/such/sim" } }));
  const sim = (env: Record<string, string>) =>
    spawnSync(path.join(root, "scripts/sim.sh"), ["--no-open", "philLapsley"], {
      env: { ...process.env, NODE_CONFIG_DIR: dir, ...env },
      encoding: "utf8",
    });
  const unknown = sim({});
  assert.equal(unknown.status, 2, unknown.stderr);
  assert.match(unknown.stderr, /no simulated user philLapsley in \/no\/such\/sim/);
  const bad = sim({ PORT: "abc" });
  assert.equal(bad.status, 2, bad.stderr);
  assert.match(bad.stderr, /bad port "abc"/);
});
