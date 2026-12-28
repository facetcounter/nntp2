/**
 * Private events. First the rules for one item and for what counts, and then
 * from end to end: facetcounter-test, the host, is connected with Brian and with
 * Phil, both ways, and they are not connected with each other. A fourth person
 * follows the host and is never invited.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { ANSWER_TYPE } from "../src/answer.ts";
import { root } from "../src/config.ts";
import { isEvent } from "../src/events.ts";
import { buildFeed, buildThreads } from "../src/feed.ts";
import { invitedLocation, knownEvents, takenFrom } from "../src/invited.ts";
import { eventWarnings, groupViews, MOST_READ, pullMembers, readCircle } from "../src/groups.ts";
import { type Item, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { formatMember } from "../src/message.ts";
import { READ_FOR } from "../src/motions.ts";
import { editOwnItem, writeOwnItem } from "../src/own/items.ts";
import { EVENT_PEOPLE_NOTE, PRIVATE_IMAGES_NOTE, PRIVATE_WARNING, whoCanRead } from "../src/privacy.ts";
import { PRIVATE_TYPE, type Reader, sealContent } from "../src/private.ts";
import { type Profile, writeProfile } from "../src/profile.ts";
import { formatRef, parseRef } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { type Header, now, writeSigned } from "../src/signed.ts";
import { underEvents } from "../src/underevents.ts";
import type { Copy } from "../src/copies.ts";
import { answerCreate, answerRemove } from "../src/verbs/answer.ts";
import { connectionCreate, connectionPull, connectionRemove } from "../src/verbs/connection.ts";
import { eventCancel, eventCreate, eventList } from "../src/verbs/event.ts";
import { feedSearch, feedShow } from "../src/verbs/feed.ts";
import { fileGet } from "../src/verbs/file.ts";
import { circleOf, groupPull, groupResume, groupStop } from "../src/verbs/group.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { messageCreate } from "../src/verbs/message.ts";
import { postCreate } from "../src/verbs/post.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { repositoryChanges, repositoryPublish } from "../src/verbs/repository.ts";
import { NotFound, type Paths, Refused, type Verb, WrongInput } from "../src/verbs/verb.ts";
import type { EventView } from "../src/views.ts";
import { git, newUser, tempDir } from "./helpers.ts";
import { IMAGES } from "./images.ts";

const text = (s: string): Bytes => new TextEncoder().encode(s);
const [WHEN, ENDS] = ["2999-01-09T18:00:00Z", "2999-01-09T20:00:00Z"];

// The rules for one item, and for what counts.

const [host, brian, phil, other] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
const names = new Map([
  [host.publicKey, "facetcounter-test"],
  [brian.publicKey, "Brian"],
]);
const readerOf = async (who: Identity): Promise<Reader> => ({
  publicKey: who.publicKey,
  encryptKey: (await encryptionOf(who)).encryptKey,
});
const readersOf = (...people: Identity[]) => Promise.all(people.map(readerOf));
const memberOf = ({ publicKey }: Identity) => ({ publicKey, location: `https://example.com/${publicKey.slice(0, 4)}` });

/** The fields of the host's private event for `people`. */
const fields = async (...people: Identity[]): Promise<NewItem> => ({
  title: "Shaping a loaf",
  feed: "events",
  when: WHEN,
  ends: ENDS,
  body: text("Bring an apron."),
  readers: await readersOf(...people),
  members: [host, ...people].map(memberOf),
});
const read = async (raw: Bytes, as: Identity) => readItem(raw, undefined, await encryptionOf(as));
const made = async (who: Identity, item: NewItem, as = brian) => read((await writeItem(who, item)).raw, as);
const answerTo = (who: Identity, to: Item, word: string, readers?: readonly Reader[]) =>
  writeItem(who, {
    type: ANSWER_TYPE,
    refs: [{ author: to.key.author, id: to.key.id }],
    body: text(word),
    ...(readers === undefined ? {} : { readers }),
  });

let ids = 0;
/** A private item of the host's with these headers inside, as another tool could sign it: `writeItem` would refuse some. */
async function sealed(headers: [string, string][], ...to: Identity[]): Promise<Item> {
  const key = { author: host.publicKey, id: (++ids).toString(16).padStart(32, "0"), version: 1 };
  const inner = headers.map(([name, value]) => ({ key: name, value }));
  const body = await sealContent(host, formatRef(key), await readersOf(...to), {
    headers: inner,
    body: text("Words."),
  });
  const outside: Header[] = [
    { key: "id", value: key.id },
    { key: "version", value: "1" },
    { key: "created", value: now() },
    { key: "type", value: PRIVATE_TYPE },
  ];
  return read(await writeSigned(host, outside, body), brian);
}

test("a private event is read back with its times and its people, and with wrong people it is a private post", async () => {
  const event = await made(host, await fields(brian, phil));
  assert.equal(isEvent(event), true);
  assert.deepEqual([event.when, event.ends, event.to], [WHEN, ENDS, [brian.publicKey, phil.publicKey]]);
  assert.deepEqual(event.members, [host, brian, phil].map(memberOf));

  const inner: [string, string][] = [
    ["type", "text/markdown"],
    ["title", "Shaping a loaf"],
    ["feed", "events"],
    ["when", WHEN],
  ];
  const member = (who: Identity): [string, string] => ["member", formatMember(memberOf(who))];
  const right = await sealed([...inner, member(host), member(brian)], brian);
  assert.equal(isEvent(right), true);
  for (const [what, headers] of [
    ["one missing", [member(host)]],
    ["one too many", [member(host), member(brian), member(phil)]],
    ["one twice", [member(host), member(brian), member(brian)]],
    ["one malformed", [member(host), ["member", `key=${brian.publicKey}`]]],
    ["none", []],
  ] as [string, [string, string][]][]) {
    const wrong = await sealed([...inner, ...headers], brian);
    assert.deepEqual([wrong.members, isEvent(wrong)], [undefined, false], what);
    const feed = buildFeed([wrong], brian.publicKey, names);
    assert.deepEqual([feed.events.length, feed.threads[0]?.item?.title], [0, "Shaping a loaf"], what);
  }
  // With a `ref` it is a private reply, whatever else it says.
  const reply = await sealed([...inner, ["ref", formatRef(event.key)], member(host), member(brian)], brian);
  assert.deepEqual([isEvent(reply), reply.refs.length], [false, 1]);
  // An event for nobody but its author.
  assert.equal(isEvent({ ...event, to: [], members: [memberOf(host)] }), false);
});

test("writeItem refuses a private event that a reader would show as a post, and members on anything else", async () => {
  const good = await fields(brian);
  for (const [bad, why] of [
    [{ ...good, members: [memberOf(host)] }, /one "member" for its author/],
    [{ ...good, members: [host, brian, phil].map(memberOf) }, /one "member" for its author/],
    [{ ...good, readers: [], members: [memberOf(host)] }, /at least one other person/],
    [{ title: "x", feed: "events", when: WHEN, body: text(""), readers: good.readers! }, /where each of its people/],
    [{ ...good, refs: [{ author: host.publicKey, id: "b".repeat(32) }] }, /answers nothing/],
    [{ title: "x", feed: "events", when: WHEN, body: text(""), members: good.members! }, /only a message or a private/],
  ] as [NewItem, RegExp][]) {
    await assert.rejects(writeItem(host, bad), why);
  }
});

test("an event that does not name the user is in no list, with what answers it, and so is one by a stranger", async () => {
  // The author gave Brian a slot, and says that it is for Phil.
  const event = { ...(await made(host, await fields(brian))), to: [phil.publicKey] };
  const reply = await made(host, { refs: [event.key], body: text("Under it"), readers: await readersOf(brian) });
  const feed = buildFeed([event, reply], brian.publicKey, names);
  assert.deepEqual([feed.events, feed.threads], [[], []]);
  const theirs = {
    ...(await fields(brian)),
    members: [phil, brian].map(memberOf),
  };
  assert.deepEqual(buildFeed([await made(phil, theirs)], brian.publicKey, names).events, []);
});

test("only a private answer by one of its people counts for a private event, and only a public one for a public event", async () => {
  const event = await made(host, await fields(brian, phil));
  const open = await made(host, { title: "Bake sale", feed: "events", when: WHEN, body: text("") });
  const forBrian = await readersOf(brian);
  const all = [
    event,
    open,
    await read((await answerTo(phil, event, "yes", forBrian)).raw, brian),
    await read((await answerTo(host, event, "yes")).raw, brian),
    await read((await answerTo(other, event, "maybe", forBrian)).raw, brian),
    await read((await answerTo(host, open, "no", forBrian)).raw, brian),
  ];
  const events = buildFeed(all, brian.publicKey, names).events;
  const counts = ({ yes, maybe, no }: EventView) => [yes.people, maybe.people, no.people];
  const shown = events.find((e) => e.invited !== undefined)!;
  assert.deepEqual(counts(shown), [[phil.publicKey], [], []], "Phil is no connection, and invited");
  assert.deepEqual(shown.waiting, [host.publicKey], "a public answer to it is none");
  const bakeSale = events.find((e) => e.invited === undefined)!;
  assert.deepEqual(counts(bakeSale), [[], [], []]);
  assert.deepEqual([bakeSale.waiting, bakeSale.warnings], [undefined, undefined]);
});

test("the code before this change shows a private event as a private post", async () => {
  const event = await made(host, await fields(brian));
  // That code had one more rule for an event: it has no `to`. It took no `member` from one.
  const wasEvent = (item: Item) => isEvent(item) && item.to === undefined;
  assert.equal(wasEvent(event), false);
  const feed = buildFeed([{ ...event, members: undefined } as unknown as Item], brian.publicKey, names);
  assert.deepEqual([feed.events, feed.threads[0]!.item!.title], [[], "Shaping a loaf"]);
  assert.equal(feed.threads[0]!.item!.text, "Bring an apron.");
});

/** Brian's profile, who follows the host. */
const ofBrian = { publicKey: brian.publicKey, connections: [{ publicKey: host.publicKey }] } as unknown as Profile;

test("only an event by the user or a connection that names the user is known", async () => {
  const event = await made(host, await fields(brian, phil));
  const id = `${event.key.author}/${event.key.id}`;
  const known = (item: Item) => knownEvents(ofBrian, [item], Date.now()).map((e) => e.id);
  assert.deepEqual(known(event), [id]);
  assert.deepEqual(known({ ...event, to: [phil.publicKey] }), [], "it does not name Brian");
  const byPhil = { ...(await fields(brian)), members: [phil, brian].map(memberOf) };
  assert.deepEqual(known(await made(phil, byPhil)), [], "it is by a stranger");
});

test("the event that was made first says where a stranger publishes", async () => {
  const event = async (created: string, location: string) => {
    const good = await fields(brian, phil);
    const members = [memberOf(host), memberOf(brian), { publicKey: phil.publicKey, location }];
    return made(host, { ...good, members, created });
  };
  const older = await event("2026-12-01T00:00:00Z", "https://example.com/older");
  const newer = await event("2026-12-02T00:00:00Z", "https://example.com/newer");
  for (const items of [
    [older, newer],
    [newer, older],
  ]) {
    const events = knownEvents(ofBrian, items, Date.now());
    assert.equal(invitedLocation(phil.publicKey, events), "https://example.com/older");
    assert.equal(invitedLocation(phil.publicKey, events.toReversed()), "https://example.com/older");
  }
});

test("a public reply or answer in the copy of a stranger is not taken", async () => {
  const event = await made(host, await fields(brian, phil));
  const ref = { author: event.key.author, id: event.key.id };
  const readers = await readersOf(host, brian);
  const secret = await made(phil, { refs: [ref], body: text("In private"), readers });
  const open = await made(phil, { refs: [ref], body: text("In public") });
  const said = await read((await answerTo(phil, event, "yes")).raw, brian);
  const copy = { items: [secret, open, said] } as unknown as Copy;
  const taken = takenFrom(new Map([[phil.publicKey, copy]]), knownEvents(ofBrian, [event], Date.now()), [event]);
  assert.deepEqual(taken, [secret]);
});

const refOf = ({ key: { author, id } }: Item) => ({ author, id });
const idOf = (item: Item) => formatRef(refOf(item));

test("what answers something that is not here is under the event that it names, when everyone in it is invited", async () => {
  const event = async (...people: Identity[]) => made(host, await fields(...people));
  const missing = { author: phil.publicKey, id: "c".repeat(32) };
  const answer = async (more: Partial<NewItem>) =>
    made(host, { refs: [missing], body: text("Good"), readers: await readersOf(brian, phil), ...more });
  const [one, two] = [await event(brian, phil), await event(brian, phil)];
  const places = (...items: Item[]) => {
    const { placed, elsewhere } = underEvents(items, brian.publicKey, new Set([host.publicKey]));
    return [Object.fromEntries(placed), Object.fromEntries(elsewhere)];
  };
  const ofOne = await answer({ underEvent: refOf(one) });
  for (const items of [
    [one, two, ofOne],
    [ofOne, two, one],
  ]) {
    assert.deepEqual(places(...items), [{ [idOf(ofOne)]: idOf(one) }, {}], "and never under the other one");
  }
  const like = await answer({ type: REACTION_TYPE, body: text("👍"), underEvent: refOf(one) });
  assert.deepEqual(places(one, like), [{ [idOf(like)]: idOf(one) }, {}]);

  assert.deepEqual(places(one, await answer({})), [{}, {}], "it names none, and nothing is guessed");
  const wide = await answer({ underEvent: refOf(one), readers: await readersOf(brian, other) });
  assert.deepEqual(places(one, wide), [{}, {}], "someone who can read it was not invited");
  const post = await made(host, { body: text("A post"), readers: await readersOf(brian, phil) });
  assert.deepEqual(places(one, post, await answer({ underEvent: refOf(post) })), [{}, {}], "that is no event");
  const reply = await answer({ refs: [refOf(post)], underEvent: refOf(one) });
  assert.deepEqual(places(one, post, reply), [{}, {}], "what it answers is here, and says otherwise");

  // Whose key may come from a copy, for the author of each and for whoever answers it.
  const keyEvents = (item: Item, ...items: Item[]) => {
    const { keyEvent } = underEvents([item, ...items], brian.publicKey, new Set([host.publicKey]));
    return [host.publicKey, brian.publicKey].map((me) => keyEvent(idOf(item), me));
  };
  assert.deepEqual(keyEvents(ofOne, one), [idOf(one), idOf(one)]);
  assert.deepEqual(
    keyEvents(await answer({ refs: [refOf(one)] }), one),
    [undefined, idOf(one)],
    "its author does not say",
  );
  assert.deepEqual(keyEvents(wide, one), [undefined, undefined]);
  assert.deepEqual(keyEvents(reply, one, post), [idOf(one), undefined], "the post is here, and decides for others");
  assert.deepEqual(keyEvents(await answer({ refs: [refOf(ofOne)] }), one, ofOne), [undefined, idOf(one)]);
  const named = await answer({ refs: [refOf(one)], underEvent: refOf(one), readers: await readersOf(brian, other) });
  assert.deepEqual(keyEvents(named, one), [undefined, idOf(one)], "its author named it to someone not invited");
  const wideUnder = await answer({ refs: [refOf(ofOne)], readers: await readersOf(brian, other) });
  assert.deepEqual(keyEvents(wideUnder, one, ofOne), [undefined, undefined], "for more people than were invited");

  const under = await answer({ refs: [refOf(ofOne)] });
  const gone = { [idOf(ofOne)]: idOf(one), [idOf(under)]: idOf(one) };
  assert.deepEqual(places(two, ofOne, under), [{}, gone], "its event is not here, with what is under it");
  const feed = buildFeed([two, ofOne, under], brian.publicKey, names);
  assert.deepEqual([feed.threads, feed.events[0]!.replies], [[], []]);
  const asked = buildThreads([two, ofOne, under], brian.publicKey, names, { roots: [idOf(ofOne)] });
  assert.equal(asked.threads.length, 1, "whoever asks for it gets it");
});

test("the event is named inside the seal, and only by a private reply or reaction", async () => {
  const event = await made(host, await fields(brian, phil));
  const underEvent = refOf(event);
  const readers = await readersOf(brian);
  const reply = { refs: [underEvent], body: text("x"), readers, underEvent };
  const { raw } = await writeItem(host, reply);
  assert.ok(!new TextDecoder().decode(raw).includes(underEvent.id), "nobody else sees it");
  assert.deepEqual([(await read(raw, brian)).underEvent, (await read(raw, brian)).thread], [underEvent, undefined]);
  assert.equal((await readItem(raw)).underEvent, undefined);
  for (const bad of [
    { ...reply, readers: undefined },
    { ...reply, refs: [] },
    { ...reply, underEvent: { ...underEvent, version: 1 } },
    { ...reply, type: ANSWER_TYPE, body: text("yes") },
  ]) {
    await assert.rejects(writeItem(host, bad as NewItem), /private (reply|event)/);
  }
  const to: [string, string][] = [["type", "text/markdown"]];
  const ref: [string, string] = ["ref", idOf(event)];
  const thread: [string, string] = ["thread", idOf(event)];
  assert.deepEqual((await sealed([...to, ref, thread], brian)).underEvent, underEvent);
  for (const headers of [
    [...to, thread],
    [...to, ref, thread, thread],
    [...to, ref, ["thread", `${idOf(event)}/1`]],
  ]) {
    assert.equal((await sealed(headers as [string, string][], brian)).underEvent, undefined);
  }
});

test("an answer to a private event marks the tab for a connection, and not for someone who is only invited", async () => {
  const event = await made(host, await fields(brian, phil), host);
  const answers = await Promise.all(
    [brian, phil].map(async (who) =>
      read((await answerTo(who, event, "yes", await readersOf(host, who === brian ? phil : brian))).raw, host),
    ),
  );
  const connections = new Set([brian.publicKey]);
  const feed = buildFeed([event, ...answers], host.publicKey, names, { connections });
  assert.equal(feed.events[0]!.yes.count, 2, "both answers count");
  assert.deepEqual(feed.newest.events, { [brian.publicKey]: answers[0]!.created });
});

test("editOwnItem refuses other people for a private event", async () => {
  const { me, identity } = await newUser("facetcounter-test");
  // The same event by someone who has a repository.
  const good = { ...(await fields(brian, phil)), members: [identity, brian, phil].map(memberOf) };
  const key = await writeOwnItem(me, identity, good);
  const change = { title: "Two loaves", body: text("x") };
  for (const people of [[brian], [brian, other], [brian, phil, other]]) {
    const envelope = { readers: await readersOf(...people), members: [identity, ...people].map(memberOf) };
    await assert.rejects(editOwnItem(me, identity, key.id, { ...change, ...envelope }), /has the same people/);
  }
  assert.equal(
    (await editOwnItem(me, identity, key.id, { ...change, readers: good.readers!, members: good.members })).version,
    2,
  );
});

// From end to end.

// Everyone here publishes at a path, which git reads only when told to.
const allowPaths = path.join(tempDir("config"), "gitconfig");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;

const run = async <Input, Result>(verb: Verb<Input, Result>, { paths }: Person, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const refused = (work: Promise<unknown>, why: RegExp) =>
  assert.rejects(work, (e) => e instanceof Refused && why.test(e.message));

async function person(handle: string) {
  const { me, keyFile, url, identity } = await newUser(handle);
  const ws = tempDir("ws");
  const membersDir = path.join(ws, "members");
  const paths: Paths = { meDir: me, keyFile, connectionsDir: path.join(ws, "connections"), membersDir };
  return { handle, paths, url, identity, key: identity.publicKey, membersDir, ws };
}
type Person = Awaited<ReturnType<typeof person>>;

const publish = async (who: Person) =>
  run(repositoryPublish, who, { confirm: true, shown: (await run(repositoryChanges, who)).hash });
/** What "Fetch" does. */
const fetchAll = async (...people: Person[]) => {
  for (const who of people) {
    await run(connectionPull, who);
    await run(groupPull, who);
  }
};

const HANDLES = ["facetcounter-test", "brianKantor", "philLapsley", "stranger"] as const;

/** The four, once: git takes seconds over it. Each test gets them back as they were, at the same paths. */
const originals = (async () => {
  const all = await Promise.all(HANDLES.map(person));
  const [tester, first, second, fourth] = all as [Person, Person, Person, Person];
  await Promise.all(all.map(publish));
  for (const [a, b] of [
    [tester, first],
    [tester, second],
    [first, tester],
    [second, tester],
    [fourth, tester],
    [tester, fourth],
  ] as const) {
    await run(connectionCreate, a, { location: b.url });
  }
  // The host follows the fourth, who follows back: they could be invited, and are not.
  await Promise.all(all.map(publish));
  await Promise.all(all.map((who) => fetchAll(who)));
  return all.map((who) => {
    const saved = tempDir("saved");
    const dirs = [who.url, who.paths.meDir, who.ws].map((dir, i) => ({ dir, saved: path.join(saved, String(i)) }));
    for (const { dir, saved } of dirs) fs.cpSync(dir, saved, { recursive: true });
    return { who, dirs };
  });
})();

async function four() {
  const [tester, brian, phil, stranger] = (await originals).map(({ who, dirs }) => {
    for (const { dir, saved } of dirs) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.cpSync(saved, dir, { recursive: true });
    }
    return who;
  }) as [Person, Person, Person, Person];
  return { tester, brian, phil, stranger };
}

const LOAF = { title: "Shaping a loaf", when: WHEN, ends: ENDS, text: "At my place. Bring an apron. #bread" };
/** The host's event for Brian and Phil, once each of them has it. Gives its `<public key>/<contentid>`. */
async function invite({ tester, brian, phil }: Awaited<ReturnType<typeof four>>, more: object = {}): Promise<string> {
  const { key } = await run(eventCreate, tester, { ...LOAF, with: ["brianKantor", "philLapsley"], ...more });
  await publish(tester);
  await fetchAll(brian, phil);
  return key.split("/").slice(0, 2).join("/");
}
const eventsOf = async (who: Person) => (await run(eventList, who, { past: true })).events;
const eventOf = async (who: Person) => (await eventsOf(who))[0]!;
const said = ({ yes, maybe, no }: EventView) => [yes.names, maybe.names, no.names];
const copies = (who: Person) => (fs.existsSync(who.membersDir) ? fs.readdirSync(who.membersDir).sort() : []);
/** The latest version of the item `key` names, as `reader` opens it from the tree of `owner`. */
async function itemOf(owner: Person, key: string, reader = owner): Promise<Item> {
  const raw = fs.readFileSync(path.join(owner.paths.meDir, `${key}.txt`));
  return readItem(new Uint8Array(raw), undefined, await encryptionOf(reader.identity));
}

function nntp2({ paths }: Person, ...args: string[]) {
  const result = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: {
      PATH: process.env["PATH"] ?? "",
      GIT_CONFIG_GLOBAL: allowPaths,
      NNTP2_ME_DIR: paths.meDir,
      NNTP2_KEY_FILE: paths.keyFile,
      NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
      NNTP2_MEMBERS_DIR: paths.membersDir,
    },
    input: "",
  });
  return { status: result.status, out: result.stdout.toString(), err: result.stderr.toString() };
}

test("two people who do not follow each other are invited, and each sees the other's answer and reply, and nothing else", async () => {
  const people = await four();
  const { tester, brian, phil, stranger } = people;
  const ref = await invite(people);
  assert.deepEqual([copies(brian), copies(phil)], [[phil.key], [brian.key]]);
  const got = await eventOf(brian);
  assert.equal(got.item.title, "Shaping a loaf");
  assert.match(whoCanRead(got.item)!, /^facetcounter-test says this is for you and philLapsley \(as facetcounter-test/);
  assert.deepEqual([got.waiting, got.warnings], [[tester.key, phil.key], []]);

  const { key } = await run(answerCreate, phil, { ref, word: "yes" });
  const answer = await itemOf(phil, key);
  assert.deepEqual([...answer.to!].sort(), [tester.key, brian.key].sort(), "private, for the same people");
  const reply = await run(replyCreate, phil, { ref: `${ref}/1`, text: "I bring rye." });
  assert.equal(reply.notes, undefined);
  await run(postCreate, phil, { text: "Another post, in public" });
  await run(postCreate, phil, { text: "Another post, in private", to: ["facetcounter-test"] });
  await publish(phil);
  await fetchAll(brian);
  const seen = await eventOf(brian);
  const PHIL = "philLapsley (as facetcounter-test follows them)";
  assert.deepEqual([said(seen), seen.yes.count, seen.waiting], [[[PHIL], [], []], 1, [tester.key]]);
  assert.deepEqual(
    seen.replies.map((r) => [r.item?.text, r.item?.author, r.item?.followed?.handle]),
    [["I bring rye.", phil.key, "philLapsley"]],
  );
  const feed = await run(feedShow, brian);
  assert.doesNotMatch(JSON.stringify(feed), /Another post/);
  assert.deepEqual([feed.threads, feed.events.length], [[], 1], "it shows among the events only");

  // A reply to what a stranger wrote is private too, for the same people, and so is an edit of it.
  const under = await run(replyCreate, brian, { ref: seen.replies[0]!.item!.key, text: "And I bring wheat." });
  const edited = await run(itemEdit, brian, { ref: under.key, text: "And I bring spelt." });
  for (const each of [under.key, edited.key]) {
    assert.deepEqual([...(await itemOf(brian, each)).to!].sort(), [tester.key, phil.key].sort());
  }
  await run(answerCreate, brian, { ref, word: "maybe" });
  await publish(brian);
  await fetchAll(phil, tester);
  const theirs = await eventOf(phil);
  assert.deepEqual(said(theirs), [["philLapsley"], ["brianKantor (as facetcounter-test follows them)"], []]);
  assert.equal(theirs.replies[0]!.replies[0]!.item!.text, "And I bring spelt.");
  const own = await eventOf(tester);
  assert.deepEqual([said(own), own.waiting], [[["philLapsley"], ["brianKantor"], []], []]);

  // The fourth follows the host, and sees nothing of it.
  await fetchAll(stranger);
  assert.deepEqual([await eventsOf(stranger), (await run(feedShow, stranger)).threads], [[], []]);
  assert.deepEqual(copies(stranger), []);
  await assert.rejects(run(answerCreate, stranger, { ref, word: "yes" }), /your key does not open it/);

  // Taking an answer back works as on any event.
  await run(answerRemove, brian, { ref });
  assert.deepEqual((await eventOf(brian)).maybe.count, 0);

  // The command says who it is for and who did not answer.
  const listed = nntp2(tester, "event", "list");
  assert.match(listed.out, /^Private\. You sent this to brianKantor and philLapsley\.$/m, listed.err);
  assert.match(nntp2(phil, "event", "list").out, /^No answer yet: facetcounter-test\.$/m);
  const found = async (given: object) => (await run(feedSearch, brian, { words: "apron", ...given })).results;
  assert.deepEqual(
    (await found({ kind: "event" })).map((r) => [r.kind, r.private]),
    [["event", true]],
  );
  assert.deepEqual(await found({ public: "true" }), []);
});

test("nothing outside the sealed text says that it is an event, when it is or who is invited", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  await invite(people);
  const added = git(tester.paths.meDir, "show", "--format=%B", "HEAD");
  for (const hidden of ["Shaping", WHEN, "events", brian.key, phil.key])
    assert.equal(added.includes(hidden), false, hidden);
  assert.match(added, /application\/x-nntp2-private/);
});

test("event create --with is refused for whoever cannot be invited, and works for connections with no group", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const before = fs.readdirSync(path.join(tester.paths.meDir, tester.key));
  const create = (who: Person, invited: string[], more: object = {}) =>
    run(eventCreate, who, { ...LOAF, with: invited, ...more });
  await refused(create(tester, []), /say who is invited/);
  await refused(create(tester, ["nobody"]), /no connection called nobody/);
  await refused(create(tester, [tester.key]), /leave yourself out/);
  await refused(create(tester, ["brianKantor"], { offer: "a".repeat(32) }), /an event of an offer is public/);
  await refused(
    create(tester, ["brianKantor"], { text: `[A loaf](nntp2:${phil.key}/${"a".repeat(32)})` }),
    /cannot have a link/,
  );
  assert.deepEqual(fs.readdirSync(path.join(tester.paths.meDir, tester.key)), before, "nothing was signed");

  // Brian and Phil are in a group of three that has a stranger for each. The same people cannot be invited.
  await run(messageCreate, tester, { with: ["brianKantor", "philLapsley"], text: "hi" });
  await publish(tester);
  await fetchAll(brian);
  await refused(
    create(brian, ["facetcounter-test", phil.key]),
    /^a private event is for people who follow each other\. First, you have to add philLapsley/,
  );
  // The host stopped that group, and can invite them all the same.
  await run(groupStop, tester, { with: ["brianKantor", "philLapsley"] });
  assert.equal((await create(tester, ["brianKantor", "philLapsley"])).feed.events.length, 1);

  // Someone who does not follow back, and someone with no encryption key.
  await run(connectionRemove, phil, { name: tester.key });
  await publish(phil);
  await fetchAll(tester);
  await refused(create(tester, ["philLapsley"]), /philLapsley has to add you/);
  const copy = fs
    .readdirSync(tester.paths.connectionsDir)
    .map((name) => path.join(tester.paths.connectionsDir, name, brian.key))
    .find((dir) => fs.existsSync(dir))!;
  const connections = [{ publicKey: tester.key, type: "pull" as const, location: tester.url, others: [] }];
  // As an older tool signed it.
  const old = await writeProfile(brian.identity, { handle: "brianKantor", connections });
  fs.writeFileSync(path.join(copy, "profile.txt"), old);
  await refused(create(tester, ["brianKantor"]), /you do not have the encryption key of brianKantor/);
});

test("what a stranger wrote makes no event known, and a stopped group does not stop the reading for an event", async () => {
  const people = await four();
  const { tester, brian, phil, stranger } = people;
  await run(messageCreate, tester, { with: ["brianKantor", "philLapsley"], text: "hi" });
  await publish(tester);
  await fetchAll(brian);
  await run(groupStop, brian, { with: ["facetcounter-test", phil.key] });
  await run(groupPull, brian);
  assert.deepEqual(copies(brian), [], "nobody is read for a stopped group");

  // Phil's tree has events of his own that name Brian: for the group's people, and for the fourth.
  for (const [title, invited] of [
    ["Phil's own, for the group", [tester, brian]],
    ["Phil's own, for the fourth", [brian, stranger]],
  ] as const) {
    await writeOwnItem(phil.paths.meDir, phil.identity, {
      title,
      feed: "events",
      when: WHEN,
      body: text(""),
      readers: await readersOf(...invited.map((p) => p.identity)),
      members: [phil, ...invited].map((p) => ({ publicKey: p.key, location: p.url })),
    });
  }
  await publish(phil);
  await invite(people);
  assert.deepEqual(copies(brian), [phil.key], "read for the event, and the fourth is not");
  assert.deepEqual(
    (await eventsOf(brian)).map((e) => e.item.title),
    ["Shaping a loaf"],
  );
  assert.deepEqual((await run(feedShow, brian)).threads, []);
});

test("whoever's key is not here is left out of an answer and named, and gets it after a fetch", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  await run(eventCreate, tester, { ...LOAF, with: ["brianKantor", "philLapsley"] });
  await publish(tester);
  // Only the connections, so there is no copy of Phil.
  await run(connectionPull, brian);
  const ref = (await eventOf(brian)).item.key.split("/").slice(0, 2).join("/");
  const before = await eventOf(brian);
  assert.match(before.warnings!.join(), /^philLapsley \(as facetcounter-test follows them\) has not been fetched yet/);
  assert.deepEqual(
    before.item.private!.leftOut.map((r) => r.publicKey),
    [phil.key],
  );
  const first = await run(answerCreate, brian, { ref, word: "yes" });
  assert.match(first.notes!.join(), /^Left out, .*: philLapsley \(as facetcounter-test follows them\)\.$/);
  assert.deepEqual((await itemOf(brian, first.key)).to, [tester.key]);

  await run(groupPull, brian);
  assert.deepEqual((await eventOf(brian)).item.private!.leftOut, []);
  const again = await run(answerCreate, brian, { ref, word: "yes" });
  assert.equal(again.key, first.key.replace(/1$/, "2"));
  assert.equal(again.notes, undefined);
  assert.equal(new TextDecoder().decode((await itemOf(brian, again.key, phil)).body), "yes", "Phil can open it");
});

test("editing and cancelling keep the people, the times, the image and its key, and refuse when someone cannot be reached", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const images = [{ data: Buffer.from(IMAGES.png).toString("base64"), alt: "a loaf" }];
  const ref = await invite(people, { images });
  const first = await itemOf(tester, `${ref}/1`);
  const [name] = first.files as [string];
  const wanted = { author: tester.key, name, item: `${parseRef(ref)!.id}/1` };
  assert.ok((await run(fileGet, brian, wanted)).length > 0, "Brian opens the image");
  await run(answerCreate, brian, { ref, word: "yes" });
  await publish(brian);
  await fetchAll(tester);

  await refused(run(itemEdit, tester, { ref, text: "Gone", leaveOut: true }), /nobody can be left out/);
  const body = new TextDecoder().decode(first.body);
  const edit = await run(itemEdit, tester, { ref, title: "Shaping two loaves", text: body });
  const second = await itemOf(tester, edit.key);
  /** What every version keeps. The order in which the people are named means nothing. */
  const kept = ({ to, members, when, ends, files, fileKeys }: Item) => {
    const people = [...members!].sort((a, b) => a.publicKey.localeCompare(b.publicKey));
    return { to: [...to!].sort(), people, when, ends, files, fileKeys };
  };
  assert.deepEqual(kept(second), kept(first));

  // Phil is no connection of the host's any more. The event is still for him, from the copy that a fetch makes.
  await run(connectionRemove, tester, { name: phil.key });
  const count = () => fs.readdirSync(path.join(tester.paths.meDir, ref)).length;
  const versions = count();
  await refused(
    run(eventCancel, tester, { ref }),
    /encryption key of .*Fetch, and try again.*You can also write to the others/s,
  );
  await refused(run(itemEdit, tester, { ref, text: "Gone" }), /everyone invited has to hear of a change/);
  assert.equal(count(), versions, "the event is as it was");
  await run(groupPull, tester);
  assert.deepEqual(copies(tester), [phil.key]);
  const off = await itemOf(tester, (await run(eventCancel, tester, { ref })).key);
  assert.deepEqual([off.cancelled, kept(off)], [true, kept(first)]);
  await publish(tester);
  await fetchAll(brian, phil);
  for (const who of [brian, phil]) {
    const { state, yes } = await eventOf(who);
    assert.deepEqual([state, yes.count], ["cancelled", 1], who.handle);
  }
  assert.ok((await run(fileGet, phil, { ...wanted, item: `${parseRef(ref)!.id}/3` })).length > 0);
  await fetchAll(people.stranger);
  await assert.rejects(run(fileGet, people.stranger, wanted), NotFound);
});

test("strangers are read until 30 days after the event is over, and then the answers of connections stay", async (t: TestContext) => {
  const people = await four();
  const { tester, brian, phil } = people;
  const ends = new Date(Date.now() + 3_600_000).toISOString().replace(/\.\d+Z$/, "Z");
  const when = new Date(Date.now() + 1_800_000).toISOString().replace(/\.\d+Z$/, "Z");
  const ref = await invite(people, { when, ends });
  for (const who of [tester, phil]) {
    await run(answerCreate, who, { ref, word: "yes" });
    await publish(who);
  }
  await fetchAll(brian);
  assert.equal((await eventOf(brian)).yes.count, 2);

  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(ends) + READ_FOR - 1000 });
  await run(groupPull, brian);
  assert.deepEqual([copies(brian), (await eventOf(brian)).yes.count], [[phil.key], 2]);
  t.mock.timers.setTime(Date.parse(ends) + READ_FOR + 1000);
  const over = await eventOf(brian);
  assert.deepEqual([over.state, said(over)], ["past", [["facetcounter-test"], [], []]]);
  assert.match(over.warnings!.join(), /more than 30 days ago.*philLapsley/);
  await run(groupPull, brian);
  assert.deepEqual(copies(brian), []);
  assert.equal((await eventOf(brian)).yes.count, 1);
});

test("one fetch reads no more people than the limit: groups first, then events, the soonest first, and says who was left out", async () => {
  const { brian, tester } = await four();
  const circle = await circleOf(brian.paths);
  const keys = (await Promise.all(Array.from({ length: MOST_READ + 2 }, newIdentity))).map((i) => i.publicKey);
  // Addresses that cannot be read, so that nothing is asked of the network.
  const at = (publicKey: string) => ({ publicKey, location: `/nowhere/${publicKey}` });
  const item = async (fields: Partial<NewItem>, invited: string[]) => {
    const made = await writeItem(tester.identity, { body: text("x"), ...fields });
    const members = [tester.key, brian.key, ...invited].map(at);
    return { ...(await readItem(made.raw)), to: [brian.key, ...invited], members };
  };
  const event = (title: string, when: string, invited: string[]) => item({ title, feed: "events", when }, invited);
  const [inGroup, late, soon] = [keys[0]!, keys[1]!, keys.slice(2)];
  const items = [
    await event("late", "2999-02-01T00:00:00Z", [late]),
    await event("soon", "2999-01-01T00:00:00Z", soon),
    { ...(await item({}, [inGroup])), type: "application/x-nntp2-message" },
  ];
  const crowded = await readCircle({ ...circle, items });
  assert.deepEqual(
    crowded.events.map((e) => e.latest.title),
    ["soon", "late"],
  );
  await pullMembers(crowded, brian.membersDir);
  const left = /A fetch reads at most 100 people/;
  const leftOut = (warnings: readonly string[]) => warnings.filter((w) => left.test(w)).length;
  assert.equal(leftOut(groupViews(crowded)[0]!.warnings), 0, "the group is read first");
  assert.equal(leftOut(eventWarnings(crowded, crowded.events[0]!.id)), 1);
  assert.equal(leftOut(eventWarnings(crowded, crowded.events[1]!.id)), 1, "the later event is read last");
});

test("the command gives the warnings before it signs, and none with --json", async () => {
  const { tester } = await four();
  const args = [
    "event",
    "create",
    "--title",
    "Shaping a loaf",
    "--when",
    WHEN,
    "--with",
    "brianKantor",
    "--with",
    "philLapsley",
  ];
  const printed = nntp2(tester, ...args);
  assert.equal(printed.status, 0, printed.err);
  assert.ok(printed.out.startsWith(`${PRIVATE_WARNING} ${PRIVATE_IMAGES_NOTE}\n${EVENT_PEOPLE_NOTE}\n`), printed.out);
  assert.match(nntp2(tester, "event", "list").out, /^No answer yet: brianKantor and philLapsley\.$/m);
  const json = nntp2(tester, ...args, "--json");
  assert.equal((JSON.parse(json.out) as { key: string }).key.startsWith(tester.key), true);
  assert.equal(
    nntp2(tester, "event", "create", "--title", "A sale", "--when", WHEN).out.includes(PRIVATE_WARNING),
    false,
  );
  assert.ok(new WrongInput("") instanceof Refused);
});

/** Every file in someone's tree, to see that nothing was written. */
const written = (who: Person) => fs.readdirSync(path.join(who.paths.meDir, who.key)).sort();

/** The event, with Phil's reply, and under that one by Brian and one by the host. Everyone has all of it. */
async function answeredReply(people: Awaited<ReturnType<typeof four>>, more: object = {}) {
  const { tester, brian, phil } = people;
  const ref = await invite(people, more);
  const theirs = (await run(replyCreate, phil, { ref, text: "I bring rye." })).key;
  await publish(phil);
  await fetchAll(brian, tester);
  await run(replyCreate, brian, { ref: theirs, text: "And I bring wheat." });
  await run(replyCreate, tester, { ref: theirs, text: "Rye is good." });
  await publish(brian);
  await publish(tester);
  await fetchAll(brian);
  return { ref, theirs, content: theirs.replace(/\/1$/, "") };
}

/** What Brian sees and can do once the copy of Phil is gone. */
async function withoutPhil(brian: Person, { theirs, content }: { theirs: string; content: string }, warning: RegExp) {
  assert.deepEqual(copies(brian), []);
  const feed = await run(feedShow, brian);
  assert.deepEqual([feed.threads, feed.ghosts], [[], {}], "nothing of the event is among the posts");
  const [event] = feed.events;
  const [gap, ...rest] = event!.replies;
  assert.equal(rest.length, 0);
  assert.deepEqual([gap!.missing?.ref, gap!.missing?.author], [content, theirs.split("/")[0]]);
  assert.match(gap!.missing!.name!, /^philLapsley \(as/);
  assert.equal(gap!.missing!.ghost, undefined, "it is never looked for");
  assert.deepEqual(
    // Both may be of the same second.
    gap!.replies.map((r) => r.item!.text).sort(),
    ["And I bring wheat.", "Rye is good."],
  );
  assert.match(event!.warnings!.join(), warning);

  const before = written(brian);
  for (const ref of [content, theirs]) {
    await refused(run(replyCreate, brian, { ref, text: "In public?" }), /that is not here, so nntp2 cannot tell/);
    await refused(run(reactionCreate, brian, { ref, emoji: "👍" }), /that is not here, so nntp2 cannot tell/);
  }
  assert.deepEqual(written(brian), before, "nothing was signed");
}

test("with the copy of a stranger deleted by hand, what was under their reply stays, and nothing answers it in public", async () => {
  const people = await four();
  const made = await answeredReply(people);
  const { brian, phil } = people;
  fs.rmSync(path.join(brian.membersDir, phil.key), { recursive: true });
  await withoutPhil(brian, made, /has not been fetched yet, so what they wrote here is not shown/);
  await run(groupPull, brian);
  assert.equal((await eventOf(brian)).replies[0]!.item!.text, "I bring rye.");
  assert.equal((await run(replyCreate, brian, { ref: made.theirs, text: "Again" })).notes, undefined);
});

test("so it is once the copy goes, 30 days after the event", async (t: TestContext) => {
  const people = await four();
  const time = (ms: number) => new Date(Date.now() + ms).toISOString().replace(/\.\d+Z$/, "Z");
  const [when, ends] = [time(1_800_000), time(3_600_000)];
  const made = await answeredReply(people, { when, ends });
  const { brian } = people;
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(ends) + READ_FOR + 1000 });
  await run(groupPull, brian);
  await withoutPhil(
    brian,
    made,
    /what people you do not follow wrote here is not shown any more: philLapsley.*connections wrote stays/,
  );
});

test("nothing answers what is gone, also when nothing here says that it was private", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const ref = await invite(people);
  const { key: theirs } = await run(replyCreate, phil, { ref, text: "I bring rye." });
  await publish(phil);
  await fetchAll(brian);
  const post = await run(postCreate, tester, { text: "Everyone can read this" });
  await publish(tester);
  await fetchAll(brian);
  const reply = await run(replyCreate, brian, { ref: theirs, text: "And I wheat." });
  assert.equal((await itemOf(brian, reply.key)).to!.length, 2, "while it is here, the answer is private");
  fs.rmSync(path.join(brian.paths.meDir, `${reply.key}.txt`));

  fs.rmSync(path.join(brian.membersDir, phil.key), { recursive: true });
  await run(itemRemove, tester, { ref, confirm: true });
  await run(itemRemove, tester, { ref: post.key.replace(/\/1$/, "") });
  await publish(tester);
  await run(connectionPull, brian);
  const before = written(brian);
  for (const gone of [ref, theirs, post.key, `${other.publicKey}/${"d".repeat(32)}`]) {
    await refused(run(replyCreate, brian, { ref: gone, text: "Me too" }), /that is not here.*Fetch.*follow them/s);
    await refused(run(reactionCreate, brian, { ref: gone, emoji: "👍" }), /that is not here.*nothing was signed/s);
  }
  assert.deepEqual(written(brian), before);
});

test("an edit in a private thread under a post names who it leaves out, also with an event for the same people", async () => {
  const people = await four();
  const { tester, phil } = people;
  const post = await run(postCreate, tester, { text: "A post", to: ["brianKantor", "philLapsley"] });
  await publish(tester);
  await fetchAll(phil);
  const theirs = await run(replyCreate, phil, { ref: post.key, text: "Phil's" });
  await publish(phil);
  await fetchAll(tester);
  const mine = await run(replyCreate, tester, { ref: theirs.key, text: "Mine" });
  assert.equal((await itemOf(tester, mine.key)).underEvent, undefined, "it is under no event");
  await invite(people);
  await run(connectionRemove, tester, { name: phil.key });
  await run(groupPull, tester);
  assert.deepEqual(copies(tester), [phil.key]);
  const edit = (more: object = {}) =>
    run(itemEdit, tester, { ref: mine.key.replace(/\/1$/, ""), text: "Changed", ...more });
  await refused(edit(), new RegExp(`they could not read the new version: ${phil.key.slice(0, 8)}`));
  const { key, notes } = await edit({ leaveOut: true });
  // Phil had no key for Brian, so the thread was between these two.
  assert.deepEqual((await itemOf(tester, key)).to, []);
  assert.match(notes!.join(), /^Left out/);
});

/** The user writes a private item with another tool, which `reply create` would not. */
const byHand = async (who: Person, item: Partial<NewItem>, ...to: Person[]) => {
  const readers = await Promise.all(to.map((p) => readerOf(p.identity)));
  return formatRef(await writeOwnItem(who.paths.meDir, who.identity, { body: text("By hand"), ...item, readers }));
};
const contentOf = (ref: string) => {
  const { author, id } = parseRef(ref)!;
  return { author, id };
};

test("someone invited cannot have an answer sent to a person who is not, and that person never learns of the event", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  await invite(people);
  const { key: small } = await run(eventCreate, tester, { title: "Small", when: WHEN, with: ["brianKantor"] });
  await publish(tester);
  await fetchAll(brian);
  const theirs = await byHand(brian, { refs: [contentOf(small)] }, tester, phil);
  await publish(brian);
  await fetchAll(tester);

  // While Phil is a connection the answer is for them too, as what it answers is, and says nothing of the event.
  const both = await itemOf(tester, (await run(replyCreate, tester, { ref: theirs, text: "To both" })).key);
  assert.deepEqual([[...both.to!].sort(), both.underEvent], [[brian.key, phil.key].sort(), undefined]);

  await run(connectionRemove, tester, { name: phil.key });
  await run(groupPull, tester);
  assert.deepEqual(copies(tester), [phil.key], "the key is here, for the first event");
  const { key, notes, feed } = await run(replyCreate, tester, { ref: theirs, text: "Without Phil" });
  const answer = await itemOf(tester, key);
  assert.deepEqual([answer.to, answer.underEvent], [[brian.key], contentOf(small)]);
  assert.match(notes!.join(), /^Left out/);
  const shown = feed.events.find((e) => e.item.title === "Small")!.replies[0]!.item!;
  assert.deepEqual(
    shown.private!.leftOut.map((r) => r.publicKey),
    [phil.key],
    "and the page says so before",
  );
});

test("the event that someone else names never decides who gets an edit", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const ref = await invite(people);
  await fetchAll(brian);
  const post = await byHand(brian, {}, tester, phil);
  await publish(brian);
  const claim = await byHand(phil, { refs: [contentOf(post)], underEvent: contentOf(ref) }, tester, brian);
  await publish(phil);
  await fetchAll(tester);
  const mine = (await run(replyCreate, tester, { ref: claim, text: "Mine" })).key.replace(/\/1$/, "");
  assert.equal((await itemOf(tester, `${mine}/1`)).underEvent, undefined, "the post is here, and decides");
  await run(connectionRemove, tester, { name: phil.key });
  await run(groupPull, tester);
  const edit = () => run(itemEdit, tester, { ref: mine, text: "Changed" });
  const leavesOut = new RegExp(`they could not read the new version: ${phil.key.slice(0, 8)}`);
  await refused(edit(), leavesOut);

  await run(itemRemove, brian, { ref: post.replace(/\/1$/, "") });
  await publish(brian);
  await run(connectionPull, tester);
  await run(groupPull, tester);
  const { events, threads } = await run(feedShow, tester);
  assert.deepEqual(
    [events[0]!.replies.length, threads],
    [1, []],
    "the claim places Phil's reply, with what is under it",
  );
  const shown = events[0]!.replies[0]!.replies[0]!.replies[0]!.item!;
  assert.deepEqual([shown.text, shown.private!.leftOut.map((r) => r.publicKey)], ["Mine", [phil.key]]);
  await refused(edit(), leavesOut);
});

for (const [who, how] of [
  ["Phil", "of the reply, which answers an event now"],
  ["Brian", "of the post, which is an event now"],
] as const) {
  test(`a new version by ${who} ${how}, never decides who gets an edit`, async () => {
    const people = await four();
    const { tester, brian, phil } = people;
    const ref = await invite(people);
    await fetchAll(brian);
    const post = await byHand(brian, {}, tester, phil);
    await publish(brian);
    const theirs = await byHand(phil, { refs: [contentOf(post)] }, tester, brian);
    await publish(phil);
    await fetchAll(tester);
    const mine = (await run(replyCreate, tester, { ref: theirs, text: "Mine" })).key.replace(/\/1$/, "");
    await run(connectionRemove, tester, { name: phil.key });
    await run(groupPull, tester);
    const edit = (more: object = {}) => run(itemEdit, tester, { ref: mine, text: "Changed", ...more });
    const leavesOut = new RegExp(`they could not read the new version: ${phil.key.slice(0, 8)}`);
    await refused(edit(), leavesOut);

    if (who === "Phil") {
      await byHand(phil, { id: contentOf(theirs).id, version: 2, refs: [contentOf(ref)] }, tester, brian);
      await publish(phil);
    } else {
      const members = [brian, tester, phil].map((p) => ({ publicKey: p.key, location: p.url }));
      const event = { title: "A walk", feed: "events", when: WHEN, members };
      await byHand(brian, { id: contentOf(post).id, version: 2, ...event }, tester, phil);
      await publish(brian);
      await run(connectionPull, tester);
    }
    await run(groupPull, tester);
    const { events } = await run(feedShow, tester);
    assert.ok(JSON.stringify(events).includes('"Mine"'), "the answer has moved under the event");
    await refused(edit(), leavesOut);
    const { key, notes } = await edit({ leaveOut: true });
    assert.deepEqual((await itemOf(tester, key)).to, [brian.key]);
    assert.match(notes!.join(), /^Left out/);
  });
}

test("the name of an event that is not here is copied from what is answered", async () => {
  const { tester, brian } = await four();
  const underEvent = { author: tester.key, id: "e".repeat(32) };
  const missing = { author: tester.key, id: "d".repeat(32) };
  const theirs = await byHand(tester, { refs: [missing], underEvent }, brian);
  await publish(tester);
  await fetchAll(brian);
  const reply = await run(replyCreate, brian, { ref: theirs, text: "Under it" });
  const reaction = await run(reactionCreate, brian, { ref: theirs, emoji: "👍" });
  for (const key of [reply.key, reaction.key!]) assert.deepEqual((await itemOf(brian, key)).underEvent, underEvent);
});

test("a version that is not here is not answered", async () => {
  const people = await four();
  const { tester, brian } = people;
  const open = (await run(postCreate, tester, { text: "Public" })).key;
  await publish(tester);
  const shut = await invite(people);
  const before = written(brian);
  for (const ref of [open.replace(/\/1$/, ""), shut.replace(/\/1$/, "")]) {
    const given = { ref: `${ref}/9`, text: "x", emoji: "👍" };
    await refused(run(replyCreate, brian, given), /version 9 of that is not here.*The latest here is version 1/);
    await refused(run(reactionCreate, brian, given), /version 9 of that is not here/);
  }
  assert.deepEqual(written(brian), before);
  await run(replyCreate, brian, { ref: open, text: "To one that is" });
});

test("an answer to a post that the user never sees is under no event, though the same people are invited to one", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  // Phil does not follow Brian, so another tool wrote it for both.
  const key = await writeOwnItem(phil.paths.meDir, phil.identity, {
    body: text("For the two of you"),
    readers: await Promise.all([tester, brian].map((p) => readerOf(p.identity))),
  });
  await publish(phil);
  await fetchAll(tester);
  const answer = await run(replyCreate, tester, { ref: `${key.author}/${key.id}`, text: "Under the post" });
  await invite(people);
  assert.equal((await itemOf(tester, answer.key)).underEvent, undefined);
  assert.deepEqual(copies(brian), [phil.key], "the post is on Brian's disk, for the event");
  const feed = await run(feedShow, brian);
  assert.deepEqual(feed.events[0]!.replies, []);
});

test("of two events for the same people, a reply stays under its own, and with that one removed it is nowhere", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const { ref: one } = await answeredReply(people);
  await invite(people, { title: "Two" });
  fs.rmSync(path.join(brian.membersDir, phil.key), { recursive: true });
  const repliesOf = async (title: string) => {
    const { events, threads } = await run(feedShow, brian);
    assert.deepEqual(threads, []);
    return events.find((e) => e.item.title === title)?.replies.flatMap((gap) => gap.replies).length;
  };
  assert.deepEqual([await repliesOf("Shaping a loaf"), await repliesOf("Two")], [2, 0]);
  await run(itemRemove, tester, { ref: one, confirm: true });
  await publish(tester);
  await run(connectionPull, brian);
  assert.deepEqual([await repliesOf("Shaping a loaf"), await repliesOf("Two")], [undefined, 0]);
});

test("a reply that names no event, from an older nntp2, is among the posts once what it answers is gone", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const { content } = await answeredReply(people);
  const [author, id] = content.split("/") as [string, string];
  await writeOwnItem(tester.paths.meDir, tester.identity, {
    refs: [{ author, id }],
    body: text("From an older one"),
    readers: await Promise.all([brian, phil].map((p) => readerOf(p.identity))),
  });
  // One of Brian's own, so that what answers a ghost is in the feed.
  await writeOwnItem(brian.paths.meDir, brian.identity, {
    refs: [{ author, id }],
    body: text("Mine, from an older one"),
    readers: [await readerOf(tester.identity)],
  });
  await publish(tester);
  await fetchAll(brian);
  assert.equal((await run(feedShow, brian)).threads.length, 0, "while it is here, that decides");
  fs.rmSync(path.join(brian.membersDir, phil.key), { recursive: true });
  const { threads, events } = await run(feedShow, brian);
  assert.deepEqual(
    threads.map((t) => t.replies.map((x) => x.item!.text).sort()),
    [["From an older one", "Mine, from an older one"]],
  );
  assert.equal(events[0]!.replies[0]!.replies.length, 2, "those that name it stay");
});

test("a reply by a stranger under another's missing reply is taken when it names the event", async () => {
  const event = await made(host, await fields(brian, phil, other));
  const events = knownEvents(ofBrian, [event], Date.now());
  const missing = { author: other.publicKey, id: "c".repeat(32) };
  const readers = await readersOf(host, brian, other);
  const reply = (more: object) => made(phil, { refs: [missing], body: text("x"), readers, ...more });
  const [names, says] = [await reply({ underEvent: refOf(event) }), await reply({})];
  const copy = { items: [names, says] } as unknown as Copy;
  assert.deepEqual(takenFrom(new Map([[phil.publicKey, copy]]), events, [event]), [names]);
});

test("a public answer does not go under a gap", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const { content } = await answeredReply(people);
  const [author, id] = content.split("/") as [string, string];
  // Another tool wrote it: nntp2 refuses to.
  await writeOwnItem(tester.paths.meDir, tester.identity, { refs: [{ author, id }], body: text("In public") });
  await publish(tester);
  await fetchAll(brian);
  fs.rmSync(path.join(brian.membersDir, phil.key), { recursive: true });
  const feed = await run(feedShow, brian);
  const [gap] = feed.events[0]!.replies;
  assert.deepEqual(gap!.replies.map((r) => r.item!.text).sort(), ["And I bring wheat.", "Rye is good."]);
  assert.ok(!JSON.stringify(feed.events).includes("In public"));
});

test("a private reaction alone keeps its place under the event too", async () => {
  const people = await four();
  const { brian, phil } = people;
  const ref = await invite(people);
  const { key } = await run(replyCreate, phil, { ref, text: "I bring rye." });
  await publish(phil);
  await fetchAll(brian);
  await run(reactionCreate, brian, { ref: key, emoji: "👍" });
  fs.rmSync(path.join(brian.membersDir, phil.key), { recursive: true });
  const feed = await run(feedShow, brian);
  assert.deepEqual(feed.threads, []);
  const [gap] = feed.events[0]!.replies;
  assert.deepEqual([gap!.missing!.ref, gap!.reactions.map((r) => r.emoji)], [key.replace(/\/1$/, ""), ["👍"]]);
  await refused(run(replyCreate, brian, { ref: key, text: "In public?" }), /that is not here, so nntp2 cannot tell/);
});

test("a copy gives a key for what is under a private event, and for no other private item", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const { theirs } = await answeredReply(people);
  const post = await run(postCreate, tester, { text: "A post", to: ["brianKantor", "philLapsley"] });
  await run(connectionRemove, tester, { name: phil.key });
  const edit = (more: object = {}) =>
    run(itemEdit, tester, { ref: post.key.replace(/\/1$/, ""), text: "Changed", ...more });
  const leftOut = async () => (await run(feedShow, tester)).threads[0]!.item!.private!.leftOut.map((r) => r.publicKey);
  await refused(
    run(replyCreate, tester, { ref: theirs, text: "Before a fetch" }),
    /that is not here, so nntp2 cannot tell/,
  );

  // The table of the review: with no copy of Phil, and with one that the event brought.
  for (const there of [[], [phil.key]]) {
    if (there.length > 0) await run(groupPull, tester);
    assert.deepEqual(copies(tester), there);
    await refused(edit(), /they could not read the new version: .*--leave-out/s);
    assert.deepEqual(await leftOut(), [phil.key], "and the page says so");
    const { key, notes } = await edit({ leaveOut: true });
    assert.deepEqual((await itemOf(tester, key)).to, [brian.key]);
    assert.match(notes!.join(), /^Left out/);
    // The next version is for those of this one, so the next state starts from the first again.
    fs.rmSync(path.join(tester.paths.meDir, `${key}.txt`));
  }
  const response = await run(replyCreate, tester, { ref: post.key, text: "Under the post" });
  assert.deepEqual((await itemOf(tester, response.key)).to, [brian.key]);
  const under = await run(replyCreate, tester, { ref: theirs, text: "Under the event" });
  const own = await run(itemEdit, tester, { ref: under.key.replace(/\/1$/, ""), text: "Still under it" });
  for (const each of [under, own]) {
    assert.deepEqual([...(await itemOf(tester, each.key)).to!].sort(), [brian.key, phil.key].sort());
    assert.equal(each.notes, undefined);
    assert.ok((await itemOf(tester, each.key)).underEvent, "an edit keeps the name of the event");
  }
});

test("something private of a stranger that does not open, and an event that names someone else, are not answered", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  const shut = await run(postCreate, phil, { text: "For the host", to: ["facetcounter-test"] });
  await publish(phil);
  await invite(people);
  assert.deepEqual(copies(brian), [phil.key]);
  const before = written(brian);
  await refused(run(replyCreate, brian, { ref: shut.key, text: "In public?" }), /your key does not open it/);

  // The host says that it is for Phil, and gave Brian the slot.
  const { encryptKey } = await readerOf(brian.identity);
  const key = await writeOwnItem(tester.paths.meDir, tester.identity, {
    title: "Not for Brian",
    feed: "events",
    when: WHEN,
    body: text(""),
    readers: [{ publicKey: phil.key, encryptKey }],
    members: [tester, phil].map((p) => ({ publicKey: p.key, location: p.url })),
  });
  await publish(tester);
  await fetchAll(brian);
  const ref = `${key.author}/${key.id}`;
  await refused(run(answerCreate, brian, { ref, word: "yes" }), /does not name you/);
  assert.deepEqual(written(brian), before);
});

test("a copy that is here only for an event gives no message of a stopped group", async () => {
  const people = await four();
  const { tester, brian, phil } = people;
  await run(messageCreate, tester, { with: ["brianKantor", "philLapsley"], text: "hi" });
  await publish(tester);
  await fetchAll(phil);
  await run(messageCreate, phil, { with: ["facetcounter-test", brian.key], text: "hello" });
  await publish(phil);
  await fetchAll(brian);
  // This process still knows of the group that an earlier test stopped.
  await run(groupResume, brian, { with: ["facetcounter-test", phil.key] });
  await run(groupPull, brian);
  const authors = async () => (await circleOf(brian.paths)).groups[0]!.messages.map((m) => m.latest.key.author);
  assert.deepEqual(await authors(), [tester.key, phil.key]);
  await run(groupStop, brian, { with: ["facetcounter-test", phil.key] });
  await invite(people);
  assert.deepEqual(copies(brian), [phil.key], "for the event");
  assert.deepEqual(await authors(), [tester.key]);
});
