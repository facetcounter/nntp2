/** Every verb: what it gives and refuses, and that its command and its route are two ways to the same thing. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test } from "node:test";
import { handleApi } from "../app/api.ts";
import { api } from "../app/web/api.ts";
import { root } from "../src/config.ts";
import { appCheck, appShow, appUpdate } from "../src/verbs/app.ts";
import {
  connectionCreate,
  connectionEdit,
  connectionFind,
  connectionList,
  connectionMove,
  connectionPull,
  connectionRemove,
  connectionShow,
  connectionTroubleshoot,
} from "../src/verbs/connection.ts";
import { feedSearch, feedShow } from "../src/verbs/feed.ts";
import { fileGet, fileRemove } from "../src/verbs/file.ts";
import { ghostCheck, ghostFind, ghostList, ghostPreview } from "../src/verbs/ghost.ts";
import { groupList, groupPull, groupResume, groupSet, groupStop } from "../src/verbs/group.ts";
import { messageCreate } from "../src/verbs/message.ts";
import { motionCreate, motionList, motionPull } from "../src/verbs/motion.ts";
import { resultCreate } from "../src/verbs/result.ts";
import { voteCreate } from "../src/verbs/vote.ts";
import { identityCreate, identitySet, identityShow } from "../src/verbs/identity.ts";
import { VERBS } from "../src/verbs/index.ts";
import { MAX_TEXT } from "../src/verbs/input.ts";
import { itemEdit, itemFind, itemRemove } from "../src/verbs/item.ts";
import { answerCreate, answerRemove } from "../src/verbs/answer.ts";
import { eventCancel, eventCreate, eventList } from "../src/verbs/event.ts";
import { offerCreate, offerEdit, offerList } from "../src/verbs/offer.ts";
import { photoCreate } from "../src/verbs/photo.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate, reactionRemove } from "../src/verbs/reaction.ts";
import { acknowledgementCreate, acknowledgementRemove } from "../src/verbs/acknowledgement.ts";
import { trustmarkCreate, trustmarkRemove } from "../src/verbs/trustmark.ts";
import { writeItem } from "../src/item.ts";
import { formatRef, parseRef } from "../src/ref.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { loadKeyFile } from "../src/own/keyfile.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import {
  repositoryChanges,
  repositoryCreate,
  repositoryDiscard,
  repositoryInit,
  repositoryMove,
  repositoryPublish,
  repositorySet,
  repositoryTest,
  repositoryUpgrade,
  repositoryVerify,
} from "../src/verbs/repository.ts";
import { methodOf, NotFound, type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { repositoryConnect } from "../src/verbs/connect.ts";
import { bucketList } from "../src/verbs/bucket.ts";
import { guestCode, guestCreate, guestList, guestRemove, guestStop } from "../src/verbs/guest.ts";
import { hostingCreate, hostingRemove, hostingShow } from "../src/verbs/hosting.ts";
import { repositoryJoin } from "../src/verbs/join.ts";
import { signInFind, signInList, signInSet } from "../src/verbs/signin.ts";
import { tagList } from "../src/verbs/tag.ts";
import { FORMAT } from "../src/signed.ts";
import { profilePath, readOwnProfile, writeOwnProfile } from "../src/own/profile.ts";
import type { Connection } from "../src/profile.ts";
import {
  emptyRepo,
  git,
  newUser,
  type NewUser,
  notOnWindows,
  ownCode,
  publishedUser,
  remoteFiles,
  running,
  signedAt,
  tempDir,
  setUpUser,
} from "./helpers.ts";
import { greyPng, IMAGES, SVG } from "./images.ts";
import { memorySet, memoryShow } from "../src/verbs/memory.ts";
import { bytesOf, noise } from "./pictures.ts";
import type { Signed } from "../src/views.ts";

/** Checks `given` and runs the verb on it, as a command and a route do. */
const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

/** The input of `repository publish`, for someone who was shown what there is now. */
const shownNow = async (paths: Paths) => ({ confirm: true, shown: (await run(repositoryChanges, paths)).hash });
const publishShown = async (paths: Paths) => run(repositoryPublish, paths, await shownNow(paths));

const asPaths = ({ me, keyFile, url, identity }: NewUser) => ({
  paths: { meDir: me, keyFile, connectionsDir: tempDir("connections") },
  url,
  identity,
});

/** A user who is set up: their profile is published, and nothing else. */
const ready = async (handle: string) => asPaths(await setUpUser(handle));

/** A user whose profile is saved, with nothing published yet. */
const saved = async (handle: string) => asPaths(await newUser(handle));

const SOMEONE = `${"a".repeat(64)}/${"b".repeat(32)}`;
const base64 = (bytes: Uint8Array | string) => Buffer.from(bytes).toString("base64");

/** Asserts that the verb refuses each input before it does anything. */
function refusesInputs(verb: Verb, ...inputs: unknown[]): void {
  for (const given of inputs) assert.throws(() => verb.input(given), Refused, JSON.stringify(given)?.slice(0, 80));
}

test("setting up goes from no repository to ready, and each step is refused out of order", async () => {
  const meDir = path.join(tempDir("ws"), "me");
  const paths = { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  const url = tempDir("remote");
  git(url, "init", "-q", "--bare");

  assert.equal((await run(identityShow, paths)).stage, "no-repo");
  await assert.rejects(run(identityCreate, paths), /nntp2 repository create <handle>-nntp2/);
  await assert.rejects(run(identitySet, paths, { handle: "brianKantor" }), /nntp2 repository create <handle>-nntp2/);
  refusesInputs(repositoryInit, {}, { location: " " }, { location: 1 }, null, "x");
  await assert.rejects(run(repositoryInit, paths, { location: path.join(url, "nope") }), Refused);
  assert.equal((await run(repositoryInit, paths, { location: ` ${url} ` })).stage, "no-key");
  await assert.rejects(run(repositoryInit, paths, { location: url }), /already a git repository whose origin is/);

  await assert.rejects(run(identitySet, paths, { handle: "brianKantor" }), /nntp2 identity create/);
  assert.equal((await run(identityCreate, paths)).stage, "no-profile");
  await assert.rejects(run(identityCreate, paths), /already exists/);

  for (const verb of [connectionList, connectionPull, feedShow, repositoryVerify] as Verb[]) {
    await assert.rejects(run(verb, paths), /nntp2 identity set --handle/);
  }
  refusesInputs(identitySet, {}, { handle: 1 }, { bio: null });
  await assert.rejects(run(identitySet, paths, { handle: ".bad" }), Refused);
  const status = await run(identitySet, paths, { handle: "brianKantor" });
  assert.deepEqual([status.stage, status.profile?.handle, status.profile?.bio], ["not-published", "brianKantor", ""]);
  assert.equal((await run(identitySet, paths, { bio: "Hello" })).profile?.handle, "brianKantor", "the handle stays");
  await run(repositoryPublish, paths, { confirm: true, only: "profile" });
  assert.equal((await run(identityShow, paths)).stage, "ready");
  assert.equal((await run(identityShow, { ...paths, branch: "try" })).branch, "try");
});

/**
 * Puts a stand-in for `gh` first on the path while `use` runs. GitHub is then
 * a directory of bare repositories, and nothing reaches the real one.
 */
async function withGitHub(use: (github: { dir: string; calls: () => string }) => Promise<void>): Promise<void> {
  const dir = tempDir("github");
  const bin = tempDir("bin");
  const log = path.join(bin, "log");
  fs.writeFileSync(log, "");
  // `private` and `signed-out` are files that a test makes to have it answer that way.
  const script = `#!/bin/bash
    echo "$*" >> '${log}'
    [ -e '${bin}/signed-out' ] && { echo "To get started with GitHub CLI, please run:  gh auth login" >&2; exit 4; }
    case "$1 $2" in
      "api user") echo facetcounter-test ;;
      "config get") echo ssh ;;
      "repo create") git init -q --bare -b main "${dir}/$3" ;;
      "repo view")
        [ -d "${dir}/$3" ] || { echo "GraphQL: Could not resolve to a Repository with the name '$3'. (repository)" >&2; exit 1; }
        v=PUBLIC; [ -e '${bin}/private' ] && v=PRIVATE
        echo "{\\"url\\":\\"https://example.com/$3\\",\\"sshUrl\\":\\"${dir}/$3\\",\\"visibility\\":\\"$v\\"}" ;;
    esac`;
  fs.writeFileSync(path.join(bin, "gh"), script, { mode: 0o755 });
  const before = process.env["PATH"];
  process.env["PATH"] = `${bin}:${before}`;
  try {
    await use({ dir: bin, calls: () => fs.readFileSync(log, "utf8") });
  } finally {
    process.env["PATH"] = before;
  }
}

/** Paths for someone who has not set anything up. */
function nobody(): Paths {
  const meDir = path.join(tempDir("ws"), "me");
  return { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
}

test(
  "repository create makes the repository on GitHub and clones it, and uses one that is there",
  notOnWindows("the stand-in for gh is a bash script"),
  async () => {
    refusesInputs(repositoryCreate, {}, { name: "" }, { name: "a b" }, { name: "someone/else" }, { name: "--public" });
    // A host that nntp2 cannot make a repository on is refused before anything is sent.
    refusesInputs(
      repositoryCreate,
      { name: "x-nntp2", host: "gitlab.com" },
      { name: "x-nntp2", host: "github.com.evil" },
    );
    await withGitHub(async ({ calls }) => {
      const paths = nobody();
      const name = "brianKantor-nntp2";
      const made = await run(repositoryCreate, paths, { name: ` ${name} ` });
      assert.deepEqual([made.created, made.stage, made.host], [true, "no-key", "GitHub"]);
      assert.match(made.location!, /\/facetcounter-test\/brianKantor-nntp2$/, "in the account that is signed in");
      assert.match(calls(), /^repo create facetcounter-test\/brianKantor-nntp2 --public /m);
      await run(identityCreate, paths);
      await run(identitySet, paths, { handle: "brian" });
      await publishShown(paths);

      // The same person on another computer, or after the clone failed. The handle and the name differ, and that is fine.
      const before = calls().length;
      const again = nobody();
      const found = nntp2(again, "repository", "create", name, "--yes");
      assert.equal(found.status, 0, found.err);
      assert.match(found.out, /GitHub has .* already/);
      assert.doesNotMatch(calls().slice(before), /repo create/);
      assert.equal(fs.readdirSync(again.meDir).filter((n) => /^[0-9a-f]{64}$/.test(n)).length, 1);

      const second = await run(repositoryCreate, again, { name: "other" }).catch((e: unknown) => e);
      assert.match((second as Refused).message, /already a git repository/);
      assert.doesNotMatch(calls(), /other/, "GitHub is not asked when there is nowhere to clone to");
    });
  },
);

test(
  "repository create asks before it uses a repository that holds an identity",
  notOnWindows("the stand-in for gh is a bash script"),
  async () => {
    const name = "brianKantor-nntp2";
    const key = "a".repeat(64);
    refusesInputs(repositoryCreate, { name, confirm: true }, { name, confirm: true, shown: "yes" });
    await withGitHub(async () => {
      const first = nobody();
      const { location } = await run(repositoryCreate, first, { name });
      const empty = nobody();
      const none = await run(repositoryCreate, empty, { name });
      assert.deepEqual([none.stage, none.question], ["no-key", undefined], "an empty one asks nothing");
      const { publicKey } = await run(identityCreate, first);
      await run(identitySet, first, { handle: "brianKantor" });
      await publishShown(first);

      const paths = nobody();
      const left = () => fs.readdirSync(path.dirname(paths.meDir));
      for (const input of [{ name }, { name, confirm: true, shown: key }, { name, shown: publicKey }]) {
        const asked = await run(repositoryCreate, paths, input);
        assert.deepEqual([asked.stage, asked.created], ["no-repo", false]);
        assert.deepEqual(asked.existing, { repository: `facetcounter-test/${name}`, publicKey });
        assert.ok(asked.question!.includes(publicKey!));
        assert.deepEqual(left(), [], "no me/, and no clone beside it");
      }

      const quiet = nntp2(paths, "repository", "create", name);
      assert.equal(quiet.status, 1);
      assert.match(quiet.err, /nothing was changed\. There is already an identity at .* Pass --yes/);
      assert.ok(quiet.err.includes(publicKey!));
      const json = nntp2(paths, "repository", "create", name, "--json");
      assert.equal(json.status, 1);
      assert.equal((JSON.parse(json.out) as { existing: { publicKey: string } }).existing.publicKey, publicKey);
      assert.deepEqual(left(), []);

      const another = await run(repositoryCreate, paths, { name: "philLapsley-nntp2" });
      assert.deepEqual([another.stage, another.created, another.committedKey], ["no-key", true, undefined]);

      const yes = await run(repositoryCreate, nobody(), { name, confirm: true, shown: publicKey });
      assert.deepEqual([yes.stage, yes.committedKey, yes.location], ["no-key", publicKey, location]);
      const byJson = nntp2(nobody(), "repository", "create", name, "--yes", "--json");
      assert.equal(byJson.status, 0, byJson.err);
      assert.equal((JSON.parse(byJson.out) as { committedKey: string }).committedKey, publicKey);

      // A key file kept outside `me/`: the right one asks nothing, and another one is named.
      const kept = { ...nobody(), keyFile: path.join(tempDir("key"), "identity.key") };
      fs.copyFileSync(first.keyFile, kept.keyFile);
      assert.equal((await run(repositoryCreate, kept, { name })).stage, "ready");
      const elsewhere = { ...nobody(), keyFile: path.join(tempDir("key"), "identity.key") };
      fs.copyFileSync((await newUser("philLapsley")).keyFile, elsewhere.keyFile);
      const { existing } = await run(repositoryCreate, elsewhere, { name });
      assert.match(existing!.keyHere!, /^[0-9a-f]{64}$/);
      assert.notEqual(existing!.keyHere, publicKey);
    });
  },
);

test(
  "repository create makes nothing on GitHub that it could not clone",
  notOnWindows("the stand-in for gh is a bash script"),
  async () => {
    await withGitHub(async ({ dir, calls }) => {
      const full = nobody();
      fs.mkdirSync(full.meDir);
      fs.writeFileSync(path.join(full.meDir, "notes.txt"), "mine");
      await assert.rejects(run(repositoryCreate, full, { name: "x-nntp2" }), /is not empty/);
      await assert.rejects(
        run(repositoryCreate, { ...nobody(), branch: "try" }, { name: "x-nntp2" }),
        /without a branch/,
      );
      fs.writeFileSync(path.join(dir, "signed-out"), "");
      await assert.rejects(run(repositoryCreate, nobody(), { name: "x-nntp2" }), (e) => {
        return e instanceof Refused && /not signed in to GitHub.*gh auth login/.test(e.message);
      });
      assert.doesNotMatch(calls(), /repo create/);

      fs.rmSync(path.join(dir, "signed-out"));
      fs.writeFileSync(path.join(dir, "private"), "");
      const paths = nobody();
      await assert.rejects(run(repositoryCreate, paths, { name: "x-nntp2" }), /is private/);
      assert.ok(!fs.existsSync(paths.meDir));
    });
  },
);

test("repository create on Codeberg says how to make a token when there is none, and sends nothing", async (t) => {
  const web = t.mock.method(globalThis, "fetch", () => Promise.reject(new TypeError("fetch failed")));
  const before = process.env["NNTP2_HOST_TOKENS"];
  delete process.env["NNTP2_HOST_TOKENS"];
  try {
    await assert.rejects(run(repositoryCreate, nobody(), { name: "x-nntp2", host: "Codeberg.org " }), (e) => {
      return e instanceof Refused && /codeberg\.org\/user\/settings\/applications/.test(e.message);
    });
    process.env["NNTP2_HOST_TOKENS"] = "codeberg.org";
    await assert.rejects(run(repositoryCreate, nobody(), { name: "x-nntp2", host: "codeberg.org" }), (e) => {
      return e instanceof Refused && /NNTP2_HOST_TOKENS/.test(e.message);
    });
  } finally {
    if (before === undefined) delete process.env["NNTP2_HOST_TOKENS"];
    else process.env["NNTP2_HOST_TOKENS"] = before;
  }
  assert.equal(web.mock.callCount(), 0);
});

test("repository create says what to do without gh", async () => {
  const before = process.env["PATH"];
  // Git and nothing else.
  const windows = process.platform === "win32";
  const git = spawnSync(windows ? "where" : "which", ["git"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0]!;
  const bin = tempDir("bin");
  // On Windows, git needs the files beside it, and has a directory of its own.
  if (!windows) fs.symlinkSync(git, path.join(bin, "git"));
  process.env["PATH"] = windows ? path.dirname(git) : bin;
  try {
    await assert.rejects(run(repositoryCreate, nobody(), { name: "x-nntp2" }), /install[/\\]install\.(sh|cmd)/);
  } finally {
    process.env["PATH"] = before;
  }
});

test("repository changes lists what publish then publishes, and publish needs confirm", async () => {
  const { paths, url, identity } = await saved("brianKantor");
  assert.equal((await run(repositoryChanges, paths)).changes.length, 2);
  const shown = "0".repeat(64);
  refusesInputs(repositoryPublish, {}, { confirm: "true", shown }, { confirm: 1, shown }, { shown }, undefined);
  refusesInputs(repositoryPublish, { confirm: true }, { confirm: true, shown: "" }, { confirm: true, shown: 1 });
  const both = { confirm: true, shown, only: "profile" };
  refusesInputs(repositoryPublish, both, { confirm: true, only: "posts" }, { only: "profile" });
  assert.deepEqual(remoteFiles(url, paths.meDir), []);
  const published = await publishShown(paths);
  assert.deepEqual(published, {
    hash: (await run(repositoryChanges, paths)).hash,
    changes: [],
    unpushed: 0,
    unpushedPrivate: 0,
    unpushedPublic: 0,
    unpushedProfile: false,
    discards: [],
    problems: [],
    removable: [],
    warnings: [],
    older: 0,
    upgrades: [],
  });

  const profile = `${identity.publicKey}/profile.txt`;
  const file = path.join(paths.meDir, profile);
  const good = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, good.replace("brianKantor", "philLapsley"));
  assert.ok((await run(repositoryChanges, paths)).problems.some((p) => p.startsWith(profile)));
  await assert.rejects(publishShown(paths), (e) => {
    return e instanceof Refused && e.message.includes(profile);
  });
});

test("publish refuses when what there is to publish is not what was shown", async () => {
  const { paths, url } = await ready("brianKantor");
  const commits = () => git(paths.meDir, "rev-list", "--all", "--count").trim();
  const refused = async (input: unknown, why: string) => {
    const [before, remote] = [commits(), remoteFiles(url, paths.meDir)];
    await assert.rejects(run(repositoryPublish, paths, input), (e) => {
      return e instanceof Refused && /changed after you were shown it/.test(e.message);
    });
    assert.deepEqual([commits(), remoteFiles(url, paths.meDir)], [before, remote], why);
  };
  await run(postCreate, paths, { text: "shown" });
  let shown = await shownNow(paths);
  assert.deepEqual(await shownNow(paths), shown, "it stays the same while nothing changes");
  const { key } = await run(postCreate, paths, { text: "not shown" });
  await refused(shown, "a post more");

  shown = await shownNow(paths);
  await run(identitySet, paths, { bio: "not shown" });
  await refused(shown, "the same list, with something else in a file");

  shown = await shownNow(paths);
  await run(itemRemove, paths, { ref: key });
  await refused(shown, "a post less");

  await publishShown(paths);
  shown = await shownNow(paths);
  git(paths.meDir, "commit", "-q", "--allow-empty", "-m", "by hand");
  await refused(shown, "a commit more");
  shown = await shownNow(paths);
  assert.equal((await run(repositoryPublish, paths, shown)).unpushed, 0);
});

test("with a profile from a newer nntp2, every verb says to update, and none writes over it", async () => {
  const { paths, identity } = await ready("brianKantor");
  const file = path.join(paths.meDir, identity.publicKey, "profile.txt");
  fs.writeFileSync(file, await signedAt(identity, FORMAT + 1, [["handle", "brianKantor"]]));
  const before = fs.readFileSync(file);
  const refused = (e: unknown) => e instanceof Refused && /newer version of nntp2.*Update nntp2/.test(e.message);
  await assert.rejects(run(identityShow, paths), refused);
  await assert.rejects(run(identitySet, paths, { bio: "Hi" }), refused);
  await assert.rejects(run(feedShow, paths), refused);
  await assert.rejects(run(postCreate, paths, { text: "Hi" }), refused);
  assert.match((await run(repositoryChanges, paths)).problems.join("\n"), /profile\.txt: .*Update nntp2/);
  const { status, err } = nntp2(paths, "identity", "show");
  assert.equal(status, 1);
  assert.match(err, /Update nntp2/);
  assert.equal((await run(repositoryUpgrade, paths)).upgraded.files, 0);
  assert.deepEqual(fs.readFileSync(file), before);
});

test("a connection is created, pulled, verified and removed by name", async () => {
  const { paths } = await ready("brianKantor");
  const phil = await publishedUser("philLapsley");
  refusesInputs(connectionCreate, {}, { location: "" }, { location: "x", alias: 1 });
  refusesInputs(connectionRemove, {}, { key: phil.identity.publicKey }, { name: " " });
  await assert.rejects(run(connectionCreate, paths, { location: path.join(tempDir("x"), "gone") }), Refused);
  await assert.rejects(run(connectionCreate, paths, { location: phil.url, key: "a".repeat(64) }), Refused);

  const created = await run(connectionCreate, paths, { location: phil.url, alias: " phil ", key: "" });
  assert.equal(created.connections.at(-1)!.dir, "phil");
  assert.deepEqual(await run(connectionList, paths), created);
  assert.deepEqual((await run(connectionPull, paths)).connections[0]!.warnings, []);

  const { own, connections } = await run(repositoryVerify, paths);
  assert.deepEqual(own, { items: 0, problems: [] });
  assert.deepEqual([connections[0]!.items, connections[0]!.problems], [0, []]);
  const profile = `phil/${phil.identity.publicKey}/profile.txt`;
  fs.appendFileSync(path.join(paths.connectionsDir, profile), "more");
  assert.equal((await run(repositoryVerify, paths)).connections[0]!.problems[0]!.path, profile);

  await assert.rejects(run(connectionRemove, paths, { name: "nobody" }), /no connection called nobody/);
  assert.deepEqual(await run(connectionRemove, paths, { name: "PHIL" }), {
    connections: [],
    strays: [],
    removed: { name: "phil", publicKey: phil.identity.publicKey, copyRemoved: true },
  });
});

test("connection edit sets, changes and takes out the trust, and keeps everything else in the profile", async () => {
  const { paths, identity } = await ready("brianKantor");
  const [phil, other] = [await publishedUser("philLapsley"), await publishedUser("someone")];
  refusesInputs(
    connectionCreate,
    { location: "x", trust: 0 },
    { location: "x", trust: "3" },
    { location: "x", trust: null },
  );
  refusesInputs(
    connectionEdit,
    {},
    { name: "phil" },
    ...[0, 6, 2.5, "4", "high", true].map((trust) => ({ name: "phil", trust })),
    { name: "phil", trust: 4, alias: "x" },
  );
  await run(connectionCreate, paths, { location: other.url });
  const created = await run(connectionCreate, paths, { location: phil.url, trust: 3 });
  assert.equal(created.connections.at(-1)!.connection.trust, "3");

  // A line that a newer tool wrote, with what this code does not know.
  const file = profilePath(paths.meDir, identity.publicKey);
  const profile = (await readOwnProfile(paths.meDir, identity.publicKey))!;
  const [someone, philLine] = profile.connections as [Connection, Connection];
  await writeOwnProfile(paths.meDir, identity, {
    ...profile,
    connections: [
      { ...someone, trust: "high" },
      { ...philLine, others: [["since", "2026"]] },
    ],
  });
  const lines = () =>
    fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.startsWith("connection:"));
  const before = lines();

  await run(connectionEdit, paths, { name: "PHILLAPSLEY", trust: 5 });
  assert.deepEqual(lines(), [before[0], before[1]!.replace("trust=3", "trust=5")], "in place, with its other fields");
  const signed = fs.readFileSync(file);
  await run(connectionEdit, paths, { name: phil.identity.publicKey, trust: 5 });
  assert.deepEqual(fs.readFileSync(file), signed, "the same step again signs nothing");
  const listed = await run(connectionEdit, paths, { name: "philLapsley", trust: null });
  assert.deepEqual(lines(), [before[0], before[1]!.replace(" trust=3", "")]);
  assert.equal(listed.connections[1]!.connection.trust, undefined);
  assert.equal(listed.connections[0]!.connection.trust, "high", "text that means nothing is kept");
  await run(connectionEdit, paths, { name: "someone", trust: 2 });
  assert.match(lines()[0]!, / handle=someone trust=2$/);

  await assert.rejects(run(connectionEdit, paths, { name: "nobody", trust: 1 }), /no connection called nobody/);
  const now = (await readOwnProfile(paths.meDir, identity.publicKey))!;
  await writeOwnProfile(paths.meDir, identity, {
    ...now,
    connections: now.connections.map((c, i) => ({ ...c, alias: i === 0 ? "Phil" : "phil" })),
  });
  await assert.rejects(run(connectionEdit, paths, { name: "phil", trust: 1 }), /2 connections are called phil/);
});

test("items are signed, edited and removed, and each verb gives the feed as it then is", async () => {
  const { paths, identity } = await ready("brianKantor");
  const long = "x".repeat(MAX_TEXT + 1);
  refusesInputs(postCreate, {}, { text: " " }, { text: long }, { text: "x", title: "a\nb" });
  refusesInputs(postCreate, { text: "x", images: "no" }, { text: "x", images: [{}] }, { text: "x", images: [null] });
  refusesInputs(replyCreate, { ref: "nope", text: "x" }, { ref: SOMEONE }, { ref: SOMEONE, text: long });
  refusesInputs(reactionCreate, { ref: SOMEONE }, { ref: SOMEONE, emoji: "👍🎉" }, { emoji: "👍" });
  refusesInputs(reactionRemove, { ref: SOMEONE, emoji: "no" });
  refusesInputs(acknowledgementCreate, {}, { ref: "nope" });
  refusesInputs(acknowledgementRemove, {}, { ref: `${SOMEONE}/0` });
  refusesInputs(trustmarkCreate, {}, { ref: "nope" });
  refusesInputs(trustmarkRemove, {}, { ref: `${SOMEONE}/0` });
  refusesInputs(itemEdit, { text: "x" }, { ref: "nope", text: "x" });
  refusesInputs(itemRemove, {}, { ref: "nope" }, { ref: `${"b".repeat(32)}/0` });

  const post = await run(postCreate, paths, { title: " Hi ", text: "First" });
  assert.equal(post.feed.threads[0]!.item!.key, post.key);
  assert.equal(post.feed.threads[0]!.item!.title, "Hi");
  const [author, id] = post.key.split("/") as [string, string];
  assert.equal(author, identity.publicKey);

  const reply = await run(replyCreate, paths, { ref: post.key, text: "Second" });
  assert.equal(reply.feed.threads[0]!.replies[0]!.item!.key, reply.key);

  const reacted = await run(reactionCreate, paths, { ref: post.key, emoji: "👍" });
  assert.ok(reacted.key);
  assert.equal(reacted.feed.threads[0]!.reactions[0]!.count, 1);
  const again = await run(reactionCreate, paths, { ref: post.key, emoji: "👍" });
  assert.deepEqual(again, { feed: reacted.feed }, "nothing was signed, so there is no key");
  const taken = await run(reactionRemove, paths, { ref: post.key, emoji: "👍" });
  assert.deepEqual([taken.removed, taken.threads[0]!.reactions], [1, []]);
  assert.equal((await run(reactionRemove, paths, { ref: post.key, emoji: "👍" })).removed, 0);

  await assert.rejects(run(itemEdit, paths, { ref: SOMEONE, text: "x" }), /only your own/);
  await assert.rejects(run(itemRemove, paths, { ref: SOMEONE }), /only your own/);
  await assert.rejects(run(itemEdit, paths, { ref: "b".repeat(32), text: "x" }), Refused);
  const edited = await run(itemEdit, paths, { ref: id, title: "", text: "Better" });
  assert.equal(edited.key, `${author}/${id}/2`);
  assert.equal(edited.feed.threads[0]!.item!.title, undefined);

  const one = await run(itemRemove, paths, { ref: edited.key });
  assert.equal(one.threads[0]!.item!.text, "First", "only the version named is gone");
  await assert.rejects(run(itemRemove, paths, { ref: edited.key }), /you have no content/);
  const all = await run(itemRemove, paths, { ref: `${author}/${id}` });
  assert.equal(all.threads[0]!.item, undefined);
  assert.deepEqual({ ...(await run(feedShow, paths)), sent: "no" }, all);
});

test("an image is cleaned into a post, and file get gives its bytes", async () => {
  const { paths, identity } = await ready("brianKantor");
  const svg = { text: "x", images: [{ data: base64(SVG), alt: "" }] };
  await assert.rejects(run(postCreate, paths, svg), Refused);
  const { feed } = await run(postCreate, paths, { text: "", images: [{ data: base64(IMAGES.png), alt: "a cat" }] });
  const name = feed.threads[0]!.item!.files[0]!;
  const author = identity.publicKey;
  assert.deepEqual(
    Buffer.from(await run(fileGet, paths, { author, name })),
    fs.readFileSync(path.join(paths.meDir, author, "files", name)),
  );
  refusesInputs(fileGet, {}, { author }, { author, name: "../../identity.key" }, { author: "..", name });
  await assert.rejects(run(fileGet, paths, { author: "a".repeat(64), name }), NotFound);
});

test("what a killed save leaves stops a publish, and can be removed: first the item, then its image", async () => {
  const { paths, identity } = await ready("brianKantor");
  const pk = identity.publicKey;
  const image = { data: base64(IMAGES.png), alt: "a cat" };
  const { key, feed } = await run(postCreate, paths, { text: "Look", images: [image] });
  const name = feed.threads[0]!.item!.files[0]!;
  refusesInputs(fileRemove, {}, { name: "../../identity.key" }, { name: `../${name}` }, { name, more: 1 });
  await assert.rejects(
    run(fileRemove, paths, { name }),
    (e) => e instanceof Refused && /a post of yours/.test(e.message),
  );
  assert.deepEqual((await run(repositoryChanges, paths)).removable, []);

  const item = path.join(paths.meDir, `${key}.txt`);
  fs.truncateSync(item, 40);
  const broken = await run(repositoryChanges, paths);
  assert.equal(broken.problems.length, 2, "the image looks unused as well");
  assert.match(broken.problems[1]!, /Put the posts that cannot be read right first/);
  assert.deepEqual(broken.removable, [
    { problem: broken.problems[0], kind: "item", ref: key, path: `${key}.txt`, sent: "no" },
  ]);
  await assert.rejects(run(fileRemove, paths, { name }), Refused, "the broken post could be the one that uses it");

  await run(itemRemove, paths, { ref: key });
  const left = await run(repositoryChanges, paths);
  assert.deepEqual(left.removable, [
    { problem: left.problems[0], kind: "image", ref: name, path: `${pk}/files/${name}`, sent: "no" },
  ]);
  const clean = await run(fileRemove, paths, { name });
  assert.deepEqual([clean.problems, clean.removable], [[], []]);
  await assert.rejects(run(fileRemove, paths, { name }), /you have no image/);
  await publishShown(paths);
});

test("a post in a newer format is not offered for removal, and neither is an image it may use", async () => {
  const { paths, identity } = await ready("brianKantor");
  const { key } = await run(postCreate, paths, { text: "Look", images: [{ data: base64(IMAGES.png), alt: "" }] });
  const [, id] = key.split("/") as [string, string];
  const headers = [
    ["id", id],
    ["version", "1"],
  ] as const;
  fs.writeFileSync(path.join(paths.meDir, `${key}.txt`), await signedAt(identity, FORMAT + 1, headers, "Look"));
  const state = await run(repositoryChanges, paths);
  assert.equal(state.problems.length, 2);
  assert.deepEqual(state.removable, []);
});

test("file remove as a command deletes an image that no post uses", async () => {
  const { paths, identity } = await ready("brianKantor");
  const { key, feed } = await run(postCreate, paths, { text: "", images: [{ data: base64(IMAGES.png), alt: "" }] });
  const name = feed.threads[0]!.item!.files[0]!;
  const used = nntp2(paths, "file", "remove", name);
  assert.deepEqual([used.status, /a post of yours uses/.test(used.err)], [1, true]);
  fs.rmSync(path.join(paths.meDir, path.dirname(key)), { recursive: true });
  const done = nntp2(paths, "file", "remove", name);
  assert.equal(done.status, 0, done.err);
  assert.match(done.out, /never published, so nobody has it/);
  assert.ok(!fs.existsSync(path.join(paths.meDir, identity.publicKey, "files", name)));
});

/** Runs the nntp2 command as the user at `paths`, with the code at `paths.root` if it names one. */
function nntp2(paths: Paths, ...args: string[]) {
  const result = spawnSync(process.execPath, [path.join(paths.root ?? root, "src/cli.ts"), ...args], {
    env: {
      PATH: process.env["PATH"] ?? "",
      NNTP2_ME_DIR: paths.meDir,
      NNTP2_KEY_FILE: paths.keyFile,
      NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
      NNTP2_HOSTING_DIR: process.env["NNTP2_HOSTING_DIR"],
    },
    input: "",
  });
  return { status: result.status, bytes: result.stdout, out: result.stdout.toString(), err: result.stderr.toString() };
}

/** Runs the API for the user at `paths` while `use` runs. */
async function withApi(
  paths: Paths,
  use: (call: (method: string, route: string, body?: unknown) => Promise<Response>) => Promise<void>,
  app = running(),
): Promise<void> {
  const server = http.createServer((req, res) => {
    // `nntp2` above blocks this process, and with it this server. An open connection could reach the end of its
    // time during a slow command, and the next request would then be sent on it just as it closes.
    res.setHeader("connection", "close");
    void handleApi(req, res, paths, app);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await use((method, route, body) =>
      fetch(`http://127.0.0.1:${port}/api/${route}`, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  } finally {
    server.close();
  }
}

test("every verb has its own name, one command, and one route with the right method", async () => {
  const names = VERBS.map((v) => `${v.thing} ${v.action}`);
  assert.equal(new Set(names).size, names.length);

  // Nothing is set up here, so no verb gets as far as changing something.
  const meDir = path.join(tempDir("ws"), "me");
  const paths = { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  const all = nntp2(paths);
  assert.equal(all.status, 2);
  const listed = [...all.err.matchAll(/^ {2}nntp2 ([\w-]+ \w+)/gm)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...names].sort());

  await withApi(paths, async (call) => {
    for (const verb of VERBS) {
      const route = `${verb.thing}/${verb.action}${verb === fileGet ? `/${"a".repeat(64)}/${"b".repeat(64)}.png` : ""}`;
      const [right, wrong] = methodOf(verb) === "POST" ? ["POST", "GET"] : ["GET", "POST"];
      const noRoute = /^no route /;
      const error = async (res: Response) => ((await res.json()) as { error?: string }).error ?? "";
      assert.doesNotMatch(await error(await call(right, route)), noRoute, `${right} ${route}`);
      const refused = await call(wrong, route);
      assert.equal(refused.status, 404, `${wrong} ${route}`);
      assert.match(await error(refused), noRoute);
    }
  });
  assert.ok(!fs.existsSync(meDir));
});

test("every call that the front end makes is a verb's route, with the right method", async (t) => {
  const called: string[] = [];
  t.mock.method(globalThis, "fetch", (url: string, init?: RequestInit) => {
    called.push(`${init?.method} ${url}`);
    return Promise.resolve(Response.json({}));
  });
  for (const call of Object.values(api) as ((input: object) => Promise<unknown>)[]) await call({});
  // The routes that are no verbs: they are about the process that answers.
  const process = [
    "GET /api/server",
    "POST /api/server/restart",
    "GET /api/ghost/progress",
    "GET /api/repository/connecting",
    "POST /api/ghost/hide",
  ];
  const routes = [...process, ...VERBS.map((v) => `${methodOf(v)} /api/${v.thing}/${v.action}`)];
  assert.equal(called.length, Object.keys(api).length);
  for (const call of called) assert.ok(routes.includes(call.split("?")[0]!), call);
});

test("the commands and routes that had other names are gone", async () => {
  const { paths } = await ready("brianKantor");
  const before = fs.readdirSync(paths.meDir, { recursive: true }).length;
  const old = ["init x", "keygen", "profile", "connect x", "disconnect x", "pull", "post -m hi", "react x 👍"];
  for (const args of [...old, "edit x", "remove x", "verify", "publish --yes", "reply x -m hi"]) {
    assert.equal(nntp2(paths, ...args.split(" ")).status, 2, args);
  }
  await withApi(paths, async (call) => {
    for (const route of ["status", "connections", "feed", "publish"]) {
      assert.equal((await call("GET", route)).status, 404, route);
    }
    for (const route of ["init", "keygen", "profile", "connections", "connections/remove", "connections/refresh"]) {
      assert.equal((await call("POST", route, {})).status, 404, route);
    }
    for (const route of ["posts", "replies", "reactions", "reactions/remove", "items/edit", "items/remove"]) {
      assert.equal((await call("POST", route, { text: "hi" })).status, 404, route);
    }
  });
  assert.equal(fs.readdirSync(paths.meDir, { recursive: true }).length, before);
});

/**
 * One user does everything with `--json`, and another does the same through
 * the API. Keys and times differ between them, so each result is held to
 * two things: it has the same fields on both sides, and the state in it is
 * the state that the verb which reads it then gives.
 */
test("a command with --json prints what its route sends", async () => {
  const phil = await publishedUser("philLapsley");
  const image = path.join(tempDir("images"), "cat.png");
  fs.writeFileSync(image, IMAGES.png);
  const square = path.join(path.dirname(image), "loaves.png");
  fs.writeFileSync(square, greyPng(8));
  const place = path.join(tempDir("place"), "phil.git");
  // A post of Phil's, to acknowledge and to mark as trustworthy, and an offer of his, to answer.
  const { raw, key: philKey } = await writeItem(phil.identity, { body: new TextEncoder().encode("Read this.") });
  const philPost = formatRef(philKey);
  fs.mkdirSync(path.join(phil.work, philKey.author, philKey.id), { recursive: true });
  fs.writeFileSync(path.join(phil.work, `${philPost}.txt`), raw);
  const offered = await writeItem(phil.identity, {
    title: "Shaping a loaf",
    feed: "offers",
    offer: "teach",
    body: new TextEncoder().encode("At my place."),
  });
  const philOffer = `${offered.key.author}/${offered.key.id}`;
  fs.mkdirSync(path.join(phil.work, philOffer), { recursive: true });
  fs.writeFileSync(path.join(phil.work, philOffer, "1.txt"), offered.raw);
  git(phil.work, "add", "-A");
  git(phil.work, "commit", "-qm", "post");
  git(phil.work, "push", "-q", "origin", "main");
  git(phil.work, "clone", "-q", "--bare", phil.url, place);

  /** Something to run on both sides: the arguments of the command, and the body of the request. */
  interface Step {
    readonly verb: Verb;
    readonly args?: (key: string) => string[];
    readonly body?: (key: string) => unknown;
    /** What reads the state that the verb gives. */
    readonly reads: Verb;
  }
  const url = tempDir("remote");
  git(url, "init", "-q", "--bare");
  const other = tempDir("remote");
  git(other, "init", "-q", "--bare");
  const next = new Map([url, other].map((from) => [from, tempDir("remote")]));
  for (const to of next.values()) git(to, "init", "-q", "--bare");
  const steps = (remote: string): Step[] => [
    { verb: repositoryInit, args: () => [remote], body: () => ({ location: remote }), reads: identityShow },
    { verb: identityCreate, reads: identityShow },
    {
      verb: identitySet,
      args: () => ["--handle", "brianKantor", "--bio", "Hi", "--yes"],
      body: () => ({ handle: "brianKantor", bio: "Hi" }),
      reads: identityShow,
    },
    {
      verb: repositoryPublish,
      args: () => ["--only", "profile", "--yes"],
      body: () => ({ confirm: true, only: "profile" }),
      reads: repositoryChanges,
    },
    // Whoever is new starts with publishing at once. The command would then publish what the route only saves.
    {
      verb: repositorySet,
      args: () => ["--publish", "on-demand"],
      body: () => ({ publish: "on-demand" }),
      reads: identityShow,
    },
    { verb: identityShow, reads: identityShow },
    { verb: connectionCreate, args: () => [phil.url], body: () => ({ location: phil.url }), reads: connectionList },
    {
      verb: connectionEdit,
      args: () => ["philLapsley", "--trust", "4"],
      body: () => ({ name: "philLapsley", trust: 4 }),
      reads: connectionList,
    },
    { verb: connectionList, reads: connectionList },
    { verb: connectionPull, reads: connectionList },
    {
      verb: connectionMove,
      args: () => ["philLapsley", place, "--yes"],
      body: () => ({ name: "philLapsley", location: place, confirm: true }),
      reads: connectionList,
    },
    {
      verb: postCreate,
      args: () => ["-m", "Look", "--image", image, "--alt", "a cat"],
      body: () => ({ text: "Look", images: [{ data: base64(IMAGES.png), alt: "a cat" }] }),
      reads: feedShow,
    },
    {
      verb: photoCreate,
      args: () => ["--image", square, "--alt", "two loaves", "-m", "Proving #bread"],
      body: () => ({ image: { data: base64(greyPng(8)), alt: "two loaves" }, caption: "Proving #bread" }),
      reads: feedShow,
    },
    {
      verb: offerCreate,
      args: () => ["lend", "--title", "A tin"],
      body: () => ({ kind: "lend", title: "A tin" }),
      reads: feedShow,
    },
    {
      verb: offerEdit,
      args: (k) => [k, "--available", "no"],
      body: (ref) => ({ ref, available: false }),
      reads: feedShow,
    },
    { verb: offerList, reads: offerList },
    {
      verb: eventCreate,
      args: () => ["--title", "Bake sale", "--when", "2999-01-09T10:00:00Z"],
      body: () => ({ title: "Bake sale", when: "2999-01-09T10:00:00Z" }),
      reads: feedShow,
    },
    { verb: eventCancel, args: (k) => [k], body: (ref) => ({ ref }), reads: feedShow },
    { verb: eventList, reads: eventList },
    {
      verb: answerCreate,
      args: () => [philOffer, "interested"],
      body: () => ({ ref: philOffer, word: "interested" }),
      reads: feedShow,
    },
    { verb: answerRemove, args: () => [philOffer], body: () => ({ ref: philOffer }), reads: feedShow },
    { verb: replyCreate, args: (k) => [k, "-m", "Yes"], body: (ref) => ({ ref, text: "Yes" }), reads: feedShow },
    { verb: reactionCreate, args: (k) => [k, "👍"], body: (ref) => ({ ref, emoji: "👍" }), reads: feedShow },
    { verb: acknowledgementCreate, args: () => [philPost], body: () => ({ ref: philPost }), reads: feedShow },
    { verb: trustmarkCreate, args: () => [philPost], body: () => ({ ref: philPost }), reads: feedShow },
    { verb: feedShow, reads: feedShow },
    { verb: tagList, reads: tagList },
    { verb: memoryShow, reads: memoryShow },
    {
      verb: memorySet,
      args: () => ["preferences", '{"look":"dark"}'],
      body: () => ({ part: "preferences", value: { look: "dark" } }),
      reads: memoryShow,
    },
    { verb: repositoryChanges, reads: repositoryChanges },
    { verb: repositoryVerify, reads: repositoryVerify },
    { verb: repositoryUpgrade, reads: repositoryChanges },
    { verb: repositoryPublish, args: () => ["--yes"], body: () => shownNow(byRoute), reads: repositoryChanges },
    {
      verb: repositorySet,
      args: () => ["--publish", "on-demand"],
      body: () => ({ publish: "on-demand" }),
      reads: identityShow,
    },
    { verb: reactionRemove, args: (k) => [k, "👍"], body: (ref) => ({ ref, emoji: "👍" }), reads: feedShow },
    { verb: acknowledgementRemove, args: () => [philPost], body: () => ({ ref: philPost }), reads: feedShow },
    { verb: trustmarkRemove, args: () => [philPost], body: () => ({ ref: philPost }), reads: feedShow },
    { verb: itemEdit, args: (k) => [k, "-m", "More"], body: (ref) => ({ ref, text: "More" }), reads: feedShow },
    { verb: repositoryDiscard, args: () => ["--yes"], body: () => shownNow(byRoute), reads: repositoryChanges },
    // After the discard: the route publishes nothing by itself, and a discard would take back the profile that the move signed.
    {
      verb: repositoryMove,
      args: () => [next.get(remote)!, "--yes"],
      body: () => ({ location: next.get(remote) }),
      reads: identityShow,
    },
    { verb: itemRemove, args: (k) => [k], body: (ref) => ({ ref }), reads: feedShow },
    {
      verb: connectionRemove,
      args: () => ["philLapsley"],
      body: () => ({ name: "philLapsley" }),
      reads: connectionList,
    },
  ];
  // `repository create` needs GitHub, and has a test of its own. So have the ones that give no state, the one that needs
  // a post that was cut short, the ones for ghosts and for groups, and the ones that are about the code and not about what the user wrote.
  const ghosts = [ghostList, ghostPreview, ghostCheck, ghostFind];
  const groups = [groupList, groupPull, groupSet, groupStop, groupResume, messageCreate];
  // Votes need two people who follow each other, and have tests of their own.
  const votes = [motionCreate, motionList, motionPull, voteCreate, resultCreate];
  // The sign-ins are in `.env` of the code that runs. test/signin.test.ts runs them on a copy of it.
  const signIns = [signInSet, signInList, signInFind];
  const noState = [
    fileGet,
    feedSearch,
    itemFind,
    connectionFind,
    connectionShow,
    connectionTroubleshoot,
    repositoryTest,
  ];
  const apart = [
    ...noState,
    fileRemove,
    repositoryCreate,
    // It needs a host where the user has an account. test/connect.test.ts has a stand-in for each.
    repositoryConnect,
    // It needs a bucket that someone shares. test/join.test.ts has a stand-in.
    repositoryJoin,
    // They need an account with a bucket. test/guest.test.ts has a stand-in for each host.
    ...[guestCreate, guestList, guestStop, guestRemove, guestCode, bucketList],
    ...[hostingCreate, hostingShow, hostingRemove],
    appShow,
    appCheck,
    appUpdate,
    ...ghosts,
    ...groups,
    ...votes,
    ...signIns,
  ];
  const done = new Set<unknown>([...steps(url).map((s) => s.verb), ...apart]);
  assert.deepEqual(
    VERBS.filter((v) => !done.has(v)).map((v) => `${v.thing} ${v.action}`),
    [],
    "every verb is here",
  );

  const fresh = (): Paths => {
    const meDir = path.join(tempDir("ws"), "me");
    return { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  };
  const byCommand = fresh();
  const byRoute = fresh();

  /** The result without what only this change gives, which no later read has. */
  const state = (result: Record<string, unknown>) => {
    const { key, removed, sent, upgraded, changed, feed, ...rest } = result;
    void [key, removed, sent, upgraded, changed];
    return feed ?? rest;
  };
  /** Every field in a result, by its path, with the place in a list left out. */
  const fields = (value: unknown, at = ""): string[] =>
    typeof value !== "object" || value === null
      ? [at]
      : Object.entries(value).flatMap(([k, v]) => fields(v, `${at}.${Array.isArray(value) ? "" : k}`));

  /** The bytes of the profile of whoever goes through the API. */
  const profile = () => {
    const dir = fs.existsSync(byRoute.meDir) ? fs.readdirSync(byRoute.meDir) : [];
    const file = path.join(byRoute.meDir, dir.find((name) => /^[0-9a-f]{64}$/.test(name)) ?? "", "profile.txt");
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  };
  const signs = new Set<Verb>();

  await withApi(byRoute, async (call) => {
    let key = { command: "", route: "" };
    let post = key;
    const commandSteps = steps(url);
    for (const [i, { verb, body, reads }] of steps(other).entries()) {
      const name = `${verb.thing} ${verb.action}`;
      const args = commandSteps[i]!.args?.(key.command) ?? [];
      const printed = nntp2(byCommand, verb.thing, verb.action, ...args, "--json");
      assert.equal(printed.status, 0, `${name}: ${printed.err}`);
      const command = JSON.parse(printed.out) as Record<string, unknown>;

      const before = profile();
      const sent = await call(methodOf(verb), `${verb.thing}/${verb.action}`, await body?.(key.route));
      if (profile() !== before) signs.add(verb);
      const route = (await sent.json()) as Record<string, unknown>;
      assert.equal(sent.status, 200, `${name}: ${JSON.stringify(route)}`);

      assert.deepEqual(new Set(fields(command)), new Set(fields(route)), name);
      const plain = (result: unknown) => JSON.parse(JSON.stringify(result)) as unknown;
      const now = plain(await run(reads, byCommand)) as object;
      // The command prints what the save gave, and publishes the profile after that.
      const unpublished =
        verb === identitySet
          ? { stage: "not-published" }
          : verb === repositoryMove
            ? { moving: { ...(now as { moving: object }).moving, told: false } }
            : {};
      const then = { ...now, ...unpublished };
      assert.deepEqual(state(command), then, `${name}: the command`);
      assert.deepEqual(state(route), plain(await run(reads, byRoute)), `${name}: the route`);
      if (!verb.changes) {
        // The same user, asked both ways: the same answer, to the byte.
        const again = await call("GET", `${verb.thing}/${verb.action}`);
        const both = nntp2(byRoute, verb.thing, verb.action, "--json");
        assert.equal(both.out, `${await again.text()}\n`, name);
      }
      // `offer edit` and `event cancel` take what was just made, and the rest take the post.
      if (verb === offerCreate || verb === eventCreate) post = key;
      if (verb === offerEdit || verb === eventCancel) key = post;
      if (verb === postCreate || verb === offerCreate || verb === eventCreate)
        key = { command: command["key"] as string, route: route["key"] as string };
    }
  });
  // `repository upgrade` signs a profile in an older format again, with the posts, and waits for "Publish" with them.
  // `repository connect` signs it when it is a move, which test/connect.test.ts tries, and so does `repository join`, in test/join.test.ts.
  const named = VERBS.filter((v) => v.publishes === "profile" && v !== repositoryConnect && v !== repositoryJoin);
  assert.deepEqual(new Set(named), signs, "each verb that signs the profile says that it is published next");
});

test("connection find and connection troubleshoot print what their routes send, and change nothing", async () => {
  const { paths } = await ready("brianKantor");
  const phil = await publishedUser("philLapsley");
  refusesInputs(connectionFind, {}, { who: " " }, { who: phil.url, git: "https" });
  refusesInputs(connectionTroubleshoot, {}, { who: 1 });
  const gone = path.join(phil.url, "gone");
  await withApi(paths, async (call) => {
    for (const [action, who, status, text] of [
      ["find", phil.url, 0, phil.identity.publicKey],
      ["find", gone, 0, "cannot be added: could not read"],
      ["troubleshoot", phil.url, 0, "ok       The address can be read without a sign-in"],
      ["troubleshoot", gone, 1, "problem  The address can be read without a sign-in"],
    ] as const) {
      const sent = await call("POST", `connection/${action}`, { who });
      assert.equal(sent.status, 200);
      const printed = nntp2(paths, "connection", action, who, "--json");
      assert.deepEqual([printed.status, printed.out], [status, `${await sent.text()}\n`], `${action} ${who}`);
      assert.ok(nntp2(paths, "connection", action, who).out.includes(text), text);
    }
  });
  assert.deepEqual(await run(connectionList, paths), { connections: [], strays: [] });
});

test("repository test prints what its route sends, and exits 1 when something is wrong", async () => {
  const { paths } = await ready("philLapsley");
  await withApi(paths, async (call) => {
    for (const [status, text] of [
      [0, "ok       You can publish to it"],
      [1, "problem  You can publish to it"],
    ] as const) {
      const sent = await call("POST", "repository/test", {});
      assert.equal(sent.status, 200);
      const printed = nntp2(paths, "repository", "test", "--json");
      assert.deepEqual([printed.status, printed.out], [status, `${await sent.text()}\n`]);
      assert.ok(nntp2(paths, "repository", "test").out.includes(text), text);
      git(paths.meDir, "remote", "set-url", "--push", "origin", path.join(paths.meDir, "gone"));
    }
  });
});

test("connection show prints what its route sends, and says how well the user knows them", async () => {
  const { paths } = await ready("brianKantor");
  const phil = await publishedUser("philLapsley");
  refusesInputs(connectionShow, {}, { name: " " }, { name: "phil", trust: 3 });
  await run(connectionCreate, paths, { location: phil.url, trust: 3 });
  await withApi(paths, async (call) => {
    const sent = await call("GET", "connection/show?name=philLapsley");
    assert.equal(sent.status, 200);
    const printed = nntp2(paths, "connection", "show", "philLapsley", "--json");
    assert.deepEqual([printed.status, printed.out], [0, `${await sent.text()}\n`]);
    assert.equal((await call("GET", "connection/show?name=nobody")).status, 404);
  });
  const { out } = nntp2(paths, "connection", "show", "philLapsley");
  assert.match(out, /You say: I know them solidly\./);
  assert.match(out, /philLapsley does not follow you\./);
});

test("app show, app check and app update give the same by command and by route, for someone with nothing set up", async () => {
  refusesInputs(appUpdate, {}, { commit: "main" }, { commit: "abc1234" }, { commit: 1 });
  const code = ownCode();
  const paths = {
    meDir: "/nowhere/me",
    keyFile: "/nowhere/key",
    connectionsDir: "/nowhere/connections",
    root: code.root,
  };
  const commit = code.push("Something new", { "src/new.ts": "export {};\n" });
  const printed = (action: string, ...args: string[]) => {
    const { status, out, err } = nntp2(paths, "app", action, ...args, "--json");
    assert.equal(status, 0, err);
    return out;
  };
  const restarts: string[] = [];
  await withApi(
    paths,
    async (call) => {
      const sent = async (method: string, action: string, body?: unknown) => {
        const res = await call(method, `app/${action}`, body);
        const text = await res.text();
        assert.equal(res.status, 200, text);
        return `${text}\n`;
      };
      assert.equal(await sent("GET", "show"), printed("show"));
      const checked = JSON.parse(await sent("POST", "check")) as { target: string; checkedAt: string };
      assert.equal(checked.target, commit);
      const byCommand = JSON.parse(printed("check")) as { checkedAt: string };
      assert.deepEqual(byCommand, { ...checked, checkedAt: byCommand.checkedAt });

      if (process.platform === "win32") {
        const refused = await call("POST", "app/update", { commit });
        assert.equal(refused.status, 400);
        assert.match(await refused.text(), /cannot update itself on Windows/);
        assert.deepEqual(restarts, []);
        return;
      }
      assert.equal(await sent("POST", "update", { commit }), printed("show"), "the route answers before the switch");
      assert.deepEqual(restarts, [commit]);
      const updated = printed("update", "--yes");
      assert.equal(updated, printed("show"));
      assert.equal((JSON.parse(updated) as { commit: string }).commit, commit);
    },
    running({ root: code.root, restart: (to) => restarts.push(to!) }),
  );
  assert.equal(nntp2(paths, "app", "update", "--yes", "--json").status, 1, "nothing is new");
});

test("file get writes the same bytes as its route, to standard output or to a file", async () => {
  const { paths, identity } = await ready("brianKantor");
  const { feed } = await run(postCreate, paths, { text: "", images: [{ data: base64(IMAGES.png), alt: "" }] });
  const name = feed.threads[0]!.item!.files[0]!;
  await withApi(paths, async (call) => {
    const sent = Buffer.from(await (await call("GET", `file/get/${identity.publicKey}/${name}`)).arrayBuffer());
    assert.deepEqual(nntp2(paths, "file", "get", identity.publicKey, name).bytes, sent);
    const out = path.join(tempDir("out"), "cat.png");
    const toFile = nntp2(paths, "file", "get", identity.publicKey, name, "--out", out);
    assert.deepEqual([toFile.status, toFile.out], [0, ""]);
    assert.deepEqual(fs.readFileSync(out), sent);
  });
  assert.equal(nntp2(paths, "file", "get", "a".repeat(64), name).status, 1);
  assert.equal(nntp2(paths, "file", "get", identity.publicKey, "../identity.key").status, 2);
});

test("a large picture in a private post is stored the same by the command and the route, which both open it", async () => {
  const { paths, identity } = await ready("brianKantor");
  const picture = await bytesOf(noise(1600, 1200).jpeg({ quality: 95 }));
  const file = path.join(tempDir("pictures"), "large.jpg");
  fs.writeFileSync(file, picture);
  const command = nntp2(
    paths,
    "post",
    "create",
    "--private",
    "-m",
    "Look",
    "--image",
    file,
    "--alt",
    "a cat",
    "--json",
  );
  assert.equal(command.status, 0, command.err);
  const keys = [(JSON.parse(command.out) as Signed).key];
  await withApi(paths, async (call) => {
    const given = { text: "Look", images: [{ data: base64(picture), alt: "a cat" }], private: true };
    const made = (await (await call("POST", "post/create", given)).json()) as Signed;
    keys.push(made.key);
    const shown: Buffer[] = [];
    for (const { item } of made.feed.threads) {
      const [name] = item!.files;
      const at = path.join(paths.meDir, identity.publicKey, "files", name!);
      assert.equal(fs.statSync(at).size, 524_336);
      const [author, id, version] = item!.key.split("/");
      const res = await call("GET", `file/get/${author}/${name}/${id}/${version}`);
      assert.deepEqual([res.status, res.headers.get("content-type")], [200, "image/jpeg"]);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.deepEqual(nntp2(paths, "file", "get", author!, name!, "--item", `${id}/${version}`).bytes, bytes);
      shown.push(bytes);
      for (const bad of [`${author}/${name}`, `${author}/${name}/${id}`, `${author}/${name}/${id}/2`]) {
        assert.equal((await call("GET", `file/get/${bad}`)).status, 404, bad);
      }
    }
    assert.equal(shown.length, 2);
    assert.deepEqual(shown[0], shown[1], "both hold the same picture");
  });
  assert.equal(new Set(keys).size, 2);
});

test("with --json an error is JSON on standard error, with the same exit code", async () => {
  const { paths, url, identity } = await saved("brianKantor");
  const error = (...args: string[]) => {
    const { status, out, err } = nntp2(paths, ...args, "--json");
    assert.equal(out, "");
    return [status, (JSON.parse(err) as { error: string }).error] as const;
  };
  assert.equal(error("item", "remove", "nope")[0], 2);
  assert.equal(error("feed", "show", "extra")[0], 2);
  assert.equal(error("feed", "show", "--nope")[0], 2);
  const [status, message] = error("repository", "publish");
  assert.equal(status, 2);
  assert.match(message, /--yes/);
  for (const args of [
    ["repository", "publish", "--only", "profile"],
    ["identity", "set", "--bio", "Hi"],
  ]) {
    const [code, why] = error(...args);
    assert.equal(code, 2);
    assert.match(why, /--yes to publish your profile/);
  }
  assert.equal((await run(identityShow, paths)).profile?.bio, "", "nothing was saved");
  assert.deepEqual(remoteFiles(url, paths.meDir), []);
  assert.equal(nntp2(paths, "repository", "publish", "--only", "profile", "--yes", "--json").status, 0);
  assert.deepEqual(error("item", "remove", "b".repeat(32)), [1, `you have no content ${"b".repeat(32)}`]);

  fs.writeFileSync(path.join(paths.meDir, identity.publicKey, "notes.txt"), "not an item");
  const verified = nntp2(paths, "repository", "verify", "--json");
  assert.equal(verified.status, 1, "it found a problem");
  assert.equal((JSON.parse(verified.out) as { own: { problems: string[] } }).own.problems.length, 1);
  assert.match(verified.err, /^\{"error":/);
});

test("a thing with no action, or a wrong one, lists that thing's actions", () => {
  const paths = { meDir: emptyRepo(), keyFile: "/nowhere", connectionsDir: tempDir("connections") };
  for (const args of [["connection"], ["connection", "publish"]]) {
    const { status, err } = nntp2(paths, ...args);
    assert.equal(status, 2);
    assert.deepEqual(
      [...err.matchAll(/^ {2}nntp2 ([\w-]+ \w+)/gm)].map((m) => m[1]),
      [
        "connection list",
        "connection find",
        "connection show",
        "connection create",
        "connection edit",
        "connection remove",
        "connection pull",
        "connection move",
        "connection troubleshoot",
      ],
    );
  }
});

test("feed show prints replies under what they answer, and no text can control the terminal or pass for a name", async () => {
  const { paths } = await ready("brianKantor");
  assert.match(nntp2(paths, "feed", "show").out, /Nothing here yet/);
  const post = await run(postCreate, paths, { title: "Hi", text: "One\u001b[2J\r\nphilLapsley  2026-01-01  forged\n" });
  const reply = await run(replyCreate, paths, { ref: post.key, text: "Two" });
  await run(reactionCreate, paths, { ref: post.key, emoji: "👍" });
  // It answers something that was here once.
  const me = await loadKeyFile(paths.keyFile);
  const written = await writeOwnItem(paths.meDir, me, { refs: [parseRef(SOMEONE)!], body: Buffer.from("Three") });
  const answer = { key: formatRef(written) };

  const { status, out } = nntp2(paths, "feed", "show");
  assert.equal(status, 0);
  const time = "\\d{4}-\\d\\d-\\d\\dT[\\d:]+Z";
  const threads = out
    .trimEnd()
    .split("\n\n")
    .sort((a, b) => b.length - a.length);
  assert.equal(threads.length, 2);
  const thread = threads.find((t) => t.includes("Hi"))!;
  assert.match(
    thread,
    new RegExp(
      [
        `^brianKantor {2}${time} {2}${post.key}`,
        "\\| Hi",
        "\\| One�\\[2J",
        "\\| philLapsley {2}2026-01-01 {2}forged",
        "👍 1",
        ` {4}brianKantor {2}${time} {2}${reply.key}`,
        " {4}\\| Two$",
      ].join("\n"),
    ),
  );
  const missing = threads.find((t) => t !== thread)!;
  assert.match(
    missing,
    new RegExp(
      `^👻 a{16}… {2}${SOMEONE} {2}something by someone you do not follow\n.*\n {4}brianKantor .*${answer.key}\n {4}\\| Three$`,
    ),
  );
});

test("feed show --tag gives the threads with the tag, the same by command and by route, and refuses what is no tag", async () => {
  const { paths } = await ready("brianKantor");
  const { key } = await run(postCreate, paths, { text: "Proving overnight #bread" });
  await run(postCreate, paths, { text: "Something else" });
  await run(replyCreate, paths, { ref: key, text: "Or #rye?" });

  const { threads } = await run(feedShow, paths, { tag: "rye" });
  assert.deepEqual(
    threads.map((t) => [t.item!.text, t.item!.tags, t.replies.map((r) => r.item!.tags)]),
    [["Proving overnight #bread", ["bread"], [["rye"]]]],
  );
  const printed = nntp2(paths, "feed", "show", "--tag", "bread");
  assert.equal(printed.status, 0, printed.err);
  assert.match(printed.out, /Proving overnight #bread[^]*Or #rye\?/);
  assert.doesNotMatch(printed.out, /Something else/);
  assert.equal(nntp2(paths, "feed", "show", "--tag", "oat").out, "Nothing you read has this tag.\n");

  for (const tag of ["Bread!", "Bread", "#bread", ""]) {
    assert.equal(nntp2(paths, "feed", "show", "--tag", tag).status, 2, tag);
  }
  refusesInputs(feedShow, { tag: "Bread!" }, { tag: ["bread"] }, { tags: "bread" });
  await withApi(paths, async (call) => {
    const sent = await call("GET", "feed/show?tag=bread");
    assert.equal(`${await sent.text()}\n`, nntp2(paths, "feed", "show", "--tag", "bread", "--json").out);
    assert.equal((await call("GET", "feed/show?tag=Bread!")).status, 400);
  });
});

test("tag list gives each tag with how much it is used, the same by command and by route", async () => {
  const { paths } = await ready("brianKantor");
  assert.equal(nntp2(paths, "tag", "list").out, "Nothing you read has a tag.\n");
  const { key } = await run(postCreate, paths, { text: "Proving overnight #bread" });
  await run(replyCreate, paths, { ref: key, text: "Or #rye?" });
  await run(postCreate, paths, { text: "More #bread" });
  await run(offerCreate, paths, { kind: "lend", title: "A tin", text: "For #bread and #cake" });
  const none = { threads: 0, photos: 0, offers: 0, events: 0, messages: 0, people: 1 };
  assert.deepEqual(await run(tagList, paths), {
    tags: [
      { ...none, tag: "bread", threads: 2, offers: 1 },
      { ...none, tag: "cake", offers: 1 },
      { ...none, tag: "rye", threads: 1 },
    ],
  });
  assert.equal(
    nntp2(paths, "tag", "list").out,
    "#bread  2 threads, 1 offer, 1 person\n#cake  1 offer, 1 person\n#rye  1 thread, 1 person\n",
  );
  assert.equal(
    nntp2(paths, "feed", "show", "--tag", "cake").out,
    "No post or reply you read has this tag, but a photo, an offer, an event or a message does.\n",
  );
  await withApi(paths, async (call) => {
    assert.equal(`${await (await call("GET", "tag/list")).text()}\n`, nntp2(paths, "tag", "list", "--json").out);
  });
});

test("feed search gives the same by command and by route, and refuses what it cannot search for", async () => {
  const { paths, identity } = await ready("brianKantor");
  const post = await run(postCreate, paths, { title: "Bread", text: "Proving\u001b[2J overnight #bread" });
  const reply = await run(replyCreate, paths, { ref: post.key, text: "Proving in a tin" });
  await run(postCreate, paths, { text: "Proving in secret", private: true });
  const found = (...args: string[]) => {
    const { status, out, err } = nntp2(paths, "feed", "search", ...args);
    assert.equal(status, 0, err);
    return out;
  };

  const time = "\\d{4}-\\d\\d-\\d\\dT[\\d:]+Z";
  assert.match(
    found('"proving in"', "tin"),
    new RegExp(`^reply {2}brianKantor {2}${time}\n {2}\\| Proving in a tin\n {2}${reply.key}\n$`),
  );
  assert.match(found("over"), new RegExp(`^post {2}brianKantor {2}${time}\n {2}\\| Bread\n {2}${post.key}\n$`));
  assert.match(found("secret"), /^post {2}brianKantor {2}\S+ {2}\(private\)\n/);
  assert.equal(found("secret", "--public"), "Nothing found\n");
  assert.equal(found("prov", "--kind", "offer"), "Nothing found\n");
  assert.match(found("prov", "--limit", "1"), /\nShowing the latest 1 of 3\. Add a word to see fewer\.\n$/);
  for (const who of ["BrianKantor", identity.publicKey]) {
    assert.equal((await run(feedSearch, paths, { words: "prov", by: who })).found, 3, who);
  }
  assert.equal((await run(feedSearch, paths, { words: "prov", by: "a".repeat(64) })).found, 0);
  await assert.rejects(run(feedSearch, paths, { words: "prov", by: "philLapsley" }), Refused);

  for (const args of [
    [],
    ["?!"],
    ["prov", "--kind", "motion"],
    ["prov", "--tag", "Bread!"],
    ["prov", "--limit", "51"],
  ]) {
    assert.equal(nntp2(paths, "feed", "search", ...args).status, 2, args.join(" "));
  }
  refusesInputs(feedSearch, {}, { words: "" }, { words: 1 }, { words: "a", by: " " }, { words: "a", q: "b" });
  for (const limit of ["0", "1.5", "many", "", 0, 51]) refusesInputs(feedSearch, { words: "a", limit });
  for (const value of [1, "yes"]) refusesInputs(feedSearch, { words: "a", public: value });

  await withApi(paths, async (call) => {
    const sent = await call(
      "GET",
      "feed/search?words=prov%20%23bread&kind=post&by=brianKantor&tag=bread&public=true&limit=8",
    );
    const text = await sent.text();
    assert.equal(sent.status, 200, text);
    const args = [
      "prov",
      "#bread",
      "--kind",
      "post",
      "--by",
      "brianKantor",
      "--tag",
      "bread",
      "--public",
      "--limit",
      "8",
    ];
    assert.equal(`${text}\n`, found(...args, "--json"));
    assert.equal((JSON.parse(text) as { found: number }).found, 1);
    assert.equal((await call("GET", "feed/search")).status, 400);
    assert.equal((await call("GET", "feed/search?words=a&limit=51")).status, 400);
  });
});

test("feed show starts no line with a post's text, however wide its characters, and indents to half the width", async () => {
  const { paths } = await ready("brianKantor");
  const forged = "philLapsley  2026-01-01T00:00:00Z  forged";
  const texts = [
    `hi${" ".repeat(76)}${forged}`,
    `${"字".repeat(39)}${forged}`,
    `a${"\t".repeat(10)}${forged}`,
    "x".repeat(200),
  ];
  let { key } = await run(postCreate, paths, { text: texts.join("\n") });
  for (let n = 0; n < 12; n++) ({ key } = await run(replyCreate, paths, { ref: key, text: texts.join("\n") }));

  const { status, out } = nntp2(paths, "feed", "show");
  assert.equal(status, 0);
  const lines = out.trimEnd().split("\n");
  const written = lines.filter((l) => !/^ *brianKantor {2}/.test(l));
  for (const line of written) {
    assert.match(line, /^ *\|/);
    assert.ok([...line].reduce((sum, c) => sum + (c === "字" ? 2 : 1), 0) <= 80, line);
  }
  assert.equal(written.join("").match(/x/g)!.length, 13 * 200, "nothing is left out");
  assert.equal(Math.max(...lines.map((l) => l.search(/\S/))), 40);
});

test("photo create signs a photo, which is in the photos and in no thread, and refuses what is not one", async () => {
  const { paths, identity } = await ready("philLapsley");
  const image = (bytes: Uint8Array | string, alt = "") => ({ data: base64(bytes), alt });
  refusesInputs(
    photoCreate,
    {},
    { image: {} },
    { image: image(greyPng(8)), caption: "a".repeat(281) },
    { image: image(greyPng(8)), caption: "one\n\ntwo" },
    { image: image(greyPng(8)), title: "Bread" },
  );
  const refused = (pattern: RegExp) => (e: unknown) => e instanceof Refused && pattern.test(e.message);
  await assert.rejects(run(photoCreate, paths, { image: image(IMAGES.png) }), refused(/square/));
  await assert.rejects(run(photoCreate, paths, { image: image(greyPng(1081)) }), refused(/at most 1080/));
  await assert.rejects(run(photoCreate, paths, { image: image("not an image") }), Refused);
  assert.deepEqual((await run(feedShow, paths)).photos, []);
  assert.equal(fs.existsSync(path.join(paths.meDir, identity.publicKey, "files")), false);

  await run(postCreate, paths, { text: "A post about #bread" });
  const { key, feed } = await run(photoCreate, paths, {
    image: image(greyPng(8), "two loaves"),
    caption: "Proving overnight #bread",
  });
  assert.equal(feed.threads.length, 1);
  assert.equal(feed.photos.length, 1);
  const [photo] = feed.photos;
  assert.equal(photo!.item.key, key);
  assert.equal(photo!.alt, "two loaves");
  assert.equal(photo!.caption, "Proving overnight #bread");
  assert.deepEqual(photo!.item.tags, ["bread"]);
  assert.equal(photo!.hearts.count, 0);

  assert.equal((await run(feedShow, paths, { tag: "bread" })).photos.length, 1);
  assert.equal((await run(feedShow, paths, { tag: "rye" })).photos.length, 0);

  const found = nntp2(paths, "feed", "search", "loaves", "--kind", "photo");
  assert.match(found.out, /^photo {2}philLapsley {2}\S+\n {2}\| Proving overnight #bread\n/, found.err);

  const ref = key.split("/").slice(0, 2).join("/");
  const hearted = await run(reactionCreate, paths, { ref, emoji: "❤️" });
  assert.deepEqual([hearted.feed.photos[0]!.hearts.count, hearted.feed.photos[0]!.hearts.mine], [1, true]);
  const thumbed = await run(reactionCreate, paths, { ref, emoji: "👍" });
  assert.equal(thumbed.feed.photos[0]!.hearts.count, 1);
  assert.equal(thumbed.feed.threads.length, 1);
  const { changes } = await run(repositoryChanges, paths);
  assert.ok(changes.some((c) => c.what === 'your photo "[image: two loaves] Proving overnight #bread"'));
});
