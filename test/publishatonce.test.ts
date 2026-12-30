/** Publishing everything as the user does it, for someone who chose that, and for nobody else. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { formatRef } from "../src/ref.ts";
import { connectionCreate } from "../src/verbs/connection.ts";
import { identitySet, identityShow } from "../src/verbs/identity.ts";
import { VERBS } from "../src/verbs/index.ts";
import { postCreate } from "../src/verbs/post.ts";
import { repositoryChanges, repositoryPublish, repositorySet } from "../src/verbs/repository.ts";
import type { Paths, Verb } from "../src/verbs/verb.ts";
import type { Feed, Signed } from "../src/views.ts";
import { git, newUser, type NewUser, remoteFiles, serveGit, setUpUser, tempDir } from "./helpers.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const NOWHERE = "/nowhere/at-all.git";

const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});
const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

/** Only the pushing fails: people can still read the repository. */
const pushTo = (user: NewUser, url: string) => git(user.me, "config", "remote.origin.pushurl", url);
/** How many files of posts, replies and reactions the host has. */
const items = (user: NewUser) => remoteFiles(user.url, user.me).filter((f) => /\/\d+\.txt$/.test(f)).length;

const choose = async (paths: Paths) =>
  run(repositorySet, paths, {
    publish: "at-once",
    confirm: true,
    shown: (await run(repositoryChanges, paths)).hash,
  });

/** Runs the nntp2 command as the user, with nothing at the terminal. */
function nntp2(paths: Paths, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: paths.meDir, NNTP2_CONNECTIONS_DIR: paths.connectionsDir },
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

test("whoever has no setting, as from before, publishes at once only when they choose it, and the choice is not in what they publish", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  const choice = async () => (await run(identityShow, paths)).publishes;
  assert.equal(await choice(), "on-demand");
  const before = remoteFiles(user.url, user.me);
  assert.equal((await choose(paths)).publishes, "at-once");
  assert.equal(await choice(), "at-once");
  assert.equal(git(user.me, "config", "--local", "nntp2.publish").trim(), "at-once");
  const { changes, unpushed } = await publishState(user.me, user.keyFile);
  assert.deepEqual([changes, unpushed, remoteFiles(user.url, user.me)], [[], 0, before]);

  // Any other value is the choice that publishes nothing by itself.
  git(user.me, "config", "nntp2.publish", "always");
  assert.equal(await choice(), "on-demand");
  await choose(paths);
  for (const again of [1, 2]) {
    const { publishes } = await run(repositorySet, paths, { publish: "on-demand" });
    assert.equal(publishes, "on-demand", `${again}`);
  }
  assert.equal(git(user.me, "config", "--local", "nntp2.publish").trim(), "on-demand", "it is kept as a choice");
  assert.equal(await choice(), "on-demand");
});

test("whoever makes their first profile starts with publishing at once, and is told", async () => {
  const user = await newUser("brianKantor");
  const paths = pathsOf(user);
  fs.rmSync(path.join(user.me, user.identity.publicKey), { recursive: true });
  assert.equal((await run(identityShow, paths)).stage, "no-profile");
  assert.equal((await run(identityShow, paths)).publishes, "on-demand", "nothing is published before the profile");
  const made = nntp2(paths, "identity", "set", "--handle", "brianKantor", "--yes");
  assert.equal(made.status, 0, made.err);
  assert.match(made.out, /everything you do here is published at once, without asking/);
  assert.match(made.out, /repository set --publish on-demand/);
  assert.equal((await run(identityShow, paths)).publishes, "at-once");
  const posted = nntp2(paths, "post", "create", "-m", "hello");
  assert.match(posted.out, /^Published\.$/m);
  assert.equal(items(user), 1);

  // A choice stays, whatever is done to the profile.
  await run(repositorySet, paths, { publish: "on-demand" });
  assert.doesNotMatch(nntp2(paths, "identity", "set", "--bio", "Hi").out, /published at once/);
  assert.equal((await run(identityShow, paths)).publishes, "on-demand");
});

test("whoever has a profile already is not switched when they change it", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  await run(identitySet, paths, { bio: "Hi" });
  assert.equal((await run(identityShow, paths)).publishes, "on-demand");
});

test("choosing it needs a yes to what was shown, with nothing that stops a publish", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  const { hash: shown } = await run(repositoryChanges, paths);
  const yes = { publish: "at-once", confirm: true, shown };
  assert.throws(() => repositorySet.input({ ...yes, confirm: undefined }), /"confirm": true/);
  assert.throws(() => repositorySet.input({ ...yes, shown: undefined }), /"shown"/);
  for (const bad of [{}, { publish: "sometimes" }, { ...yes, more: 1 }]) assert.throws(() => repositorySet.input(bad));

  const { key } = await run(postCreate, paths, { text: "since then" });
  await assert.rejects(run(repositorySet, paths, yes), /changed after you were shown it/);
  fs.appendFileSync(path.join(user.me, `${key}.txt`), "more");
  await assert.rejects(choose(paths), /this stops a publish:\n.*1\.txt/);
  assert.equal((await run(identityShow, paths)).publishes, "on-demand");
});

test("it cannot be chosen before the profile is published", async () => {
  const paths = pathsOf(await newUser("brianKantor"));
  await assert.rejects(choose(paths), /publish your profile first/);
  const asked = nntp2(paths, "repository", "set", "--publish", "at-once", "--yes");
  assert.equal(asked.status, 1);
  assert.match(asked.err, /publish your profile first/);
  assert.doesNotMatch(asked.out, /From now on/);
});

test("nothing publishes by surprise: not without the choice, and no verb by itself", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  await run(postCreate, paths, { text: "one" });
  await assert.rejects(run(repositoryPublish, paths, { atOnce: true }), /you did not choose to publish at once/);
  await choose(paths);
  await run(postCreate, paths, { text: "two" });
  assert.equal(items(user), 0);
  await run(repositoryPublish, paths, { atOnce: true });
  assert.equal(items(user), 2, "also what was written before");
  for (const bad of [{ atOnce: false }, { atOnce: true, confirm: true }, { atOnce: true, only: "profile" }]) {
    assert.throws(() => repositoryPublish.input(bad), JSON.stringify(bad));
  }
});

test("every verb that changes something says what is published after it, and no other does", () => {
  const named = (what: Verb["publishes"]) =>
    VERBS.filter((v) => v.publishes === what)
      .map((v) => `${v.thing} ${v.action}`)
      .sort();
  assert.deepEqual(
    VERBS.filter((v) => v.changes !== (v.publishes !== undefined)).map((v) => `${v.thing} ${v.action}`),
    [],
  );
  assert.deepEqual(named("content"), [
    "acknowledgement create",
    "acknowledgement remove",
    "answer create",
    "answer remove",
    "event cancel",
    "event create",
    "file remove",
    "group set",
    "item edit",
    "item remove",
    "message create",
    "motion create",
    "offer create",
    "offer edit",
    "photo create",
    "post create",
    "reaction create",
    "reaction remove",
    "reply create",
    "repository set",
    "repository upgrade",
    "result create",
    "trustmark create",
    "trustmark remove",
    "vote create",
  ]);
});

test("each command publishes what it did, and then brings what a connection wrote", async () => {
  const [phil, brian] = [await setUpUser("philLapsley"), await setUpUser("brianKantor")];
  const paths = pathsOf(phil);
  await run(connectionCreate, paths, { location: brian.url });
  await run(repositoryPublish, paths, { confirm: true, only: "profile" });
  await run(postCreate, paths, { text: "waits" });

  const unasked = nntp2(paths, "repository", "set", "--publish", "at-once");
  assert.equal(unasked.status, 2);
  assert.match(unasked.out, /"waits"[^]*Publishing is permanent[^]*From now on, everything[^]*The time of each thing/);
  assert.equal((await run(identityShow, paths)).publishes, "on-demand");
  const chosen = nntp2(paths, "repository", "set", "--publish", "at-once", "--yes");
  assert.equal(chosen.status, 0, chosen.err);
  assert.equal(items(phil), 1, "what waited went out");

  const key = formatRef(await writeOwnItem(brian.me, brian.identity, { body: bytes("from Brian") }));
  await publish(brian.me, brian.keyFile);

  /** Runs a command, and checks that nothing waits after it. Gives the first line it printed. */
  const did = async (...args: string[]) => {
    const { status, out, err } = nntp2(paths, ...args);
    assert.deepEqual([status, err], [0, ""], args.join(" "));
    assert.match(out, /^Published\.$/m);
    assert.doesNotMatch(out, /repository publish/);
    const { changes, unpushed } = await run(repositoryChanges, paths);
    assert.deepEqual([changes, unpushed], [[], 0], args.join(" "));
    return out.split("\n")[0]!;
  };
  const post = await did("post", "create", "-m", "hello");
  assert.equal(items(phil), 2);
  const { threads } = JSON.parse(nntp2(paths, "feed", "show", "--json").out) as Feed;
  assert.ok(
    threads.some((t) => t.item?.text === "from Brian"),
    "the fetch came after it",
  );
  await did("reply", "create", key, "-m", "yes");
  assert.equal(items(phil), 3);
  await did("reaction", "create", key, "👍");
  assert.equal(items(phil), 4);
  const again = nntp2(paths, "reaction", "create", key, "👍");
  assert.deepEqual([again.status, again.out], [0, "You already have 👍 on that. Nothing was written.\n"]);
  await did("reaction", "remove", key, "👍");
  assert.equal(items(phil), 3);
  await did("item", "edit", post, "-m", "better");
  assert.equal(items(phil), 4);
  await did("item", "remove", post.split("/").slice(0, 2).join("/"));
  assert.equal(items(phil), 2);

  const json = nntp2(paths, "post", "create", "-m", "for a program", "--json");
  assert.deepEqual([json.status, json.err], [0, ""]);
  assert.ok((JSON.parse(json.out) as Signed).key);
  assert.equal(items(phil), 3);

  const off = nntp2(paths, "repository", "set", "--publish", "on-demand");
  assert.deepEqual([off.status, off.out.includes("Published.")], [0, false]);
  assert.match(nntp2(paths, "post", "create", "-m", "waits").out, /Nothing is published until/);
  assert.equal(items(phil), 3);
});

test("with no network the change is saved and the command succeeds, and the next one publishes both", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  await choose(paths);
  pushTo(user, NOWHERE);
  const plain = nntp2(paths, "post", "create", "-m", "one");
  assert.equal(plain.status, 0);
  assert.match(plain.out, /^Signed and saved\.$/m);
  assert.doesNotMatch(plain.out, /^Published/m);
  assert.match(plain.err, /^Saved, and not published yet: the push failed/);
  const json = nntp2(paths, "post", "create", "-m", "two", "--json");
  assert.equal(json.status, 0);
  assert.ok((JSON.parse(json.out) as Signed).key);
  assert.match((JSON.parse(json.err) as { notPublished: string }).notPublished, /the push failed/);
  assert.equal(nntp2(paths, "repository", "publish", "--yes").status, 1);
  assert.equal(items(user), 0);

  pushTo(user, user.url);
  assert.equal(nntp2(paths, "post", "create", "-m", "three").status, 0);
  assert.equal(items(user), 3);
});

test("a problem in the tree stops the publish and not the save", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  await choose(paths);
  const { key } = await run(postCreate, paths, { text: "broken" });
  fs.appendFileSync(path.join(user.me, `${key}.txt`), "more");
  const saved = nntp2(paths, "post", "create", "-m", "fine");
  assert.equal(saved.status, 0);
  assert.match(saved.err, /^Saved, and not published yet: nothing was published:/);
  assert.equal(items(user), 0);
  assert.equal(nntp2(paths, "item", "remove", key).status, 0);
  assert.equal(items(user), 1, "taking it out lets the rest go");
});

test("a connection that cannot be reached is a warning, after the post is out", async () => {
  const [phil, brian] = [await setUpUser("philLapsley"), await setUpUser("brianKantor")];
  const paths = pathsOf(phil);
  await run(connectionCreate, paths, { location: brian.url });
  await choose(paths);
  fs.renameSync(brian.url, `${brian.url}-gone`);
  const { status, out, err } = nntp2(paths, "post", "create", "-m", "hello");
  assert.equal(status, 0);
  assert.match(out, /^Published\.$/m);
  assert.match(err, /^warning: brianKantor: /);
  assert.doesNotMatch(err, /not published/);
  assert.equal(items(phil), 1);
});

test("a connection that never answers does not keep the post from going out", async (t) => {
  const [phil, brian] = [await setUpUser("philLapsley"), await setUpUser("brianKantor")];
  const paths = pathsOf(phil);
  let answers = true;
  let asked = false;
  const server = http.createServer((req, res) => {
    if (answers) serveGit(path.dirname(brian.url), req, res);
    else asked = true;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  await run(connectionCreate, paths, { location: `http://127.0.0.1:${port}/${path.basename(brian.url)}` });
  await choose(paths);

  answers = false;
  const command = spawn(process.execPath, [path.join(root, "src/cli.ts"), "post", "create", "-m", "hello"], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: paths.meDir, NNTP2_CONNECTIONS_DIR: paths.connectionsDir },
  });
  t.after(() => command.kill());
  let out = "";
  command.stdout.on("data", (b: Buffer) => (out += b.toString()));
  for (const end = Date.now() + 60_000; !asked && command.exitCode === null && Date.now() < end;) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(asked, true, "the fetch began");
  assert.equal(command.exitCode, null, "and has not ended");
  assert.match(out, /^Published\.$/m);
  assert.equal(items(phil), 1);
});

test("two publishes at the same moment, as of the app and a command, both work", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity } = user;
  await writeOwnItem(me, identity, { body: bytes("first") });
  const first = publish(me, keyFile);
  await writeOwnItem(me, identity, { body: bytes("second") });
  const both = await Promise.all([first, publish(me, keyFile)]);
  assert.deepEqual(
    both.map(({ state }) => state.unpushed),
    [0, 0],
  );
  assert.equal(items(user), 2);
  assert.equal((await publishState(me, keyFile)).changes.length, 0);
});

test("the limit for a private image is 500,000 until the user sets another, and anything else counts as that", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  const limit = async () => (await run(identityShow, paths)).privateImageBytes;
  assert.equal(await limit(), 500_000);
  const setting = "nntp2.privateImageBytes";
  for (const good of [262_144, 5_000_000]) {
    assert.equal((await run(repositorySet, paths, { privateImageBytes: good })).privateImageBytes, good);
    assert.equal(git(user.me, "config", "--local", setting).trim(), String(good));
  }
  for (const bad of ["262143", "5000001", "many", "", "1e6", "-500000", "300000.5", "0x50000"]) {
    git(user.me, "config", setting, bad);
    assert.equal(await limit(), 500_000, bad);
  }
  for (const bad of [262_143, 5_000_001, 300_000.5, "300000", null]) {
    assert.throws(() => repositorySet.input({ privateImageBytes: bad }), /whole number from 262144 to 5000000/);
  }

  // It is no yes to anything else, and the two can be set together.
  await choose(paths);
  assert.equal((await run(repositorySet, paths, { privateImageBytes: 300_000 })).publishes, "at-once");
  const both = await run(repositorySet, paths, { publish: "on-demand", privateImageBytes: 500_000 });
  assert.deepEqual([both.publishes, both.privateImageBytes], ["on-demand", 500_000]);

  const set = nntp2(paths, "repository", "set", "--private-image-bytes", "400000");
  assert.deepEqual([set.status, set.err], [0, ""]);
  assert.match(set.out, /up to 400000 bytes/);
  assert.equal(await limit(), 400_000);
  assert.equal(nntp2(paths, "repository", "set", "--private-image-bytes", "lots").status, 2);
  assert.equal(nntp2(paths, "repository", "set").status, 2);
  assert.deepEqual((await publishState(user.me, user.keyFile)).changes, [], "it is never published");
});
