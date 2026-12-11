import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { loadIdentity } from "../src/keys.ts";
import { readProfile, writeProfile } from "../src/profile.ts";

/** A fresh content repository: an empty git repository in a temp directory. */
function repo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-me-"));
  assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
  return dir;
}

/** Runs the nntp2 command as the user whose content repository is `me`. */
function nntp2(me: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: me },
    encoding: "utf8",
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const git = (dir: string, ...args: string[]) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });

test("keygen ignores the key file in git, then writes it for its owner only", () => {
  const me = repo();
  const run = nntp2(me, "keygen");
  assert.equal(run.status, 0, run.err);
  assert.match(fs.readFileSync(path.join(me, ".gitignore"), "utf8"), /^\/identity\.key$/m);
  assert.equal(fs.statSync(path.join(me, "identity.key")).mode & 0o777, 0o600);
  assert.equal(git(me, "check-ignore", "-q", "identity.key").status, 0);
  const secret = fs.readFileSync(path.join(me, "identity.key"), "utf8");
  assert.ok(!run.out.includes(secret.trim()), "the secret must not be printed");
});

test("keygen keeps an existing .gitignore that already covers the key", () => {
  const me = repo();
  fs.writeFileSync(path.join(me, ".gitignore"), "identity.key");
  assert.equal(nntp2(me, "keygen").status, 0);
  assert.equal(fs.readFileSync(path.join(me, ".gitignore"), "utf8"), "identity.key");
});

test("keygen never overwrites a key file", () => {
  const me = repo();
  assert.equal(nntp2(me, "keygen").status, 0);
  const before = fs.readFileSync(path.join(me, "identity.key"), "utf8");
  const again = nntp2(me, "keygen");
  assert.equal(again.status, 1);
  assert.match(again.err, /already exists/);
  assert.equal(fs.readFileSync(path.join(me, "identity.key"), "utf8"), before);
});

test("keygen refuses while git still tracks a key file", () => {
  const me = repo();
  // A key file that was committed once, then deleted from the working tree.
  fs.writeFileSync(path.join(me, "identity.key"), "old\n");
  git(me, "add", "identity.key");
  assert.equal(git(me, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "oops").status, 0);
  fs.rmSync(path.join(me, "identity.key"));

  const run = nntp2(me, "keygen");
  assert.equal(run.status, 1);
  assert.match(run.err, /git tracks/);
  assert.ok(!fs.existsSync(path.join(me, "identity.key")));
});

test("keygen refuses outside a git repository", () => {
  const me = fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-me-"));
  const run = nntp2(me, "keygen");
  assert.equal(run.status, 1);
  assert.match(run.err, /not a git repository/);
  assert.ok(!fs.existsSync(path.join(me, "identity.key")));
});

test("profile writes a signed profile and shows it", async () => {
  const me = repo();
  assert.equal(nntp2(me, "keygen").status, 0);
  const id = await loadIdentity(fs.readFileSync(path.join(me, "identity.key"), "utf8").trim());

  assert.match(nntp2(me, "profile").out, /No profile yet/);
  const run = nntp2(me, "profile", "--handle", "brianKantor", "--bio", "Hello.");
  assert.equal(run.status, 0, run.err);

  const file = path.join(me, id.publicKey, "profile.txt");
  const profile = await readProfile(new Uint8Array(fs.readFileSync(file)), id.publicKey);
  assert.equal(profile.handle, "brianKantor");
  assert.equal(profile.bio, "Hello.");
  assert.match(nntp2(me, "profile").out, /handle: +brianKantor/);
});

test("profile keeps connections, the bio and unknown headers when changing the handle", async () => {
  const me = repo();
  assert.equal(nntp2(me, "keygen").status, 0);
  const id = await loadIdentity(fs.readFileSync(path.join(me, "identity.key"), "utf8").trim());
  const connection = {
    publicKey: "a".repeat(64),
    type: "pull",
    location: "git@example.com:phil/phil-nntp2.git",
    handle: "philLapsley",
    others: [],
  };
  const file = path.join(me, id.publicKey, "profile.txt");
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(
    file,
    await writeProfile(id, {
      handle: "old",
      connections: [connection],
      bio: "Bio.",
      others: [{ key: "from-the-future", value: "x" }],
    }),
  );

  assert.equal(nntp2(me, "profile", "--handle", "new").status, 0);
  const profile = await readProfile(new Uint8Array(fs.readFileSync(file)), id.publicKey);
  assert.equal(profile.handle, "new");
  assert.deepEqual(profile.connections, [connection]);
  assert.equal(profile.bio, "Bio.");
  assert.deepEqual(profile.others, [{ key: "from-the-future", value: "x" }]);
});

test("profile rejects a bad handle and writes nothing", () => {
  const me = repo();
  assert.equal(nntp2(me, "keygen").status, 0);
  const run = nntp2(me, "profile", "--handle", ".hidden");
  assert.equal(run.status, 1);
  assert.equal(fs.readdirSync(me).filter((f) => /^[0-9a-f]{64}$/.test(f)).length, 0);
});

test("profile needs a key file", () => {
  const run = nntp2(repo(), "profile");
  assert.equal(run.status, 1);
  assert.match(run.err, /keygen/);
});
