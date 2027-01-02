/** The profile is published by itself, before anything else and as soon as it is signed. Posts wait for "Publish". */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { readIndex } from "../src/indexfile.ts";
import { editOwnItem, writeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { memoryPath } from "../src/own/memory.ts";
import { updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishProfile, publishState } from "../src/own/publish.ts";
import { initRepository } from "../src/own/repository.ts";
import { formatRef } from "../src/ref.ts";
import { writePlaceCode } from "../src/placecode.ts";
import { repositoryConnect } from "../src/verbs/connect.ts";
import { repositoryJoin } from "../src/verbs/join.ts";
import { connectionCreate, connectionEdit, connectionMove, connectionRemove } from "../src/verbs/connection.ts";
import { fileRemove } from "../src/verbs/file.ts";
import { identitySet, identityShow } from "../src/verbs/identity.ts";
import { VERBS } from "../src/verbs/index.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { groupSet } from "../src/verbs/group.ts";
import { messageCreate } from "../src/verbs/message.ts";
import { motionCreate } from "../src/verbs/motion.ts";
import { resultCreate } from "../src/verbs/result.ts";
import { voteCreate } from "../src/verbs/vote.ts";
import { answerCreate, answerRemove } from "../src/verbs/answer.ts";
import { eventCancel, eventCreate } from "../src/verbs/event.ts";
import { offerCreate, offerEdit } from "../src/verbs/offer.ts";
import { photoCreate } from "../src/verbs/photo.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate, reactionRemove } from "../src/verbs/reaction.ts";
import { acknowledgementCreate, acknowledgementRemove } from "../src/verbs/acknowledgement.ts";
import { trustmarkCreate, trustmarkRemove } from "../src/verbs/trustmark.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import {
  repositoryDiscard,
  repositoryMove,
  repositoryPublish,
  repositorySet,
  repositoryUpgrade,
} from "../src/verbs/repository.ts";
import type { Paths, Verb } from "../src/verbs/verb.ts";
import { git, newUser, type NewUser, publishedUser, remoteFiles, setUpUser, tempDir } from "./helpers.ts";
import { greyPng, IMAGES } from "./images.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const NOWHERE = "/nowhere/at-all.git";
const SOMEONE = `${"a".repeat(64)}/${"b".repeat(32)}`;

const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});
const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

/** The address that the user pushes to. */
const pushTo = (user: NewUser, url: string) => git(user.me, "remote", "set-url", "origin", url);
const commits = (user: NewUser) => git(user.me, "rev-list", "--all", "--count").trim();

/** What the host has of `file`, a path in the user's own tree. */
const onHost = (user: NewUser, file: string) => git(user.url, "show", `main:${user.identity.publicKey}/${file}`);
const indexOnHost = (user: NewUser) => readIndex(bytes(onHost(user, "index.json")), user.identity.publicKey);

test("the profile goes out alone, and what waits is on the host in no way until it is published", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity } = user;
  const out = await writeOwnPost(me, identity, { text: "out", images: [{ bytes: IMAGES.png, alt: "" }] });
  await publish(me, keyFile);
  const waits = await writeOwnPost(me, identity, { text: "waits", images: [{ bytes: IMAGES.gif, alt: "" }] });
  await editOwnItem(me, identity, out.id, { body: bytes("edited") });
  const before = remoteFiles(user.url, me);

  await updateOwnProfile(me, identity, { bio: "new" });
  const { committed, pushed, state } = await publishProfile(me, keyFile);
  const own = `${identity.publicKey}/`;
  assert.deepEqual(
    [[...committed].sort(), pushed],
    [[`${own}index.json`, `${own}private-memory.txt`, `${own}profile.txt`], true],
  );
  assert.match(onHost(user, "profile.txt"), /new/);
  assert.deepEqual(remoteFiles(user.url, me), before);
  const index = indexOnHost(user);
  assert.deepEqual([...index.items.keys()], [out.id]);
  assert.deepEqual([...index.items.get(out.id)!.versions.keys()], [1]);
  assert.equal(index.files.length, 1);
  assert.equal(state.unpushed, 0);
  assert.ok(state.changes.length >= 3, "the post, its image and the edit still wait");

  await publish(me, keyFile);
  assert.deepEqual([...indexOnHost(user).items.keys()].sort(), [out.id, waits.id].sort());
  assert.deepEqual((await publishState(me, keyFile)).changes, []);
});

test("how well the user knows a connection goes out with the profile, and a post that waits does not", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  const phil = await publishedUser("philLapsley");
  await run(connectionCreate, paths, { location: phil.url });
  await publishProfile(user.me, user.keyFile);
  const before = remoteFiles(user.url, user.me);
  await run(postCreate, paths, { text: "waits" });

  await run(connectionEdit, paths, { name: "philLapsley", trust: 4 });
  await publishProfile(user.me, user.keyFile);
  assert.match(onHost(user, "profile.txt"), /^connection: .* handle=philLapsley trust=4$/m);
  assert.deepEqual(remoteFiles(user.url, user.me), before);
});

test("the index of a profile published alone is the one that a publish of everything wrote", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity } = user;
  await writeOwnPost(me, identity, { text: "open", images: [{ bytes: IMAGES.png, alt: "" }] });
  await run(postCreate, pathsOf(user), { text: "secret", private: true });
  await publish(me, keyFile);
  const before = JSON.parse(onHost(user, "index.json")) as Record<string, unknown>;
  await updateOwnProfile(me, identity, { bio: "new" });
  await publishProfile(me, keyFile);
  const after = JSON.parse(onHost(user, "index.json")) as Record<string, unknown>;
  assert.notDeepEqual(after["profile"], before["profile"]);
  assert.deepEqual({ ...after, profile: 0 }, { ...before, profile: 0 });
});

test("with the same profile only the private memory is committed and pushed, so that nobody can tell", async () => {
  const user = await setUpUser("brianKantor");
  const { committed, pushed } = await publishProfile(user.me, user.keyFile);
  assert.deepEqual([committed, pushed, commits(user)], [[memoryPath(user.identity.publicKey)], true, "2"]);
});

test("a post that is broken stops a publish of everything, and not the profile", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity } = user;
  const key = await writeOwnItem(me, identity, { body: bytes("x") });
  fs.appendFileSync(path.join(me, `${formatRef(key)}.txt`), "more");
  await updateOwnProfile(me, identity, { bio: "new" });
  await assert.rejects(publish(me, keyFile), /nothing was published/);
  assert.equal((await publishProfile(me, keyFile)).pushed, true);
  assert.match(onHost(user, "profile.txt"), /new/);
});

test("a broken profile, a key that git does not ignore and the wrong branch each stop it", async () => {
  const user = await newUser("brianKantor");
  const { me, keyFile, identity } = user;
  const refused = async (why: RegExp, branch?: string) => {
    await assert.rejects(publishProfile(me, keyFile, branch), why);
    assert.deepEqual([commits(user), remoteFiles(user.url, me)], ["0", []]);
  };
  await refused(/the branch setting is try/, "try");

  const file = path.join(me, identity.publicKey, "profile.txt");
  const good = fs.readFileSync(file);
  fs.appendFileSync(file, "more");
  await refused(/your profile was not published:\n.*profile\.txt: /);
  fs.writeFileSync(file, good);

  const ignored = fs.readFileSync(path.join(me, ".gitignore"));
  fs.writeFileSync(path.join(me, ".gitignore"), "");
  await refused(/identity\.key/);
  fs.writeFileSync(path.join(me, ".gitignore"), ignored);
  assert.equal((await publishProfile(me, keyFile)).pushed, true);
});

test("nothing can be written before the profile is out, and all of it can after, with no network", async () => {
  const user = await newUser("brianKantor");
  const { me, identity } = user;
  const paths = pathsOf(user);
  const phil = await publishedUser("philLapsley");
  const { id } = await writeOwnItem(me, identity, { body: bytes("from before") });
  const ref = `${identity.publicKey}/${id}`;
  const calls: [Verb, unknown][] = [
    [postCreate, { text: "x" }],
    [photoCreate, { image: { data: Buffer.from(greyPng(4)).toString("base64"), alt: "" } }],
    [offerCreate, { kind: "lend", title: "x" }],
    [offerEdit, { ref, available: false }],
    [eventCreate, { title: "x", when: "2999-01-09T10:00:00Z" }],
    [eventCancel, { ref }],
    [answerCreate, { ref: SOMEONE, word: "interested" }],
    [answerRemove, { ref: SOMEONE }],
    [replyCreate, { ref: SOMEONE, text: "x" }],
    [reactionCreate, { ref: SOMEONE, emoji: "👍" }],
    [reactionRemove, { ref: SOMEONE, emoji: "👍" }],
    [acknowledgementCreate, { ref: SOMEONE }],
    [acknowledgementRemove, { ref: SOMEONE }],
    [trustmarkCreate, { ref: SOMEONE }],
    [trustmarkRemove, { ref: SOMEONE }],
    [messageCreate, { with: ["philLapsley"], text: "x" }],
    [groupSet, { with: ["philLapsley"], title: "x" }],
    [
      motionCreate,
      { title: "x", options: ["a", "b"], voters: ["philLapsley"], closes: "2099-01-01T00:00:00Z", text: "" },
    ],
    [voteCreate, { ref: SOMEONE, choice: 1 }],
    [resultCreate, { ref: SOMEONE }],
    [itemEdit, { ref, text: "x" }],
    [itemRemove, { ref }],
    [fileRemove, { name: `${"c".repeat(64)}.png` }],
    [connectionCreate, { location: phil.url }],
    [connectionRemove, { name: "philLapsley" }],
    [connectionEdit, { name: "philLapsley", trust: 4 }],
    [connectionMove, { name: "philLapsley" }],
    [repositoryUpgrade, {}],
    [repositoryMove, { location: "/nowhere/new.git" }],
    [repositoryConnect, { host: "aws", region: "eu-west-1", keyId: "x", secret: "x" }],
    [
      repositoryJoin,
      {
        code: writePlaceCode({
          address: "files+https://pub.example.com/guests/1/",
          endpoint: "https://s3.example.com",
          region: "auto",
          bucket: "posts",
          prefix: "guests/1/",
          keyId: "x",
          secret: "x",
        }),
      },
    ],
    [repositoryDiscard, { confirm: true, shown: "x" }],
    [repositorySet, { publish: "on-demand" }],
  ];
  const tree = () => fs.readdirSync(me, { recursive: true }).filter((f) => !String(f).startsWith(".git/"));
  const before = tree();
  for (const [verb, input] of calls) {
    const name = `${verb.thing} ${verb.action}`;
    await assert.rejects(run(verb, paths, input), /publish your profile first.*--only profile/, name);
  }
  assert.deepEqual(tree(), before);

  // The rest set up, read, or say what is wrong, so they run before the profile is out.
  const open = [
    ...["identity create", "identity set", "repository create", "repository init", "repository publish"],
    ...[
      "connection pull",
      "group pull",
      "motion pull",
      "group stop",
      "group resume",
      "ghost preview",
      "ghost check",
      "ghost find",
      "memory set",
      "sign-in set",
      "guest create",
      "guest list",
      "guest stop",
      "guest remove",
      "hosting create",
      "hosting remove",
      "app check",
      "app update",
    ],
  ];
  const named = [...calls.map(([v]) => `${v.thing} ${v.action}`), ...open];
  const changing = VERBS.filter((v) => v.changes).map((v) => `${v.thing} ${v.action}`);
  assert.deepEqual(
    changing.filter((name) => !named.includes(name)),
    [],
    "a new verb that changes something is in one of the two lists",
  );

  await run(repositoryPublish, paths, { confirm: true, only: "profile" });
  pushTo(user, NOWHERE);
  await run(postCreate, paths, { text: "x" });
  await run(itemEdit, paths, { ref, text: "x" });
  await run(itemRemove, paths, { ref });
  await run(repositoryUpgrade, paths);
});

test("a profile that cannot be pushed is saved, and the next try sends it and nothing else", async () => {
  const user = await newUser("brianKantor");
  const { me, keyFile } = user;
  const paths = pathsOf(user);
  pushTo(user, NOWHERE);
  assert.equal((await run(identitySet, paths, { bio: "Hi" })).stage, "not-published");
  await assert.rejects(publishProfile(me, keyFile), /the push failed/);
  assert.equal((await run(identityShow, paths)).stage, "not-published");
  const state = await publishState(me, keyFile);
  assert.deepEqual([state.changes, state.unpushed, state.unpushedProfile], [[], 1, true]);

  pushTo(user, user.url);
  const { committed, pushed, state: after } = await publishProfile(me, keyFile);
  const memory = memoryPath(user.identity.publicKey);
  assert.deepEqual([committed, pushed, after.unpushedProfile], [[memory], true, false]);
  assert.equal(commits(user), "1", "one version of the memory for the two tries");
  assert.equal((await run(identityShow, paths)).stage, "ready");
  assert.match(onHost(user, "profile.txt"), /Hi/);
});

test("once it was out, a change to it that is not pushed does not stop you from writing", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  pushTo(user, NOWHERE);
  assert.equal((await run(identitySet, paths, { bio: "Hi" })).stage, "ready");
  await assert.rejects(publishProfile(user.me, user.keyFile), /the push failed/);
  await run(postCreate, paths, { text: "x" });
});

test("a commit of posts that a push left behind goes with the profile, and its index names them", async () => {
  const user = await setUpUser("brianKantor");
  const { me, keyFile, identity } = user;
  const key = await writeOwnItem(me, identity, { body: bytes("x") });
  pushTo(user, NOWHERE);
  await assert.rejects(publish(me, keyFile), /the push failed/);
  pushTo(user, user.url);
  await updateOwnProfile(me, identity, { bio: "new" });
  await publishProfile(me, keyFile);
  assert.deepEqual([...indexOnHost(user).items.keys()], [key.id]);
});

test("on a branch, the profile that the branch started with counts as published", async () => {
  const user = await setUpUser("brianKantor");
  const me = path.join(tempDir("branch"), "me");
  await initRepository(me, user.keyFile, { location: user.url }, "try");
  const paths: Paths = { meDir: me, keyFile: user.keyFile, connectionsDir: tempDir("connections"), branch: "try" };
  assert.equal((await run(identityShow, paths)).stage, "ready");
  await run(postCreate, paths, { text: "x" });
  await run(identitySet, paths, { bio: "tried" });
  await run(repositoryPublish, paths, { confirm: true, only: "profile" });
  assert.match(git(user.url, "show", `try:${user.identity.publicKey}/profile.txt`), /tried/);
  assert.doesNotMatch(onHost(user, "profile.txt"), /tried/);
});

/** Runs the nntp2 command as the user, with nothing at the terminal. */
function nntp2(paths: Paths, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: paths.meDir, NNTP2_CONNECTIONS_DIR: paths.connectionsDir },
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

test("a command that signs the profile publishes it, and asks only until it is out", async () => {
  const user = await newUser("brianKantor");
  const paths = pathsOf(user);
  const asked = nntp2(paths, "identity", "set", "--bio", "one");
  assert.equal(asked.status, 2);
  assert.match(asked.out, /your public key become public, for good/);
  assert.match(asked.err, /--yes/);
  assert.deepEqual(remoteFiles(user.url, user.me), []);

  const first = nntp2(paths, "identity", "set", "--bio", "one", "--yes");
  assert.equal(first.status, 0, first.err);
  assert.match(first.out, /^Published\.$/m);
  assert.match(onHost(user, "profile.txt"), /one/);

  // Whoever is new starts with publishing at once.
  assert.equal(nntp2(paths, "repository", "set", "--publish", "on-demand").status, 0);
  nntp2(paths, "post", "create", "-m", "waits");
  assert.equal(nntp2(paths, "identity", "set", "--bio", "two").status, 0);
  assert.match(onHost(user, "profile.txt"), /two/);
  assert.equal(indexOnHost(user).items.size, 0);
});

test("a command whose publishing fails did what it was asked, so it exits 0 and says the rest apart", async () => {
  const user = await setUpUser("brianKantor");
  const paths = pathsOf(user);
  pushTo(user, NOWHERE);
  const plain = nntp2(paths, "identity", "set", "--bio", "one");
  assert.equal(plain.status, 0, plain.err);
  assert.doesNotMatch(plain.out, /^Published/m);
  assert.match(plain.err, /^Saved, and not published yet: /);

  const json = nntp2(paths, "identity", "set", "--bio", "two", "--json");
  assert.equal(json.status, 0, json.err);
  assert.equal((JSON.parse(json.out) as { profile: { bio: string } }).profile.bio, "two");
  assert.match((JSON.parse(json.err) as { notPublished: string }).notPublished, /may have arrived/, "it has to ask");
  assert.match(nntp2(paths, "repository", "changes").out, /your profile is in what was not pushed/);
  assert.equal(nntp2(paths, "repository", "publish", "--only", "profile", "--yes").status, 1);

  pushTo(user, user.url);
  assert.equal(nntp2(paths, "repository", "publish", "--only", "profile", "--yes").status, 0);
  assert.match(onHost(user, "profile.txt"), /two/);
});
