/**
 * The verbs of votes: `motion create`, `vote create` and `result create`, for
 * Phil, Brian and the tester, who all follow each other. See "Votes" in
 * docs/format.md.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ballotHash, ballotOf, count, isResult, isVote, proves, VOTE_TYPE } from "../src/ballot.ts";
import { root } from "../src/config.ts";
import { type Item, readItem } from "../src/item.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { readOwnProfile } from "../src/own/profile.ts";
import { PRIVATE_TYPE } from "../src/private.ts";
import { parseRef } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { readTrees } from "../src/tree.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { groupPull } from "../src/verbs/group.ts";
import { itemEdit, itemRemove } from "../src/verbs/item.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { motionCreate, motionList, motionPull } from "../src/verbs/motion.ts";
import { repositoryChanges, repositoryPublish } from "../src/verbs/repository.ts";
import { resultCreate } from "../src/verbs/result.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { voteCreate } from "../src/verbs/vote.ts";
import { newUser, tempDir } from "./helpers.ts";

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
  return { handle, paths, url, identity, key: identity.publicKey, membersDir };
}
type Person = Awaited<ReturnType<typeof person>>;

const publish = async (who: Person) =>
  run(repositoryPublish, who, { confirm: true, shown: (await run(repositoryChanges, who)).hash });
const fetch = (who: Person) => run(connectionPull, who);

/** Phil, Brian and the tester, each a connection of the others. With `stranger`, one more whom only Phil follows. */
async function three() {
  const [phil, brian, tester, stranger] = await Promise.all(
    ["philLapsley", "brianKantor", "facetcounter-test", "stranger"].map(person),
  );
  const all = [phil!, brian!, tester!];
  for (const who of [...all, stranger!]) await publish(who);
  for (const a of all) for (const b of all) if (a !== b) await run(connectionCreate, a, { location: b.url });
  await run(connectionCreate, phil!, { location: stranger!.url });
  for (const who of all) await publish(who);
  for (const who of all) await fetch(who);
  return { phil: phil!, brian: brian!, tester: tester!, stranger: stranger! };
}

const LATER = "2099-01-01T00:00:00Z";
const question = (more: object = {}) => ({
  title: "What do we drink at the meeting?",
  text: "Bring a cup.",
  options: ["Tea", "Coffee", "Water"],
  voters: ["brianKantor", "facetcounter-test"],
  closes: LATER,
  ...more,
});

/** Everything `who` has: their own tree and their connections'. */
async function itemsOf(who: Person): Promise<Item[]> {
  const own = await readOwnProfile(who.paths.meDir, who.key);
  return readTrees(
    who.paths.meDir,
    who.key,
    who.paths.connectionsDir,
    own!.connections,
    await encryptionOf(who.identity),
  );
}

/** Phil's motion, as the people who vote see it after a fetch. */
async function started(people: Awaited<ReturnType<typeof three>>, more: object = {}) {
  const { phil, brian, tester } = people;
  const { key } = await run(motionCreate, phil, question(more));
  await publish(phil);
  for (const who of [brian, tester]) await fetch(who);
  return parseRef(key)!;
}

const motionKey = (ref: { author: string; id: string }) => `${ref.author}/${ref.id}`;

test("a motion names its voters with where they publish, and the user votes unless they do not", async () => {
  const people = await three();
  const { phil, brian, tester } = people;
  const ref = await started(people, { required: ["brianKantor"] });
  const motion = (await itemsOf(brian)).find((i) => i.key.id === ref.id)!;
  assert.deepEqual(
    motion.motion!.voters.map((v) => [v.publicKey, v.location, v.required]),
    [
      [phil.key, phil.url, false],
      [brian.key, brian.url, true],
      [tester.key, tester.url, false],
    ],
  );
  assert.deepEqual([motion.motion!.quorum, motion.motion!.pass, motion.motion!.closes], [2, 50, LATER]);

  const { key } = await run(motionCreate, phil, question({ notVoting: true, quorum: 1, pass: 66 }));
  const own = (await itemsOf(phil)).find((i) => `${i.key.author}/${i.key.id}/1` === key)!;
  assert.deepEqual(
    own.motion!.voters.map((v) => v.publicKey),
    [brian.key, tester.key],
  );
  assert.deepEqual([own.motion!.quorum, own.motion!.pass], [1, 66]);
});

test("a motion is refused when it could not work", async () => {
  const { phil } = await three();
  await refused(run(motionCreate, phil, question({ closes: "2020-01-01T00:00:00Z" })), /later than now/);
  await refused(run(motionCreate, phil, question({ closes: "next week" })), /closes/);
  // It would be read in the zone of this computer.
  await refused(run(motionCreate, phil, question({ closes: LATER.replace("Z", "") })), /a time with its zone/);
  await refused(run(motionCreate, phil, question({ closes: "2999-02-30T10:00:00Z" })), /a day that does not exist/);
  await refused(run(motionCreate, phil, question({ voters: ["nobody"] })), /no connection called nobody/);
  await refused(run(motionCreate, phil, question({ voters: ["stranger"] })), /stranger has to add you/);
  await refused(run(motionCreate, phil, question({ voters: ["philLapsley"] })), /leave yourself out/);
  await refused(
    run(motionCreate, phil, question({ voters: ["brianKantor"], notVoting: true })),
    /from 2 to 100 voters/,
  );
  await refused(run(motionCreate, phil, question({ quorum: 4 })), /quorum/);
  await refused(run(motionCreate, phil, question({ pass: 49 })), /pass/);
  await refused(run(motionCreate, phil, question({ options: ["Tea"] })), /from 2 to 20 options/);
  await refused(run(motionCreate, phil, question({ options: ["Tea", "Tea"] })), /the same/);
  await refused(run(motionCreate, phil, question({ title: " " })), /title/);
  await refused(
    run(motionCreate, phil, question({ required: ["stranger"], voters: ["brianKantor"] })),
    /no connection called stranger|not a voter|stranger has to add you/,
  );
});

test("each voter votes once, with every vote they know of in `seen`", async () => {
  const people = await three();
  const { phil, brian, tester, stranger } = people;
  const ref = await started(people);
  const motion = { ref: motionKey(ref) };

  await refused(run(voteCreate, stranger, { ...motion, choice: 1 }), /no vote|not one of the people/);
  await refused(run(voteCreate, brian, { ...motion, choice: 4 }), /3 options/);
  const first = await run(voteCreate, brian, { ...motion, choice: 2 });
  assert.ok(first.key);
  assert.equal(
    (await run(voteCreate, brian, { ...motion, choice: 2 })).key,
    undefined,
    "the same again writes nothing",
  );
  await refused(run(voteCreate, brian, { ...motion, choice: 1 }), /voted already, for option 2/);
  await publish(brian);
  await refused(run(itemRemove, brian, { ref: first.key }), /published, and it is for good/);
  await refused(run(itemEdit, brian, { ref: first.key, text: "x" }), /cannot be edited/);

  for (const who of [phil, tester]) await fetch(who);
  const second = await run(voteCreate, tester, { ...motion, choice: "abstain" });
  const vote = (await itemsOf(tester)).find((i) => `${i.key.author}/${i.key.id}/${i.key.version}` === second.key)!;
  assert.ok(isVote(vote));
  assert.deepEqual(
    vote.vote!.seen.map((p) => [p.publicKey, p.choice]),
    [[brian.key, 2]],
  );
  const ballot = ballotOf((await itemsOf(tester)).find((i) => i.key.id === ref.id)!)!;
  assert.equal(
    await proves(await ballotHash(ballot), { publicKey: tester.key, choice: "abstain", proof: vote.vote!.proof }),
    true,
  );

  // Before it is published, nobody has it, so it can be removed and made again.
  await run(itemRemove, tester, { ref: second.key });
  assert.ok((await run(voteCreate, tester, { ...motion, choice: 1 })).key);
});

test("a vote after `closes` is refused", async () => {
  const people = await three();
  const { phil, brian } = people;
  const ref = await started(people);
  // A motion that closed: written directly, as the verb would not.
  const old = await itemsOf(phil);
  const motion = old.find((i) => i.key.id === ref.id)!;
  const closed = await writeOwnItem(phil.paths.meDir, phil.identity, {
    title: "Closed?",
    body: new Uint8Array(),
    motion: { ...motion.motion!, closes: "2020-01-01T00:00:00Z" },
  });
  await publish(phil);
  await fetch(brian);
  await refused(run(voteCreate, brian, { ref: motionKey(closed), choice: 1 }), /voting closed at 2020-01-01T00:00:00Z/);
});

test("the result is signed only when voting is over, as it was shown, and final at more than half", async () => {
  const people = await three();
  const { phil, brian, tester } = people;
  const ref = await started(people);
  const motion = { ref: motionKey(ref) };
  await run(voteCreate, brian, { ...motion, choice: 2 });
  await publish(brian);
  await refused(run(resultCreate, phil, motion), /not over until/);

  for (const who of [phil, tester]) await fetch(who);
  await run(voteCreate, phil, { ...motion, choice: 2 });
  await publish(phil);
  await fetch(tester);
  await run(voteCreate, tester, { ...motion, choice: 1 });
  await publish(tester);
  for (const who of [phil, brian]) await fetch(who);

  // Everyone voted, so it is over at once.
  const asked = await run(resultCreate, phil, motion);
  assert.equal(asked.key, undefined);
  assert.match(asked.question!, /Option 2, "Coffee" wins\. 3 of 3 voted\./);
  assert.deepEqual(
    asked.votes.map((v) => [v.name, v.choice]),
    [...asked.votes].sort((a, b) => (a.publicKey < b.publicKey ? -1 : 1)).map((v) => [v.name, v.choice]),
  );
  await refused(run(resultCreate, phil, { ...motion, shown: "0".repeat(64) }), /another by now/);
  const signed = await run(resultCreate, phil, { ...motion, shown: asked.shown });
  assert.ok(signed.key);
  assert.equal((await run(resultCreate, phil, { ...motion, shown: asked.shown })).key, undefined, "once is enough");
  await refused(run(itemEdit, phil, { ref: signed.key, text: "x" }), /cannot be edited/);
  await publish(phil);

  await fetch(brian);
  const theirs = await run(resultCreate, brian, motion);
  assert.equal(theirs.shown, asked.shown, "the same result for both");
  await run(resultCreate, brian, { ...motion, shown: theirs.shown });
  await publish(brian);

  await fetch(tester);
  const items = await itemsOf(tester);
  const ballot = ballotOf(items.find((i) => i.key.id === ref.id)!)!;
  const counted = await count(ballot, items, new Date().toISOString());
  assert.deepEqual([...(counted.final?.signers ?? [])].sort(), [phil.key, brian.key].sort());
  assert.deepEqual([counted.outcome, counted.broken], [{ wins: 2 }, []]);
  assert.equal(items.filter(isResult).length, 2);
});

test("a private motion's votes and results are sealed to the same people, and nobody else reads any of it", async () => {
  const people = await three();
  const { phil, brian, tester, stranger } = people;
  const ref = await started(people, { private: true });
  const motion = { ref: motionKey(ref) };
  const voted = await run(voteCreate, brian, { ...motion, choice: 1 });
  const [, id, version] = voted.key!.split("/");
  const raw = fs.readFileSync(path.join(brian.paths.meDir, brian.key, id!, `${version}.txt`));
  const outside = await readItem(raw, undefined, await encryptionOf(stranger.identity));
  assert.equal(outside.type, PRIVATE_TYPE);
  for (const who of [phil, tester]) {
    const inside = await readItem(raw, undefined, await encryptionOf(who.identity));
    assert.deepEqual([inside.type, [...(inside.to ?? [])].sort()], [VOTE_TYPE, [phil.key, tester.key].sort()]);
  }
  const motionRaw = fs.readFileSync(path.join(phil.paths.meDir, phil.key, ref.id, "1.txt"));
  for (const hidden of ["meeting", "Coffee", brian.key, tester.key]) {
    assert.equal(Buffer.from(motionRaw).indexOf(hidden), -1, hidden);
  }
});

test("removing a motion says that the votes on it stay", async () => {
  const people = await three();
  const { phil } = people;
  const ref = await started(people);
  const removed = await run(itemRemove, phil, { ref: motionKey(ref) });
  assert.match(removed.notes?.[0] ?? "", /votes and results that people made on it stay/);
  await refused(run(itemEdit, phil, { ref: motionKey(ref), text: "x" }), /no content|cannot be edited/);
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

test("motion create --private gives the warning about what is private first, and says nothing of images", async () => {
  const { phil } = await three();
  const start = (...more: string[]) =>
    nntp2(
      phil,
      ...["motion", "create", "--title", "Tea or coffee?", "--option", "Tea", "--option", "Coffee"],
      ...["--voter", "brianKantor", "--closes", LATER, "-m", "", ...more],
    );
  const made = start("--private");
  assert.equal(made.status, 0, made.err);
  assert.match(made.out, /^Only the people you chose can open this/);
  assert.doesNotMatch(made.out, /image/);
  assert.doesNotMatch(start().out, /Only the people/, "a public one has no such warning");
});

test("the commands start a vote, vote with the warning first, and sign the result with --yes", async () => {
  const people = await three();
  const { phil, brian, tester } = people;
  const made = nntp2(
    phil,
    ...["motion", "create", "--title", "Tea or coffee?", "--option", "Tea", "--option", "Coffee"],
    ...["--voter", "brianKantor", "--voter", "facetcounter-test", "--closes", LATER, "-m", ""],
  );
  assert.equal(made.status, 0, made.err);
  const saved = fs.readdirSync(phil.paths.meDir, { recursive: true }).length;
  const noZone = nntp2(
    phil,
    ...["motion", "create", "--title", "Tea or coffee?", "--option", "Tea", "--option", "Coffee"],
    ...["--voter", "brianKantor", "--closes", LATER.replace("Z", ""), "-m", ""],
  );
  assert.equal(noZone.status, 2);
  assert.match(noZone.err, /"closes" must be a time with its zone/);
  assert.equal(fs.readdirSync(phil.paths.meDir, { recursive: true }).length, saved, "nothing was written");
  const key = made.out.split("\n")[0]!;
  const motion = key.replace(/\/1$/, "");
  await publish(phil);
  for (const who of [brian, tester]) await fetch(who);

  const bad = nntp2(brian, "vote", "create", motion, "--choice", "first");
  assert.equal(bad.status, 2);
  for (const [who, choice] of [
    [brian, "1"],
    [tester, "abstain"],
    [phil, "1"],
  ] as const) {
    await fetch(who);
    const voted = nntp2(who, "vote", "create", motion, "--choice", choice);
    assert.equal(voted.status, 0, voted.err);
    assert.match(voted.out, /^You vote once\. After it is published you cannot change it or take it back/);
    await publish(who);
  }
  await fetch(phil);
  const unasked = nntp2(phil, "result", "create", motion);
  assert.equal(unasked.status, 1);
  assert.match(unasked.err, /Option 1, "Tea" wins[^]*Pass --yes to sign it/);
  const json = nntp2(phil, "result", "create", motion, "--json");
  const shown = (JSON.parse(json.out) as { shown: string }).shown;
  const yes = nntp2(phil, "result", "create", motion, "--yes", "--json");
  assert.equal(yes.status, 0, yes.err);
  const signed = JSON.parse(yes.out) as { key: string; shown: string };
  assert.equal(signed.shown, shown);
  assert.match(signed.key, /^[0-9a-f]{64}\/[0-9a-f]{32}\/1$/);
});

// The feed.

/** The one thread in `who`'s feed that has a motion, and how many threads there are. */
async function card(who: Person) {
  const { threads } = await run(feedShow, who);
  const withMotion = threads.filter((t) => t.motion !== undefined);
  assert.equal(withMotion.length, 1);
  return { thread: withMotion[0]!, threads: threads.length };
}

test("the feed shows a motion with its count and what waits for the user, and a vote or a result is in no thread", async () => {
  const people = await three();
  const { phil, brian, tester } = people;
  const ref = await started(people, { required: ["brianKantor"] });
  const motion = { ref: motionKey(ref) };
  await run(voteCreate, brian, { ...motion, choice: 2 });
  await publish(brian);
  await fetch(tester);

  const first = await card(tester);
  const m = first.thread.motion!;
  assert.equal(first.threads, 1, "the vote is not a thread of its own");
  assert.deepEqual(first.thread.replies, []);
  assert.equal(first.thread.item?.key, `${motionKey(ref)}/1`);
  assert.deepEqual(
    [m.title, m.text, m.options.map((o) => [o.text, o.count, o.voters.map((v) => v.name)])],
    [
      "What do we drink at the meeting?",
      "Bring a cup.",
      [
        ["Tea", 0, []],
        ["Coffee", 1, ["brianKantor"]],
        ["Water", 0, []],
      ],
    ],
  );
  assert.deepEqual(
    m.notVoted.map((v) => [v.publicKey, v.me]),
    [
      [phil.key, false],
      [tester.key, true],
    ],
  );
  assert.deepEqual(
    m.required.map((v) => v.name),
    ["brianKantor"],
  );
  assert.deepEqual(
    [m.over, m.wins, m.outcome, m.todo, m.voter, m.private],
    [false, undefined, "No decision yet: fewer than 2 voted. 1 of 3 voted.", "vote", true, false],
  );
  assert.equal(m.signing, undefined);
  const listed = await run(motionList, tester);
  assert.deepEqual(
    listed.motions.map((v) => [v.key, v.todo]),
    [[`${motionKey(ref)}/1`, "vote"]],
  );

  // The command says what waits, at the top, and what to run.
  const shown = nntp2(tester, "feed", "show");
  assert.equal(shown.status, 0, shown.err);
  assert.match(
    shown.out,
    /^A vote waits for you: "What do we drink at the meeting\?"\. nntp2 vote create [0-9a-f/]+ --choice <n>\|abstain$/m,
  );
  assert.match(shown.out, /^ {2}2\. Coffee +1 {2}brianKantor$/m);
  assert.match(shown.out, /^Not voted: {2}philLapsley, you$/m);
  assert.doesNotMatch(shown.out, /x-nntp2/);

  await run(voteCreate, tester, { ...motion, choice: 1 });
  await publish(tester);
  await fetch(phil);
  await run(voteCreate, phil, { ...motion, choice: 2 });
  await publish(phil);
  const over = (await card(phil)).thread.motion!;
  assert.deepEqual(
    [over.over, over.todo, over.mine, over.outcome],
    [true, "sign", 2, 'Option 2, "Coffee" wins. 3 of 3 voted.'],
  );
  assert.match(nntp2(phil, "feed", "show").out, /^A result waits for your signature: .*nntp2 result create /m);

  await run(resultCreate, phil, { ...motion, shown: (await run(resultCreate, phil, motion)).shown });
  const signed = (await card(phil)).thread.motion!;
  assert.deepEqual([signed.todo, signed.final, signed.signing], [undefined, false, "Signed by 1 of 3, final at 2."]);
  await publish(phil);
  await fetch(brian);
  await run(resultCreate, brian, { ...motion, shown: (await run(resultCreate, brian, motion)).shown });
  await publish(brian);
  for (const who of [phil, tester]) await fetch(who);
  const final = (await card(tester)).thread.motion!;
  assert.deepEqual(
    [final.todo, final.final, final.signing, final.outcome, final.notes, final.broken],
    [undefined, true, "Final, signed by 2 of 3.", 'Option 2, "Coffee" won. 3 of 3 voted.', [], undefined],
  );

  // With the motion gone, the question is the one in the results, and the count stands.
  await run(itemRemove, phil, motion);
  await publish(phil);
  await fetch(tester);
  const gone = await card(tester);
  assert.deepEqual(
    [
      gone.thread.item,
      gone.thread.missing?.ref,
      gone.thread.motion!.gone,
      gone.thread.motion!.title,
      gone.thread.motion!.final,
    ],
    [undefined, motionKey(ref), true, "What do we drink at the meeting?", true],
  );
  assert.match(nntp2(tester, "feed", "show").out, /a vote that was removed[^]*Option 2, "Coffee" won\./);
});

test("someone who started a vote they are not in sees it only as far as they can, with nothing to do", async () => {
  const people = await three();
  const { phil, brian } = people;
  const ref = await started(people, { notVoting: true, voters: ["brianKantor", "facetcounter-test"] });
  await run(voteCreate, brian, { ref: motionKey(ref), choice: 3 });
  await publish(brian);
  await fetch(phil);
  const m = (await card(phil)).thread.motion!;
  assert.deepEqual([m.voter, m.todo, m.voters], [false, undefined, 2]);
  assert.match(m.notes[0]!, /only as far as you can see/);
  assert.equal(nntp2(phil, "motion", "list").status, 0);
});

// Voters who do not follow each other.

/** Phil follows Brian, the tester and a stranger, and each of them follows Phil, and nobody else. */
async function apart() {
  const [phil, brian, tester, stranger] = await Promise.all(
    ["philLapsley", "brianKantor", "facetcounter-test", "stranger"].map(person),
  );
  const all = [phil!, brian!, tester!, stranger!];
  for (const who of all) await publish(who);
  for (const other of all.slice(1)) {
    await run(connectionCreate, phil!, { location: other.url });
    await run(connectionCreate, other, { location: phil!.url });
  }
  for (const who of all) await publish(who);
  for (const who of all) await fetch(who);
  return { phil: phil!, brian: brian!, tester: tester!, stranger: stranger! };
}

const copies = (who: Person) => (fs.existsSync(who.membersDir) ? fs.readdirSync(who.membersDir).sort() : []);

test("a fetch reads the voters who are not connections, keeps their copies, and stops at a final result", async () => {
  const people = await apart();
  const { phil, brian, tester, stranger } = people;
  const ref = await started(people);
  const motion = { ref: motionKey(ref) };
  await run(voteCreate, brian, { ...motion, choice: 1 });
  await publish(brian);

  // The tester reads Brian for the vote, though neither follows the other.
  await fetch(tester);
  await run(groupPull, tester);
  assert.deepEqual(copies(tester), [brian.key]);
  const voted = await run(voteCreate, tester, { ...motion, choice: 1 });
  const vote = (await itemsOf(tester)).find((i) => `${i.key.author}/${i.key.id}/${i.key.version}` === voted.key)!;
  assert.deepEqual(
    vote.vote!.seen.map((p) => p.publicKey),
    [brian.key],
    "Brian's vote, from the copy",
  );
  await publish(tester);

  // Brian reads the tester with `motion pull`, which reads only voters of open votes that name him.
  const pulled = await run(motionPull, brian);
  assert.deepEqual(
    pulled.people.map((p) => [p.publicKey, p.problem]),
    [[tester.key, undefined]],
  );
  assert.deepEqual(copies(brian), [tester.key]);
  await run(groupPull, brian);
  assert.deepEqual(copies(brian), [tester.key], "group pull keeps a copy that a vote needs");

  // Someone who may not vote is asked before anyone is read for them.
  await fetch(stranger);
  const asked = await run(motionPull, stranger, motion);
  assert.match(asked.question!, /2 voters whom you do not follow\. Their hosts can see that you read them/);
  assert.deepEqual(copies(stranger), []);
  assert.deepEqual((await run(motionPull, stranger)).people, [], "nor without a motion");
  await run(motionPull, stranger, { ...motion, confirm: true });
  assert.deepEqual(copies(stranger), [brian.key, tester.key].sort());

  // Phil and Brian sign, and once the result is final nobody is read for it any more.
  await fetch(phil);
  await run(voteCreate, phil, { ...motion, choice: 2 });
  await publish(phil);
  for (const who of [phil, brian]) {
    await fetch(who);
    await run(motionPull, who);
    const shown = (await run(resultCreate, who, motion)).shown;
    await run(resultCreate, who, { ...motion, shown });
    await publish(who);
  }
  // The first fetch brings the copy that shows it final, and the next one deletes it.
  await fetch(tester);
  await run(groupPull, tester);
  assert.deepEqual(copies(tester), [brian.key]);
  await run(groupPull, tester);
  assert.deepEqual(copies(tester), [], "deleted once no group and no open vote needs it");
});
