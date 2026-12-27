/**
 * Signed files keep their exact bytes, whatever git is set up to do. This
 * whole file runs with a git configuration that changes line endings.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, test } from "node:test";
import { handleApi } from "../app/api.ts";
import { root } from "../src/config.ts";
import { connect, refreshConnections } from "../src/connections.ts";
import { keepBytesOf } from "../src/own/bytes.ts";
import { writeOwnPost } from "../src/own/items.ts";
import { readOwnProfile, updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { initRepository } from "../src/own/repository.ts";
import { readTree } from "../src/tree.ts";
import { FORMAT } from "../src/signed.ts";
import { git, newUser, type NewUser, publishedUser, running, signedAt, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const settings = tempDir("settings");
fs.writeFileSync(path.join(settings, "attributes"), "* text=auto eol=crlf\n");
fs.writeFileSync(
  path.join(settings, "gitconfig"),
  `[core]\n\tautocrlf = true\n\tattributesFile = ${JSON.stringify(path.join(settings, "attributes"))}\n`,
);
// `node --test` runs each test file in a process of its own, so no other file sees this.
process.env["GIT_CONFIG_GLOBAL"] = path.join(settings, "gitconfig");
after(() => fs.rmSync(settings, { recursive: true, force: true }));

const LINE = "* -text -filter -ident -working-tree-encoding";
const attributesOf = (dir: string) => path.join(dir, ".git", "info", "attributes");

/** A clone made with no settings at all, as a reader on another machine would have. */
function plainClone(url: string): string {
  const dir = path.join(tempDir("plain"), "copy");
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const result = spawnSync("git", ["clone", "-q", url, dir], { encoding: "utf8", env });
  assert.equal(result.status, 0, result.stderr);
  return dir;
}

/**
 * A clone made by git alone, whose files git has changed. Its index is newer
 * than they are: git looks again at files as new as the index, which would
 * hide that it trusts what it noted about them.
 */
function changedClone(url: string, dir: string): void {
  git(path.dirname(dir), "clone", "-q", url, dir);
  const old = new Date(Date.now() - 60_000);
  for (const file of git(dir, "ls-files", "-z").split("\0")) {
    if (file !== "") fs.utimesSync(path.join(dir, file), old, old);
  }
  git(dir, "update-index", "--refresh");
  assert.equal(git(dir, "status", "--porcelain"), "", "git sees no change");
}

/** The paths that fail in a user's tree inside `dir`. */
async function failures(dir: string, publicKey: string): Promise<string[]> {
  return (await readTree(dir, publicKey, { checkFiles: true })).problems.map((p) => p.path);
}

/** A user with a profile and one post published, the post with an image. */
async function poster(handle: string): Promise<NewUser & { file: string }> {
  const user = await newUser(handle);
  const key = await writeOwnPost(user.me, user.identity, {
    text: "one\ntwo\n",
    images: [{ bytes: IMAGES.png, alt: "a square" }],
  });
  await publish(user.me, user.keyFile);
  return { ...user, file: `${key.author}/${key.id}/${key.version}.txt` };
}

/** A second computer of the user's: `me/` cloned by git alone, and the same key. */
function secondComputer(user: NewUser): { me: string; keyFile: string } {
  const dir = tempDir("second");
  const me = path.join(dir, "me");
  changedClone(user.url, me);
  const keyFile = path.join(dir, "identity.key");
  fs.copyFileSync(user.keyFile, keyFile);
  return { me, keyFile };
}

test("connecting and fetching give copies in which every file verifies", async () => {
  const [me, brian] = [await newUser("facetcounter-test"), await poster("brianKantor")];
  const dir = tempDir("connections");
  const { publicKey } = brian.identity;
  const view = await connect(me.me, me.identity, dir, { location: brian.url });
  assert.deepEqual(view.warnings, []);
  const copy = path.join(dir, view.dir);
  assert.deepEqual(await failures(copy, publicKey), []);

  await writeOwnPost(brian.me, brian.identity, { text: "three\nfour\n" });
  await publish(brian.me, brian.keyFile);
  const fetched = await refreshConnections(dir, [view.connection]);
  assert.deepEqual(fetched.connections[0]!.warnings, []);
  assert.equal((await readTree(copy, publicKey)).items.length, 2);
  assert.deepEqual(await failures(copy, publicKey), []);
});

test("a post with Windows line endings verifies for a reader", async () => {
  const user = await newUser("facetcounter-test");
  await writeOwnPost(user.me, user.identity, { text: "one\r\ntwo\r\n" });
  await publish(user.me, user.keyFile);
  const { items, problems } = await readTree(plainClone(user.url), user.identity.publicKey);
  assert.deepEqual(problems, []);
  assert.equal(new TextDecoder().decode(items[0]!.body), "one\r\ntwo\r\n");
});

test("a fetch repairs a copy that git changed", async () => {
  const brian = await poster("brianKantor");
  const dir = tempDir("connections");
  const { publicKey } = brian.identity;
  const copy = path.join(dir, "brianKantor");
  changedClone(brian.url, copy);
  assert.deepEqual(
    (await failures(copy, publicKey)).sort(),
    [brian.file, `${publicKey}/profile.txt`].sort(),
    "the fault is there",
  );

  const connection = { publicKey, type: "pull", location: brian.url, handle: "brianKantor", others: [] };
  const fetched = await refreshConnections(dir, [connection]);
  assert.deepEqual(fetched.connections[0]!.warnings, []);
  assert.deepEqual(await failures(copy, publicKey), []);
});

test("me/ is repaired, and work that is not published stays as it is", async () => {
  const user = await poster("facetcounter-test");
  const { publicKey } = user.identity;
  const { me, keyFile } = secondComputer(user);
  assert.ok((await failures(me, publicKey)).includes(`${publicKey}/profile.txt`), "the fault is there");

  // A file that fails and was never committed, and one outside the tree.
  const id = "0".repeat(32);
  const draft = path.join(me, publicKey, id, "1.txt");
  fs.mkdirSync(path.dirname(draft));
  fs.writeFileSync(draft, "not published\r\n");
  fs.writeFileSync(path.join(me, "notes.txt"), "mine\r\n");

  await keepBytesOf(me, keyFile);
  assert.equal(fs.readFileSync(draft, "utf8"), "not published\r\n");
  assert.equal(fs.readFileSync(path.join(me, "notes.txt"), "utf8"), "mine\r\n");
  assert.deepEqual(await failures(me, publicKey), [`${publicKey}/${id}/1.txt`], "only the draft, which is no item");
  fs.rmSync(path.dirname(draft), { recursive: true });

  // With the fault gone, new work is written and published as ever.
  await writeOwnPost(me, user.identity, { text: "from the second computer\r\n" });
  await publish(me, keyFile);
  assert.deepEqual(await failures(plainClone(user.url), publicKey), []);
});

/** What stops a repair of `me/`, by where it stops. Each returns what takes it away. */
const STOPS = {
  "before git reads the files again": (me: string) => {
    const lock = path.join(me, ".git", "index.lock");
    fs.writeFileSync(lock, "");
    return () => fs.rmSync(lock);
  },
  "before a file is put back": (me: string) => {
    // Git runs it once the index is written, so the next command of git's that writes one fails.
    const hook = path.join(me, ".git", "hooks", "post-index-change");
    fs.mkdirSync(path.dirname(hook), { recursive: true });
    fs.writeFileSync(hook, "#!/bin/sh\n: > .git/index.lock\n", { mode: 0o755 });
    return () => {
      fs.rmSync(hook);
      fs.rmSync(path.join(me, ".git", "index.lock"));
    };
  },
};

for (const [where, stop] of Object.entries(STOPS)) {
  test(`a repair of me/ that is stopped ${where} is done by the next change`, async () => {
    const user = await poster("brianKantor");
    const { publicKey } = user.identity;
    const { me, keyFile } = secondComputer(user);
    const goOn = stop(me);
    await assert.rejects(keepBytesOf(me, keyFile), /index\.lock/);
    goOn();
    assert.ok((await failures(me, publicKey)).includes(`${publicKey}/profile.txt`), "it was stopped before its end");

    await keepBytesOf(me, keyFile);
    assert.deepEqual(await failures(me, publicKey), []);
    const other = secondComputer(user);
    await keepBytesOf(other.me, other.keyFile);
    const status = git(other.me, "status", "--porcelain");
    assert.equal(git(me, "status", "--porcelain"), status, "as after a repair that nothing stopped");
    assert.equal(fs.readFileSync(attributesOf(me), "utf8").split(LINE).length, 2, "the line is there once");

    // It is done once. After that, what the user stages stays staged.
    fs.writeFileSync(path.join(me, "notes.txt"), "mine\n");
    git(me, "add", "notes.txt");
    await keepBytesOf(me, keyFile);
    assert.equal(git(me, "diff", "--cached", "--name-only"), "notes.txt\n");
  });
}

test("files that verify are left alone, whether changed or new", async () => {
  const user = await poster("facetcounter-test");
  const { me, keyFile } = secondComputer(user);
  const profile = path.join(user.identity.publicKey, "profile.txt");
  // A newer profile and a new post, signed on the first computer and copied over by hand.
  await updateOwnProfile(user.me, user.identity, { bio: "newer" });
  fs.copyFileSync(path.join(user.me, profile), path.join(me, profile));
  const key = await writeOwnPost(user.me, user.identity, { text: "not published\r\n" });
  const post = path.join(key.author, key.id, "1.txt");
  fs.cpSync(path.dirname(path.join(user.me, post)), path.dirname(path.join(me, post)), { recursive: true });
  await keepBytesOf(me, keyFile);
  assert.equal((await readOwnProfile(me, user.identity.publicKey))!.bio, "newer");
  assert.deepEqual(fs.readFileSync(path.join(me, post)), fs.readFileSync(path.join(user.me, post)));
  assert.deepEqual(await failures(me, user.identity.publicKey), []);
});

test("a file that a newer nntp2 wrote is not put back to the one that is committed", async () => {
  const user = await poster("brianKantor");
  const { me, keyFile } = secondComputer(user);
  const [, id] = user.file.split("/") as [string, string];
  const newer = new Map([
    [user.file, await signedAt(user.identity, FORMAT + 1, [["id", id], ["version", "1"]], "upgraded")], // prettier-ignore
    [`${user.identity.publicKey}/profile.txt`, await signedAt(user.identity, FORMAT + 1, [["handle", "brian"]])],
  ]);
  for (const [file, raw] of newer) fs.writeFileSync(path.join(me, file), raw);
  await keepBytesOf(me, keyFile);
  for (const [file, raw] of newer) assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(me, file))), raw, file);
});

test("commands repair me/ before they read the profile", async () => {
  const user = await poster("facetcounter-test");
  for (const args of [
    ["connection", "pull"],
    ["identity", "set", "--bio", "hi"],
    ["repository", "publish", "--yes"],
    ["connection", "remove", "no-one"],
  ]) {
    const name = args.slice(0, 2).join(" ");
    const { me, keyFile } = secondComputer(user);
    // The key file goes where the command looks for it, which the repository ignores.
    fs.copyFileSync(keyFile, path.join(me, "identity.key"));
    const env = { ...process.env, NNTP2_ME_DIR: me, NNTP2_CONNECTIONS_DIR: tempDir("connections") };
    const run = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], { encoding: "utf8", env });
    if (name === "connection remove") assert.match(run.stderr, /no connection called no-one/);
    else assert.equal(run.status, 0, `${name}: ${run.stderr}`);
    assert.deepEqual(await failures(me, user.identity.publicKey), [], name);
  }
});

test("the app repairs me/ on a POST, and a GET only reads", async () => {
  const user = await poster("facetcounter-test");
  const { me, keyFile } = secondComputer(user);
  const paths = { meDir: me, keyFile, connectionsDir: tempDir("connections") };
  const server = http.createServer((req, res) => void handleApi(req, res, paths, running()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  try {
    assert.equal((await fetch(`${api}/identity/show`)).status, 500);
    assert.ok(!fs.existsSync(attributesOf(me)), "a GET writes nothing");
    const posted = await fetch(`${api}/post/create`, { method: "POST", body: JSON.stringify({ text: "hello" }) });
    assert.equal(posted.status, 200, await posted.text());
    assert.deepEqual(await failures(me, user.identity.publicKey), []);
  } finally {
    server.close();
  }
});

test("any change to me/ repairs it first", async () => {
  const user = await poster("facetcounter-test");
  const { me } = secondComputer(user);
  await assert.rejects(readOwnProfile(me, user.identity.publicKey), "the fault is there");
  await writeOwnPost(me, user.identity, { text: "hello" });
  assert.deepEqual(await failures(me, user.identity.publicKey), []);
});

test("a post published with the wrong bytes shows as one change, and a publish repairs it", async () => {
  const user = await newUser("facetcounter-test");
  const { publicKey } = user.identity;
  await publish(user.me, user.keyFile);
  const key = await writeOwnPost(user.me, user.identity, { text: "one\r\ntwo\r\n" });
  const file = `${publicKey}/${key.id}/1.txt`;
  // As a tool that let git do as it is set up would have published it.
  fs.rmSync(attributesOf(user.me));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(user.me, file), old, old);
  git(user.me, "add", "--", file);
  git(user.me, "commit", "-qm", "post");
  git(user.me, "push", "-q", "origin", "HEAD");
  assert.equal(git(user.me, "status", "--porcelain"), "", "nothing warns the author");
  assert.deepEqual(await failures(user.me, publicKey), []);
  assert.deepEqual(await failures(plainClone(user.url), publicKey), [file], "a reader cannot verify it");

  await keepBytesOf(user.me, user.keyFile);
  const { changes, problems } = await publishState(user.me, user.keyFile);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    changes.map((c) => [c.kind, c.path]),
    [["changed", file]],
  );
  await publish(user.me, user.keyFile);
  assert.deepEqual(await failures(plainClone(user.url), publicKey), []);
});

test("a .gitattributes in a connection's repository changes nothing", async () => {
  const [me, brian] = [await newUser("facetcounter-test"), await publishedUser("brianKantor")];
  // Committed first, so that git is not changing the profile on its way in.
  fs.writeFileSync(path.join(brian.work, ".gitattributes"), "*.txt text eol=crlf ident working-tree-encoding=UTF-16\n");
  git(brian.work, "add", ".gitattributes");
  git(brian.work, "commit", "-qm", "attributes");
  git(brian.work, "push", "-q", "origin", "main");
  const dir = tempDir("connections");
  const view = await connect(me.me, me.identity, dir, { location: brian.url });
  const fetched = await refreshConnections(dir, [view.connection]);
  assert.deepEqual(fetched.connections[0]!.warnings, []);
  assert.deepEqual(await failures(path.join(dir, view.dir), brian.identity.publicKey), []);
});

test("what the user had in .git/info/attributes is kept, and the line is added once", async () => {
  const user = await poster("facetcounter-test");
  const { me, keyFile } = secondComputer(user);
  fs.mkdirSync(path.dirname(attributesOf(me)), { recursive: true });
  fs.writeFileSync(attributesOf(me), "*.txt diff=words");
  await keepBytesOf(me, keyFile);
  await keepBytesOf(me, keyFile);
  assert.equal(fs.readFileSync(attributesOf(me), "utf8"), `*.txt diff=words\n${LINE}\n`);
});

test("init repairs a repository the user cloned by hand, once there is a key", async () => {
  const user = await poster("facetcounter-test");
  const { me, keyFile } = secondComputer(user);
  const status = await initRepository(me, path.join(tempDir("none"), "identity.key"), { location: user.url });
  assert.equal(status.stage, "no-key");
  assert.equal((await initRepository(me, keyFile, { location: user.url })).stage, "ready");
  assert.deepEqual(await failures(me, user.identity.publicKey), []);
});
