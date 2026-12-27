/** Who can read a new key file. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { createKeyFile, keyState, loadKeyFile } from "../src/own/keyfile.ts";
import { emptyRepo, git, tempDir } from "./helpers.ts";

const windows = process.platform === "win32";
const onlyOnWindows = { skip: !windows && "it is about the permissions of Windows" };
const system32 = (program: string) => path.join(process.env["SystemRoot"] ?? "", "System32", program);

test("a new key file holds the key, and a second one is refused", async () => {
  const [me, keyFile] = [emptyRepo(), path.join(tempDir("key"), "identity.key")];
  const { publicKey } = await createKeyFile(me, keyFile);
  assert.equal((await loadKeyFile(keyFile)).publicKey, publicKey);
  await assert.rejects(createKeyFile(me, keyFile), /already exists/);
  assert.equal((await loadKeyFile(keyFile)).publicKey, publicKey);
  if (!windows) assert.equal(fs.statSync(keyFile).mode & 0o777, 0o600);
});

test("git ignores a new key file in me/ when a link leads to either of them", async () => {
  for (const linked of ["me/", "the key file"]) {
    const me = emptyRepo();
    const link = path.join(tempDir("links"), "me");
    fs.symlinkSync(me, link, "junction");
    const [meDir, keyDir] = linked === "me/" ? [link, me] : [me, link];
    const keyFile = path.join(keyDir, "identity.key");
    await createKeyFile(meDir, keyFile);
    assert.equal(git(me, "status", "--porcelain", "-uall"), "?? .gitignore\n", linked);
    assert.deepEqual((await keyState(meDir, keyFile)).problems, [], linked);
    fs.rmSync(path.join(me, ".gitignore"));
    assert.match((await keyState(meDir, keyFile)).problems.join(), /git does not ignore/, linked);
  }
});

const linksToFiles = { skip: windows && "a link to a file needs a permission there" };
test("a key file that is itself a link counts as in me/ when the link or the key is there", linksToFiles, async () => {
  for (const inMe of ["the link", "the key"]) {
    const [me, outside] = [emptyRepo(), tempDir("key")];
    const [linkDir, realDir] = inMe === "the link" ? [me, outside] : [outside, me];
    const real = path.join(realDir, "real.key");
    fs.writeFileSync(real, "x");
    const keyFile = path.join(linkDir, "identity.key");
    fs.symlinkSync(real, keyFile);
    assert.match((await keyState(me, keyFile)).problems.join(), /git does not ignore/, inMe);
  }
});

test("on Windows, only its owner can read a key file in a folder that everyone can read", onlyOnWindows, async () => {
  const dir = tempDir("shared");
  const icacls = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(system32("icacls.exe"), args, { encoding: "utf8" });
    assert.equal(status, 0, stderr);
    return stdout;
  };
  // Everyone, whatever the language of Windows.
  icacls(dir, "/grant", "*S-1-1-0:(OI)(CI)R");
  const accounts = (file: string) => icacls(file).match(/:(\([A-Z]+\))+/g) ?? [];
  const other = path.join(dir, "other.txt");
  fs.writeFileSync(other, "");
  assert.ok(accounts(other).length > 1, icacls(other));

  const keyFile = path.join(dir, "identity.key");
  const { publicKey } = await createKeyFile(emptyRepo(), keyFile);
  assert.deepEqual(accounts(keyFile), [":(F)"], icacls(keyFile));
  assert.equal((await loadKeyFile(keyFile)).publicKey, publicKey);
});

test("on Windows, there is no key file when its permissions cannot be set", onlyOnWindows, async (t) => {
  const [me, keyFile] = [emptyRepo(), path.join(tempDir("key"), "identity.key")];
  const before = process.env["SystemRoot"];
  t.after(() => (process.env["SystemRoot"] = before));
  process.env["SystemRoot"] = tempDir("no-programs");
  await assert.rejects(createKeyFile(me, keyFile), /readable by you alone, so nothing was written/);
  assert.equal(fs.existsSync(keyFile), false);
});

test("the rule for the key is a line of its own after a .gitignore that does not end with a line break", async () => {
  const me = emptyRepo();
  fs.writeFileSync(path.join(me, ".gitignore"), "notes.txt");
  await createKeyFile(me, path.join(me, "identity.key"));
  const lines = fs.readFileSync(path.join(me, ".gitignore"), "utf8").split("\n");
  assert.deepEqual([lines[0], lines.at(-2)], ["notes.txt", "/identity.key"]);
  assert.equal(git(me, "check-ignore", "notes.txt"), "notes.txt\n");
});
