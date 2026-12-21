/** The secrets in `.env`, and how git is given the GitHub token. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseEnv } from "node:util";
import { loadSecrets, root } from "../src/config.ts";
import { isIgnored, quietEnv } from "../src/git.ts";
import { importable, ownCode, tempDir } from "./helpers.ts";

const TOKEN = "not-a-real-token";

/** An environment with none of this machine's git settings, and no token. */
function bareEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { PATH: process.env["PATH"], HOME: tempDir("home"), GIT_CONFIG_NOSYSTEM: "1", ...extra };
}

function run(env: NodeJS.ProcessEnv, args: readonly string[], input = "") {
  return spawnSync("git", args, { cwd: tempDir("git"), env, input, encoding: "utf8" });
}

/** What git would sign in to `host` with. */
const credential = (env: NodeJS.ProcessEnv, host: string) =>
  run(env, ["credential", "fill"], `protocol=https\nhost=${host}\n\n`);

const address = (env: NodeJS.ProcessEnv, url: string) => run(env, ["ls-remote", "--get-url", url]).stdout.trim();

test("git ignores .env and not the example, which holds no secret", () => {
  assert.equal(isIgnored(root, ".env"), true);
  assert.equal(isIgnored(root, ".env.example"), false);
  const example = parseEnv(fs.readFileSync(path.join(root, ".env.example"), "utf8"));
  assert.deepEqual({ ...example }, { NNTP2_GITHUB_TOKEN: "", NNTP2_S3_KEY_ID: "", NNTP2_S3_SECRET: "" });
});

test("secrets come from the file, the environment wins, and other names are left out", () => {
  const file = path.join(tempDir("env"), ".env");
  const env: NodeJS.ProcessEnv = {};
  loadSecrets(file, env);
  assert.deepEqual(env, {}, "a missing file is not an error");

  fs.writeFileSync(file, `# a comment\nNNTP2_GITHUB_TOKEN=${TOKEN}\nNNTP2_ME_DIR=/elsewhere\n`);
  loadSecrets(file, env);
  assert.deepEqual(env, { NNTP2_GITHUB_TOKEN: TOKEN });

  // The user names a sign-in for a bucket.
  const bucket = path.join(tempDir("env"), ".env");
  fs.writeFileSync(bucket, "NNTP2_S3_KEY_ID=a\nNNTP2_R2_SECRET=b\nNNTP2_KEY_FILE=/elsewhere\nAWS_SECRET=c\n");
  const named: NodeJS.ProcessEnv = {};
  loadSecrets(bucket, named);
  assert.deepEqual(named, { NNTP2_S3_KEY_ID: "a", NNTP2_R2_SECRET: "b" });

  const set: NodeJS.ProcessEnv = { NNTP2_GITHUB_TOKEN: "" };
  loadSecrets(file, set);
  assert.deepEqual(set, { NNTP2_GITHUB_TOKEN: "" });
});

test("the app starts again without what it read from .env, so that the file can change", () => {
  const code = ownCode();
  fs.writeFileSync(path.join(code.root, ".env"), `NNTP2_GITHUB_TOKEN=${TOKEN}\n`);
  const script = `import { startEnv } from ${importable(path.join(code.root, "src/config.ts"))};
    console.log(JSON.stringify([process.env.NNTP2_GITHUB_TOKEN, startEnv]));`;
  const { stdout, stderr } = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    env: { GIVEN: "yes" },
    encoding: "utf8",
  });
  assert.equal(stderr, "");
  const [token, env] = JSON.parse(stdout) as [string, Record<string, string>];
  assert.equal(token, TOKEN);
  assert.equal(env["GIVEN"], "yes");
  for (const name of ["NNTP2_GITHUB_TOKEN", "NODE_CONFIG_DIR"]) assert.ok(!(name in env), name);
});

test("git gets the token for github.com and for no other host", () => {
  const env = quietEnv(bareEnv({ NNTP2_GITHUB_TOKEN: TOKEN }));
  assert.match(credential(env, "github.com").stdout, new RegExp(`^username=x-access-token\npassword=${TOKEN}$`, "m"));
  for (const host of ["gitlab.com", "github.com.example.com", "gist.github.com"]) {
    const { status, stdout } = credential(env, host);
    assert.notEqual(status, 0, host);
    assert.doesNotMatch(stdout, new RegExp(TOKEN), host);
  }
});

test("the token replaces the sign-in this machine has for GitHub, which is not told it", () => {
  const env = bareEnv({ NNTP2_GITHUB_TOKEN: TOKEN });
  const log = path.join(env["HOME"]!, "log");
  const helper = `!f() { echo "$1" >> '${log}'; echo username=other; echo password=other; }; f`;
  assert.equal(run(env, ["config", "--global", "credential.helper", helper]).status, 0);
  assert.match(credential(env, "github.com").stdout, /^password=other$/m);
  fs.rmSync(log);
  const { stdout } = credential(quietEnv(env), "github.com");
  assert.match(stdout, new RegExp(`^password=${TOKEN}$`, "m"));
  run(quietEnv(env), ["credential", "approve"], stdout);
  assert.equal(fs.existsSync(log), false);
});

test("with a token, git reaches SSH addresses of GitHub over HTTPS, and no others", () => {
  const env = quietEnv(bareEnv({ NNTP2_GITHUB_TOKEN: TOKEN }));
  const https = "https://github.com/facetcounter/brianKantor-nntp2.git";
  assert.equal(address(env, "git@github.com:facetcounter/brianKantor-nntp2.git"), https);
  assert.equal(address(env, "ssh://git@github.com/facetcounter/brianKantor-nntp2.git"), https);
  assert.equal(address(env, https), https);
  assert.equal(address(env, "git@gitlab.com:a/b.git"), "git@gitlab.com:a/b.git");
});

test("with no token, or an empty one, git is left as it is set up", () => {
  for (const extra of [{}, { NNTP2_GITHUB_TOKEN: "" }]) {
    const env = quietEnv(bareEnv(extra));
    assert.equal(env["GIT_CONFIG_COUNT"], undefined);
    assert.equal(address(env, "git@github.com:a/b.git"), "git@github.com:a/b.git");
  }
});

test("git settings already in the environment are kept", () => {
  const own = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.name", GIT_CONFIG_VALUE_0: "brianKantor" };
  const env = quietEnv(bareEnv({ NNTP2_GITHUB_TOKEN: TOKEN, ...own }));
  assert.equal(run(env, ["config", "user.name"]).stdout.trim(), "brianKantor");
  assert.match(credential(env, "github.com").stdout, new RegExp(TOKEN));
});
