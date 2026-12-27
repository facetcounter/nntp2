/** Moving your own repository: what reaches which place, what stops a move, and what a reader is told. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { shellHere } from "../src/files.ts";
import { addressWord, inTurnLines, shellWord } from "../src/shell.ts";
import { root } from "../src/config.ts";
import { keepBeforeMove, setOrigin } from "../src/git.ts";
import { writeOwnPost } from "../src/own/items.ts";
import { moveRepository } from "../src/own/move.ts";
import { profilePath, readOwnProfile } from "../src/own/profile.ts";
import { publish } from "../src/own/publish.ts";
import { connectionCreate, connectionMove, connectionPull } from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { identityShow } from "../src/verbs/identity.ts";
import { repositoryChanges, repositoryMove, repositoryPublish } from "../src/verbs/repository.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { git, setUpUser, tempDir } from "./helpers.ts";

// An address from a profile is read only over HTTPS. This lets git read the bare repositories that stand in here.
const allowPaths = path.join(tempDir("git"), "config");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
const before = process.env["GIT_CONFIG_GLOBAL"];
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;
after(() => {
  if (before === undefined) delete process.env["GIT_CONFIG_GLOBAL"];
  else process.env["GIT_CONFIG_GLOBAL"] = before;
});

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

/** An empty bare repository, for someone to move to. */
function newPlace(branch = "main"): string {
  const url = tempDir("place");
  git(url, "init", "-q", "--bare", "-b", branch);
  return url;
}

async function person(handle: string) {
  const user = await setUpUser(handle);
  const paths: Paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const publicKey = user.identity.publicKey;
  return {
    ...user,
    paths,
    publicKey,
    post: (text: string) => writeOwnPost(user.me, user.identity, { text, images: [] }),
    publish: async () => (await publish(user.me, user.keyFile)).state,
    /** What follows a change to the profile. */
    profileOut: () => run(repositoryPublish, paths, { confirm: true, only: "profile" }),
    location: async () => (await readOwnProfile(user.me, publicKey))!.location,
    /** All that a refused move must leave alone. */
    state: () => [
      fs.readFileSync(profilePath(user.me, publicKey), "utf8"),
      fs.readFileSync(path.join(user.me, ".git/config"), "utf8"),
      git(user.me, "for-each-ref"),
    ],
  };
}

const tip = (url: string) => git(url, "rev-parse", "main").trim();
const files = (url: string) => git(url, "ls-tree", "-r", "--name-only", "main");
const commits = (url: string) => git(url, "rev-list", "--all", "--count").trim();
const away = (url: string) => {
  fs.renameSync(url, `${url}-gone`);
  return () => fs.renameSync(`${url}-gone`, url);
};
const refused = (work: Promise<unknown>, why: RegExp) =>
  assert.rejects(work, (e) => e instanceof Refused && why.test(e.message));

test("Phil moves, Brian is told and follows, and nobody misses a post until the move ends", async () => {
  const [phil, brian] = [await person("philLapsley"), await person("brianKantor")];
  await run(connectionCreate, phil.paths, { location: brian.url });
  await run(connectionCreate, brian.paths, { location: phil.url, alias: "phil" });
  await brian.profileOut();
  await run(connectionPull, phil.paths);

  const place = newPlace();
  const moved = await run(repositoryMove, phil.paths, { location: place });
  assert.deepEqual([moved.location, moved.moving?.from, moved.moving?.told], [place, phil.url, false]);
  assert.deepEqual(moved.moving!.stillThere, [{ publicKey: brian.publicKey, name: "brianKantor" }]);
  assert.equal(await phil.location(), place);
  assert.equal((await phil.profileOut()).moving?.behind, false);
  assert.equal((await run(identityShow, phil.paths)).moving!.told, true);
  assert.equal(tip(place), tip(phil.url));

  await phil.post("to both");
  await phil.publish();
  assert.equal(tip(place), tip(phil.url));

  assert.equal((await run(feedShow, brian.paths)).moved, undefined, "nothing was fetched yet");
  await run(connectionPull, brian.paths);
  const feed = await run(feedShow, brian.paths);
  assert.deepEqual(
    [feed.threads[0]!.item!.text, feed.moved],
    ["to both", ["phil"]],
    "someone who does nothing sees it",
  );
  await run(connectionMove, brian.paths, { name: "phil" });
  assert.equal((await run(feedShow, brian.paths)).moved, undefined);
  await brian.profileOut();

  // Brian is on Phil's list until Phil fetches, and ending the move names them.
  const asked = await run(repositoryMove, phil.paths, { finish: true });
  assert.match(asked.question!, /these still read you there: brianKantor\. Stop/);
  assert.ok(asked.moving);
  await run(connectionPull, phil.paths);
  assert.deepEqual((await run(identityShow, phil.paths)).moving!.stillThere, []);
  const done = await run(repositoryMove, phil.paths, { finish: true });
  assert.deepEqual([done.question, done.moving, done.location], [undefined, undefined, place]);

  const old = tip(phil.url);
  await phil.post("only new");
  await phil.publish();
  assert.deepEqual([tip(phil.url), tip(place) === old], [old, false]);
  await run(connectionPull, brian.paths);
  const { threads } = await run(feedShow, brian.paths);
  assert.deepEqual([threads[0]!.item!.text, threads[0]!.item!.name], ["only new", "phil"]);
  await refused(run(repositoryMove, phil.paths, { finish: true }), /you are not moving/);
});

test("a move sends nothing that was not published: no commit that a push left behind, and no file", async () => {
  const phil = await person("philLapsley");
  await phil.post("out");
  await phil.publish();
  const published = tip(phil.url);
  const held = await phil.post("committed");
  const back = away(phil.url);
  await assert.rejects(phil.publish(), /the push failed/);
  back();
  const saved = await phil.post("saved");

  const place = newPlace();
  await run(repositoryMove, phil.paths, { location: place });
  assert.equal(tip(place), published);
  for (const { id } of [held, saved]) assert.ok(!files(place).includes(id));
  const state = await run(repositoryChanges, phil.paths);
  assert.deepEqual([state.unpushed, state.problems], [1, []], "it still waits");
});

test("a move that cannot be made changes nothing here", async (t) => {
  const phil = await person("philLapsley");
  const brian = await person("brianKantor");
  const readOnly = newPlace();
  fs.writeFileSync(path.join(readOnly, "hooks/pre-receive"), "#!/bin/sh\necho no >&2\nexit 1\n", { mode: 0o755 });
  const cases: [string, unknown, RegExp][] = [
    ["nothing there", { location: path.join(tempDir("x"), "gone") }, /nobody could read you at/],
    ["it takes no push", { location: readOnly }, /could not publish to .*nothing was changed/],
    ["someone else's content", { location: brian.url }, /has something else in it/],
    ["the pushes go to another place", { location: newPlace(), push: newPlace() }, /do not get what you published/],
    ["another default branch", { location: newPlace("trunk") }, /its default branch is main/],
    ["the same address", { location: phil.url }, /at that address already/],
    ["nothing to end", { finish: true }, /you are not moving/],
  ];
  for (const [name, given, why] of cases) {
    await t.test(name, async () => {
      const was = phil.state();
      await refused(run(repositoryMove, phil.paths, given), why);
      assert.deepEqual(phil.state(), was);
    });
  }
  await refused(run(repositoryMove, { ...phil.paths, branch: "try-1" }, { location: newPlace() }), /branch setting/);
  for (const given of [{}, { location: "a b" }, { location: "x", finish: true }, { push: "x" }, { to: "x" }]) {
    assert.throws(() => repositoryMove.input(given), Refused, JSON.stringify(given));
  }
  assert.equal(commits(brian.url), "1", "nothing was written there");
});

test("a move that was stopped at any point can be run again", async (t) => {
  for (const [name, stopAt] of [
    ["after the push", 1],
    ["after the old address was kept", 2],
    ["after the new address was set", 3],
  ] as const) {
    await t.test(name, async () => {
      const phil = await person("philLapsley");
      const place = newPlace();
      const commit = git(phil.me, "rev-parse", "HEAD").trim();
      git(phil.me, "push", "-q", place, "HEAD:main");
      if (stopAt > 1) await keepBeforeMove(phil.me, commit);
      if (stopAt > 2) {
        await setOrigin(phil.me, { location: place });
        await refused(phil.profileOut(), /was cut short.*nntp2 repository move/);
      }
      const { moving } = await run(repositoryMove, phil.paths, { location: place });
      assert.deepEqual([moving?.from, await phil.location()], [phil.url, place]);
      await phil.profileOut();
      assert.equal(tip(place), tip(phil.url));
      await refused(run(repositoryMove, phil.paths, { location: place }), /at that address already/);
    });
  }
});

test("a publish works when the old place is gone, and brings it up to date when it is back", async () => {
  const phil = await person("philLapsley");
  const place = newPlace();
  await run(repositoryMove, phil.paths, { location: place });
  const back = away(phil.url);
  const state = await phil.profileOut();
  assert.deepEqual([state.unpushed, state.moving], [0, { from: phil.url, to: place, behind: true }]);
  assert.match(state.warnings.join("\n"), /does not have all that you published[^]*--finish[^]*The old place: /);

  const question = /never got your new address/;
  assert.match((await run(repositoryMove, phil.paths, { finish: true })).question!, question);
  await refused(run(repositoryMove, phil.paths, { location: newPlace() }), /End that first/);

  back();
  const waiting = await run(repositoryChanges, phil.paths);
  assert.deepEqual([waiting.changes, waiting.unpushed, waiting.moving!.behind], [[], 0, true]);
  const after = await run(repositoryPublish, phil.paths, { confirm: true, shown: waiting.hash });
  assert.deepEqual([after.moving!.behind, after.warnings], [false, []]);
  assert.equal(tip(phil.url), tip(place));

  // A host that is gone for good: the yes is enough.
  away(phil.url);
  assert.equal((await run(repositoryMove, phil.paths, { finish: true, confirm: true })).moving, undefined);
  assert.equal((await phil.profileOut()).moving, undefined);
});

test("moving back to the first place works once the move has ended", async () => {
  const phil = await person("philLapsley");
  const place = newPlace();
  await run(repositoryMove, phil.paths, { location: place });
  await phil.profileOut();
  await run(repositoryMove, phil.paths, { finish: true });
  await phil.post("while away");
  await phil.publish();

  const { moving } = await run(repositoryMove, phil.paths, { location: phil.url });
  assert.equal(moving!.from, place);
  await phil.profileOut();
  assert.deepEqual([await phil.location(), tip(phil.url)], [phil.url, tip(place)]);

  // Someone who reads the place in between is led back.
  const brian = await person("brianKantor");
  await run(connectionCreate, brian.paths, { location: place });
  await run(connectionMove, brian.paths, { name: "philLapsley" });
  const line = (await readOwnProfile(brian.me, brian.publicKey))!.connections[0]!;
  assert.equal(line.location, phil.url);
});

test("the address to push to moves with the one that people read, in both directions", async () => {
  const phil = await person("philLapsley");
  const link = path.join(tempDir("link"), "push.git");
  fs.symlinkSync(phil.url, link, "junction");
  git(phil.me, "remote", "set-url", "--push", "origin", link);
  const place = newPlace();
  await run(repositoryMove, phil.paths, { location: place });
  const config = (name: string) =>
    spawnSync("git", ["-C", phil.me, "config", name], { encoding: "utf8" }).stdout.trim();
  assert.deepEqual([config("remote.origin.pushurl"), config("remote.nntp2-before-move.pushurl")], ["", link]);
  await phil.profileOut();
  assert.equal(tip(phil.url), tip(place));
});

test("the user's other computer is told where they went, and works again after the commands it gives", async () => {
  const phil = await person("philLapsley");
  const other = path.join(tempDir("other"), "me");
  git(path.dirname(other), "clone", "-q", phil.url, other);
  const key = path.join(tempDir("key"), "identity.key");
  fs.copyFileSync(phil.keyFile, key);
  const place = newPlace();
  await run(repositoryMove, phil.paths, { location: place });
  await phil.profileOut();

  await writeOwnPost(other, phil.identity, { text: "from the other one", images: [] });
  await assert.rejects(publish(other, key), (e: Error) => {
    assert.match(e.message, /You moved to .* on another computer/);
    const commands = [
      `cd ${shellWord(other, shellHere())}`,
      `git remote set-url origin ${addressWord(place, shellHere())}`,
      `git checkout HEAD -- ${phil.publicKey}/private-memory.txt`,
      "git pull --rebase",
    ];
    assert.ok(e.message.includes(inTurnLines(commands, shellHere())), e.message);
    return true;
  });
  // Fetched from the old place, the profile says that this one publishes to the wrong address.
  git(other, "pull", "-q", "--rebase", "-X", "theirs");
  await assert.rejects(publish(other, key), /Your profile says that you publish at/);
  git(other, "remote", "set-url", "origin", place);
  git(other, "pull", "-q", "--rebase");
  const { state } = await publish(other, key);
  assert.deepEqual([state.problems, state.unpushed], [[], 0]);

  // The first computer does not have that, so a move from it would leave the post behind.
  await run(repositoryMove, phil.paths, { finish: true, confirm: true });
  await refused(
    run(repositoryMove, phil.paths, { location: newPlace() }),
    /the move would leave it behind.*\ncd .*( &&\n|; if \(\$\?\) { )git checkout HEAD -- .*( &&\n|; if \(\$\?\) { )git pull --rebase/,
  );
});

test("an origin that was changed by hand stops a publish, until the move is made properly", async () => {
  const phil = await person("philLapsley");
  const place = newPlace();
  await run(repositoryMove, phil.paths, { location: place });
  await phil.profileOut();
  await run(repositoryMove, phil.paths, { finish: true });
  git(phil.me, "remote", "set-url", "origin", phil.url);
  const { problems } = await run(repositoryChanges, phil.paths);
  assert.ok(problems[0]!.includes(`"nntp2 repository move ${addressWord(phil.url, shellHere())}"`), problems[0]);
  await run(repositoryMove, phil.paths, { location: phil.url });
  assert.deepEqual((await run(repositoryChanges, phil.paths)).problems, []);
});

test("a move waits for nobody else's: an address that changed while it ran is left alone", async () => {
  const phil = await person("philLapsley");
  const [one, two] = [newPlace(), newPlace()];
  const done = await Promise.allSettled(
    [one, two].map((location) => moveRepository(phil.me, phil.identity, { location })),
  );
  assert.equal(done.filter((d) => d.status === "fulfilled").length, 1);
  const place = done[0]!.status === "fulfilled" ? one : two;
  assert.deepEqual([await phil.location(), git(phil.me, "config", "remote.origin.url").trim()], [place, place]);
});

test("the command asks before it moves, says both places, and ends with who is left", async () => {
  const [phil, brian] = [await person("philLapsley"), await person("brianKantor")];
  await run(connectionCreate, phil.paths, { location: brian.url });
  await run(connectionCreate, brian.paths, { location: phil.url });
  await brian.profileOut();
  await run(connectionPull, phil.paths);
  const nntp2 = ({ paths }: typeof phil, ...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
      env: {
        ...process.env,
        NNTP2_ME_DIR: paths.meDir,
        NNTP2_KEY_FILE: paths.keyFile,
        NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
      },
      input: "",
      encoding: "utf8",
    });
    return { status, out: stdout, err: stderr };
  };
  const place = newPlace();
  const was = phil.state();
  assert.equal(nntp2(phil, "repository", "move", place).status, 2, "no terminal to ask in");
  assert.equal(nntp2(phil, "repository", "move", place, "--json").status, 2);
  assert.deepEqual(phil.state(), was);

  const moved = nntp2(phil, "repository", "move", place, "--yes");
  assert.equal(moved.status, 0, moved.err);
  assert.ok(moved.out.includes(`You publish at ${place} now, and at ${phil.url} too`), moved.out);
  assert.match(moved.out, /Published\.$/m);
  assert.match(nntp2(phil, "identity", "show").out, /still reading you at the old place: brianKantor/);

  const line = /^philLapsley has moved, and will stop publishing where you read them\. To read them there, run: nntp2/m;
  assert.match(nntp2(brian, "connection", "pull").out, line);
  assert.match(nntp2(brian, "feed", "show").out, line);

  const ended = nntp2(phil, "repository", "move", "--finish");
  assert.equal(ended.status, 1);
  assert.match(ended.err, /nothing was changed\. .*brianKantor.* Pass --yes/);
  const yes = nntp2(phil, "repository", "move", "--finish", "--yes");
  assert.equal(yes.status, 0, yes.err);
  assert.match(yes.out, /Leave the old place as it is/);
  assert.doesNotMatch(yes.out, /Published/);
});
