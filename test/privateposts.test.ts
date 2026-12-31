/** Private posts from end to end: three people, each with a repository, and what each of them sees. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { cleanImage, imageKind } from "../src/image.ts";
import { readItem, writeItem } from "../src/item.ts";
import { PRIVATE_WARNING, sectionOf, whoCanRead } from "../src/privacy.ts";
import { isSealed } from "../src/private.ts";
import { writeProfile } from "../src/profile.ts";
import { encryptionOf } from "../src/seal.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { fileGet, fileRemove } from "../src/verbs/file.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate, reactionRemove } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { repositoryChanges, repositoryPublish, repositorySet, repositoryVerify } from "../src/verbs/repository.ts";
import { NotFound, type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import type { ItemView, ThreadView } from "../src/views.ts";
import { git, newUser, tempDir } from "./helpers.ts";
import { IMAGES, SECRET, SVG, TAGGED } from "./images.ts";
import { bytesOf, noise } from "./pictures.ts";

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
  const images = [{ data: Buffer.from(SVG).toString("base64"), alt: "a square" }];
  await refused({ private: true, images }, /not a JPEG, PNG, GIF or WebP image/);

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

test("a commit with only a private post and its picture counts as private alone", async () => {
  const [phil] = await threePeople();
  git(phil.paths.meDir, "remote", "set-url", "--push", "origin", "/nowhere");
  await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], private: true });
  await assert.rejects(publish(phil), /push failed/);
  const { unpushed, unpushedPublic, unpushedPrivate } = await run(repositoryChanges, phil);
  assert.deepEqual([unpushed, unpushedPublic, unpushedPrivate], [1, 0, 1]);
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

// Images.

const image = (bytes: Uint8Array, alt = "a cat") => ({ data: Buffer.from(bytes).toString("base64"), alt });
/** The names in the user's own `files/`. */
const filesOf = (who: Person): string[] => {
  const dir = path.join(who.paths.meDir, who.key, "files");
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
};
/** The version `key`, opened by `who`, from the repository of `from`. */
const opened = async (key: string, from: Person, who: Person) =>
  readItem(
    new Uint8Array(fs.readFileSync(path.join(from.paths.meDir, `${key}.txt`))),
    undefined,
    await encryptionOf(who.identity),
  );
/** What `file get` takes for the file `name` of the version `key`. */
const wanted = (key: string, name: string) => {
  const [author, ...item] = key.split("/");
  return { author, name, item: item.join("/") };
};
const notFound = (run: Promise<unknown>) => assert.rejects(run, NotFound);

test("Brian sees the picture in a private post, Phil sees nothing, and nothing in the open says what it is", async () => {
  const [phil, brian, tester] = await threePeople();
  const { raw, clean } = TAGGED.jpg;
  const post = await run(postCreate, tester, { text: "Look", images: [image(raw)], to: ["brianKantor"] });
  const [name, ...more] = filesOf(tester);
  assert.match(name!, /^[0-9a-f]{64}\.sealed$/);
  assert.deepEqual(more, []);
  const changes = (await run(repositoryChanges, tester)).changes;
  assert.deepEqual(changes.map((c) => [c.what, c.private]).sort(), [
    ["a private file", true],
    ["a private item", true],
  ]);
  await send(tester, phil, brian);
  const { unpushed, changes: left } = await run(repositoryChanges, tester);
  assert.deepEqual([unpushed, left], [0, []]);

  const got = itemsIn(await threads(brian))[0]!;
  assert.deepEqual([got.text, got.files], [`Look\n\n![a cat](files/${name})\n`, [name]]);
  for (const who of [tester, brian]) {
    assert.deepEqual(Buffer.from(await run(fileGet, who, wanted(post.key, name!))), Buffer.from(clean));
  }
  assert.deepEqual(await threads(phil), []);
  await notFound(run(fileGet, phil, wanted(post.key, name!)));
  // Phil can check it all the same.
  for (const c of (await run(repositoryVerify, phil)).connections) assert.deepEqual(c.problems, []);

  // Neither the key, nor the description, nor a byte of the picture is anywhere but in the sealed parts.
  const key = (await opened(post.key, tester, brian)).fileKeys!.get(name!)!;
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(await run(feedShow, brian)).includes(key), false, "the page never gets the key");
  const index = fs.readFileSync(path.join(tester.paths.meDir, tester.key, "index.json"), "utf8");
  assert.ok(index.includes(name!));
  const picture = Buffer.from(clean.slice(100, 140));
  for (const who of [phil, brian, tester]) {
    for (const dir of [who.paths.meDir, who.paths.connectionsDir]) {
      for (const bytes of everything(dir)) {
        for (const secret of [key, Buffer.from(key, "hex"), "a cat", SECRET, picture])
          assert.ok(!bytes.includes(secret));
      }
    }
  }
  assert.doesNotMatch(git(tester.paths.meDir, "log", "--format=%B"), /[0-9a-f]{64}|cat|image/);
});

test("file get opens a picture only for the post that names it", async () => {
  const [phil, brian] = await threePeople();
  const both = { images: [image(IMAGES.png)], to: ["brianKantor"] };
  const one = await run(postCreate, phil, { text: "One", ...both });
  const two = await run(postCreate, phil, { text: "Two", ...both });
  assert.equal(filesOf(phil).length, 2, "the same picture is two files, which nobody can tell");
  await send(phil, brian);
  const [name] = (await opened(one.key, phil, brian)).files;
  await run(fileGet, brian, wanted(one.key, name!));
  await notFound(run(fileGet, brian, wanted(two.key, name!)));
  await notFound(run(fileGet, brian, wanted(one.key.replace(/1$/, "2"), name!)));
  const { author } = wanted(one.key, name!);
  assert.throws(() => fileGet.input({ author, name }), NotFound);
  assert.throws(() => fileGet.input({ author, name, item: one.key.split("/")[1] }), NotFound, "it needs the version");
  assert.throws(() => fileGet.input({ author, name, item: "../../identity.key/1" }), NotFound);
  const plain = `${"a".repeat(64)}.png`;
  assert.throws(() => fileGet.input({ author, name: plain, item: one.key.split("/").slice(1).join("/") }), Refused);
});

test("a sealed file that is missing, changed, or no image leaves the post as it is", async () => {
  const [phil, brian] = await threePeople();
  const post = await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], to: ["brianKantor"] });
  await send(phil, brian);
  const [name] = filesOf(phil);
  const file = path.join(brian.paths.connectionsDir, "philLapsley", phil.key, "files", name!);
  const good = fs.readFileSync(file);
  const missing = async () => {
    await notFound(run(fileGet, brian, wanted(post.key, name!)));
    const [shown] = itemsIn(await threads(brian));
    assert.match(shown!.text!, /!\[a cat\]/);
  };
  const changed = Buffer.from(good);
  changed[70]! ^= 1;
  fs.writeFileSync(file, changed);
  await missing();
  const { connections } = await run(repositoryVerify, brian);
  assert.match(connections.find((c) => c.problems.length > 0)!.problems[0]!.reason, /do not match its name/);
  fs.rmSync(file);
  await missing();

  // Its author's tool named it with another key, so it is whole and does not open.
  const wrong = await writeItem(phil.identity, {
    body: new TextEncoder().encode("Mine"),
    readers: [],
    files: [name!],
    fileKeys: new Map([[name!, "0".repeat(64)]]),
  });
  const { id } = wrong.key;
  fs.mkdirSync(path.join(phil.paths.meDir, phil.key, id));
  fs.writeFileSync(path.join(phil.paths.meDir, phil.key, id, "1.txt"), wrong.raw);
  await notFound(run(fileGet, phil, wanted(`${phil.key}/${id}/1`, name!)));
  await run(fileGet, phil, wanted(post.key, name!));
});

test("an edit keeps the file and its key, and a file goes only with the last version that names it", async () => {
  const [phil, brian] = await threePeople();
  const post = await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], to: ["brianKantor"] });
  const [name] = filesOf(phil);
  const [first] = itemsIn(await threads(phil));
  const edit = await run(itemEdit, phil, { ref: post.key, text: `Look again\n\n${first!.text!}` });
  assert.deepEqual(filesOf(phil), [name]);
  assert.deepEqual((await opened(edit.key, phil, phil)).fileKeys, (await opened(post.key, phil, phil)).fileKeys);
  await send(phil, brian);
  await run(fileGet, brian, wanted(edit.key, name!));

  await run(itemRemove, phil, { ref: post.key });
  assert.deepEqual(filesOf(phil), [name], "version 2 names it");
  assert.deepEqual((await run(repositoryChanges, phil)).problems, []);
  const bare = await run(itemEdit, phil, { ref: edit.key, text: "No picture now" });
  assert.deepEqual((await opened(bare.key, phil, phil)).files, []);
  assert.deepEqual(filesOf(phil), [name]);
  await run(itemRemove, phil, { ref: post.key.slice(0, -2) });
  assert.deepEqual(filesOf(phil), []);
  const { changes, problems } = await run(repositoryChanges, phil);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    new Set(changes.map((c) => `${c.kind}: ${c.what}, ${c.private}`)),
    new Set(["removed: a private file, true", "removed: a private item, true"]),
  );
});

test("removing another post leaves the picture of a private one", async () => {
  const [phil] = await threePeople();
  await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], private: true });
  const open = await run(postCreate, phil, { text: "Open", images: [image(IMAGES.gif)] });
  const other = await run(postCreate, phil, { text: "Mine", images: [image(IMAGES.png)], private: true });
  assert.equal(filesOf(phil).length, 3);
  for (const { key } of [open, other]) await run(itemRemove, phil, { ref: key });
  assert.equal(filesOf(phil).length, 1);
  assert.deepEqual((await run(repositoryChanges, phil)).problems, []);
});

/** Writes an item of `who` that does not open for them, as if another tool sealed it without its author. Returns its directory. */
async function closedItem(who: Person, other: Person, id?: string, version = 1): Promise<string> {
  const body = new TextEncoder().encode("x");
  const { raw, key } = await writeItem(who.identity, {
    body,
    readers: [],
    version,
    ...(id === undefined ? {} : { id }),
  });
  const theirs = await writeItem(other.identity, { body, readers: [] });
  const cut = (bytes: Uint8Array) => Buffer.from(bytes).indexOf("\n\n") + 2;
  const signed = new Uint8Array(
    Buffer.concat([raw.slice(raw.indexOf(10) + 1, cut(raw)), theirs.raw.slice(cut(theirs.raw))]),
  );
  const sig = new TextEncoder().encode(`sig: ${await who.identity.sign(signed)}\n`);
  const dir = path.join(who.paths.meDir, who.key, key.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${version}.txt`), Buffer.concat([sig, signed]));
  return dir;
}

test("removing a version leaves its picture while a private item of the user's does not open", async () => {
  const [phil, brian] = await threePeople();
  const post = await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], private: true });
  const open = await run(postCreate, phil, { text: "Open", images: [image(IMAGES.gif)] });
  const [name] = filesOf(phil).filter((file) => file.endsWith(".sealed"));
  await closedItem(phil, brian, post.key.split("/")[1], 2);
  await run(itemRemove, phil, { ref: post.key });
  assert.ok(filesOf(phil).includes(name!), "version 2 could name it");
  await run(itemRemove, phil, { ref: open.key });
  assert.deepEqual(filesOf(phil), [name], "a private item names no public image, so that one goes");
});

test("a file that only a closed private item could use stops a publish, which says how to go on", async () => {
  const [phil, brian] = await threePeople();
  const post = await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], private: true });
  const refOf = (dir: string) => `${phil.key}/${path.basename(dir)}/1`;
  const refs = [refOf(await closedItem(phil, brian)), refOf(await closedItem(phil, brian))].sort();
  await publish(phil);
  await run(itemRemove, phil, { ref: post.key });
  const [name] = filesOf(phil);
  const problems = async () => (await run(repositoryChanges, phil)).problems;
  assert.deepEqual(await problems(), [
    `${phil.key}/files/${name}: 2 private items of yours do not open, and could use this file. If you do not need ` +
      `them, remove each with "nntp2 item remove ${refs[0]}", "nntp2 item remove ${refs[1]}". Then delete the file.`,
  ]);
  await assert.rejects(publish(phil), /private items of yours do not open/);

  // Doing what it says, and nothing else, gets the user out.
  await run(itemRemove, phil, { ref: refs[0] });
  assert.match(
    (await problems()).join(),
    new RegExp(`a private item of yours does .* it with "nntp2 item remove ${refs[1]}"`),
  );
  await run(itemRemove, phil, { ref: refs[1] });
  assert.match((await problems()).join(), /no post of yours uses this file\. Delete the file/);
  await run(fileRemove, phil, { name });
  await publish(phil);
  const { changes, unpushed } = await run(repositoryChanges, phil);
  assert.deepEqual([await problems(), changes, unpushed, filesOf(phil)], [[], [], 0, []]);
});

test("a sealed file that nothing names stops a publish, and is never called unused while a private item is closed", async () => {
  const [phil, brian] = await threePeople();
  const post = await run(postCreate, phil, { text: "Look", images: [image(IMAGES.png)], private: true });
  const [name] = filesOf(phil);
  await assert.rejects(run(fileRemove, phil, { name }), /a post of yours uses that file/);
  // As if the save was cut short before the post was written.
  fs.rmSync(path.join(phil.paths.meDir, post.key.slice(0, -2)), { recursive: true });
  const { problems, removable } = await run(repositoryChanges, phil);
  assert.deepEqual(problems, [`${phil.key}/files/${name}: no post of yours uses this file. Delete the file.`]);
  assert.deepEqual(
    removable.map((r) => r.ref),
    [name],
  );
  await assert.rejects(publish(phil), /no post of yours uses this file/);

  const closed = await closedItem(phil, brian);
  const now = await run(repositoryChanges, phil);
  assert.deepEqual(now.removable, []);
  assert.match(now.problems.join(), /a private item of yours does not open, and could use this file/);
  assert.doesNotMatch(now.problems.join(), /cannot be read/);
  await assert.rejects(run(fileRemove, phil, { name }), /cannot be read could use it/);

  fs.rmSync(closed, { recursive: true });
  assert.deepEqual((await run(fileRemove, phil, { name })).problems, []);
  assert.deepEqual(filesOf(phil), []);
});

test("a picture over the limit is made smaller in a private post, and in nothing else", async () => {
  const [phil] = await threePeople();
  const large = await bytesOf(noise(1600, 1200).jpeg({ quality: 95 }));
  assert.ok(large.length > 1_000_000);
  const stored = async (given: object) => {
    const before = new Set(filesOf(phil));
    const { key } = await run(postCreate, phil, { text: "Look", ...given });
    const [name] = filesOf(phil).filter((f) => !before.has(f));
    const size = fs.statSync(path.join(phil.paths.meDir, phil.key, "files", name!)).size;
    const input = name!.endsWith(".sealed") ? wanted(key, name!) : { author: phil.key, name };
    return { size, shown: await run(fileGet, phil, input) };
  };
  const secret = await stored({ images: [image(large)], private: true });
  assert.equal(secret.size, 524_336);
  assert.equal(imageKind(secret.shown), "jpg");
  assert.ok(secret.shown.length <= 500_000);

  const small = await stored({ images: [image(IMAGES.gif)], private: true });
  assert.equal(small.size, 262_192);
  assert.deepEqual(Buffer.from(small.shown), Buffer.from(IMAGES.gif), "one under the limit is as it was");

  const open = await stored({ images: [image(large)] });
  assert.equal(open.shown.length, open.size);
  assert.ok(open.size > 1_000_000);

  assert.equal((await run(repositorySet, phil, { privateImageBytes: 1_000_000 })).privateImageBytes, 1_000_000);
  const raised = await stored({ images: [image(large)], private: true });
  assert.equal(raised.size, 1_048_624);
  assert.ok(raised.shown.length > 500_000);
  // This process keeps the latest memory it has read, also when `threePeople` puts an earlier file back.
  await run(repositorySet, phil, { privateImageBytes: 500_000 });
});

test("a picture that is over the limit only by its metadata is not scaled, and a GIF like that still moves", async () => {
  const [phil] = await threePeople();
  const stored = async (bytes: Uint8Array) => {
    const before = new Set(filesOf(phil));
    const { key } = await run(postCreate, phil, { text: "Look", images: [image(bytes)], private: true });
    const [name] = filesOf(phil).filter((file) => !before.has(file));
    return run(fileGet, phil, wanted(key, name!));
  };
  // What follows the end of an image is none of it, as a phone puts a second picture there.
  const padded = (bytes: Uint8Array) => new Uint8Array(Buffer.concat([bytes, Buffer.alloc(600_000, "x")]));
  const photo = await bytesOf(noise(400, 300).jpeg());
  // With `equals`, because `deepEqual` takes minutes to say how two pictures differ.
  const isCleaned = async (shown: Uint8Array, bytes: Uint8Array<ArrayBuffer>) =>
    Buffer.from(shown).equals((await cleanImage(bytes)).bytes);
  assert.ok(await isCleaned(await stored(padded(photo)), photo), "the photo is not compressed again");

  const frames = await Promise.all([noise(40, 30).png().toBuffer(), noise(40, 30).negate().png().toBuffer()]);
  const moving = await bytesOf(sharp(frames, { join: { animated: true } }).gif({ delay: [100, 100] }));
  const shown = await stored(padded(moving));
  assert.deepEqual([imageKind(shown), (await sharp(shown).metadata()).pages], ["gif", 2]);
  assert.ok(await isCleaned(shown, moving));

  // One over the most that the format allows is still made smaller.
  const huge = await bytesOf(noise(1600, 1200).png());
  assert.ok(huge.length > 5_000_000);
  assert.ok((await stored(huge)).length <= 500_000);
});
