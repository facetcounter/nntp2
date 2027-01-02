/**
 * Groups from end to end: three people, each with a repository. Phil is
 * connected with both others, and they are not connected with each other.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { handleApi } from "../app/api.ts";
import { root } from "../src/config.ts";
import { MOST_READ } from "../src/groups.ts";
import { readItem } from "../src/item.ts";
import { formatMember, groupId, MESSAGE_TYPE } from "../src/message.ts";
import { removeOwnFile } from "../src/own/items.ts";
import { PRIVATE_TYPE, sealContent } from "../src/private.ts";
import { readTree, spareFiles } from "../src/tree.ts";
import { writeSigned } from "../src/signed.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { personName } from "../src/privacy.ts";
import { formatRef } from "../src/ref.ts";
import { writeProfile } from "../src/profile.ts";
import { encryptionOf } from "../src/seal.ts";
import { connectionCreate, connectionPull, connectionRemove } from "../src/verbs/connection.ts";
import { feedSearch, feedShow } from "../src/verbs/feed.ts";
import { circleOf, groupList, groupPull, groupResume, groupSet, groupStop } from "../src/verbs/group.ts";
import { eventCreate } from "../src/verbs/event.ts";
import { itemEdit, itemFind, itemRemove } from "../src/verbs/item.ts";
import { tagList } from "../src/verbs/tag.ts";
import { messageCreate } from "../src/verbs/message.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { repositoryChanges, repositoryPublish } from "../src/verbs/repository.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import type { Groups } from "../src/views.ts";
import { git, newUser, remoteFiles, running, tempDir } from "./helpers.ts";

// The address of someone who is not a connection comes from someone else, so git is told to read none that is a path.
// The people here publish at paths, so these tests allow it, as a user could.
const allowPaths = path.join(tempDir("config"), "gitconfig");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;

const run = async <Input, Result>(verb: Verb<Input, Result>, { paths }: Person, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

async function person(handle: string) {
  const { me, keyFile, url, identity } = await newUser(handle);
  const ws = tempDir("ws");
  const membersDir = path.join(ws, "members");
  const paths: Paths = { meDir: me, keyFile, connectionsDir: path.join(ws, "connections"), membersDir };
  return { handle, paths, url, identity, key: identity.publicKey, membersDir };
}
type Person = Awaited<ReturnType<typeof person>>;

const publish = async (who: Person) =>
  run(repositoryPublish, who, { confirm: true, shown: (await run(repositoryChanges, who)).hash });
/** What "Fetch" does. */
const fetchAll = async (who: Person) => {
  await run(connectionPull, who);
  return run(groupPull, who);
};
const refused = (work: Promise<unknown>, why: RegExp) =>
  assert.rejects(work, (e) => e instanceof Refused && why.test(e.message));

/** Phil is connected with Brian and with the tester, both ways. */
async function three() {
  const [phil, brian, tester] = await Promise.all(["philLapsley", "brianKantor", "facetcounter-test"].map(person));
  const all = [phil!, brian!, tester!] as const;
  for (const who of all) await publish(who);
  for (const [a, b] of [
    [phil!, brian!],
    [phil!, tester!],
    [brian!, phil!],
    [tester!, phil!],
  ] as const) {
    await run(connectionCreate, a, { location: b.url });
  }
  for (const who of all) await publish(who);
  for (const who of all) await fetchAll(who);
  return { phil: phil!, brian: brian!, tester: tester! };
}

const texts = ({ groups }: Groups, i = 0) => groups[i]?.messages.map((m) => m.text);
const copies = (who: Person) => (fs.existsSync(who.membersDir) ? fs.readdirSync(who.membersDir).sort() : []);

test("a group of three reads everything, though two of them do not follow each other", async () => {
  const { phil, brian, tester } = await three();
  const sent = await run(messageCreate, phil, { with: ["brianKantor", "facetcounter-test"], text: "one" });
  assert.equal(sent.started, true);
  assert.equal(sent.group, await groupId([tester.key, phil.key, brian.key]));
  assert.deepEqual(
    sent.groups[0]!.people.map((p) => [personName(p), p.connection]),
    [
      ["brianKantor", true],
      ["facetcounter-test", true],
    ],
  );
  assert.equal(sent.groups[0]!.messages[0]!.unpublished, true);
  await publish(phil);
  assert.equal((await run(groupList, phil)).groups[0]!.messages[0]!.unpublished, undefined);

  // A public post of Brian's, and a message of his in a group that the tester cannot know of.
  await run(postCreate, brian, { text: "in public" });
  for (const who of [brian, tester]) await fetchAll(who);
  assert.deepEqual(copies(tester), [brian.key]);
  assert.deepEqual(copies(phil), [], "connections have their copies");
  const two = await run(messageCreate, brian, { with: ["philLapsley", tester.key], text: "two" });
  assert.equal(two.started, false);
  const { encryptKey } = await encryptionOf(tester.identity);
  await writeOwnItem(brian.paths.meDir, brian.identity, {
    body: new TextEncoder().encode("pushed on them"),
    readers: [{ publicKey: tester.key, encryptKey }],
    members: [brian, tester].map((p) => ({ publicKey: p.key, location: p.url })),
  });
  await publish(brian);
  await run(messageCreate, tester, { with: [brian.key, "philLapsley"], text: "three" });
  await publish(tester);

  for (const who of [phil, brian, tester]) {
    const seen = await fetchAll(who);
    const group = seen.groups.find((g) => g.id === sent.group)!;
    assert.deepEqual(
      group.messages.map((m) => m.text),
      ["one", "two", "three"],
      who.handle,
    );
    assert.deepEqual(group.warnings, []);
  }
  const { groups } = await run(groupList, tester);
  assert.equal(groups.length, 1, "Brian's own group is not known, and a stranger cannot make it so");
  const stranger = groups[0]!.people.find((p) => p.publicKey === brian.key)!;
  assert.equal(personName(stranger), "brianKantor (as philLapsley follows them)");
  assert.deepEqual([stranger.name, stranger.connection, stranger.location], [undefined, false, brian.url]);
  const { results } = await run(feedSearch, tester, { words: "t", kind: "message" });
  assert.deepEqual(
    results.map((r) => [r.line, r.name, r.group]),
    [
      ["three", "facetcounter-test", sent.group],
      ["two", undefined, sent.group],
    ],
  );
  assert.equal((await run(feedSearch, tester, { words: "two", public: "true" })).found, 0);
  const feed = JSON.stringify(await run(feedShow, tester));
  for (const hidden of ["in public", "one", "two", "three", "pushed"])
    assert.ok(!feed.includes(`"text":"${hidden}`), hidden);

  // Nothing about a message can be answered, whoever wrote it.
  for (const { key } of groups[0]!.messages) {
    await refused(run(replyCreate, tester, { ref: key, text: "no" }), /cannot be answered/);
    await refused(run(reactionCreate, tester, { ref: key, emoji: "👍" }), /cannot be answered/);
  }
});

test("a group starts only with people who follow each other, and is then known", async () => {
  const [phil, brian] = (await Promise.all(["philLapsley", "brianKantor"].map(person))) as [Person, Person];
  for (const who of [phil, brian]) await publish(who);
  await run(connectionCreate, phil, { location: brian.url });
  await refused(run(messageCreate, phil, { with: ["brianKantor"], text: "hi" }), /brianKantor has to add you/);
  await refused(run(messageCreate, phil, { with: ["nobody"], text: "hi" }), /no connection called nobody/);
  await refused(run(messageCreate, brian, { with: [phil.key], text: "hi" }), /no connection of yours/);
  await refused(run(messageCreate, phil, { with: [phil.key], text: "hi" }), /leave yourself out/);
  for (const given of [
    {},
    { with: [] },
    { with: "x" },
    { with: [""] },
    { with: ["brianKantor"], text: "" },
    { to: [] },
  ]) {
    assert.throws(() => messageCreate.input({ text: "hi", ...given }), Refused, JSON.stringify(given));
  }
  await run(connectionCreate, brian, { location: phil.url });
  await publish(brian);
  await fetchAll(phil);
  const { key, started } = await run(messageCreate, phil, { with: ["brianKantor", brian.key], text: "hi" });
  assert.ok(started);

  // In a group that is known, it works after a connection is removed. It is then read as anyone else is.
  await publish(phil);
  await run(connectionRemove, phil, { name: "brianKantor" });
  await refused(run(messageCreate, phil, { with: [brian.key], text: "again" }), /encryption key/);
  await fetchAll(phil);
  const again = await run(messageCreate, phil, { with: [brian.key], text: "again" });
  assert.deepEqual([again.started, texts(again)], [false, ["hi", "again"]]);

  // An edit keeps its place, writes the members again, and cannot have a title.
  await refused(run(itemEdit, phil, { ref: key, title: "Hi", text: "x" }), /no title/);
  const edited = await run(itemEdit, phil, { ref: key, text: "hi, edited" });
  assert.deepEqual(
    edited.groups![0]!.messages.map((m) => [m.text, m.edited]),
    [
      ["hi, edited", true],
      ["again", false],
    ],
  );
  const [first, second] = edited.groups![0]!.messages;
  assert.ok(Date.parse(first!.updated!) > Date.parse(first!.created), "when the edit was made");
  assert.equal(second!.updated, undefined);
  await refused(run(itemEdit, phil, { ref: key, text: "hi, over version 1" }), /version 2.*Nothing was saved/);
  const removed = await run(itemRemove, phil, { ref: key.split("/").slice(0, 2).join("/") });
  assert.deepEqual(texts({ groups: removed.groups! }), ["again"]);
  const post = await run(postCreate, phil, { text: "a post" });
  assert.equal((await run(itemRemove, phil, { ref: post.key })).groups, undefined);
});

test("without everyone's encryption key, nothing is sent or edited", async () => {
  const { phil, brian, tester } = await three();
  const { key } = await run(messageCreate, phil, { with: [brian.key, tester.key], text: "one" });
  const profile = path.join(phil.paths.connectionsDir, "brianKantor", brian.key, "profile.txt");
  const raw = await writeProfile(brian.identity, { handle: "brianKantor" });
  fs.writeFileSync(profile, raw);
  const why = /nothing was sent.*encryption key of brianKantor\./;
  await refused(run(messageCreate, phil, { with: [brian.key, tester.key], text: "two" }), why);
  await refused(run(itemEdit, phil, { ref: key, text: "one!", leaveOut: true }), why);
  assert.match((await run(groupList, phil)).groups[0]!.warnings.join(), /brianKantor has no encryption key/);
});

test("anyone in a group gives it a title, and removing that brings back the one before", async () => {
  const { phil, brian, tester } = await three();
  const everyone = { with: ["brianKantor", "facetcounter-test"] };
  await refused(run(groupSet, phil, { ...everyone, title: "Too early" }), /no messages with exactly brianKantor and/);
  await run(messageCreate, phil, { ...everyone, text: "one" });
  const first = await run(groupSet, phil, { ...everyone, title: "  Bike trip " });
  const change = first.groups[0]!.messages[1]!;
  assert.deepEqual(
    [first.groups[0]!.title, change.groupTitle, change.text, change.unpublished, change.key, first.group],
    ["Bike trip", "Bike trip", "Bike trip", true, first.key, first.groups[0]!.id],
  );
  assert.equal(first.groups[0]!.messages[0]!.groupTitle, undefined);
  await publish(phil);
  for (const who of [brian, tester]) await fetchAll(who);
  assert.equal((await run(groupList, tester)).groups[0]!.title, "Bike trip");

  // Brian is no connection of the tester's, and may give the group a title all the same.
  const second = await run(groupSet, brian, { with: ["philLapsley", tester.key], title: "Boat trip" });
  await publish(brian);
  assert.equal((await fetchAll(tester)).groups[0]!.title, "Boat trip");
  // Brian's copy is not read for a group that is stopped, so his title is not known there.
  const stopped = await run(groupStop, tester, { with: [phil.key, brian.key] });
  assert.deepEqual([stopped.groups[0]!.title, texts(stopped)], ["Bike trip", []]);

  await refused(run(itemEdit, brian, { ref: second.key, text: "Ship" }), /cannot be edited.*group set/);
  const contentOf = (key: string) => key.split("/").slice(0, 2).join("/");
  const removed = await run(itemRemove, brian, { ref: contentOf(second.key) });
  assert.equal(removed.groups![0]!.title, "Bike trip");
  const none = await run(itemRemove, phil, { ref: contentOf(first.key) });
  assert.deepEqual([none.groups![0]!.title, texts({ groups: none.groups! })], [undefined, ["one"]]);
});

test("a message has the tags in its text, for the people of its chat alone", async () => {
  const { phil, brian, tester } = await three();
  const { key } = await run(messageCreate, brian, { with: ["philLapsley"], text: "more on #bread" });
  const file = (ref: string) => fs.readFileSync(path.join(brian.paths.meDir, `${ref}.txt`));
  const inside = async (ref: string) => {
    const item = await readItem(file(ref), undefined, await encryptionOf(brian.identity));
    return [item.tags, item.to];
  };
  assert.deepEqual(await inside(key), [["bread"], [phil.key]]);
  assert.equal(file(key).indexOf("bread"), -1, "nothing of it in the clear");
  await publish(brian);
  for (const who of [phil, tester]) await fetchAll(who);

  const tagged = async (who: Person, tag: string) => ({
    list: (await run(tagList, who)).tags,
    messages: (await run(feedShow, who, { tag })).messages,
    found: (await run(feedSearch, who, { words: `#${tag}` })).results.map((r) => [r.kind, r.line]),
    hidden: (await run(feedSearch, who, { words: `#${tag}`, public: true })).found,
  });
  const only = { threads: 0, photos: 0, offers: 0, events: 0, messages: 1, people: 1 };
  for (const who of [brian, phil]) {
    assert.deepEqual(await tagged(who, "bread"), {
      list: [{ tag: "bread", ...only }],
      messages: 1,
      found: [["message", "more on #bread"]],
      hidden: 0,
    });
  }
  assert.deepEqual(await tagged(tester, "bread"), { list: [], messages: undefined, found: [], hidden: 0 });
  assert.equal(JSON.stringify(await run(feedShow, phil, { tag: "oat" })).includes('"messages"'), false);

  // An edit has the tags of its new text, and a change of the title has none.
  await run(itemEdit, brian, { ref: key, text: "more on #rye" });
  assert.deepEqual(await inside(key.replace(/1$/, "2")), [["rye"], [phil.key]]);
  const titled = await run(groupSet, brian, { with: ["philLapsley"], title: "All about #bread" });
  assert.deepEqual(
    titled.groups[0]!.messages.map((m) => m.tags),
    [["rye"], []],
  );
  assert.deepEqual((await run(tagList, brian)).tags, [{ tag: "rye", ...only }]);

  // No longer read, so none of its messages is on the page of a tag.
  await run(groupStop, brian, { with: ["philLapsley"] });
  assert.deepEqual((await run(tagList, brian)).tags, []);
});

test("group set refuses a title that a reader would ignore, and a group that is not read", async () => {
  const { phil, brian, tester } = await three();
  const everyone = { with: [brian.key, tester.key] };
  for (const [title, why] of [
    [undefined, /--title/],
    ["  ", /is empty/],
    ["a\nb", /one line/],
    ["x".repeat(81), /at most 80 characters/],
  ] as const) {
    assert.throws(
      () => groupSet.input({ ...everyone, title }),
      (e) => e instanceof Refused && why.test(e.message),
    );
  }
  assert.throws(() => groupSet.input({ title: "x" }), Refused, "nobody is named");
  assert.throws(() => groupSet.input({ ...everyone, title: "x", text: "y" }), Refused);
  await run(messageCreate, phil, { ...everyone, text: "one" });
  await run(groupStop, phil, everyone);
  await refused(run(groupSet, phil, { ...everyone, title: "x" }), /stopped reading/);
  assert.equal(texts(await run(groupResume, phil, everyone))!.length, 1, "nothing was signed");
});

test("stopping hides a group and reads nobody for it, and resuming brings it back", async () => {
  const { phil, brian, tester } = await three();
  const withThem = { with: [brian.key, "philLapsley"] };
  await run(messageCreate, phil, { with: [brian.key, tester.key], text: "one" });
  await publish(phil);
  await fetchAll(tester);
  await run(messageCreate, tester, { ...withThem, text: "two" });
  await publish(tester);

  const stopped = await run(groupStop, tester, withThem);
  assert.deepEqual([stopped.groups[0]!.reading, texts(stopped)], [false, []]);
  assert.equal(stopped.groups[0]!.people.length, 2);
  await refused(run(messageCreate, tester, { ...withThem, text: "three" }), /stopped reading/);
  await fetchAll(tester);
  assert.deepEqual(copies(tester), [], "the copy that only this group needed is gone");
  assert.equal((await run(repositoryChanges, tester)).changes.length, 0);
  assert.ok(remoteFiles(tester.url, tester.paths.meDir).every((f) => !f.includes("stopped")));
  assert.deepEqual(texts(await run(groupResume, tester, withThem)), ["one", "two"]);
  await fetchAll(tester);
  assert.deepEqual(copies(tester), [brian.key]);
  await refused(run(groupStop, tester, { with: ["philLapsley"] }), /no messages with exactly philLapsley/);
});

test("someone is read where they were first seen, and a wrong address hides and forges nothing", async () => {
  const { phil, brian, tester } = await three();
  const send = async (from: Person, text: string, brianAt: string, created?: string) => {
    const others = [phil, brian, tester].filter((p) => p !== from);
    const readers = await Promise.all(
      others.map(async (p) => ({ publicKey: p.key, encryptKey: (await encryptionOf(p.identity)).encryptKey })),
    );
    const members = [from, ...others].map((p) => ({ publicKey: p.key, location: p === brian ? brianAt : p.url }));
    const body = new TextEncoder().encode(text);
    await writeOwnItem(from.paths.meDir, from.identity, { body, readers, members, ...(created ? { created } : {}) });
    await publish(from);
  };
  // First, an address that holds Phil's tree.
  await send(phil, "one", phil.url, "2026-12-16T09:00:00Z");
  const wrong = await fetchAll(tester);
  assert.deepEqual([texts(wrong), copies(tester)], [["one"], []]);
  assert.match(wrong.groups[0]!.warnings.join(), /brianKantor .*could not be read.*no valid profile/);

  // An earlier message by a connection decides while there is no copy.
  await send(phil, "zero", brian.url, "2026-12-16T08:00:00Z");
  await send(brian, "from Brian", "https://example.com/false.git", "2026-12-16T07:00:00Z");
  assert.deepEqual(texts(await fetchAll(tester)), ["from Brian", "zero", "one"]);
  assert.equal((await run(groupList, tester)).groups[0]!.people[0]!.location, brian.url);

  // Once there is a copy, another address changes nothing, whoever gives it.
  await send(phil, "before all", phil.url, "2026-12-16T01:00:00Z");
  const after = await fetchAll(tester);
  assert.deepEqual(after.groups[0]!.warnings, []);
  assert.equal(git(path.join(tester.membersDir, brian.key), "remote", "get-url", "origin").trim(), brian.url);

  // One who cannot be reached keeps the last copy, with a warning on the group.
  fs.renameSync(brian.url, `${brian.url}-gone`);
  const gone = await fetchAll(tester);
  assert.deepEqual(texts(gone), ["before all", "from Brian", "zero", "one"]);
  assert.match(gone.groups[0]!.warnings.join(), /could not be read, so newer messages may be missing/);
  fs.renameSync(`${brian.url}-gone`, brian.url);

  // Only copies go that are named by a public key and that nobody needs.
  fs.mkdirSync(path.join(tester.membersDir, "notes"));
  fs.mkdirSync(path.join(tester.membersDir, "c".repeat(64)));
  await fetchAll(tester);
  assert.deepEqual(copies(tester), [brian.key, "notes"].sort());
  await run(connectionCreate, tester, { location: brian.url });
  const followed = await fetchAll(tester);
  assert.deepEqual(copies(tester), ["notes"], "a connection has its own copy");
  assert.equal(texts(followed)!.length, 4);
});

test("no more people are read in one fetch than the limit", async (t: TestContext) => {
  const { phil, tester } = await three();
  const { encryptKey } = await encryptionOf(tester.identity);
  const many = Array.from({ length: MOST_READ + 3 }, (_, i) => String(i).padStart(64, "0"));
  const body = new TextEncoder().encode("crowd");
  const readers = [tester.key, ...many].map((publicKey) => ({ publicKey, encryptKey }));
  const members = [phil.key, tester.key, ...many].map((publicKey) => ({ publicKey, location: "/nowhere" }));
  await writeOwnItem(phil.paths.meDir, phil.identity, { body, readers, members });
  await publish(phil);
  const { groups } = await fetchAll(tester);
  const { warnings } = groups[0]!;
  assert.equal(warnings.filter((w) => w.includes("at most")).length, 3);
  assert.equal(warnings.filter((w) => w.includes("could not be read")).length, MOST_READ + 3);
  assert.deepEqual(texts({ groups }), ["crowd"]);
  t.diagnostic(`${warnings.length} warnings`);
});

test("what is sent about where people publish has no sign-in in it", async () => {
  const { phil, brian } = await three();
  git(phil.paths.meDir, "remote", "set-url", "origin", "https://phil:secret@example.com/phil.git");
  await run(messageCreate, phil, { with: ["brianKantor"], text: "hi" });
  const circle = await circleOf(phil.paths);
  const { latest } = circle.groups[0]!.messages[0]!;
  assert.deepEqual(latest.members, [
    { publicKey: phil.key, location: "https://example.com/phil.git" },
    { publicKey: brian.key, location: brian.url },
  ]);
  git(phil.paths.meDir, "remote", "set-url", "origin", "git@example.com:phil.git");
  await refused(run(messageCreate, phil, { with: ["brianKantor"], text: "hi" }), /no address that people can read/);
});

test("the list of what is not published calls a message a private item", async () => {
  const { phil } = await three();
  await run(messageCreate, phil, { with: ["brianKantor"], text: "the text" });
  const state = await run(repositoryChanges, phil);
  assert.deepEqual(
    state.changes.map((c) => [c.what, c.private]),
    [["a private item", true]],
  );
  assert.doesNotMatch(JSON.stringify(state), /the text|brianKantor/);
});

/** Runs the nntp2 command as `who`. */
function nntp2({ paths, membersDir }: Person, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: {
      PATH: process.env["PATH"] ?? "",
      GIT_CONFIG_GLOBAL: allowPaths,
      NNTP2_ME_DIR: paths.meDir,
      NNTP2_KEY_FILE: paths.keyFile,
      NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
      NNTP2_MEMBERS_DIR: membersDir,
    },
    input: "",
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

/** Writes a message from `from` to `to`, with these `file` headers, which no tool writes yet. `opener` is who it is really sealed to, whom it then does not name. Returns its content id. */
async function writeNewer(from: Person, to: Person, files: readonly string[], opener = to): Promise<string> {
  const id = "a".repeat(32);
  const reader = { publicKey: to.key, encryptKey: (await encryptionOf(opener.identity)).encryptKey };
  const member = ({ key, url }: Person) => ({ key: "member", value: formatMember({ publicKey: key, location: url }) });
  const headers = [
    { key: "type", value: MESSAGE_TYPE },
    ...files.map((value) => ({ key: "file", value })),
    member(from),
    member(to),
  ];
  const name = `${from.key}/${id}/1`;
  const outside = [
    { key: "id", value: id },
    { key: "version", value: "1" },
    { key: "created", value: new Date().toISOString() },
    { key: "type", value: PRIVATE_TYPE },
  ];
  const body = new TextEncoder().encode("look at this");
  const sealed = await sealContent(from.identity, name, [reader], { headers, body });
  const file = path.join(from.paths.meDir, `${name}.txt`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await writeSigned(from.identity, outside, sealed));
  return id;
}

test("a message with a file from a newer nntp2 shows its words and says so, and cannot be edited", async () => {
  const { phil, brian } = await three();
  await run(messageCreate, brian, { with: ["philLapsley"], text: "one" });
  const ref = await writeNewer(brian, phil, [`${"c".repeat(64)}.sealed ${"d".repeat(64)}`]);
  await refused(run(itemEdit, brian, { ref, text: "another" }), /needs a newer nntp2/);

  await publish(brian);
  await fetchAll(phil);
  const { groups } = await run(groupList, phil);
  assert.deepEqual(
    groups[0]!.messages.map((m) => [m.text, m.partly]),
    [
      ["one", undefined],
      ["look at this", true],
    ],
  );
  const { out } = nntp2(phil, "group", "list");
  assert.match(out, /\| look at this\n {2}Part of this message needs a newer nntp2\.\n/);
  assert.equal(out.match(/Part of this message/g)?.length, 1);
});

test("no file that a message from a newer nntp2 can use is deleted, however the message names it", async () => {
  const brian = await person("brianKantor");
  const phil = await person("philLapsley");
  const dir = path.join(brian.paths.meDir, brian.key, "files");
  fs.mkdirSync(dir, { recursive: true });
  const names = ["1", "2", "3", "4", "5"].map((n) => `${n.repeat(64)}.sealed`);
  for (const name of names) fs.writeFileSync(path.join(dir, name), "sealed");
  const key = "d".repeat(64);
  const last = names.at(-1)!;
  const spare = async () =>
    spareFiles(await readTree(brian.paths.meDir, brian.key, { encryption: await encryptionOf(brian.identity) })).sort();
  assert.deepEqual(await spare(), names, "nothing uses them");
  const rows: [files: string[], isKnown: boolean][] = [
    [[`${last} ${key}`], true],
    [[`${last} ${key} name=x`], false],
    [names.map((name) => `${name} ${key}`), false],
    [["of a shape that is not known"], false],
  ];
  for (const [files, isKnown] of rows) {
    const id = await writeNewer(brian, phil, files);
    assert.deepEqual(await spare(), [], files.join());
    await assert.rejects(removeOwnFile(brian.paths.meDir, brian.identity, last), /Update nntp2/, files.join());
    assert.ok(fs.existsSync(path.join(dir, last)));
    const { problems, removable } = await run(repositoryChanges, brian);
    assert.ok(!removable.some((r) => r.kind === "image"), files.join());
    const said = problems.filter((p) => p.includes(last) && /part of a message of yours needs a newer nntp2/.test(p));
    assert.equal(said.length, isKnown ? 0 : 1, files.join());
    fs.rmSync(path.join(brian.paths.meDir, brian.key, id, "1.txt"));
  }
  assert.deepEqual(await spare(), names, "without the message they are spare again");
});

test("group set gives the warning about what is private first, and says nothing of images", async () => {
  const { phil } = await three();
  await run(messageCreate, phil, { with: ["brianKantor"], text: "one" });
  const set = nntp2(phil, "group", "set", "--with", "brianKantor", "--title", "Boat trip");
  assert.equal(set.status, 0, set.err);
  assert.match(set.out, /^Only the people you chose can open this/);
  assert.doesNotMatch(set.out, /image/);
});

const contentOf = (key: string) => key.split("/").slice(0, 2).join("/");
const linkTo = (key: string) => `[this](nntp2:${contentOf(key)})`;
/** What the links in the message with this key name, for `who`. */
const linksOf = async (who: Person, key: string) =>
  (await run(groupList, who)).groups.flatMap((g) => g.messages).find((m) => m.key === key)?.links;

test("a link in a message to a private post shows it to who can open it, and its author is told who cannot", async () => {
  const { phil, brian, tester } = await three();
  const everyone = { with: ["brianKantor", "facetcounter-test"] };
  const open = await run(postCreate, phil, { text: "For everyone" });
  const secret = await run(postCreate, phil, { title: "Plans", text: "Only for Brian", to: ["brianKantor"] });
  const told = ["facetcounter-test cannot open what this links to."];
  const sent = await run(messageCreate, phil, { ...everyone, text: `See ${linkTo(secret.key)}` });
  assert.deepEqual(sent.notes, told);
  const both = await run(messageCreate, phil, {
    ...everyone,
    text: `${linkTo(open.key)} and ${linkTo(secret.key)}`,
  });
  assert.deepEqual(both.notes, ["facetcounter-test cannot open everything that this links to."]);
  assert.equal((await run(messageCreate, phil, { ...everyone, text: linkTo(open.key) })).notes, undefined);
  const chat = await run(messageCreate, phil, { with: ["brianKantor"], text: linkTo(secret.key) });
  assert.equal(chat.notes, undefined, "Brian can open it");
  const edited = await run(itemEdit, phil, { ref: sent.key, text: `Read ${linkTo(secret.key)}` });
  assert.deepEqual(edited.notes, told);
  const event = { title: "Plan it", when: "2999-01-09T10:00:00Z", text: linkTo(secret.key) };
  assert.deepEqual((await run(eventCreate, phil, { ...event, ...everyone })).notes, told);
  const shared = await run(postCreate, phil, { text: linkTo(secret.key), to: ["facetcounter-test"] });
  assert.deepEqual(shared.notes, told);
  await publish(phil);
  for (const who of [brian, tester]) await fetchAll(who);

  // An edit, a reply and an edit of each say it too.
  const again = { text: `Again ${linkTo(secret.key)}` };
  const party = (await run(eventCreate, phil, { ...event, ...everyone, text: "no link" })).key;
  assert.deepEqual((await run(itemEdit, phil, { ref: party, ...again })).notes, told);
  const post = (await run(postCreate, phil, { text: "no link", to: ["facetcounter-test"] })).key;
  assert.deepEqual((await run(itemEdit, phil, { ref: post, ...again })).notes, told);
  const reply = await run(replyCreate, phil, { ref: post, ...again });
  assert.deepEqual(reply.notes, told);
  assert.deepEqual((await run(itemEdit, phil, { ref: reply.key, text: linkTo(secret.key) })).notes, told);

  const key = edited.key;
  const placeholder = { ref: contentOf(secret.key), author: phil.key, name: "philLapsley", private: true };
  const [forBrian] = (await linksOf(brian, key))!;
  const { item, ...rest } = forBrian!;
  assert.deepEqual([rest, item!.kind, item!.title, item!.start], [placeholder, "post", "Plans", "Only for Brian"]);
  assert.deepEqual(await linksOf(tester, key), [placeholder]);
  assert.ok(!JSON.stringify(await run(groupList, tester)).includes("Plans"), "nothing else is said of it");

  // Only Phil knows who can open the post, so nobody else is told.
  const passed = await run(messageCreate, brian, { with: ["philLapsley", tester.key], text: linkTo(secret.key) });
  assert.equal(passed.notes, undefined);
  const { out } = nntp2(phil, "group", "list");
  assert.ok(out.replace(/[\s|]/g, "").includes(`Readthis(${contentOf(secret.key)})`), out);
});

test("someone left out of the latest version, who still opens the one before, is not named", async () => {
  const { phil, tester } = await three();
  const to = ["brianKantor", "facetcounter-test"];
  const post = await run(postCreate, phil, { text: "For both", to });
  // Without the tester's profile there is no key to seal the next version to.
  const copy = fs
    .readdirSync(phil.paths.connectionsDir)
    .map((name) => path.join(phil.paths.connectionsDir, name, tester.key, "profile.txt"))
    .find((file) => fs.existsSync(file))!;
  fs.renameSync(copy, `${copy}.away`);
  const edited = await run(itemEdit, phil, { ref: post.key, text: "For Brian", leaveOut: true });
  fs.renameSync(`${copy}.away`, copy);
  const latest = await readItem(
    fs.readFileSync(path.join(phil.paths.meDir, `${edited.key}.txt`)),
    undefined,
    await encryptionOf(phil.identity),
  );
  assert.equal(latest.to?.includes(tester.key), false, "the tester is left out");
  const sent = await run(messageCreate, phil, { with: ["facetcounter-test"], text: linkTo(post.key) });
  assert.equal(sent.notes, undefined);
});

test("a link to what someone in the group wrote, whom the reader does not follow, says that it is private", async () => {
  const { phil, brian, tester } = await three();
  const inGroup = { with: ["philLapsley", tester.key] };
  await run(messageCreate, phil, { with: ["brianKantor", "facetcounter-test"], text: "one" });
  await publish(phil);
  await fetchAll(brian);
  const post = await run(postCreate, brian, { title: "Plans", text: "Only for Phil", to: ["philLapsley"] });
  const chat = await run(messageCreate, brian, { with: ["philLapsley"], text: "soup on Friday" });
  const open = await run(postCreate, brian, { text: "For everyone" });
  // As another tool could send it to someone whom Brian does not follow. It opens for the tester.
  const { encryptKey } = await encryptionOf(tester.identity);
  const body = new TextEncoder().encode("For the tester");
  const readers = [{ publicKey: tester.key, encryptKey }];
  const toTester = formatRef(await writeOwnItem(brian.paths.meDir, brian.identity, { body, readers }));
  const text = [post.key, chat.key, toTester, open.key].map(linkTo).join(" ");
  const sent = await run(messageCreate, brian, { ...inGroup, text });
  assert.deepEqual(sent.notes, [
    "facetcounter-test (as philLapsley follows them) and philLapsley cannot open everything that this links to.",
  ]);
  await publish(brian);
  await fetchAll(tester);
  const base = { author: brian.key, name: "brianKantor (as philLapsley follows them)" };
  assert.deepEqual(await linksOf(tester, sent.key), [
    { ref: contentOf(post.key), ...base, private: true },
    { ref: contentOf(chat.key), ...base, private: true },
    { ref: contentOf(toTester), ...base, private: true },
    { ref: contentOf(open.key), ...base, missing: { located: true } },
  ]);
  // The command asks nobody: the repository is gone, and the answer is the same.
  fs.renameSync(brian.url, `${brian.url}-gone`);
  const found = await run(itemFind, tester, { ref: contentOf(post.key) });
  assert.deepEqual(found.link, { ref: contentOf(post.key), author: brian.key, private: true });
  // The same link in something of the tester's own.
  const own = await run(postCreate, tester, { text: linkTo(post.key), private: true });
  assert.deepEqual(own.feed.threads[0]!.item!.links, [{ ref: contentOf(post.key), ...base, private: true }]);
});

test("a link to a message that opens for the reader, and does not name them, shows nothing of it", async () => {
  const { phil, brian, tester } = await three();
  const hidden = `${phil.key}/${await writeNewer(phil, brian, [], tester)}/1`;
  const sent = await run(messageCreate, phil, { with: ["facetcounter-test"], text: linkTo(hidden) });
  await publish(phil);
  await fetchAll(tester);
  const file = fs
    .readdirSync(tester.paths.connectionsDir)
    .map((name) => path.join(tester.paths.connectionsDir, name, `${hidden}.txt`))
    .find((name) => fs.existsSync(name))!;
  const opened = await readItem(fs.readFileSync(file), undefined, await encryptionOf(tester.identity));
  assert.equal(new TextDecoder().decode(opened.body), "look at this");
  assert.deepEqual(await linksOf(tester, sent.key), [
    { ref: contentOf(hidden), author: phil.key, name: "philLapsley", private: true },
  ]);
});

test("a link to a message shows it to everyone in its group, and nothing public has one", async () => {
  const { phil, brian, tester } = await three();
  const everyone = { with: ["brianKantor", "facetcounter-test"] };
  await run(messageCreate, phil, { ...everyone, text: "one" });
  const soup = await run(messageCreate, phil, { with: ["brianKantor"], text: "**soup** on Friday" });
  await publish(phil);
  for (const who of [brian, tester]) await fetchAll(who);

  // By Phil, and linked by Brian: whoever is in a group knows who else is.
  const inGroup = { with: ["philLapsley", tester.key] };
  const toSoup = await run(messageCreate, brian, { ...inGroup, text: linkTo(soup.key) });
  assert.deepEqual(toSoup.notes, ["facetcounter-test (as philLapsley follows them) cannot open what this links to."]);
  const title = await run(groupSet, brian, { ...inGroup, title: "Bike trip" });
  await refused(run(postCreate, brian, { text: linkTo(soup.key) }), /^something public cannot have a link/);
  await publish(brian);
  for (const who of [phil, tester]) await fetchAll(who);
  const base = { ref: contentOf(soup.key), author: phil.key, name: "philLapsley", private: true };
  const [seen] = (await linksOf(phil, toSoup.key))!;
  const { created } = (await run(groupList, phil)).groups.flatMap((g) => g.messages).find((m) => m.key === soup.key)!;
  assert.deepEqual(seen, { ...base, item: { kind: "message", created, start: "soup on Friday" } });
  assert.deepEqual(await linksOf(tester, toSoup.key), [base]);

  // The tester does not follow Brian, and is in a group with them. The feed shows that message behind a link too.
  const asked = await run(messageCreate, tester, { with: ["philLapsley"], text: linkTo(toSoup.key) });
  assert.equal(asked.notes, undefined);
  const named = { author: brian.key, name: "brianKantor (as philLapsley follows them)", private: true };
  const [brians] = (await linksOf(tester, asked.key))!;
  assert.deepEqual([brians!.name, brians!.private, brians!.item?.kind], [named.name, true, "message"]);
  const noted = await run(postCreate, tester, { text: linkTo(title.key), private: true });
  const [change] = noted.feed.threads[0]!.item!.links!;
  const { item, ...rest } = change!;
  assert.deepEqual(rest, { ref: contentOf(title.key), ...named });
  assert.deepEqual([item!.kind, item!.groupTitle, item!.start], ["message", true, "Bike trip"]);

  // The chat that the link leads to is no longer read.
  await run(groupStop, phil, { with: ["brianKantor"] });
  assert.equal((await linksOf(phil, toSoup.key))![0]!.item?.start, "soup on Friday");

  // As another tool could write it.
  const body = new TextEncoder().encode(linkTo(toSoup.key));
  await writeOwnItem(tester.paths.meDir, tester.identity, { body });
  const { threads } = await run(feedShow, tester);
  const shown = threads.map((t) => t.item!).find((i) => i.private === undefined && i.mine)!;
  assert.deepEqual(shown.links, [{ ref: contentOf(toSoup.key), author: brian.key, private: true }]);
});

test("each verb is a command and a route that give the same", async () => {
  const { phil, brian, tester } = await three();
  const told = nntp2(phil, "message", "create", "--with", "brianKantor", "--with", tester.key, "-m", "one");
  assert.equal(told.status, 0, told.err);
  assert.match(told.out, /^Only the people you chose can open this/);
  assert.doesNotMatch(told.out, /image/, "a message has none");
  assert.match(told.out, /This starts a group with brianKantor and facetcounter-test\./);
  assert.equal(nntp2(phil, "message", "create", "-m", "x").status, 2, "nobody is named");
  await publish(phil);
  await run(connectionPull, tester);

  const server = http.createServer((req, res) => {
    res.setHeader("connection", "close");
    void handleApi(req, res, tester.paths, running());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const call = async (method: string, route: string, body?: unknown) => {
    const init = body === undefined ? {} : { body: JSON.stringify(body) };
    const res = await fetch(`http://127.0.0.1:${port}/api/${route}`, { method, ...init });
    const text = await res.text();
    assert.equal(res.status, 200, text);
    return `${text}\n`;
  };
  const printed = (...args: string[]) => {
    const { status, out, err } = nntp2(tester, ...args, "--json");
    assert.equal(status, 0, err);
    return out;
  };
  const people = [phil.key, brian.key];
  const options = people.flatMap((key) => ["--with", key]);
  try {
    assert.equal(await call("POST", "group/pull", {}), printed("group", "pull"));
    assert.equal(await call("GET", "group/list"), printed("group", "list"));
    assert.equal(await call("POST", "group/stop", { with: people }), printed("group", "stop", ...options));
    assert.match(nntp2(tester, "group", "list").out, /\(not reading\)/);
    assert.equal(await call("POST", "group/resume", { with: people }), printed("group", "resume", ...options));
    const sent = JSON.parse(await call("POST", "message/create", { with: people, text: "two" })) as object;
    const command = JSON.parse(printed("message", "create", ...options, "-m", "three")) as object;
    assert.deepEqual(Object.keys(command).sort(), Object.keys(sent).sort());
    const set = JSON.parse(await call("POST", "group/set", { with: people, title: "Bike trip" })) as object;
    const setBy = JSON.parse(printed("group", "set", ...options, "--title", "Boat trip")) as object;
    assert.deepEqual(Object.keys(setBy).sort(), Object.keys(set).sort());
    const long = nntp2(tester, "group", "set", ...options, "--title", "x".repeat(81));
    assert.equal(long.status, 2, long.err);
    assert.equal(nntp2(tester, "group", "set", ...options).status, 2, "no title is given");
  } finally {
    server.close();
  }
  const { out } = nntp2(tester, "group", "list");
  assert.match(out, /^brianKantor \(as philLapsley follows them\) and philLapsley\n {2}title: Boat trip$/m);
  assert.match(out, /changed the group's title to:\n {2}\| Boat trip$/m);
  assert.deepEqual(
    [...out.matchAll(/^ {2}\| (.*)$/gm)].map((m) => m[1]),
    ["one", "two", "three", "Bike trip", "Boat trip"],
  );
  assert.equal([...out.matchAll(/not published yet/g)].length, 4);
});
