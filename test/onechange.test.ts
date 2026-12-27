/** Changes to `me/` that are made at the same moment, and ones that are cut short. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { handleApi } from "../app/api.ts";
import { root } from "../src/config.ts";
import { formatRef } from "../src/ref.ts";
import { editOwnItem, react, unreact, writeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { Busy, changing, patience } from "../src/own/lock.ts";
import { addOwnConnection, profilePath, readOwnProfile, updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { connectionCreate } from "../src/verbs/connection.ts";
import { identitySet } from "../src/verbs/identity.ts";
import { type Paths, Refused } from "../src/verbs/verb.ts";
import type { Connections } from "../src/views.ts";
import {
  copiesIn,
  git,
  importable,
  newUser,
  notOnWindows,
  type NewUser,
  publishedUser,
  type RemoteUser,
  remoteFiles,
  running,
  tempDir,
  setUpUser,
} from "./helpers.ts";
import { IMAGES } from "./images.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});

/** The connection to someone who is only a public key: `digit`, repeated. */
const stranger = (digit: string) => ({
  publicKey: digit.repeat(64 / digit.length),
  type: "pull",
  location: "https://example.com/x.git",
  others: [],
});

/** Whom the profile on disk has a connection to. Throws if it fails verification. */
async function connected(user: NewUser): Promise<string[]> {
  const profile = await readOwnProfile(user.me, user.identity.publicKey);
  return profile!.connections.map((c) => c.publicKey).sort();
}

const keysOf = (...users: RemoteUser[]) => users.map((u) => u.identity.publicKey).sort();

/** Runs the API for the user, until the test ends. */
async function serve(t: TestContext, paths: Paths) {
  const server = http.createServer((req, res) => void handleApi(req, res, paths, running()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/`;
  const answer = async (res: Response) => ({ code: res.status, json: await res.json() });
  return {
    get: async (route: string) => answer(await fetch(base + route)),
    post: async (route: string, body: unknown) =>
      answer(await fetch(base + route, { method: "POST", body: JSON.stringify(body) })),
  };
}

/** Runs a program to its end, without stopping this one. */
async function program(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env) {
  const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (b: Buffer) => (out += b.toString()));
  child.stderr.on("data", (b: Buffer) => (err += b.toString()));
  const [status] = (await once(child, "close")) as [number | null];
  return { status, out, err };
}

const CLI = path.join(root, "src/cli.ts");

const envOf = (paths: Paths) => ({
  PATH: process.env["PATH"] ?? "",
  NNTP2_ME_DIR: paths.meDir,
  NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
});

const nntp2 = (paths: Paths, ...args: string[]) => program(process.execPath, [CLI, ...args], envOf(paths));

/** Runs a command that cannot write a file of more than a few KB, as if the disk were full. */
function onFullDisk(paths: Paths, ...args: string[]) {
  const limited = ["-c", 'ulimit -f 4; exec "$@"', "sh", process.execPath, CLI, ...args];
  const { status, stderr } = spawnSync("sh", limited, { env: envOf(paths), encoding: "utf8" });
  return { status, err: stderr };
}

/** A program of its own that imports `name` from a file in `src/own/`. `me` and `keyFile` are its arguments. */
const script = (names: string, file: string, code: string) => [
  "--input-type=module",
  "-e",
  `import { ${names} } from ${importable(path.join(root, "src/own", file))};
   import { loadKeyFile } from ${importable(path.join(root, "src/own/keyfile.ts"))};
   const [me, keyFile, ...rest] = process.argv.slice(1);
   ${code}`,
];

/** Takes the lock, and holds it until the returned function is called. */
async function holdLock(me: string): Promise<() => Promise<void>> {
  const taken = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const change = changing(me, () => {
    taken.resolve();
    return release.promise;
  });
  await taken.promise;
  return () => {
    release.resolve();
    return change;
  };
}

/** Sets how long a change waits, until the test ends. */
function waitAtMost(t: TestContext, limit: number): void {
  const before = patience.limit;
  patience.limit = limit;
  t.after(() => (patience.limit = before));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The files beside the user's tree that a change did not clean up. */
const leftovers = (me: string) => fs.readdirSync(me).filter((name) => name.startsWith(".saving-"));

test("two connections added at once are both kept, and each answer ends with the one it added", async (t) => {
  const [brian, phil] = await Promise.all([publishedUser("brianKantor"), publishedUser("philLapsley")]);
  const add = async (ways: (paths: Paths) => Promise<unknown>[]) => {
    const user = await setUpUser("facetcounter-test");
    const paths = pathsOf(user);
    await Promise.all(ways(paths));
    assert.deepEqual(await connected(user), keysOf(brian, phil));
    assert.deepEqual(copiesIn(paths.connectionsDir), ["brianKantor", "philLapsley"]);
  };
  const byCommand = async (paths: Paths, who: RemoteUser) => {
    const { status, out, err } = await nntp2(paths, "connection", "create", who.url);
    assert.equal(status, 0, err);
    assert.match(out, new RegExp(`public key: ${who.identity.publicKey}`));
  };
  const byRoute = async (paths: Paths, who: RemoteUser) => {
    const { code, json } = await (await serve(t, paths)).post("connection/create", { location: who.url });
    assert.equal(code, 200, JSON.stringify(json));
    assert.equal((json as Connections).connections.at(-1)!.connection.publicKey, who.identity.publicKey);
  };
  await t.test("through the API", () => add((paths) => [byRoute(paths, brian), byRoute(paths, phil)]));
  await t.test("with two commands", () => add((paths) => [byCommand(paths, brian), byCommand(paths, phil)]));
  await t.test("with one of each", () => add((paths) => [byRoute(paths, brian), byCommand(paths, phil)]));
});

test("a new bio and a new connection at once are both kept", async () => {
  const phil = await publishedUser("philLapsley");
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  await Promise.all([
    ...["one", "two", "three"].map((bio) => updateOwnProfile(user.me, user.identity, { bio })),
    connectionCreate.run(paths, connectionCreate.input({ location: phil.url })),
    addOwnConnection(user.me, user.identity, stranger("a")),
    updateOwnProfile(user.me, user.identity, { handle: "brian" }),
  ]);
  const profile = (await readOwnProfile(user.me, user.identity.publicKey))!;
  assert.equal(profile.handle, "brian");
  assert.match(profile.bio, /^(one|two|three)$/);
  assert.deepEqual(await connected(user), [...keysOf(phil), "a".repeat(64)].sort());
});

test("of two people added at once who would have one folder name, one is refused and leaves nothing", async () => {
  const both = await Promise.all([publishedUser("philLapsley"), publishedUser("PhilLapsley")]);
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  const results = await Promise.allSettled(
    both.map((who) => connectionCreate.run(paths, connectionCreate.input({ location: who.url }))),
  );
  const refused = results.filter((r) => r.status === "rejected");
  assert.equal(refused.length, 1);
  assert.ok(refused[0]!.reason instanceof Refused);
  assert.match(refused[0]!.reason.message, /another connection is already called .*alias/);

  const added = both[results.findIndex((r) => r.status === "fulfilled")]!;
  assert.deepEqual(await connected(user), keysOf(added));
  const copies = copiesIn(paths.connectionsDir);
  assert.equal(copies.length, 1, copies.join(", "));
  assert.ok(fs.existsSync(profilePath(path.join(paths.connectionsDir, copies[0]!), added.identity.publicKey)));
});

test("one person added twice at once is added once, and the other is refused", async () => {
  const phil = await publishedUser("philLapsley");
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  const results = await Promise.allSettled(
    ["phil", "lapsley"].map((alias) => connectionCreate.run(paths, { location: phil.url, alias })),
  );
  const refused = results.filter((r) => r.status === "rejected");
  assert.equal(refused.length, 1);
  assert.ok(refused[0]!.reason instanceof Refused);
  assert.match(refused[0]!.reason.message, /already have a connection/);
  assert.deepEqual(await connected(user), keysOf(phil));
  assert.equal(copiesIn(paths.connectionsDir).length, 1);
});

test("two edits of one post at once give versions 2 and 3", async () => {
  const { me, identity } = await newUser("brianKantor");
  const { id } = await writeOwnItem(me, identity, { body: bytes("one") });
  const keys = await Promise.all(["two", "three"].map((text) => editOwnItem(me, identity, id, { body: bytes(text) })));
  assert.deepEqual(keys.map((key) => key.version).sort(), [2, 3]);
});

test("five programs that make ten changes each keep all 50", async () => {
  const user = await newUser("brianKantor");
  // A slow computer may need longer than the limit for all of them, and this is not about the limit.
  const code = `import { patience } from ${importable(path.join(root, "src/own/lock.ts"))};
    patience.limit = 120_000;
    const identity = await loadKeyFile(keyFile);
    for (let i = 0; i < 10; i++) {
      const publicKey = (rest[0] + i).repeat(32);
      const alias = "c" + rest[0] + i;
      await addOwnConnection(me, identity, { publicKey, type: "pull", location: "https://example.com/x", alias, others: [] });
    }`;
  const programs = ["1", "2", "3", "4", "5"].map((n) =>
    program(process.execPath, [...script("addOwnConnection", "profile.ts", code), user.me, user.keyFile, n]),
  );
  for (const { status, err } of await Promise.all(programs)) assert.equal(status, 0, err);
  assert.equal((await connected(user)).length, 50);
});

test("a program that is killed while it holds the lock lets go of it", async (t) => {
  const user = await newUser("brianKantor");
  const code = `await changing(me, () => new Promise(() => { console.log("held"); setInterval(() => {}, 1000); }));`;
  const child = spawn(process.execPath, [...script("changing", "lock.ts", code), user.me, user.keyFile], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => child.kill("SIGKILL"));
  // A program that ends without the lock would leave this waiting for ever.
  const ended = once(child, "exit").then(([code]) =>
    assert.fail(`the program ended with ${code} before it held the lock`),
  );
  await Promise.race([once(child.stdout, "data"), ended]);
  // With no wait at all, a change works only when the lock is free.
  waitAtMost(t, 0);
  await assert.rejects(updateOwnProfile(user.me, user.identity, { bio: "Hi." }), Busy);
  child.kill("SIGKILL");
  await once(child, "close");
  await updateOwnProfile(user.me, user.identity, { bio: "Hi." });
});

test("a change that waits too long is refused, and writes nothing", async (t) => {
  const user = await newUser("brianKantor");
  const file = profilePath(user.me, user.identity.publicKey);
  const before = fs.readFileSync(file);
  const letGo = await holdLock(user.me);
  waitAtMost(t, 100);
  await assert.rejects(
    identitySet.run(pathsOf(user), { bio: "Hi." }),
    (e) => e instanceof Refused && /still being saved. Nothing was changed. Try again/.test(e.message),
  );
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(leftovers(user.me), []);
  await letGo();
  await identitySet.run(pathsOf(user), { bio: "Hi." });
});

test("the server answers a read while a change waits", async (t) => {
  const user = await newUser("brianKantor");
  const app = await serve(t, pathsOf(user));
  const letGo = await holdLock(user.me);
  let saved = false;
  const change = app.post("identity/set", { bio: "Hi." }).finally(() => (saved = true));
  await wait(100);
  assert.equal((await app.get("identity/show")).code, 200);
  assert.equal(saved, false, "the change is still waiting");
  await letGo();
  assert.equal((await change).code, 200);
});

test("a change does not wait for itself, and work that outlives one has to wait", async (t) => {
  const { me, identity } = await newUser("brianKantor");
  waitAtMost(t, 0);
  const image = { bytes: IMAGES.png, alt: "a tree" };
  const key = await writeOwnPost(me, identity, { text: "one", images: [image] });
  await editOwnItem(me, identity, key.id, { body: bytes("two") });
  await react(me, identity, key, "👍");
  assert.equal((await unreact(me, identity, key, "👍")).length, 1);

  const start = Promise.withResolvers<void>();
  let late: Promise<unknown> | undefined;
  await changing(me, () => {
    late = start.promise.then(() => updateOwnProfile(me, identity, { bio: "late" }));
    return Promise.resolve();
  });
  const letGo = await holdLock(me);
  start.resolve();
  await assert.rejects(late!, Busy);
  await letGo();
});

test(
  "a profile that cannot be written leaves the old one",
  notOnWindows("it limits a file's size with ulimit in sh"),
  async () => {
    const user = await setUpUser("brianKantor");
    const paths = pathsOf(user);
    const file = profilePath(user.me, user.identity.publicKey);
    const before = fs.readFileSync(file);
    const { status, err } = onFullDisk(paths, "identity", "set", "--bio", "long ".repeat(4000));
    assert.equal(status, 1, err);
    assert.match(err, /EFBIG/);
    assert.deepEqual(fs.readFileSync(file), before);
    assert.deepEqual(leftovers(user.me), []);
    await identitySet.run(paths, { bio: "short" });
    assert.equal((await readOwnProfile(user.me, user.identity.publicKey))!.bio, "short");
  },
);

test(
  "an item that cannot be written leaves nothing, and one that was there stays",
  notOnWindows("it limits a file's size with ulimit in sh"),
  async () => {
    const user = await setUpUser("brianKantor");
    const { me, identity, keyFile } = user;
    const { status, err } = onFullDisk(pathsOf(user), "post", "create", "-m", "long ".repeat(4000));
    assert.equal(status, 1, err);
    assert.match(err, /EFBIG/);
    assert.deepEqual(fs.readdirSync(path.join(me, identity.publicKey)).sort(), [
      "index.json",
      "private-memory.txt",
      "profile.txt",
    ]);
    await publish(me, keyFile);

    const key = await writeOwnItem(me, identity, { body: bytes("one") });
    const file = path.join(me, `${formatRef(key)}.txt`);
    const before = fs.readFileSync(file);
    await assert.rejects(writeOwnItem(me, identity, { id: key.id, version: 1, body: bytes("two") }), /EEXIST/);
    assert.deepEqual(fs.readFileSync(file), before);
  },
);

test("a connection that is added while a push waits is saved before the push ends", async (t) => {
  const user = await newUser("brianKantor");
  const [held, go] = ["held", "go"].map((name) => path.join(tempDir("push"), name)) as [string, string];
  const hook = `#!/bin/sh\ntouch '${held}'\nwhile [ ! -e '${go}' ]; do sleep 0.02; done\n`;
  fs.writeFileSync(path.join(user.url, "hooks/pre-receive"), hook, { mode: 0o755 });
  t.after(() => fs.writeFileSync(go, ""));

  let pushed = false;
  const publishing = publish(user.me, user.keyFile).finally(() => (pushed = true));
  for (let i = 0; i < 500 && !fs.existsSync(held); i++) await wait(20);
  assert.ok(fs.existsSync(held), "the push never started");
  await addOwnConnection(user.me, user.identity, stranger("a"));
  assert.equal(pushed, false);
  fs.writeFileSync(go, "");
  const { state } = await publishing;
  assert.deepEqual(
    state.changes.map((c) => c.what),
    ["your profile"],
    "it is for the next publish",
  );
});

test("a publish has neither the lock nor a file that was left half saved", async () => {
  const user = await newUser("brianKantor");
  fs.writeFileSync(path.join(user.me, ".saving-left"), "half a pro");
  assert.ok(fs.existsSync(path.join(user.me, ".git/nntp2-lock")));
  assert.deepEqual((await publishState(user.me, user.keyFile)).problems, []);
  await publish(user.me, user.keyFile);
  const pk = user.identity.publicKey;
  assert.deepEqual(remoteFiles(user.url, user.me).sort(), [
    ".gitignore",
    `${pk}/index.json`,
    `${pk}/private-memory.txt`,
    `${pk}/profile.txt`,
  ]);
  assert.match(git(user.me, "status", "--porcelain"), /^\?\? \.saving-left$/m);
});
