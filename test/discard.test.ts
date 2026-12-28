/** Putting the user's content back to what they last published. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { changes } from "../src/git.ts";
import { editOwnItem, react, removeOwnItem, writeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishState } from "../src/own/publish.ts";
import { formatRef } from "../src/ref.ts";
import { repositoryChanges, repositoryDiscard } from "../src/verbs/repository.ts";
import { type Paths, Refused } from "../src/verbs/verb.ts";
import { git, newUser, type NewUser, setUpUser, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});
const head = (user: NewUser) => git(user.me, "rev-parse", "HEAD").trim();

/** Everything in `me/` but git's own directory and the private memory, which no discard takes back: each file with its bytes, and each directory. */
function disk(user: NewUser): Record<string, string> {
  const names = fs
    .readdirSync(user.me, { recursive: true, encoding: "utf8" })
    .filter((n) => !/^\.git([\\/]|$)/.test(n) && path.basename(n) !== "private-memory.txt");
  return Object.fromEntries(
    names.sort().map((name) => {
      const file = path.join(user.me, name);
      return [name, fs.statSync(file).isDirectory() ? "a directory" : fs.readFileSync(file, "latin1")];
    }),
  );
}

const write = (user: NewUser, text: string) => writeOwnItem(user.me, user.identity, { body: bytes(text) });
const shownNow = async (user: NewUser) => (await repositoryChanges.run(pathsOf(user))).hash;
const discard = async (user: NewUser, shown?: string) =>
  repositoryDiscard.run(pathsOf(user), { confirm: true, shown: shown ?? (await shownNow(user)) });

const pushTo = (user: NewUser, url: string) => git(user.me, "remote", "set-url", "--push", "origin", url);
const readFrom = (user: NewUser, url: string) => git(user.me, "remote", "set-url", "origin", url);
async function failedPublish(user: NewUser): Promise<string> {
  pushTo(user, "/nowhere");
  await assert.rejects(publish(user.me, user.keyFile), /the push failed/);
  pushTo(user, user.url);
  return head(user);
}
const arrives = (user: NewUser, commit: string) => git(user.url, "fetch", "-q", user.me, `+${commit}:refs/heads/main`);

/** A user who has published two posts, one with an image, and whose `me/` has files of their own. */
async function withPosts() {
  const user = await setUpUser("philLapsley");
  const { me, identity } = user;
  const edited = await write(user, "edited");
  const removed = await writeOwnPost(me, identity, { text: "removed", images: [{ bytes: IMAGES.png, alt: "" }] });
  await publish(me, user.keyFile);
  fs.writeFileSync(path.join(me, "notes.txt"), "mine");
  fs.mkdirSync(path.join(me, "drafts"));
  fs.writeFileSync(path.join(me, "drafts/one"), "mine too");
  return { user, edited, removed };
}

/** The user's own files that no commit has. The memory is not one of them: a discard leaves it. */
const ownFilesNew = (user: NewUser) =>
  changes(user.me, [user.identity.publicKey]).filter(
    (c) => c.kind === "new" && !c.path.endsWith("/private-memory.txt"),
  );

/** Makes a change of every kind. */
async function changeAll({ user, edited, removed }: Awaited<ReturnType<typeof withPosts>>): Promise<void> {
  const { me, identity } = user;
  await writeOwnPost(me, identity, { text: "new", images: [{ bytes: IMAGES.gif, alt: "" }] });
  await writeOwnItem(me, identity, { body: bytes("a reply"), refs: [edited] });
  await react(me, identity, edited, "👍");
  await editOwnItem(me, identity, edited.id, { body: bytes("edited again") });
  await removeOwnItem(me, identity, removed.id);
  await updateOwnProfile(me, identity, { bio: "new" });
}

test("everything that is not published goes, and every other file is as it was", async () => {
  const made = await withPosts();
  const { user } = made;
  const [before, commit] = [disk(user), head(user)];
  await changeAll(made);
  const { discards } = await publishState(user.me, user.keyFile);
  assert.deepEqual(discards.map((d) => d.becomes).sort(), [
    "back",
    "back",
    ...["deleted", "deleted", "deleted", "deleted", "deleted"],
    "undone",
  ]);
  assert.ok(discards.every((d) => d.unsure === undefined));

  // With nothing committed, it needs no network.
  readFrom(user, "/nowhere");
  const state = await discard(user);
  assert.deepEqual([state.changes, state.unpushed, state.discards, state.problems], [[], 0, [], []]);
  assert.deepEqual(disk(user), before);
  assert.equal(head(user), commit);
  assert.deepEqual((await discard(user)).changes, [], "with nothing to discard, nothing happens");
  assert.deepEqual(disk(user), before);
});

test("a commit that did not arrive goes too, and one that did stays", async () => {
  for (const arrived of [false, true]) {
    const made = await withPosts();
    const { user } = made;
    const [before, first] = [disk(user), head(user)];
    await changeAll(made);
    const sent = await failedPublish(user);
    const published = disk(user);
    if (arrived) arrives(user, sent);
    await write(user, "later");
    const { discards } = await publishState(user.me, user.keyFile);
    assert.deepEqual(
      [discards.filter((d) => d.unsure).length, discards.filter((d) => !d.unsure).map((d) => d.becomes)],
      [8, ["deleted"]],
    );

    const state = await discard(user);
    assert.deepEqual([state.changes, state.unpushed, state.discards], [[], 0, []]);
    assert.deepEqual(disk(user), arrived ? published : before);
    assert.equal(head(user), arrived ? sent : first);
    assert.equal(git(user.url, "rev-parse", "main").trim(), arrived ? sent : first);
  }
});

test("something removed after a publish that failed comes back only if that publish arrived", async () => {
  for (const arrived of [false, true]) {
    const user = await setUpUser("philLapsley");
    const key = await write(user, "x");
    const sent = await failedPublish(user);
    if (arrived) arrives(user, sent);
    await removeOwnItem(user.me, user.identity, key.id);
    await discard(user);
    assert.equal(fs.existsSync(path.join(user.me, `${formatRef(key)}.txt`)), arrived);
  }
});

test("when the host cannot say what it has, nothing is discarded, and what it has more is kept", async () => {
  const made = await withPosts();
  const { user } = made;
  await changeAll(made);
  const left = await failedPublish(user);
  await write(user, "later");
  const before = disk(user);
  const refused = async (why: RegExp) => {
    await assert.rejects(discard(user), (e: Error) => e instanceof Refused && why.test(e.message));
    assert.deepEqual([disk(user), head(user)], [before, left]);
  };
  readFrom(user, "/nowhere");
  await refused(/^nothing was discarded: an earlier publish may have arrived\. This needs the network/);

  readFrom(user, user.url);
  const other = path.join(tempDir("other"), "me");
  git(user.url, "clone", "-q", user.url, other);
  git(other, "commit", "-q", "--allow-empty", "-m", "theirs");
  git(other, "push", "-q");
  // From another computer: what is here goes back to that, and not to what was published before it.
  await discard(user);
  assert.equal(head(user), git(user.url, "rev-parse", "main").trim());
});

test("something written since the list was shown is kept, and so is the rest", async () => {
  const user = await setUpUser("philLapsley");
  await write(user, "one");
  const shown = await shownNow(user);
  await write(user, "two");
  const before = disk(user);
  await assert.rejects(discard(user, shown), /changed after you were shown it/);
  assert.deepEqual(disk(user), before);
});

test("it needs a yes, what was shown, and something published to go back to", async () => {
  assert.throws(() => repositoryDiscard.input({ shown: "x" }), /"confirm": true/);
  assert.throws(() => repositoryDiscard.input({ confirm: true }), /say what you were shown/);
  assert.throws(() => repositoryDiscard.input({ confirm: true, shown: "x", only: "profile" }), Refused);
  const user = await newUser("philLapsley");
  const before = disk(user);
  assert.deepEqual((await publishState(user.me, user.keyFile)).discards, []);
  await assert.rejects(discard(user), /publish your profile first/);
  assert.deepEqual(disk(user), before);
});

test("cut short after any step and run again, it ends the same", async () => {
  // What each step leaves, in the order that `discardTo` takes them.
  const steps: ((user: NewUser, base: string) => void)[] = [
    (user, base) => git(user.me, "update-ref", "HEAD", base),
    (user) => git(user.me, "reset", "-q", "HEAD", "--", user.identity.publicKey, ".gitignore"),
    (user) => {
      const fresh = ownFilesNew(user);
      assert.ok(fresh.length > 1);
      fs.rmSync(path.join(user.me, fresh[0]!.path));
    },
    (user) => {
      for (const c of changes(user.me, [user.identity.publicKey])) {
        if (c.kind === "new") fs.rmSync(path.join(user.me, c.path));
      }
    },
    (user) => git(user.me, "checkout", "-q", "HEAD", "--", `${user.identity.publicKey}/profile.txt`),
  ];
  for (let stop = 1; stop <= steps.length; stop++) {
    const made = await withPosts();
    const { user } = made;
    const [before, base] = [disk(user), head(user)];
    await changeAll(made);
    await failedPublish(user);
    for (const step of steps.slice(0, stop)) step(user, base);
    await discard(user);
    assert.deepEqual([disk(user), head(user)], [before, base], `after ${stop}`);
  }
});

test("the key file stays, wherever it is, and git still ignores it", async () => {
  const user = await setUpUser("philLapsley");
  const key = fs.readFileSync(user.keyFile);
  // In the user's own tree, where everything that was not published goes.
  const moved = path.join(user.me, user.identity.publicKey, "my.key");
  fs.renameSync(user.keyFile, moved);
  const there = { ...user, keyFile: moved };
  fs.appendFileSync(path.join(user.me, ".gitignore"), `/${user.identity.publicKey}/my.key\n`);
  await write(there, "x");
  await discard(there);
  assert.deepEqual(fs.readFileSync(moved), key);
  assert.match(git(user.me, "check-ignore", moved), /my\.key/);
});

test("the key file stays when me/ is named through a link, and nothing ignores it yet", async () => {
  const user = await setUpUser("philLapsley");
  const key = fs.readFileSync(user.keyFile);
  const moved = path.join(user.me, user.identity.publicKey, "my.key");
  fs.renameSync(user.keyFile, moved);
  const link = path.join(tempDir("links"), "me");
  fs.symlinkSync(user.me, link, "junction");
  const there = { ...user, me: link, keyFile: moved };
  await write(there, "x");
  await discard(there);
  assert.deepEqual(fs.readFileSync(moved), key);
  assert.match(git(user.me, "check-ignore", moved), /my\.key/);
});

test("a broken post, and a broken profile, that stop a publish go as well", async () => {
  const { user } = await withPosts();
  const before = disk(user);
  const key = await write(user, "x");
  fs.appendFileSync(path.join(user.me, `${formatRef(key)}.txt`), "more");
  fs.appendFileSync(path.join(user.me, user.identity.publicKey, "profile.txt"), "more");
  assert.ok((await publishState(user.me, user.keyFile)).problems.length > 1);
  assert.deepEqual((await discard(user)).problems, []);
  assert.deepEqual(disk(user), before);
});

test("a private item is named as nothing else, also in a commit that was not pushed", async () => {
  const user = await setUpUser("philLapsley");
  await writeOwnPost(user.me, user.identity, { title: "Dinner", text: "Secret", readers: [] });
  await failedPublish(user);
  const { discards } = await publishState(user.me, user.keyFile);
  assert.deepEqual(
    discards.map((d) => [d.what, d.private]),
    [["a private item", true]],
  );
});

test("the picture of a private post is only a private file in what a discard takes away", async () => {
  const user = await setUpUser("philLapsley");
  await writeOwnPost(user.me, user.identity, {
    text: "Secret",
    images: [{ bytes: IMAGES.png, alt: "a cat" }],
    readers: [],
  });
  await failedPublish(user);
  const { discards } = await publishState(user.me, user.keyFile);
  assert.deepEqual(discards.map((d) => [d.what, d.private, d.unsure]).sort(), [
    ["a private file", true, true],
    ["a private item", true, true],
  ]);
});

function nntp2(user: NewUser, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: tempDir("connections") },
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

test("the command lists what becomes of each change, and does nothing without a yes", async () => {
  const { user, edited, removed } = await withPosts();
  await editOwnItem(user.me, user.identity, edited.id, { body: bytes("again") });
  await removeOwnItem(user.me, user.identity, removed.id);
  const asked = nntp2(user, "repository", "discard");
  assert.equal(asked.status, 2);
  assert.match(asked.err, /Pass --yes to discard it/);
  assert.match(asked.out, /\(an edit of your post "again"\): deleted$/m);
  assert.match(asked.out, /\(a post, reply or reaction\): comes back$/m);
  assert.match(asked.out, /This cannot be undone\. What you never published exists nowhere else\./);
  assert.doesNotMatch(asked.out, /An earlier publish/);

  assert.equal(nntp2(user, "repository", "discard", "--json").status, 2);
  const json = nntp2(user, "repository", "discard", "--yes", "--json");
  assert.deepEqual((JSON.parse(json.out) as { discards: unknown[] }).discards, []);
  assert.match(nntp2(user, "repository", "discard", "--yes").out, /^Nothing to discard\.$/m);

  await write(user, "x");
  await failedPublish(user);
  const run = nntp2(user, "repository", "discard", "--yes");
  assert.equal(run.status, 0, run.err);
  assert.match(run.out, /An earlier publish of these failed/);
  assert.match(run.out, /^Discarded\. Everything you have is published\.$/m);
});

test("a command that removes something says who may have it", async () => {
  const { user, edited } = await withPosts();
  const never = await write(user, "x");
  const gone = nntp2(user, "item", "remove", `${never.author}/${never.id}`).out;
  assert.match(gone, /This was never published, so nobody has it\./);
  assert.doesNotMatch(gone, /repository publish/, "there is nothing to publish");
  assert.match(
    nntp2(user, "item", "remove", `${edited.author}/${edited.id}`).out,
    /Copies may remain\.[^]*repository publish/,
  );
  const unsure = await write(user, "y");
  await failedPublish(user);
  assert.match(
    nntp2(user, "item", "remove", `${unsure.author}/${unsure.id}`).out,
    /An earlier publish may have sent it\./,
  );
});
