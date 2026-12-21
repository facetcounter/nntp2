/** Private posts from end to end: three people, each with a repository, and what each of them sees. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readItem } from "../src/item.ts";
import { PRIVATE_WARNING, sectionOf, whoCanRead } from "../src/privacy.ts";
import { isSealed } from "../src/private.ts";
import { writeProfile } from "../src/profile.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate, reactionRemove } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { repositoryChanges, repositoryPublish, repositoryVerify } from "../src/verbs/repository.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import type { ItemView, ThreadView } from "../src/views.ts";
import { git, newUser, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const run = async <Input, Result>(verb: Verb<Input, Result>, { paths }: Person, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

async function person(handle: string) {
  const { me, keyFile, url, identity } = await newUser(handle);
  const paths: Paths = { meDir: me, keyFile, connectionsDir: path.join(tempDir("ws"), "connections") };
  return { handle, paths, url, identity, key: identity.publicKey };
}
type Person = Awaited<ReturnType<typeof person>>;

const publish = async (who: Person) =>
  run(repositoryPublish, who, { confirm: true, shown: (await run(repositoryChanges, who)).hash });
/** Publishes what `from` has, and has each of the others fetch it. */
async function send(from: Person, ...to: Person[]): Promise<void> {
  await publish(from);
  for (const who of to) await run(connectionPull, who);
}

const PEOPLE = ["philLapsley", "brianKantor", "facetcounter-test"] as const;

/** Three people who all have each other as connections, and have published that. Git takes seconds over it, so it is done once. */
const originals = (async () => {
  const all = await Promise.all(PEOPLE.map(person));
  for (const who of all) await publish(who);
  for (const who of all) {
    for (const other of all) if (other !== who) await run(connectionCreate, who, { location: other.url });
    await publish(who);
  }
  for (const who of all) await run(connectionPull, who);
  return all.map((who) => {
    const saved = tempDir("saved");
    const dirs = [who.url, who.paths.meDir, who.paths.connectionsDir].map((dir, i) => ({
      dir,
      saved: path.join(saved, String(i)),
    }));
    for (const { dir, saved } of dirs) fs.cpSync(dir, saved, { recursive: true });
    return { who, dirs };
  });
})();

/**
 * Those three as they were at first, for one test. They go back to the same
 * paths, because each profile names the addresses of the others, and a fetch
 * goes by those. So the tests in this file must run one after another, as they do.
 */
async function threePeople(): Promise<[phil: Person, brian: Person, tester: Person]> {
  const people = (await originals).map(({ who, dirs }) => {
    for (const { dir, saved } of dirs) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.cpSync(saved, dir, { recursive: true });
    }
    return who;
  });
  return people as [Person, Person, Person];
}

const threads = async (who: Person) => (await run(feedShow, who)).threads;
const itemsIn = (list: readonly ThreadView[]): ItemView[] =>
  list.flatMap((t) => [...(t.item === undefined ? [] : [t.item]), ...itemsIn(t.replies)]);

/** The bytes of every file under `dir`, with git's own. */
function everything(dir: string): Buffer[] {
  const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
  return files.map((e) => fs.readFileSync(path.join(e.parentPath, e.name)));
}

test("Phil writes to Brian, who reads it, replies and reacts, and the third sees none of it", async () => {
  const [phil, brian, tester] = await threePeople();
  const post = await run(postCreate, phil, {
    title: "Dinner",
    text: "At eight, in secret. #sourdough",
    to: ["briankantor"],
  });
  assert.equal(post.notes, undefined);
  const mine = itemsIn(post.feed.threads)[0]!;
  assert.equal(whoCanRead(mine), "You sent this to brianKantor.");
  await send(phil, brian, tester);

  const got = (await threads(brian))[0]!.item!;
  assert.deepEqual([got.title, got.text, got.name], ["Dinner", "At eight, in secret. #sourdough", "philLapsley"]);
  assert.equal(whoCanRead(got), "philLapsley says this is for you.");
  assert.deepEqual(await threads(tester), [], "no post and no placeholder");
  const tagged = async (who: Person) => itemsIn((await run(feedShow, who, { tag: "sourdough" })).threads);
  assert.deepEqual(
    (await tagged(brian)).map((i) => i.key),
    [post.key],
  );
  assert.deepEqual(await tagged(tester), []);

  const reply = await run(replyCreate, brian, { ref: post.key, text: "I will be there." });
  await run(reactionCreate, brian, { ref: post.key, emoji: "🎉" });
  await send(brian, phil, tester);
  const [thread] = await threads(phil);
  assert.equal(thread!.replies[0]!.item!.text, "I will be there.");
  assert.equal(whoCanRead(thread!.replies[0]!.item!), "brianKantor says this is for you.");
  assert.deepEqual(
    thread!.reactions.map((r) => [r.emoji, r.names]),
    [["🎉", ["brianKantor"]]],
  );
  assert.deepEqual(await threads(tester), [], "nothing says that Brian answered something");

  // A reaction that is private is still one that can be found and taken back.
  assert.equal((await run(reactionCreate, brian, { ref: post.key, emoji: "🎉" })).key, undefined);
  assert.equal((await run(reactionRemove, brian, { ref: post.key, emoji: "🎉" })).removed, 1);

  // The third can check the files, and can neither answer nor see what is in them.
  const { connections } = await run(repositoryVerify, tester);
  assert.deepEqual(
    connections.map((c) => [c.items, c.problems]),
    [
      [1, []],
      [2, []],
    ],
  );
  await assert.rejects(run(replyCreate, tester, { ref: reply.key, text: "?" }), /your key does not open it/);
  await assert.rejects(run(reactionCreate, tester, { ref: post.key, emoji: "👍" }), Refused);

  // Nothing opened is on anyone's disk, in a copy or in git, where it is compressed and so is looked for by content.
  for (const who of [phil, brian, tester]) {
    for (const dir of [who.paths.meDir, who.paths.connectionsDir]) {
      for (const bytes of everything(dir)) {
        for (const word of ["Dinner", "in secret", "sourdough", "I will be there", "🎉"])
          assert.ok(!bytes.includes(word), word);
      }
    }
    assert.doesNotMatch(git(who.paths.meDir, "log", "-p", "--format=%B"), /Dinner|in secret|I will be there/);
  }
});

test("a reply in a group goes to the whole group, and a post with nobody is for its author", async () => {
  const [phil, brian, tester] = await threePeople();
  const post = await run(postCreate, phil, { text: "Both of you", to: [brian.key, "facetcounter-test", brian.key] });
  await run(postCreate, phil, { text: "Note to myself", private: true });
  await send(phil, brian, tester);
  assert.equal(itemsIn(await threads(phil)).filter((i) => whoCanRead(i) === "Only you can read this.").length, 1);
  const [got, ...none] = itemsIn(await threads(tester));
  assert.deepEqual(none, []);
  assert.equal(whoCanRead(got!), "philLapsley says this is for you and brianKantor.");
  await run(replyCreate, tester, { ref: post.key, text: "Hello both" });
  await send(tester, phil, brian);
  for (const who of [phil, brian]) {
    const reply = (await threads(who)).find((t) => t.replies.length > 0)!.replies[0]!.item!;
    assert.equal(reply.text, "Hello both");
    assert.equal(reply.private!.to.length, 2);
  }
});

test("an edit keeps the readers, and nothing goes from private to public", async () => {
  const [phil, brian, tester] = await threePeople();
  const post = await run(postCreate, phil, { text: "First", to: ["brianKantor"] });
  const edit = await run(itemEdit, phil, { ref: post.key, text: "Second" });
  assert.match(edit.key, /\/2$/);
  await send(phil, brian, tester);
  const [got] = itemsIn(await threads(brian));
  assert.deepEqual([got!.text, got!.edited, got!.private!.to.length], ["Second", true, 1]);
  assert.deepEqual(await threads(tester), []);

  const open = await run(postCreate, phil, { text: "For all" });
  await run(itemEdit, phil, { ref: open.key, text: "For all of you" });
  await send(phil, tester);
  const [all] = itemsIn(await threads(tester));
  assert.deepEqual([all!.text, all!.private], ["For all of you", undefined]);
});

test("a reader whose key is gone is named: an edit waits for a yes, and a reply says so", async () => {
  const [phil, brian, tester] = await threePeople();
  const post = await run(postCreate, phil, { text: "Both", to: ["brianKantor", "facetcounter-test"] });
  await send(phil, brian);
  // Both lose the third's key: the copy is not there any more.
  for (const who of [phil, brian]) {
    fs.rmSync(path.join(who.paths.connectionsDir, "facetcounter-test"), { recursive: true });
  }
  const shown = itemsIn(await threads(brian))[0]!;
  assert.deepEqual(
    shown.private!.leftOut.map((r) => r.name),
    ["facetcounter-test"],
  );
  const reply = await run(replyCreate, brian, { ref: post.key, text: "Only Phil gets this" });
  assert.match(reply.notes!.join(), /^Left out.*: facetcounter-test\.$/);

  const change = { ref: post.key, text: "Now for one" };
  await assert.rejects(
    run(itemEdit, phil, change),
    (e) => e instanceof Refused && /could not read the new version: facetcounter-test\./.test(e.message),
  );
  assert.equal(fs.existsSync(path.join(phil.paths.meDir, post.key.replace(/1$/, "2.txt"))), false);
  const edit = await run(itemEdit, phil, { ...change, leaveOut: true });
  assert.equal(whoCanRead(itemsIn(edit.feed.threads)[0]!), "You sent this to brianKantor.");
  await send(phil, tester);
  assert.equal(itemsIn(await threads(tester))[0]!.text, "Both", "someone who could read a version can keep it");
});

test("choosing readers is refused when it cannot do what was asked", async () => {
  const [phil, brian] = await threePeople();
  const refused = async (given: object, why: RegExp) =>
    assert.rejects(
      async () => run(postCreate, phil, { text: "x", ...given }),
      (e) => e instanceof Refused && why.test(e.message),
    );
  await refused({ to: ["nobody"] }, /no connection called nobody/);
  await refused({ to: "brianKantor" }, /must be a list/);
  await refused({ to: [""] }, /must be a list/);
  await refused({ private: "yes" }, /true or false/);
  const images = [{ data: Buffer.from(IMAGES.png).toString("base64"), alt: "a square" }];
  await refused({ private: true, images }, /cannot have images yet/);

  // Brian's profile, as an nntp2 from before this would sign it, then with a key that nothing can be sealed to.
  const copy = path.join(phil.paths.connectionsDir, "brianKantor", brian.key, "profile.txt");
  for (const encryptKey of [undefined, "0".repeat(2432)]) {
    const profile = { handle: "brianKantor", ...(encryptKey === undefined ? {} : { encryptKey }) };
    fs.writeFileSync(copy, await writeProfile(brian.identity, profile));
    await refused({ to: ["brianKantor"] }, /brianKantor cannot be sent anything private yet/);
  }
  assert.equal((await run(repositoryChanges, phil)).changes.length, 0, "nothing was written");
});

test("notes say who will not see it yet, and when nobody could answer", async () => {
  const [phil, brian] = [await person("philLapsley"), await person("brianKantor")];
  await publish(brian);
  await publish(phil);
  await run(connectionCreate, phil, { location: brian.url });
  const { notes } = await run(postCreate, phil, { text: "x", to: ["brianKantor"] });
  assert.deepEqual(notes, [
    "brianKantor does not have you as a connection, so they will not see this until they add you.",
  ]);
  const file = path.join(phil.paths.meDir, phil.key, "profile.txt");
  fs.writeFileSync(file, await writeProfile(phil.identity, { handle: "philLapsley" }));
  assert.match((await run(postCreate, phil, { text: "x", private: true })).notes!.join(), /Nobody can write to you/);
});

test("what is not published is divided into public and private, with no title and no reader", async () => {
  const [phil] = await threePeople();
  const changes = async () => {
    const state = await run(repositoryChanges, phil);
    return state.changes.map((c) => [c.kind, c.private, c.what]);
  };
  const post = await run(postCreate, phil, { title: "Dinner", text: "Secret", to: ["brianKantor"] });
  assert.deepEqual(await changes(), [["new", true, "a private item"]]);
  assert.doesNotMatch(JSON.stringify(await run(repositoryChanges, phil)), /Dinner|Secret|brianKantor/);
  const open = await run(postCreate, phil, { text: "Hello" });
  const state = await run(repositoryChanges, phil);
  assert.deepEqual(
    [sectionOf(state, "public"), sectionOf(state, "private")].map((s) => [s.changes.length, s.unpushed, s.empty]),
    [
      [1, 0, false],
      [1, 0, false],
    ],
  );
  await publish(phil);
  assert.ok(sectionOf(await run(repositoryChanges, phil), "private").empty);

  // A later version, and one that is gone and known only from what was committed.
  await run(itemEdit, phil, { ref: post.key, text: "Secret again" });
  assert.deepEqual(await changes(), [["new", true, "a private item"]]);
  await publish(phil);
  await run(itemRemove, phil, { ref: post.key.slice(0, -2) });
  assert.deepEqual(await changes(), [
    ["removed", true, "a private item"],
    ["removed", true, "a private item"],
  ]);
  await run(itemRemove, phil, { ref: open.key.slice(0, -2) });
  assert.deepEqual((await run(repositoryChanges, phil)).changes.map((c) => c.private).sort(), [false, true, true]);
});

test("a commit that was not pushed counts where its files do", async () => {
  const [phil] = await threePeople();
  const counts = async () => {
    const { unpushed, unpushedPublic, unpushedPrivate } = await run(repositoryChanges, phil);
    return [unpushed, unpushedPublic, unpushedPrivate];
  };
  git(phil.paths.meDir, "remote", "set-url", "--push", "origin", "/nowhere");
  const post = await run(postCreate, phil, { text: "Secret", private: true });
  await assert.rejects(publish(phil), /push failed/);
  assert.deepEqual(await counts(), [1, 0, 1]);
  await run(postCreate, phil, { text: "Hello" });
  await assert.rejects(publish(phil), /push failed/);
  assert.deepEqual(await counts(), [1, 1, 1], "one commit takes the place of both");
  await run(itemRemove, phil, { ref: post.key });
  await run(postCreate, phil, { text: "Hello again" });
  await assert.rejects(publish(phil), /push failed/);
  assert.deepEqual(await counts(), [1, 1, 0], "the private one is in no commit any more");
  git(phil.paths.meDir, "commit", "-q", "--allow-empty", "-m", "by hand");
  assert.deepEqual(await counts(), [2, 2, 0]);
  git(phil.paths.meDir, "remote", "set-url", "--push", "origin", phil.url);
  await publish(phil);
  assert.deepEqual(await counts(), [0, 0, 0]);
});

test("a private file that is damaged stops neither the feed nor anyone else's posts", async () => {
  const [phil, brian] = await threePeople();
  const bad = await run(postCreate, phil, { text: "Damaged later", to: ["brianKantor"] });
  await run(postCreate, phil, { text: "Fine", to: ["brianKantor"] });
  await send(phil, brian);
  const file = path.join(brian.paths.connectionsDir, "philLapsley", `${bad.key}.txt`);
  const raw = fs.readFileSync(file);
  raw[raw.length - 1]! ^= 1;
  fs.writeFileSync(file, raw);
  assert.deepEqual(
    itemsIn(await threads(brian)).map((i) => i.text),
    ["Fine"],
  );
});

test("every private item in a tree is one that anyone can check and nobody else can open", async () => {
  const [phil] = await threePeople();
  const { key } = await run(postCreate, phil, { text: "Secret", to: ["brianKantor"] });
  const item = await readItem(new Uint8Array(fs.readFileSync(path.join(phil.paths.meDir, `${key}.txt`))));
  assert.ok(isSealed(item));
  assert.match(PRIVATE_WARNING, /^Only the people you chose can open this\./);
});
