import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { resolvePath, root } from "../src/config.ts";

test("relative paths resolve against the base, not the current directory", () => {
  assert.equal(resolvePath("/repo", "me"), path.join("/repo", "me"));
  assert.equal(resolvePath("/repo", "/elsewhere/me"), "/elsewhere/me");
});

test("a leading ~ means the home directory", () => {
  assert.equal(resolvePath("/repo", "~/keys/id.key"), path.join(os.homedir(), "keys/id.key"));
  assert.equal(resolvePath("/repo", "~"), os.homedir());
  assert.equal(resolvePath("/repo", "~user/x"), path.join("/repo", "~user/x"));
});

// Loads the config in a fresh process, so the test controls the environment
// and the directory the tool is run from.
function load(env: Record<string, string>, cwd: string): Record<string, string> {
  const script = `import { config } from ${JSON.stringify(path.join(root, "src/config.ts"))};
    console.log(JSON.stringify(config));`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd,
    env: { PATH: process.env["PATH"] ?? "", ...env },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout) as Record<string, string>;
}

// A copy of the committed config files alone, so a config/local.json on this
// machine, such as the one in every worktree, cannot change the result.
function committed(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-config-"));
  for (const file of ["default.json", "custom-environment-variables.json"]) {
    fs.copyFileSync(path.join(root, "config", file), path.join(dir, file));
  }
  return dir;
}

test("defaults are found when run from another directory", () => {
  assert.deepEqual(load({ NODE_CONFIG_DIR: committed() }, os.tmpdir()), {
    meDir: path.join(root, "me"),
    connectionsDir: path.join(root, "connections"),
    keyFile: path.join(root, "me", "identity.key"),
  });
});

test("the repository's config directory is used by default", () => {
  const config = load({}, os.tmpdir());
  for (const key of ["meDir", "connectionsDir", "keyFile"]) {
    assert.ok(path.isAbsolute(config[key] ?? ""), key);
  }
});

test("environment variables override the files", () => {
  const config = load({ NODE_CONFIG_DIR: committed(), NNTP2_ME_DIR: "/tmp/elsewhere", NNTP2_KEY_FILE: "~/id.key" }, os.tmpdir());
  assert.equal(config["meDir"], "/tmp/elsewhere");
  assert.equal(config["keyFile"], path.join(os.homedir(), "id.key"));
  assert.equal(config["connectionsDir"], path.join(root, "connections"));
});

test("the key file follows your content repository", () => {
  const config = load({ NODE_CONFIG_DIR: committed(), NNTP2_ME_DIR: "/tmp/elsewhere" }, os.tmpdir());
  assert.equal(config["keyFile"], "/tmp/elsewhere/identity.key");
  assert.equal(config["connectionsDir"], path.join(root, "connections"));
});
