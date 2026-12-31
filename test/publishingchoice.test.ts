/** Where the choices about publishing are kept, and how they get from one computer of the user to another. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { newIdentity } from "../src/keys.ts";
import { type Parts, publishesIn, withLaterChoices, withPart, writeMemory } from "../src/memory.ts";
import {
  changeOwnMemory,
  choiceArrived,
  choiceNotTold,
  keepLaterMemory,
  memoryPath,
  readOwnMemory,
  startOwnMemory,
} from "../src/own/memory.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { moveOwnProfile, updateOwnProfile } from "../src/own/profile.ts";
import { discard } from "../src/own/discard.ts";
import { publish, publishMemory, publishState } from "../src/own/publish.ts";
import { initRepository } from "../src/own/repository.ts";
import { encryptionOf } from "../src/seal.ts";
import { identitySet, identityShow } from "../src/verbs/identity.ts";
import { memorySet, memoryShow } from "../src/verbs/memory.ts";
import { postCreate } from "../src/verbs/post.ts";
import { repositoryChanges, repositoryDiscard, repositoryPublish, repositorySet } from "../src/verbs/repository.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { git, newUser, type NewUser, remoteFiles, setUpUser, tempDir } from "./helpers.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});

const choices = async (user: NewUser) => {
  const { publishes, privateImageBytes } = await run(identityShow, pathsOf(user));
  return [publishes, privateImageBytes];
};
const when = async (user: NewUser) => (await choices(user))[0];
const atOnce = async (user: NewUser) =>
  run(repositorySet, pathsOf(user), {
    publish: "at-once",
    confirm: true,
    shown: (await run(repositoryChanges, pathsOf(user))).hash,
  });
const onDemand = (user: NewUser) => run(repositorySet, pathsOf(user), { publish: "on-demand" });
const sendMemory = (user: NewUser) => run(repositoryPublish, pathsOf(user), { confirm: true, only: "memory" });

/** A setting of git's own for the content repository, or undefined. */
const setting = (user: NewUser, name: string): string | undefined => {
  const { status, stdout } = spawnSync("git", ["-C", user.me, "config", "--local", "--get", name], {
    encoding: "utf8",
  });
  return status === 0 ? stdout.trim() : undefined;
};
const WHEN = "nntp2.publish";
const LIMIT = "nntp2.privateImageBytes";

/** Runs the command as the user: another process, which has opened no memory before. */
function nntp2(user: NewUser, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: tempDir("connections") },
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

/** Another computer of the user, as it is once the repository is cloned there. */
function otherComputer(user: NewUser): NewUser {
  const me = path.join(tempDir("other"), "me");
  git(user.me, "clone", "-q", user.url, me);
  // The key file of the first is outside this clone, so nothing here has to be ignored.
  return { ...user, me };
}
const own = async ({ me, identity }: NewUser) => readOwnMemory(me, identity.publicKey, await encryptionOf(identity));
const partOf = async (user: NewUser) =>
  (await own(user)).parts.get("publishing") as Record<string, unknown> | undefined;
const look = (value: string) => (parts: Parts) => withPart(parts, "preferences", { look: value });
const post = (user: NewUser, text: string) => writeOwnItem(user.me, user.identity, { body: bytes(text) });
const posts = (user: NewUser) => remoteFiles(user.url, user.me).filter((f) => /\/\d+\.txt$/.test(f)).length;
const CLOCK = Date.parse("2099-01-01T00:00:00.500Z");

test("a value in git's settings counts, and moves into the memory with its next change", async () => {
  const user = await setUpUser("brianKantor");
  git(user.me, "config", WHEN, "at-once");
  git(user.me, "config", LIMIT, "300000");
  assert.deepEqual(await choices(user), ["at-once", 300_000]);
  assert.equal(await partOf(user), undefined);
  assert.equal(setting(user, WHEN), "at-once", "a read changes nothing");

  await changeOwnMemory(user.me, user.identity, look("dark"));
  assert.deepEqual([setting(user, WHEN), setting(user, LIMIT)], [undefined, undefined]);
  assert.deepEqual(await choices(user), ["at-once", 300_000]);

  // The choice in the memory wins, and what is in git's settings goes.
  await onDemand(user);
  git(user.me, "config", WHEN, "at-once");
  assert.equal(await when(user), "on-demand");
  await changeOwnMemory(user.me, user.identity, look("light"));
  assert.equal(setting(user, WHEN), undefined);
  assert.equal(await when(user), "on-demand");
});

test("no value stays none, and one that is no choice counts as none", async () => {
  const user = await setUpUser("brianKantor");
  await changeOwnMemory(user.me, user.identity, look("dark"));
  assert.equal(await partOf(user), undefined);
  assert.deepEqual(await choices(user), ["on-demand", 500_000]);
  git(user.me, "config", WHEN, "always");
  for (const bad of ["262143", "5000001", "many", "", "1e6", "-500000", "300000.5", "0x50000"]) {
    git(user.me, "config", LIMIT, bad);
    assert.deepEqual(await choices(user), ["on-demand", 500_000], bad);
  }
  await changeOwnMemory(user.me, user.identity, look("light"));
  assert.equal(await partOf(user), undefined);
});

test("whatever is unclear publishes nothing by itself, in the server and in a command", async (t) => {
  const user = await setUpUser("brianKantor");
  const file = path.join(user.me, memoryPath(user.identity.publicKey));
  await run(repositorySet, pathsOf(user), { privateImageBytes: 300_000 });
  await atOnce(user);
  // Not only what this process has read before: git has it too.
  git(user.me, "config", WHEN, "at-once");
  const good = fs.readFileSync(file);
  assert.deepEqual(await choices(user), ["at-once", 300_000]);

  const foreign = await writeMemory(await newIdentity(), { saved: "2026-12-27T10:00:00.000Z", parts: new Map() });
  const newer = Buffer.from(
    await (async () => {
      const text = `nntp2: 9999\nauthor: ${user.identity.publicKey}\n\n`;
      return `sig: ${await user.identity.sign(bytes(text))}\n${text}`;
    })(),
  );
  const broken = Buffer.from(
    await (async () => {
      const text = good.toString("latin1");
      const signed = Buffer.from(text.slice(text.indexOf("\n") + 1, -1), "latin1");
      return `sig: ${await user.identity.sign(new Uint8Array(signed))}\n${signed.toString("latin1")}`;
    })(),
    "latin1",
  );
  const cases: readonly (readonly [name: string, make: () => void, why: RegExp | undefined])[] = [
    ["none", () => fs.rmSync(file), undefined],
    ["foreign", () => fs.writeFileSync(file, foreign), /not signed by you/],
    ["newer", () => fs.writeFileSync(file, newer), /newer version of nntp2/],
    ["broken", () => fs.writeFileSync(file, broken), /cannot be used/],
    ["directory", () => (fs.rmSync(file), fs.mkdirSync(file)), /There is a directory/],
  ];
  for (const [name, make, why] of cases) {
    await t.test(name, async () => {
      make();
      assert.deepEqual(await choices(user), ["on-demand", 500_000]);
      assert.doesNotMatch(nntp2(user, "identity", "show").out, /at once/);
      await assert.rejects(
        run(repositoryPublish, pathsOf(user), { atOnce: true }),
        /did not choose to publish at once/,
      );
      if (why === undefined) return;
      const before = fs.statSync(file).isFile() ? fs.readFileSync(file) : undefined;
      const set = nntp2(user, "repository", "set", "--publish", "on-demand");
      assert.equal(set.status, 1);
      assert.match(set.err, /nothing was changed/);
      assert.match(set.err, why);
      if (name === "foreign" || name === "broken") assert.match(set.err, /"nntp2 memory set".*"Settings"/);
      if (before !== undefined) assert.deepEqual(fs.readFileSync(file), before);
    });
    fs.rmSync(file, { recursive: true, force: true });
    fs.writeFileSync(file, good);
  }

  await t.test("a part of the wrong shape", async () => {
    for (const wrong of [
      "at-once",
      { when: "at-once" },
      { when: { value: "always", chosen: "2026-12-27T10:00:00Z" } },
      { when: { value: "at-once", chosen: "yesterday" } },
      { when: { value: "at-once" } },
      { when: { value: "at-once", chosen: "2026-12-27T10:00:00Z" }, privateImageBytes: { value: 1, chosen: "x" } },
    ]) {
      await changeOwnMemory(user.me, user.identity, (parts) => new Map([...parts, ["publishing", wrong]]));
      git(user.me, "config", WHEN, "at-once");
      assert.deepEqual(await choices(user), ["on-demand", 500_000], JSON.stringify(wrong));
      assert.doesNotMatch(nntp2(user, "identity", "show").out, /at once/);
    }
    // The next choice puts it right, and brings nothing back from git's settings.
    await run(repositorySet, pathsOf(user), { privateImageBytes: 300_000 });
    assert.deepEqual(await choices(user), ["on-demand", 300_000]);
  });

  await t.test("no key file", async () => {
    git(user.me, "config", WHEN, "at-once");
    const status = await run(identityShow, { ...pathsOf(user), keyFile: path.join(tempDir("none"), "key") });
    assert.deepEqual([status.stage, status.publishes], ["no-key", "on-demand"]);
  });
});

test("of an earlier file put in place, the later choice is kept", async () => {
  const user = await setUpUser("brianKantor");
  const file = path.join(user.me, memoryPath(user.identity.publicKey));
  await onDemand(user);
  const earlier = fs.readFileSync(file);
  await atOnce(user);
  fs.writeFileSync(file, earlier);
  assert.equal(await when(user), "at-once");
});

test("memory show has the part, memory set refuses it, and one that saves preferences leaves it", async () => {
  const user = await setUpUser("brianKantor");
  await atOnce(user);
  const { memory } = await run(memoryShow, pathsOf(user));
  assert.equal((memory["publishing"] as { when: { value: string } }).when.value, "at-once");
  assert.throws(
    () => memorySet.input({ part: "publishing", value: memory["publishing"] }),
    (e) => e instanceof Refused && /nntp2 repository set/.test(e.message),
  );
  await run(memorySet, pathsOf(user), { part: "preferences", value: { look: "dark" } });
  assert.deepEqual((await own(user)).parts.get("publishing"), memory["publishing"]);
});

test("someone new has at once in the memory and nothing in git's settings, and a choice that is there stays", async () => {
  const user = await newUser("brianKantor");
  fs.rmSync(path.join(user.me, user.identity.publicKey), { recursive: true });
  await run(identitySet, pathsOf(user), { handle: "brianKantor" });
  assert.equal(await when(user), "at-once");
  assert.equal(setting(user, WHEN), undefined);
  assert.equal((await partOf(user))!["privateImageBytes"], undefined);

  const other = await newUser("philLapsley");
  fs.rmSync(path.join(other.me, other.identity.publicKey), { recursive: true });
  git(other.me, "config", WHEN, "on-demand");
  await run(identitySet, pathsOf(other), { handle: "philLapsley" });
  assert.equal(await when(other), "on-demand");
});

test("the app moves what git's settings had as it makes the first memory", async () => {
  const user = await setUpUser("brianKantor");
  fs.rmSync(path.join(user.me, memoryPath(user.identity.publicKey)));
  // Another path, as for a process that never read that memory.
  const me = path.join(tempDir("moved"), "me");
  fs.renameSync(user.me, me);
  const moved = { ...user, me, keyFile: path.join(me, path.relative(user.me, user.keyFile)) };
  if (!fs.existsSync(moved.keyFile)) moved.keyFile = user.keyFile;
  git(me, "config", WHEN, "at-once");
  assert.equal(await when(moved), "on-demand", "there is no memory yet");
  await startOwnMemory(me, moved.keyFile);
  assert.equal(await when(moved), "at-once");
  assert.equal(setting(moved, WHEN), undefined);
});

test("of two choices the later holds, and with equal times on-demand and the smaller limit", () => {
  const at = (value: string, chosen: string, limit: number): Parts =>
    new Map([["publishing", { when: { value, chosen }, privateImageBytes: { value: limit, chosen }, more: value }]]);
  const [early, late] = ["2026-12-27T10:00:00.000Z", "2026-12-27T10:00:00.001Z"];
  const both = (one: Parts, other: Parts, kept = one) => {
    const { when, privateImageBytes, more } = withLaterChoices(kept, one, other).get("publishing") as Record<
      string,
      { value: unknown }
    >;
    return [when!.value, privateImageBytes!.value, more];
  };
  const [a, b] = [at("at-once", late, 1_000_000), at("on-demand", early, 300_000)];
  assert.deepEqual(both(a, b), ["at-once", 1_000_000, "at-once"]);
  assert.deepEqual(both(b, a), ["at-once", 1_000_000, "on-demand"], "what else the kept one has stays");
  const c = at("at-once", early, 1_000_000);
  assert.deepEqual(both(c, b), ["on-demand", 300_000, "at-once"]);
  assert.deepEqual(both(b, c), ["on-demand", 300_000, "on-demand"]);
  const none: Parts = new Map();
  assert.equal(publishesIn(withLaterChoices(none, none, a)), "at-once");
  assert.equal(withLaterChoices(none, none, none), none);
});

test("a choice reaches another computer with its next publish, and no later memory there undoes it", async (t) => {
  const user = await setUpUser("brianKantor");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  const other = otherComputer(user);
  await atOnce(user);
  await run(repositorySet, pathsOf(user), { privateImageBytes: 300_000 });
  await publish(user.me, user.keyFile);
  t.mock.timers.tick(5000);
  // As a fetch does, so this memory is the later one.
  await changeOwnMemory(other.me, other.identity, look("dark"));
  await post(other, "a draft");
  assert.equal(await when(other), "on-demand");

  // Only the memory, so that the draft still waits when the choice arrives.
  const first = await run(repositoryPublish, pathsOf(other), { confirm: true, only: "memory" });
  assert.equal(first.chosenElsewhere, "at-once");
  assert.equal(first.changes.length, 1);
  assert.deepEqual(await choices(other), ["at-once", 300_000]);
  assert.deepEqual((await own(other)).parts.get("preferences"), { look: "dark" });
  assert.equal(posts(user), 0);
  await run(postCreate, pathsOf(other), { text: "the next thing" });
  const next = await run(repositoryPublish, pathsOf(other), { atOnce: true });
  assert.equal(next.chosenElsewhere, undefined, "it is said once");
  assert.equal(posts(user), 2);

  // The other way: going back on the second is not undone by a later memory on the first.
  t.mock.timers.tick(5000);
  await onDemand(other);
  await sendMemory(other);
  t.mock.timers.tick(5000);
  await changeOwnMemory(user.me, user.identity, look("light"));
  await post(user, "just before");
  const last = await run(repositoryPublish, pathsOf(user), { atOnce: true });
  assert.equal(last.chosenElsewhere, "on-demand");
  assert.equal(posts(user), 3, "what was done before it was known goes out");
  assert.equal(await when(user), "on-demand");
  await assert.rejects(run(repositoryPublish, pathsOf(user), { atOnce: true }), /did not choose/);
  assert.equal(await when(otherComputer(user)), "on-demand");
});

test("a choice of this computer is kept when the memory of the other one is the later", async (t) => {
  const user = await setUpUser("brianKantor");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  await atOnce(user);
  await publish(user.me, user.keyFile);
  const other = otherComputer(user);
  t.mock.timers.tick(5000);
  await onDemand(user);
  t.mock.timers.tick(5000);
  await changeOwnMemory(other.me, other.identity, look("dark"));
  await publish(other.me, other.keyFile);
  t.mock.timers.tick(5000);
  const state = await sendMemory(user);
  assert.equal(state.chosenElsewhere, undefined);
  assert.equal(await when(user), "on-demand");
  assert.deepEqual((await own(user)).parts.get("preferences"), { look: "dark" });
  assert.equal(await when(otherComputer(user)), "on-demand");
});

test("values that two computers bring from before: on-demand and the smaller limit hold", async () => {
  const user = await setUpUser("brianKantor");
  const other = otherComputer(user);
  git(user.me, "config", WHEN, "on-demand");
  git(user.me, "config", LIMIT, "1000000");
  git(other.me, "config", WHEN, "at-once");
  git(other.me, "config", LIMIT, "300000");
  await publish(user.me, user.keyFile);
  await publish(other.me, other.keyFile);
  assert.deepEqual(await choices(other), ["on-demand", 300_000]);
  assert.equal(setting(other, WHEN), undefined);
  await post(user, "x");
  await publish(user.me, user.keyFile);
  assert.deepEqual(await choices(user), ["on-demand", 300_000]);
});

test("the command says once that a choice arrived, and a computer that is set up from the repository says nothing", async () => {
  const user = await setUpUser("brianKantor");
  const other = otherComputer(user);
  await atOnce(user);
  await publish(user.me, user.keyFile);
  await post(other, "a draft");
  const first = nntp2AsOther(other, "repository", "publish", "--yes");
  assert.equal(first.status, 0, first.err);
  assert.match(
    first.out,
    /You chose on another computer to publish at once.*"nntp2 repository set --publish on-demand"/,
  );
  assert.doesNotMatch(first.out, /under "Settings"/);
  assert.doesNotMatch(nntp2AsOther(other, "post", "create", "-m", "x").out, /another computer/);

  const me = path.join(tempDir("new"), "me");
  await initRepository(me, user.keyFile, { location: user.url });
  const fresh = { ...user, me };
  assert.equal(await when(fresh), "at-once", "it has the choice of the first");
  await post(fresh, "x");
  assert.equal((await run(repositoryPublish, pathsOf(fresh), { atOnce: true })).chosenElsewhere, undefined);
});

/** As `nntp2`, for a clone: the command looks for the key file in it. */
function nntp2AsOther(user: NewUser, ...args: string[]) {
  const at = path.join(user.me, path.basename(user.keyFile));
  if (!fs.existsSync(at)) {
    fs.copyFileSync(user.keyFile, at);
    fs.appendFileSync(path.join(user.me, ".git/info/exclude"), `\n${path.basename(user.keyFile)}\n`);
  }
  return nntp2(user, ...args);
}

test("a publish that is stopped still says that a choice arrived", async () => {
  const user = await setUpUser("brianKantor");
  const other = otherComputer(user);
  await atOnce(user);
  await publish(user.me, user.keyFile);
  const { id } = await post(other, "x");
  // A commit that waits has the host asked first, and the choice taken, before the posts are checked.
  git(other.me, "remote", "set-url", "--push", "origin", "/nowhere/at-all.git");
  await assert.rejects(publish(other.me, other.keyFile), /the push failed/);
  fs.appendFileSync(path.join(other.me, other.identity.publicKey, id, "1.txt"), "more");
  await assert.rejects(publish(other.me, other.keyFile), /nothing was published[^]*You chose on another computer/);
  assert.equal(await when(other), "at-once");
});

/** The files that the newest commit of the host changed, and how many commits it has. */
const sentLast = (user: NewUser) => ({
  files: git(user.url, "show", "--format=", "--name-only", "main").split("\n").filter(Boolean),
  commits: Number(git(user.url, "rev-list", "--count", "main")),
});

test("going back sends one commit with the memory alone, and everything else still waits", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity, url } = user;
  const memory = memoryPath(identity.publicKey);
  await atOnce(user);
  await publish(me, keyFile);
  const before = sentLast(user).commits;

  // A commit that did not arrive.
  const first = await post(user, "did not arrive");
  git(me, "remote", "set-url", "--push", "origin", "/nowhere/at-all.git");
  await assert.rejects(publish(me, keyFile), /the push failed/);
  git(me, "remote", "set-url", "--push", "origin", url);
  // A post and a profile that wait, with a handle that nobody is to see yet.
  const second = await post(user, "new");
  await updateOwnProfile(me, identity, { handle: "brian-later" });
  // Something wrong with a post stops nothing: none goes.
  const third = await post(user, "broken");
  fs.appendFileSync(path.join(me, identity.publicKey, third.id, "1.txt"), "more");

  await onDemand(user);
  const state = await sendMemory(user);
  assert.deepEqual(sentLast(user), { files: [memory], commits: before + 1 });
  assert.doesNotMatch(git(url, "log", "--format=%an %cn", "main"), /brian-later/);
  const waits = state.changes.map((c) => c.path).sort();
  const ids = [first, second, third].map(({ id }) => `${identity.publicKey}/${id}/1.txt`);
  assert.deepEqual(waits, [...ids, `${identity.publicKey}/profile.txt`].sort());
  assert.equal(state.unpushed, 0);
  assert.equal(await when(otherComputer(user)), "on-demand");

  fs.rmSync(path.join(me, identity.publicKey, third.id), { recursive: true });
  const { state: after } = await publish(me, keyFile);
  assert.deepEqual([after.changes, after.unpushed, posts(user)], [[], 0, 2]);
});

test("the same when the earlier commit did arrive, and when another computer published since", async (t) => {
  await t.test("it arrived", async () => {
    const user = await setUpUser("brianKantor");
    await atOnce(user);
    await publish(user.me, user.keyFile);
    const sent = git(user.me, "rev-parse", "origin/main").trim();
    await post(user, "arrived");
    await publish(user.me, user.keyFile);
    // As after a push that arrived and reported a failure.
    git(user.me, "update-ref", "refs/remotes/origin/main", sent);
    const { commits } = sentLast(user);
    await post(user, "waits");
    await onDemand(user);
    const state = await sendMemory(user);
    assert.deepEqual(sentLast(user), { files: [memoryPath(user.identity.publicKey)], commits: commits + 1 });
    assert.deepEqual([state.changes.length, state.unpushed, posts(user)], [1, 0, 1]);
  });
  await t.test("another computer published", async () => {
    const user = await setUpUser("brianKantor");
    await atOnce(user);
    await publish(user.me, user.keyFile);
    const other = otherComputer(user);
    const theirs = await post(other, "from the other one");
    await publish(other.me, other.keyFile);
    const { commits } = sentLast(user);
    await post(user, "waits");
    await onDemand(user);
    const state = await sendMemory(user);
    assert.deepEqual(sentLast(user), { files: [memoryPath(user.identity.publicKey)], commits: commits + 1 });
    assert.deepEqual([state.changes.length, state.unpushed, posts(user)], [1, 0, 1]);
    assert.ok(fs.existsSync(path.join(user.me, user.identity.publicKey, theirs.id)));
    assert.equal(await when(user), "on-demand");
  });
});

test("going back with no network keeps the choice, says so, exits with 0, and leaves with the next publish", async () => {
  const user = await setUpUser("brianKantor");
  await atOnce(user);
  await publish(user.me, user.keyFile);
  git(user.me, "remote", "set-url", "--push", "origin", "/nowhere/at-all.git");
  const off = nntp2(user, "repository", "set", "--publish", "on-demand");
  assert.equal(off.status, 0, off.err);
  assert.match(off.err, /Your other computers have not got your choice yet\. the push failed/);
  assert.doesNotMatch(off.out, /Published your choice/);
  assert.equal(await when(user), "on-demand");
  assert.equal(await when(otherComputer(user)), "at-once");
  const json = nntp2(user, "repository", "set", "--publish", "on-demand", "--json");
  assert.equal(json.status, 0);
  assert.match((JSON.parse(json.err) as { notPublished: string }).notPublished, /the push failed/);

  git(user.me, "remote", "set-url", "--push", "origin", user.url);
  await post(user, "x");
  await publish(user.me, user.keyFile);
  assert.equal(await when(otherComputer(user)), "on-demand");
  const again = nntp2(user, "repository", "set", "--publish", "on-demand");
  assert.match(again.out, /Published your choice, for your other computers\. Nothing that you wrote went with it\./);
  assert.deepEqual((await publishState(user.me, user.keyFile)).changes, []);
});

test("the memory alone needs a yes and a profile that is out, and takes nothing else", async () => {
  const user = await newUser("brianKantor");
  await assert.rejects(sendMemory(user), /publish your profile first/);
  assert.throws(() => repositoryPublish.input({ only: "memory" }), /"confirm": true/);
  assert.throws(() => repositoryPublish.input({ confirm: true, only: "memory", shown: "x" }), /not both/);
  const asked = nntp2(user, "repository", "publish", "--only", "memory");
  assert.equal(asked.status, 2);
  assert.match(asked.out, /your private memory, and nothing else/);
});

test("a wrong branch, a wrong place and a memory that cannot be used each stop the memory alone, with the reason", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity } = user;
  await onDemand(user);
  const { commits } = sentLast(user);
  await assert.rejects(publishMemory(me, keyFile, "try"), /your private memory was not published:[^]*try/);

  await moveOwnProfile(me, identity, "https://example.com/elsewhere.git");
  await assert.rejects(publishMemory(me, keyFile), /your private memory was not published:[^]*example\.com\/elsewhere/);
  await moveOwnProfile(me, identity, user.url);

  fs.writeFileSync(path.join(me, memoryPath(identity.publicKey)), "not a memory");
  await assert.rejects(
    publishMemory(me, keyFile),
    /your private memory was not published: Your private memory cannot be used/,
  );
  assert.equal(sentLast(user).commits, commits);
});

test("a choice made after the clock was set back is still later than the one it replaces", async (t) => {
  const user = await setUpUser("brianKantor");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  await atOnce(user);
  const old = new Map([["publishing", await partOf(user)]]);
  t.mock.timers.setTime(CLOCK - 3_600_000);
  await onDemand(user);
  const now = (await own(user)).parts;
  assert.equal(publishesIn(withLaterChoices(old, now, old)), "on-demand");
});

test("replacing a memory that does not open brings nothing back from git's settings", async () => {
  const user = await setUpUser("brianKantor");
  git(user.me, "config", WHEN, "at-once");
  fs.writeFileSync(path.join(user.me, memoryPath(user.identity.publicKey)), "not a memory");
  await changeOwnMemory(user.me, user.identity, look("dark"), { replace: true });
  assert.equal(await when(user), "on-demand");
  assert.equal(setting(user, WHEN), undefined);
});

/** A memory as another computer publishes it, saved at `time` with a choice made then. */
const from = ({ identity }: NewUser, time: number, value: string, theme: string) => {
  const saved = new Date(time).toISOString();
  const parts: Parts = new Map([["publishing", { when: { value, chosen: saved } }]]);
  return writeMemory(identity, { saved, parts: look(theme)(parts) });
};

test("taking a choice does not make the rest of the memory later", async (t) => {
  const user = await setUpUser("brianKantor");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  await changeOwnMemory(user.me, user.identity, look("mine"));
  const themeOf = async () => (await own(user)).parts.get("preferences");
  t.mock.timers.tick(60_000);
  await keepLaterMemory(user.me, user.identity, await from(user, CLOCK - 1000, "at-once", "earlier"));
  assert.deepEqual([await when(user), await themeOf()], ["at-once", { look: "mine" }]);
  // Later than what the user changed here, and earlier than when the choice was taken.
  await keepLaterMemory(user.me, user.identity, await from(user, CLOCK + 30_000, "at-once", "later"));
  assert.deepEqual(await themeOf(), { look: "later" });
});

test("a choice that arrives is news against what held here, and none once the user chooses", async () => {
  const user = await setUpUser("brianKantor");
  const key = user.identity.publicKey;
  // With no memory "on-demand" held, whatever git's settings say. Another clone, for which no memory was read before.
  const other = otherComputer(user);
  fs.rmSync(path.join(other.me, memoryPath(key)));
  git(other.me, "config", WHEN, "at-once");
  assert.equal(await when(other), "on-demand");
  await keepLaterMemory(other.me, other.identity, await from(user, CLOCK, "at-once", "x"));
  assert.equal(choiceArrived(other.me, key), "at-once");
  assert.equal(choiceArrived(other.me, key), undefined);

  await onDemand(user);
  await keepLaterMemory(user.me, user.identity, await from(user, CLOCK, "at-once", "x"));
  await onDemand(user);
  assert.equal(choiceArrived(user.me, key), undefined);
});

/** A user whose other computer has a commit that did not arrive, and has not got the choice of "at once" yet. */
async function withWaitingCommit() {
  const user = await setUpUser("brianKantor");
  const other = otherComputer(user);
  await post(other, "did not arrive");
  git(other.me, "remote", "set-url", "--push", "origin", "/nowhere/at-all.git");
  await assert.rejects(publish(other.me, other.keyFile), /the push failed/);
  await atOnce(user);
  await publish(user.me, user.keyFile);
  return { user, other };
}

test("a discard says that it brought a choice, also when it then stops", async () => {
  const { other } = await withWaitingCommit();
  const { hash } = await run(repositoryChanges, pathsOf(other));
  const state = await run(repositoryDiscard, pathsOf(other), { confirm: true, shown: hash });
  assert.equal(state.chosenElsewhere, "at-once");
  assert.equal(await when(other), "at-once");

  const { other: second } = await withWaitingCommit();
  await assert.rejects(discard(second.me, second.keyFile, "something else"), /nothing was discarded/);
  assert.equal(choiceNotTold(), "at-once", "for a command to say");
  assert.equal(choiceNotTold(), undefined);
});

test("a file that both changed waits after a publish of the memory alone, and is said to", async () => {
  const user = await setUpUser("brianKantor");
  const other = otherComputer(user);
  await updateOwnProfile(user.me, user.identity, { bio: "from the first" });
  await publish(user.me, user.keyFile);
  await updateOwnProfile(other.me, other.identity, { bio: "from the other" });
  const { state } = await publishMemory(other.me, other.keyFile);
  assert.match(state.warnings.join("\n"), /What this computer has goes out with your next publish/);
  assert.equal(state.changes.length, 1);
});

/** The user after they went back on the first computer. The other one still has "at once". */
async function wentBack() {
  const user = await setUpUser("brianKantor");
  await atOnce(user);
  await publish(user.me, user.keyFile);
  const other = otherComputer(user);
  await onDemand(user);
  await sendMemory(user);
  return other;
}

test("a command with --json, and one that changed nothing, say that a choice arrived", async () => {
  const json = nntp2AsOther(await wentBack(), "post", "create", "-m", "x", "--json");
  assert.equal(json.status, 0, json.err);
  assert.doesNotThrow(() => JSON.parse(json.out) as unknown);
  assert.deepEqual(JSON.parse(json.err), { chosenElsewhere: "on-demand" });

  const other = await wentBack();
  const { ref } = await post(other, "x").then(({ id }) => ({ ref: `${other.identity.publicKey}/${id}/1` }));
  const none = nntp2AsOther(other, "reaction", "remove", ref, "👍");
  assert.equal(none.status, 0, none.err);
  assert.doesNotMatch(none.out, /Published/);
  assert.match(none.err, /warning: You chose on another computer to press "Publish" yourself/);
});

test("going back that loses against a later choice says that it was not kept, and does not say it was published", async () => {
  const user = await setUpUser("brianKantor");
  const other = otherComputer(user);
  await atOnce(user);
  await publish(user.me, user.keyFile);
  // The clock of the first is ahead, so what the other chooses now has the earlier time.
  const ahead = await from(user, CLOCK, "at-once", "x");
  fs.writeFileSync(path.join(user.me, memoryPath(user.identity.publicKey)), ahead);
  await publish(user.me, user.keyFile);
  const { status, out, err } = nntp2AsOther(other, "repository", "set", "--publish", "on-demand");
  assert.equal(status, 0, err);
  assert.match(out, /Your choice was not kept, because one that you made on another computer has a later time/);
  assert.match(out, /You chose on another computer to publish at once, so that holds here too/);
  assert.doesNotMatch(out, /Published your choice/);
  assert.equal(await when(other), "at-once");
});
