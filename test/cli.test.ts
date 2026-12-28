import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { readItem } from "../src/item.ts";
import { shellHere } from "../src/files.ts";
import { loadIdentity } from "../src/keys.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { initRepository } from "../src/own/repository.ts";
import { readProfile, writeProfile } from "../src/profile.ts";
import { encryptionOf } from "../src/seal.ts";
import { targetFrom } from "../src/targets/target.ts";
import * as helpers from "./helpers.ts";
import { greyPng, SECRET, SVG, TAGGED } from "./images.ts";

/** A fresh content repository: an empty git repository in a temp directory. */
function repo(): string {
  const dir = helpers.tempDir("me");
  assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
  return dir;
}

/**
 * Runs the nntp2 command as the user whose content repository is `me`. The
 * connections directory is a fresh temp directory unless `connections` is given.
 */
function nntp2(me: string, ...args: string[]) {
  return nntp2With(me, helpers.tempDir("connections"), ...args);
}

function nntp2With(me: string, connections: string, ...args: string[]) {
  return nntp2Input(me, connections, "", ...args);
}

/** Runs the nntp2 command with `input` on standard input. */
function nntp2Input(me: string, connections: string, input: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: me, NNTP2_CONNECTIONS_DIR: connections },
    encoding: "utf8",
    input,
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const git = (dir: string, ...args: string[]) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });

/** An empty bare repository, standing in for a new repository on GitHub. */
function bare(): string {
  const dir = helpers.tempDir("remote");
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", dir]).status, 0);
  return dir;
}

/** Where `me` will be: a path in a fresh temp directory that does not exist yet. */
function newMe(): string {
  return path.join(helpers.tempDir("ws"), "me");
}

test("repository init clones the content repository and makes git ignore the key file", () => {
  const url = bare();
  const me = newMe();
  const run = nntp2(me, "repository", "init", url);
  assert.equal(run.status, 0, run.err);
  assert.equal(git(me, "remote", "get-url", "origin").stdout.trim(), url);
  assert.equal(git(me, "check-ignore", "-q", "identity.key").status, 0);
  assert.match(run.out, /nntp2 identity create/);
});

test("repository init again refuses, even with the same URL, and changes nothing", () => {
  const url = bare();
  const me = newMe();
  assert.equal(nntp2(me, "repository", "init", url).status, 0);
  const before = fs.readFileSync(path.join(me, ".gitignore"), "utf8");
  const again = nntp2(me, "repository", "init", url);
  assert.equal(again.status, 1);
  assert.match(again.err, /already a git repository/);
  assert.equal(fs.readFileSync(path.join(me, ".gitignore"), "utf8"), before);
  assert.deepEqual(fs.readdirSync(me).sort(), [".git", ".gitignore"]);
});

test("repository init refuses a repository cloned from a different URL", () => {
  const me = newMe();
  assert.equal(nntp2(me, "repository", "init", bare()).status, 0);
  const origin = git(me, "remote", "get-url", "origin").stdout;
  const before = fs.readFileSync(path.join(me, ".gitignore"), "utf8");
  const run = nntp2(me, "repository", "init", bare());
  assert.equal(run.status, 1);
  assert.match(run.err, /already a git repository/);
  assert.equal(git(me, "remote", "get-url", "origin").stdout, origin);
  assert.equal(fs.readFileSync(path.join(me, ".gitignore"), "utf8"), before);
});

test("repository init refuses a directory that holds files and is not a repository", () => {
  const me = newMe();
  fs.mkdirSync(me);
  fs.writeFileSync(path.join(me, "notes.txt"), "mine\n");
  const run = nntp2(me, "repository", "init", bare());
  assert.equal(run.status, 1);
  assert.match(run.err, /not empty/);
  assert.deepEqual(fs.readdirSync(me), ["notes.txt"]);
  assert.equal(fs.readFileSync(path.join(me, "notes.txt"), "utf8"), "mine\n");
});

test("repository init clones into an empty directory that is already there", () => {
  const me = newMe();
  fs.mkdirSync(me);
  assert.equal(nntp2(me, "repository", "init", bare()).status, 0);
  assert.equal(git(me, "check-ignore", "-q", "identity.key").status, 0);
});

/** A bare repository with `files` committed and pushed to it. */
function bareWith(files: Record<string, string>): string {
  const url = bare();
  const work = helpers.tempDir("work");
  helpers.git(work, "init", "-q");
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(work, name)), { recursive: true });
    fs.writeFileSync(path.join(work, name), text);
  }
  helpers.git(work, "add", "-A");
  helpers.git(work, "commit", "-qm", "files");
  helpers.git(work, "push", "-q", url, "HEAD:main");
  return url;
}

test("repository init refuses a repository that is not a content repository, and leaves nothing behind", () => {
  const me = newMe();
  const run = nntp2(me, "repository", "init", bareWith({ "README.md": "# code\n", "src/cli.ts": "" }));
  assert.equal(run.status, 1);
  assert.match(run.err, /not a content repository: it holds README\.md, src/);
  assert.ok(!fs.existsSync(me));
});

test("repository init refuses a repository with two users' trees", () => {
  const me = newMe();
  fs.mkdirSync(me);
  const run = nntp2(me, "repository", "init", bareWith({ [`${"a".repeat(64)}/x`]: "", [`${"b".repeat(64)}/x`]: "" }));
  assert.equal(run.status, 1);
  assert.match(run.err, /2 users' trees/);
  assert.deepEqual(fs.readdirSync(me), [], "an empty directory that was there stays, empty");
});

test("repository init accepts a content repository that already has a profile", async () => {
  const user = await helpers.publishedUser("returning");
  const me = newMe();
  const run = nntp2(me, "repository", "init", user.url);
  assert.equal(run.status, 0, run.err);
  assert.ok(fs.existsSync(path.join(me, user.identity.publicKey, "profile.txt")));
  assert.equal(git(me, "check-ignore", "-q", "identity.key").status, 0);
});

test("repository init leaves a clone made by hand alone", () => {
  const url = bareWith({ "README.md": "# code\n" });
  const me = newMe();
  assert.equal(spawnSync("git", ["clone", "-q", url, me]).status, 0);
  const run = nntp2(me, "repository", "init", url);
  assert.equal(run.status, 1);
  assert.match(run.err, /already a git repository/);
  assert.deepEqual(fs.readdirSync(me).sort(), [".git", "README.md"]);
});

test("repository init with a URL that cannot be cloned leaves nothing behind", () => {
  const me = newMe();
  const run = nntp2(me, "repository", "init", path.join(os.tmpdir(), "nntp2-no-such-repository"));
  assert.equal(run.status, 1);
  assert.ok(!fs.existsSync(me));
});

test("help is printed on stdout and exits with 0, and a missing command is still an error", () => {
  const me = newMe();
  for (const word of ["--help", "-h", "help"]) {
    const all = nntp2(me, word);
    assert.deepEqual([all.status, all.err], [0, ""]);
    assert.match(all.out, /^usage:\n[^]*nntp2 identity show [^]*nntp2 post create /);
    const post = nntp2(me, "post", word);
    assert.deepEqual([post.status, post.err], [0, ""]);
    assert.match(post.out, /nntp2 post create/);
    assert.doesNotMatch(post.out, /nntp2 identity/);
  }
  const one = nntp2(me, "post", "create", "--help");
  assert.deepEqual([one.status, one.err], [0, ""]);
  assert.match(one.out, /^usage:\n {2}nntp2 post create /);
  for (const action of ["init", "move"]) {
    const { out } = nntp2(me, "repository", action, "--help");
    assert.match(out, /\[<files\+https-url>\] --firebase \[--sign-in <NAME>\]/);
  }
  for (const args of [[], ["post"], ["nonsense", "--help"]]) {
    const wrong = nntp2(me, ...args);
    assert.deepEqual([wrong.status, wrong.out], [2, ""]);
    assert.match(wrong.err, /^usage:/);
  }
});

test("repository init needs exactly one URL", () => {
  const me = newMe();
  assert.equal(nntp2(me, "repository", "init").status, 2);
  assert.equal(nntp2(me, "repository", "init", bare(), bare()).status, 2);
  assert.ok(!fs.existsSync(me));
});

test("repository init --push publishes to another address than the one people read", () => {
  const [url, push] = [bare(), bare()];
  const me = newMe();
  const run = nntp2(me, "repository", "init", url, "--push", push);
  assert.equal(run.status, 0, run.err);
  assert.equal(git(me, "remote", "get-url", "origin").stdout.trim(), url);
  assert.equal(git(me, "remote", "get-url", "--push", "origin").stdout.trim(), push);
});

test("repository init refuses an SSH address that people could not read, and makes nothing", () => {
  const me = newMe();
  const run = nntp2(me, "repository", "init", "git@gitlab.com:brianKantor/brianKantor-nntp2.git");
  assert.equal(run.status, 2);
  assert.match(run.err, /People read you over HTTPS/);
  assert.deepEqual(fs.readdirSync(path.dirname(me)), []);
});

test("identity show says how to give people an address when there is only an SSH one", () => {
  const me = repo();
  git(me, "remote", "add", "origin", "git@gitlab.com:a/b.git");
  const { out } = nntp2(me, "identity", "show");
  assert.match(
    out,
    /git remote set-url --push origin git@gitlab\.com:a\/b\.git( &&\n|; if \(\$\?\) { )git remote set-url origin </,
  );
});

test("no command takes a git mode", () => {
  for (const args of [["pull"], ["find", "x"], ["create", "x"]]) {
    const run = nntp2(repo(), "connection", ...args, "--git", "cli");
    assert.equal(run.status, 2);
    assert.match(run.err, /Unknown option '--git'/);
  }
});

test("identity create ignores the key file in git, then writes it for its owner only", () => {
  const me = repo();
  const run = nntp2(me, "identity", "create");
  assert.equal(run.status, 0, run.err);
  assert.match(fs.readFileSync(path.join(me, ".gitignore"), "utf8"), /^\/identity\.key$/m);
  // Windows has no modes. `test/keyfile.test.ts` checks the permissions there.
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(me, "identity.key")).mode & 0o777, 0o600);
  assert.equal(git(me, "check-ignore", "-q", "identity.key").status, 0);
  const secret = fs.readFileSync(path.join(me, "identity.key"), "utf8");
  assert.ok(!run.out.includes(secret.trim()), "the secret must not be printed");
});

test("identity create keeps an existing .gitignore that already covers the key", () => {
  const me = repo();
  fs.writeFileSync(path.join(me, ".gitignore"), "identity.key");
  assert.equal(nntp2(me, "identity", "create").status, 0);
  assert.equal(fs.readFileSync(path.join(me, ".gitignore"), "utf8"), "identity.key");
});

test("identity create never overwrites a key file", () => {
  const me = repo();
  assert.equal(nntp2(me, "identity", "create").status, 0);
  const before = fs.readFileSync(path.join(me, "identity.key"), "utf8");
  const again = nntp2(me, "identity", "create");
  assert.equal(again.status, 1);
  assert.match(again.err, /already exists/);
  assert.equal(fs.readFileSync(path.join(me, "identity.key"), "utf8"), before);
});

test("identity create refuses while git still tracks a key file", () => {
  const me = repo();
  // A key file that was committed once, then deleted from the working tree.
  fs.writeFileSync(path.join(me, "identity.key"), "old\n");
  git(me, "add", "identity.key");
  assert.equal(git(me, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "oops").status, 0);
  fs.rmSync(path.join(me, "identity.key"));

  const run = nntp2(me, "identity", "create");
  assert.equal(run.status, 1);
  assert.match(run.err, /Git tracks/);
  assert.ok(!fs.existsSync(path.join(me, "identity.key")));
});

test("identity create refuses outside a git repository", () => {
  const me = helpers.tempDir("me");
  const run = nntp2(me, "identity", "create");
  assert.equal(run.status, 1);
  assert.match(run.err, /not a git repository/);
  assert.ok(!fs.existsSync(path.join(me, "identity.key")));
});

test("identity set writes a signed profile and shows it", async () => {
  const me = repo();
  assert.equal(nntp2(me, "identity", "create").status, 0);
  const id = await loadIdentity(fs.readFileSync(path.join(me, "identity.key"), "utf8").trim());

  assert.match(nntp2(me, "identity", "show").out, /Next, run "nntp2 identity set --handle <h>"/);
  const run = nntp2(me, "identity", "set", "--handle", "brianKantor", "--bio", "Hello.", "--yes");
  assert.equal(run.status, 0, run.err);
  assert.match(run.err, /^Saved, and not published yet: [^]*the push failed/, "there is no repository to push to");
  assert.match(run.err, /"nntp2 repository publish --only profile" tries again/);

  const file = path.join(me, id.publicKey, "profile.txt");
  const profile = await readProfile(new Uint8Array(fs.readFileSync(file)), id.publicKey);
  assert.equal(profile.handle, "brianKantor");
  assert.equal(profile.bio, "Hello.");
  assert.match(nntp2(me, "identity", "show").out, /handle: +brianKantor/);
});

test("identity set keeps connections, the bio and unknown headers when changing the handle", async () => {
  const me = repo();
  assert.equal(nntp2(me, "identity", "create").status, 0);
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

  assert.equal(nntp2(me, "identity", "set", "--handle", "new", "--yes").status, 0);
  const profile = await readProfile(new Uint8Array(fs.readFileSync(file)), id.publicKey);
  assert.equal(profile.handle, "new");
  assert.deepEqual(profile.connections, [connection]);
  assert.equal(profile.bio, "Bio.");
  assert.deepEqual(profile.others, [{ key: "from-the-future", value: "x" }]);
});

test("identity set rejects a bad handle and writes nothing", () => {
  const me = repo();
  assert.equal(nntp2(me, "identity", "create").status, 0);
  const run = nntp2(me, "identity", "set", "--handle", ".hidden", "--yes");
  assert.equal(run.status, 1);
  assert.equal(fs.readdirSync(me).filter((f) => /^[0-9a-f]{64}$/.test(f)).length, 0);
});

test("before there is a key, identity show says how to make one, and identity set refuses", () => {
  const me = repo();
  const shown = nntp2(me, "identity", "show");
  assert.equal(shown.status, 0, shown.err);
  assert.match(shown.out, /Next, run "nntp2 identity create"/);
  const set = nntp2(me, "identity", "set", "--handle", "brianKantor");
  assert.equal(set.status, 1);
  assert.match(set.err, /nntp2 identity create/);
});

test("in a repository that holds an identity, no key is made, and one for another identity signs nothing", async () => {
  const brian = await helpers.publishedUser("brianKantor");
  const owner = brian.identity.publicKey;
  const me = newMe();
  const init = nntp2(me, "repository", "init", brian.url);
  assert.equal(init.status, 0, init.err);
  const keyFile = path.join(me, "identity.key");
  const shown = nntp2(me, "identity", "show");
  for (const out of [init.out, shown.out]) {
    assert.ok(out.includes(owner));
    assert.match(out, /Next, run:\n\ncd .*( &&\n|; if \(\$\?\) { )cp <your backup> identity\.key/);
    assert.doesNotMatch(out, /identity create/);
  }
  for (const args of [["create"], ["set", "--handle", "philLapsley"]]) {
    const refused = nntp2(me, "identity", ...args);
    assert.equal(refused.status, 1);
    assert.ok(refused.err.includes(owner) && refused.err.includes(keyFile), refused.err);
    assert.doesNotMatch(refused.err, /Run "nntp2 identity create"/);
    assert.ok(!fs.existsSync(keyFile));
  }

  // A key made elsewhere.
  const other = repo();
  assert.equal(nntp2(other, "identity", "create").status, 0);
  fs.copyFileSync(path.join(other, "identity.key"), keyFile);
  const { publicKey } = await loadIdentity(fs.readFileSync(keyFile, "utf8").trim());
  const wrong = nntp2(me, "identity", "show");
  assert.ok(wrong.out.includes(owner) && wrong.out.includes(publicKey));
  assert.doesNotMatch(wrong.out, /cp <your backup>/, "that would write over the key file");
  for (const args of [
    ["identity", "set", "--handle", "philLapsley", "--yes"],
    ["post", "create", "-m", "Hello"],
    ["repository", "changes"],
  ]) {
    const refused = nntp2(me, ...args);
    assert.equal(refused.status, 1);
    assert.ok(refused.err.includes(owner) && refused.err.includes(publicKey), refused.err);
  }
  assert.ok(!fs.existsSync(path.join(me, publicKey)));
});

/** The number of commits in `me`, or 0 before the first. */
function commits(me: string): number {
  const run = git(me, "rev-list", "--count", "HEAD");
  return run.status === 0 ? Number(run.stdout.trim()) : 0;
}

test("repository publish --yes commits the profile and .gitignore as the handle, and pushes them", async () => {
  const user = await helpers.newUser("brianKantor");
  const pk = user.identity.publicKey;
  const run = nntp2(user.me, "repository", "publish", "--yes");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, /Publishing is permanent/);
  assert.match(run.out, /Pushed/);
  assert.match(run.out, /The list of what you publish is updated too\./);
  assert.deepEqual(helpers.remoteFiles(user.url, user.me).sort(), [
    ".gitignore",
    `${pk}/index.json`,
    `${pk}/private-memory.txt`,
    `${pk}/profile.txt`,
  ]);
  assert.equal(
    git(user.me, "log", "-1", "--format=%an <%ae>|%cn <%ce>|%s").stdout.trim().split("|").slice(0, 2).join("|"),
    `brianKantor <${pk}@nntp2.invalid>|brianKantor <${pk}@nntp2.invalid>`,
  );
  assert.match(git(user.me, "log", "-1", "--format=%s").stdout, /^Publish \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/m);
});

test("repository publish again sends the private memory alone, and says so", async () => {
  const user = await helpers.newUser("brianKantor");
  assert.equal(nntp2(user.me, "repository", "publish", "--yes").status, 0);
  const again = nntp2(user.me, "repository", "publish", "--yes");
  assert.equal(again.status, 0, again.err);
  assert.match(again.out, /This sends only your private memory/);
  assert.doesNotMatch(again.out, /Nothing to publish/);
  assert.equal(commits(user.me), 2);
});

test("a publish says its warnings after it, whichever command publishes", async () => {
  const me = newMe();
  const [keyFile, folder] = [path.join(me, "identity.key"), helpers.tempDir("public")];
  // It is refused before anything is asked, so this needs no network.
  const location = "files+https://127.0.0.1/";
  await initRepository(me, keyFile, { location }, undefined, targetFrom({ directory: folder }));
  const identity = await createKeyFile(me, keyFile);
  const warned = /warning: Your files were uploaded, and nobody can read them at https:\/\/127\.0\.0\.1\//;
  const profile = nntp2(me, "identity", "set", "--handle", "philLapsley", "--yes");
  assert.equal(profile.status, 0, profile.err);
  assert.match(profile.out, new RegExp(`Published\\.\n${warned.source}`));
  await writeOwnItem(me, identity, { body: new TextEncoder().encode("x") });
  const all = nntp2(me, "repository", "publish", "--yes");
  assert.equal(all.status, 0, all.err);
  assert.match(all.out, new RegExp(`It is published\\.\n${warned.source}`));
});

test("repository publish leaves files outside the user's tree alone", async () => {
  const user = await helpers.newUser("brianKantor");
  fs.writeFileSync(path.join(user.me, "notes.txt"), "mine\n");
  assert.equal(nntp2(user.me, "repository", "publish", "--yes").status, 0);
  assert.ok(!helpers.remoteFiles(user.url, user.me).includes("notes.txt"));
  assert.match(git(user.me, "status", "--porcelain").stdout, /\?\? notes\.txt/);
});

test("repository publish refuses a tree with a tampered file, names it, and commits nothing", async () => {
  const user = await helpers.newUser("brianKantor");
  const file = path.join(user.me, user.identity.publicKey, "profile.txt");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("brianKantor", "brianKantoR"));
  const run = nntp2(user.me, "repository", "publish", "--yes");
  assert.equal(run.status, 1);
  assert.match(run.err, new RegExp(`${user.identity.publicKey}/profile\\.txt`));
  assert.equal(commits(user.me), 0);
});

test("repository publish refuses while git tracks the key file", async () => {
  const user = await helpers.newUser("brianKantor");
  git(user.me, "add", "-f", "identity.key");
  const run = nntp2(user.me, "repository", "publish", "--yes");
  assert.equal(run.status, 1);
  assert.match(run.err, /Git tracks/);
  assert.equal(commits(user.me), 0);
});

test("a failed push keeps the commit, and the next publish pushes it", async () => {
  const user = await helpers.newUser("brianKantor");
  git(user.me, "remote", "set-url", "origin", path.join(os.tmpdir(), "nntp2-no-such-repository"));
  const run = nntp2(user.me, "repository", "publish", "--yes");
  assert.equal(run.status, 1);
  assert.match(run.err, /push failed/);
  assert.equal(commits(user.me), 1);
  assert.deepEqual(helpers.remoteFiles(user.url, user.me), []);

  git(user.me, "remote", "set-url", "origin", user.url);
  const again = nntp2(user.me, "repository", "publish", "--yes");
  assert.equal(again.status, 0, again.err);
  assert.match(again.out, /1 commit not pushed/);
  assert.doesNotMatch(again.out, /is updated too/, "the commit has the index already");
  assert.equal(commits(user.me), 1);
  assert.equal(helpers.remoteFiles(user.url, user.me).length, 4);
});

test("repository publish without --yes and with no terminal asks nothing and publishes nothing", async () => {
  const user = await helpers.newUser("brianKantor");
  const run = nntp2(user.me, "repository", "publish");
  assert.equal(run.status, 2);
  assert.match(run.err, /--yes/);
  assert.equal(commits(user.me), 0);
});

test("post create --to and --private warn first, and publish shows public and private apart", async () => {
  const user = await helpers.setUpUser("brianKantor");
  const phil = await helpers.publishedUser("philLapsley");
  const { encryptKey } = await encryptionOf(phil.identity);
  const theirs = path.join(phil.work, phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(theirs, await writeProfile(phil.identity, { handle: "philLapsley", encryptKey }));
  helpers.git(phil.work, "commit", "-qam", "key");
  helpers.git(phil.work, "push", "-q", "origin", "main");
  const connections = helpers.tempDir("connections");
  const run = (...args: string[]) => nntp2With(user.me, connections, ...args);
  assert.equal(run("connection", "create", phil.url).status, 0);

  const WARNING = /Only the people you chose can open this.*An image in it is encrypted too/;
  const post = run("post", "create", "--to", "philLapsley", "--title", "Dinner", "-m", "At eight");
  assert.equal(post.status, 0, post.err);
  assert.match(post.out, WARNING);
  assert.match(post.out, /philLapsley does not have you as a connection/);
  assert.ok(post.out.search(WARNING) < post.out.indexOf("Signed and saved"));
  assert.match(run("feed", "show").out, /^Private\. You sent this to philLapsley\.\n\| Dinner$/m);
  const key = post.out.match(/^[0-9a-f]{64}\/[0-9a-f]{32}\/1$/m)![0];
  assert.equal(run("reply", "create", key, "-m", "And bring wine").status, 0);
  const alone = run("post", "create", "--private", "-m", "Note", "--json");
  assert.doesNotMatch(alone.out, WARNING, "a program reads this");
  assert.ok((JSON.parse(alone.out) as { key: string }).key);
  assert.equal(run("post", "create", "--to", "nobody", "-m", "x").status, 1);
  assert.equal(run("post", "create", "-m", "Hello").status, 0);

  const listed = run("repository", "changes").out;
  const [open, secret] = listed.split("\nPrivate:\n") as [string, string];
  assert.match(open, /Public:\n[^]*your post "Hello"/);
  assert.equal(secret.match(/\(a private item\)/g)!.length, 3, "the reply too");
  assert.doesNotMatch(listed, /Dinner|eight|wine|Note/);
  assert.doesNotMatch(listed, WARNING);

  const published = run("repository", "publish", "--yes");
  assert.equal(published.status, 0, published.err);
  const [before, after] = published.out.split("\nPrivate:\n") as [string, string];
  assert.match(before, /Publishing is permanent/);
  assert.match(after, WARNING);
});

test("connection create prints the public key, makes the copy, and publishes the profile", async () => {
  const user = await helpers.setUpUser("brianKantor");
  const phil = await helpers.publishedUser("philLapsley");
  const connections = helpers.tempDir("connections");
  const run = nntp2With(user.me, connections, "connection", "create", phil.url, "--alias", "phil");
  assert.equal(run.status, 0, run.err);
  assert.ok(run.out.includes(phil.identity.publicKey));
  assert.match(run.out, /Check that this is the public key they gave you/);
  assert.match(run.out, /A connection is public/);
  assert.match(run.out, /^Published\.$/m);
  const profile = helpers.git(user.url, "show", `main:${user.identity.publicKey}/profile.txt`);
  assert.ok(profile.includes(phil.identity.publicKey));
  assert.deepEqual(helpers.copiesIn(connections), ["phil"]);
  assert.match(nntp2With(user.me, connections, "connection", "list").out, /^phil: fetched /m);
});

test("connection create with no profile exits 1 and names the command to run", async () => {
  const me = repo();
  assert.equal(nntp2(me, "identity", "create").status, 0);
  const phil = await helpers.publishedUser("philLapsley");
  const connections = helpers.tempDir("connections");
  const run = nntp2With(me, connections, "connection", "create", phil.url);
  assert.equal(run.status, 1);
  assert.match(run.err, /nntp2 identity set --handle/);
  assert.deepEqual(helpers.copiesIn(connections), []);
});

test("connection create needs exactly one location", async () => {
  const user = await helpers.newUser("brianKantor");
  assert.equal(nntp2(user.me, "connection", "create").status, 2);
  assert.equal(nntp2(user.me, "connection", "create", "a", "b").status, 2);
});

/** Reads and verifies the item a `post create` printed the key of. */
async function posted(me: string, out: string) {
  const key = out.split("\n")[0]!;
  const [author, id, version] = key.split("/");
  const raw = new Uint8Array(fs.readFileSync(path.join(me, `${key}.txt`)));
  return readItem(raw, { author: author!, id: id!, version: Number(version) });
}

test("post create prints the key of a signed item with the title and body given", async () => {
  const user = await helpers.setUpUser("brianKantor");
  const run = nntp2(user.me, "post", "create", "--title", "Hello", "-m", "First post");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, new RegExp(`^${user.identity.publicKey}/[0-9a-f]{32}/1\n`));
  assert.match(run.out, /nntp2 repository publish/);
  const item = await posted(user.me, run.out);
  assert.equal(item.title, "Hello");
  assert.equal(item.type, "text/markdown");
  assert.equal(new TextDecoder().decode(item.body), "First post");
});

test("post create reads the body from standard input without -m", async () => {
  const user = await helpers.setUpUser("brianKantor");
  const run = nntp2Input(user.me, helpers.tempDir("connections"), "Line one\nLine two\n", "post", "create");
  assert.equal(run.status, 0, run.err);
  const item = await posted(user.me, run.out);
  assert.equal(item.title, undefined);
  assert.equal(new TextDecoder().decode(item.body), "Line one\nLine two\n");
});

test("post create with an empty body exits 2 and writes nothing", async () => {
  const user = await helpers.newUser("brianKantor");
  assert.equal(nntp2(user.me, "post", "create", "-m", "  ").status, 2);
  assert.equal(nntp2(user.me, "post", "create").status, 2, "empty standard input");
  assert.deepEqual(fs.readdirSync(path.join(user.me, user.identity.publicKey)), ["profile.txt"]);
});

test("post create with no profile exits 1 and names the command to run", () => {
  const me = repo();
  assert.equal(nntp2(me, "identity", "create").status, 0);
  const run = nntp2(me, "post", "create", "-m", "Hello");
  assert.equal(run.status, 1);
  assert.match(run.err, /nntp2 identity set --handle/);
});

/** The content ids in a user's tree. */
function contentIds(me: string, publicKey: string): string[] {
  return fs.readdirSync(path.join(me, publicKey)).filter((n) => /^[0-9a-f]{32}$/.test(n));
}

/** A post of the user's own, for something to answer. */
function ownPost(user: { me: string }): { id: string } {
  return { id: nntp2(user.me, "post", "create", "-m", "First").out.split("\n")[0]!.split("/")[1]! };
}

const someone = `${"a".repeat(64)}/${"b".repeat(32)}`;

test("reply create writes an item whose ref is the one given, with no title", async () => {
  const user = await helpers.setUpUser("philLapsley");
  const author = user.identity.publicKey;
  const { id } = ownPost(user);
  const post = `${author}/${id}`;
  assert.equal(nntp2(user.me, "item", "edit", id, "-m", "Second").status, 0);
  const run = nntp2(user.me, "reply", "create", `${post}/2`, "-m", "Nice");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, /nntp2 repository publish/);
  const item = await posted(user.me, run.out);
  assert.deepEqual(item.refs, [{ author, id, version: 2 }]);
  assert.equal(item.title, undefined);
  assert.equal(new TextDecoder().decode(item.body), "Nice");

  const piped = nntp2Input(user.me, helpers.tempDir("connections"), "From stdin\n", "reply", "create", post);
  assert.equal(piped.status, 0, piped.err);
  assert.deepEqual((await posted(user.me, piped.out)).refs, [{ author, id }]);
});

test("reply create and reaction create refuse what is not here, exit 1 and write nothing", async () => {
  const user = await helpers.setUpUser("philLapsley");
  for (const args of [
    ["reply", "create", someone, "-m", "Nice"],
    ["reaction", "create", someone, "👍"],
  ]) {
    const { status, err } = nntp2(user.me, ...args);
    assert.equal(status, 1);
    assert.match(err, /that is not here.*nothing was signed\. Fetch your connections\..*follow them and fetch/s);
  }
  assert.deepEqual(contentIds(user.me, user.identity.publicKey), []);
});

test("reply create with a bad ref or no text exits 2 and writes nothing", async () => {
  const user = await helpers.newUser("philLapsley");
  assert.equal(nntp2(user.me, "reply", "create", "not-a-ref", "-m", "Nice").status, 2);
  assert.equal(nntp2(user.me, "reply", "create", "-m", "Nice").status, 2);
  assert.equal(nntp2(user.me, "reply", "create", someone, "-m", " ").status, 2);
  assert.deepEqual(contentIds(user.me, user.identity.publicKey), []);
});

test("reaction create twice leaves one reaction, and reaction remove leaves none and says it was never published", async () => {
  const user = await helpers.setUpUser("philLapsley");
  const post = `${user.identity.publicKey}/${ownPost(user).id}`;
  const first = nntp2(user.me, "reaction", "create", post, "👍");
  assert.equal(first.status, 0, first.err);
  const item = await posted(user.me, first.out);
  assert.equal(item.type, "application/x-nntp2-reaction");
  assert.equal(new TextDecoder().decode(item.body), "👍");

  const again = nntp2(user.me, "reaction", "create", `${post}/1`, "👍");
  assert.equal(again.status, 0, again.err);
  assert.match(again.out, /already/);
  assert.equal(nntp2(user.me, "reaction", "create", post, "🎉").status, 0, "another emoji is another reaction");
  assert.equal(contentIds(user.me, user.identity.publicKey).length, 3);

  const removed = nntp2(user.me, "reaction", "remove", post, "👍");
  assert.equal(removed.status, 0, removed.err);
  assert.match(removed.out, /Removed from your repository\. This was never published, so nobody has it\./);
  assert.equal(contentIds(user.me, user.identity.publicKey).length, 2, "the 🎉 stays");
  assert.match(nntp2(user.me, "reaction", "remove", post, "👍").out, /Nothing was removed/);
});

test("reaction create with a bad ref, or a body that is not one emoji, exits 2 and writes nothing", async () => {
  const user = await helpers.newUser("philLapsley");
  assert.equal(nntp2(user.me, "reaction", "create", "not-a-ref", "👍").status, 2);
  assert.equal(nntp2(user.me, "reaction", "create", someone, "👍🎉").status, 2);
  assert.equal(nntp2(user.me, "reaction", "create", someone, "nice").status, 2);
  assert.equal(nntp2(user.me, "reaction", "create", someone).status, 2);
  assert.deepEqual(contentIds(user.me, user.identity.publicKey), []);
});

/** A user connected to philLapsley, whose copy is already made. */
async function connected() {
  const user = await helpers.setUpUser("brianKantor");
  const phil = await helpers.publishedUser("philLapsley");
  const connections = helpers.tempDir("connections");
  assert.equal(nntp2With(user.me, connections, "connection", "create", phil.url).status, 0);
  return { user, phil, connections };
}

test("connection pull copies a connection with no copy, warns about one it cannot reach, and exits 0", async () => {
  const { user, phil, connections } = await connected();
  fs.rmSync(path.join(connections, "philLapsley"), { recursive: true });
  const run = nntp2With(user.me, connections, "connection", "pull");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, /^philLapsley: fetched /m);
  assert.ok(fs.existsSync(path.join(connections, "philLapsley", phil.identity.publicKey, "profile.txt")));

  fs.rmSync(phil.url, { recursive: true });
  const unreachable = nntp2With(user.me, connections, "connection", "pull");
  assert.equal(unreachable.status, 0, unreachable.err);
  assert.match(unreachable.out, /warning: could not fetch/);
});

test("connection remove removes the line and the copy, and says the line was public, and publishes the profile", async () => {
  const { user, connections } = await connected();
  const run = nntp2With(user.me, connections, "connection", "remove", "phillapsley");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, /Removed philLapsley from your profile and deleted its copy\./);
  assert.match(run.out, /listed this connection publicly/);
  assert.match(run.out, /^Published\.$/m);
  assert.deepEqual(helpers.copiesIn(connections), []);
  assert.match(nntp2With(user.me, connections, "connection", "list").out, /You have no connections/);

  const again = nntp2With(user.me, connections, "connection", "remove", "philLapsley");
  assert.equal(again.status, 1);
  assert.match(again.err, /no connection called philLapsley/);
  assert.equal(nntp2(user.me, "connection", "remove").status, 2);
});

test("repository verify exits 0 when every file verifies, and 1 naming a tampered file in either tree", async () => {
  const { user, phil, connections } = await connected();
  const ok = nntp2With(user.me, connections, "repository", "verify");
  assert.equal(ok.status, 0, ok.err + ok.out);
  assert.match(ok.out, /^you: 0 items verify/m);
  assert.match(ok.out, /^philLapsley: 0 items verify/m);

  const theirs = path.join(connections, "philLapsley", phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(theirs, fs.readFileSync(theirs, "utf8").replace("philLapsley", "philLapsleY"));
  const bad = nntp2With(user.me, connections, "repository", "verify");
  assert.equal(bad.status, 1);
  assert.ok(bad.out.includes(`philLapsley/${phil.identity.publicKey}/profile.txt: `), bad.out);

  const post = nntp2(user.me, "post", "create", "-m", "Hello").out.split("\n")[0]!;
  const mine = path.join(user.me, `${post}.txt`);
  fs.writeFileSync(mine, fs.readFileSync(mine, "utf8").replace("Hello", "Jello"));
  const both = nntp2With(user.me, connections, "repository", "verify");
  assert.equal(both.status, 1);
  assert.ok(both.out.includes(`${post}.txt: `), both.out);
});

test("item edit signs the next version, keeps the earlier one, and keeps or removes the title", async () => {
  const user = await helpers.setUpUser("brianKantor");
  const key = nntp2(user.me, "post", "create", "--title", "Hi", "-m", "First").out.split("\n")[0]!;
  const id = key.split("/")[1]!;
  const run = nntp2(user.me, "item", "edit", id, "-m", "Fixed");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, /version 2\. Earlier versions stay in your repository/);
  const v2 = await posted(user.me, run.out);
  assert.equal(v2.key.version, 2);
  assert.equal(v2.title, "Hi");
  assert.equal(new TextDecoder().decode(v2.body), "Fixed");
  assert.ok(fs.existsSync(path.join(user.me, `${key}.txt`)), "version 1 stays");

  const old = nntp2(user.me, "item", "edit", key, "-m", "Over version 1");
  assert.equal(old.status, 1);
  assert.match(old.err, /version 2.*Nothing was saved/);
  assert.equal(fs.existsSync(path.join(user.me, user.identity.publicKey, id, "3.txt")), false);

  const untitled = nntp2(user.me, "item", "edit", `${user.identity.publicKey}/${id}/2`, "--title", "", "-m", "Again");
  assert.equal(untitled.status, 0, untitled.err);
  assert.equal((await posted(user.me, untitled.out)).title, undefined);
});

test("item edit refuses someone else's content, unknown content, a reaction and a bad argument", async () => {
  const user = await helpers.setUpUser("brianKantor");
  assert.equal(nntp2(user.me, "item", "edit", `${"a".repeat(64)}/${"b".repeat(32)}`, "-m", "x").status, 1);
  assert.equal(nntp2(user.me, "item", "edit", "b".repeat(32), "-m", "x").err.includes("you have no content"), true);
  const like = nntp2(user.me, "reaction", "create", `${user.identity.publicKey}/${ownPost(user).id}`, "👍").out.split(
    "\n",
  )[0]!;
  const refused = nntp2(user.me, "item", "edit", like.split("/")[1]!, "-m", "x");
  assert.equal(refused.status, 1);
  assert.match(refused.err, /cannot be edited/);
  assert.equal(nntp2(user.me, "item", "edit", "nope", "-m", "x").status, 2);
});

test("item remove deletes one version or all of them, and says it was never published", async () => {
  const user = await helpers.setUpUser("brianKantor");
  const key = nntp2(user.me, "post", "create", "-m", "First").out.split("\n")[0]!;
  const id = key.split("/")[1]!;
  assert.equal(nntp2(user.me, "item", "edit", id, "-m", "Second").status, 0);

  const one = nntp2(user.me, "item", "remove", `${id}/2`);
  assert.equal(one.status, 0, one.err);
  assert.match(one.out, /Removed from your repository\. This was never published, so nobody has it\./);
  assert.deepEqual(fs.readdirSync(path.join(user.me, user.identity.publicKey, id)), ["1.txt"]);

  const all = nntp2(user.me, "item", "remove", `${user.identity.publicKey}/${id}`);
  assert.equal(all.status, 0, all.err);
  assert.equal(fs.existsSync(path.join(user.me, user.identity.publicKey, id)), false);
  assert.equal(nntp2(user.me, "item", "remove", id).status, 1, "nothing left to remove");
  assert.equal(nntp2(user.me, "item", "remove", "nope").status, 2);
});

test("post create --image cleans the image and needs a description for each", async () => {
  const user = await helpers.setUpUser("philLapsley");
  const dir = helpers.tempDir("images");
  const photo = path.join(dir, "photo.jpg");
  fs.writeFileSync(photo, TAGGED.jpg.raw);
  fs.writeFileSync(path.join(dir, "drawing.png"), SVG);

  assert.equal(nntp2(user.me, "post", "create", "-m", "x", "--image", photo).status, 2, "no --alt");
  const svg = nntp2(
    user.me,
    "post",
    "create",
    "-m",
    "x",
    "--image",
    path.join(dir, "drawing.png"),
    "--alt",
    "a drawing",
  );
  assert.equal(svg.status, 1);
  assert.match(svg.err, /not a JPEG, PNG, GIF or WebP/);
  assert.deepEqual(contentIds(user.me, user.identity.publicKey), []);

  const run = nntp2(user.me, "post", "create", "--image", photo, "--alt", "a cat");
  assert.equal(run.status, 0, run.err);
  const item = await posted(user.me, run.out);
  assert.equal(
    new TextDecoder().decode(item.body),
    `![a cat](files/${item.files[0]})\n`,
    "a post can be an image alone",
  );
  const saved = fs.readFileSync(path.join(user.me, user.identity.publicKey, "files", item.files[0]!));
  assert.equal(saved.includes(SECRET), false);
  assert.equal(nntp2(user.me, "repository", "publish", "--yes").status, 0);
});

test(
  "app update lists what is new and asks, and without a terminal or --yes it changes nothing",
  helpers.notOnWindows("the app cannot update itself on Windows"),
  () => {
    const code = helpers.ownCode();
    const app = (...args: string[]) =>
      spawnSync(process.execPath, [path.join(code.root, "src/cli.ts"), "app", ...args], {
        env: {
          PATH: process.env["PATH"] ?? "",
          NNTP2_ME_DIR: "/nowhere/me",
          NNTP2_CONNECTIONS_DIR: "/nowhere/connections",
        },
        encoding: "utf8",
        input: "",
      });
    const head = () => git(code.root, "rev-parse", "HEAD").stdout.trim();
    const from = head();
    const none = app("update");
    assert.equal(none.status, 0, none.stderr);
    assert.match(none.stdout, /Nothing new/);

    const commit = code.push("Faster \u001b[2Jfeed", { "src/new.ts": "export {};\n" });
    assert.match(app("check").stdout, /A new version of nntp2 is available/);
    const asked = app("update");
    assert.equal(asked.status, 2);
    assert.match(asked.stdout, /Faster .*feed/);
    assert.ok(!asked.stdout.includes("\u001b"), "what an author wrote cannot control the terminal");
    assert.match(asked.stderr, /--yes/);
    assert.equal(app("update", "--json").status, 2);
    assert.equal(head(), from);

    git(code.root, "checkout", "-q", "-b", "try-1");
    const blocked = app("update", "--yes");
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /on the branch try-1/);
    assert.equal(head(), from);

    git(code.root, "checkout", "-q", "main");
    const done = app("update", "--yes");
    assert.equal(done.status, 0, done.stderr);
    assert.equal(head(), commit);
    assert.match(done.stdout, /stop it and run "npm start"/);
  },
);

test("app show gives the commands for an update that the app cannot do, for the shell of this system", () => {
  const code = helpers.ownCode();
  code.push("Another Node", { "mise.toml": "[tools]\n" });
  const app = (action: string) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [path.join(code.root, "src/cli.ts"), "app", action],
      {
        env: { ...process.env, NNTP2_ME_DIR: "/nowhere/me", NNTP2_CONNECTIONS_DIR: "/nowhere/connections" },
        encoding: "utf8",
      },
    );
    assert.equal(status, 0, stderr);
    return stdout;
  };
  assert.match(app("check"), /needs other tools/);
  const start = shellHere() === "sh" ? " &&\nnpm start\n" : "; if ($?) { .\\start.cmd } } }\n";
  assert.ok(app("show").endsWith(start), app("show"));
});

test("photo create signs a square picture, and feed show --photos prints it apart from the posts", async () => {
  const user = await helpers.setUpUser("philLapsley");
  const dir = helpers.tempDir("images");
  const square = path.join(dir, "loaves.png");
  fs.writeFileSync(square, greyPng(8));
  const wide = path.join(dir, "wide.jpg");
  fs.writeFileSync(wide, TAGGED.jpg.raw);

  assert.equal(nntp2(user.me, "photo", "create", "-m", "no picture").status, 2);
  assert.equal(nntp2(user.me, "photo", "create", "--image", square, "-m", "a".repeat(281)).status, 2);
  const refused = nntp2(user.me, "photo", "create", "--image", wide);
  assert.equal(refused.status, 1);
  assert.match(refused.err, /nntp2 photo create: a photo is square/);
  assert.match(nntp2(user.me, "feed", "show", "--photos").out, /No photos here yet/);

  assert.equal(nntp2(user.me, "post", "create", "-m", "A post about #bread").status, 0);
  const made = nntp2(user.me, "photo", "create", "--image", square, "--alt", "two loaves", "-m", "Proving #bread");
  assert.equal(made.status, 0, made.err);
  const item = await posted(user.me, made.out);
  assert.equal(item.feed, "photos");
  assert.deepEqual(item.tags, ["bread"]);

  const photos = nntp2(user.me, "feed", "show", "--photos");
  assert.match(photos.out, /^philLapsley {2}\S+ {2}\S+\n\| \[photo: two loaves\]\n\| Proving #bread\n❤️ 0\n$/);
  assert.doesNotMatch(photos.out, /A post about/);
  const posts = nntp2(user.me, "feed", "show");
  assert.match(posts.out, /A post about #bread/);
  assert.doesNotMatch(posts.out, /Proving/);
  assert.match(nntp2(user.me, "feed", "show", "--photos", "--tag", "bread").out, /Proving #bread/);
  assert.match(nntp2(user.me, "feed", "show", "--photos", "--tag", "rye").out, /No photo you read has this tag/);
  assert.equal(nntp2(user.me, "item", "edit", item.key.id, "-m", "changed").status, 1, "a photo is not edited");
});
