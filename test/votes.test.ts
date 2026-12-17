/** Votes: the three types, the ballot text, the proof and the count. See "Votes" in docs/format.md. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Ballot,
  ballotHash,
  ballotFrom,
  ballotIn,
  ballotOf,
  type Choice,
  count,
  formatProof,
  type Proof,
  proofText,
  prove,
  proves,
  RESULT_TYPE,
  VOTE_TYPE,
  MOTION_TYPE,
} from "../src/ballot.ts";
import { type Item, newContentId, readItem } from "../src/item.ts";
import { type Bytes, type Identity, newIdentity, toHex } from "../src/keys.ts";
import { PRIVATE_TYPE, sealContent } from "../src/private.ts";
import { type Encryption, encryptionOf } from "../src/seal.ts";
import { type Header, InvalidFile, writeSigned } from "../src/signed.ts";

const text = (s: string) => new TextEncoder().encode(s);
const str = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const [phil, brian, tester, stranger, fourth, fifth] = await Promise.all([
  newIdentity(),
  newIdentity(),
  newIdentity(),
  newIdentity(),
  newIdentity(),
  newIdentity(),
]);
const encryption = new Map<Identity, Encryption>();
for (const who of [phil, brian, tester, stranger, fourth, fifth]) encryption.set(who, await encryptionOf(who));

const CLOSES = "2026-12-20T12:00:00Z";
const BEFORE = "2026-12-19T12:00:00Z";
const AFTER = "2026-12-21T12:00:00Z";
const LATER = "2026-12-22T12:00:00Z";

type Lines = [string, string][];

/** A signed item file by `who`, private to `readers` when they are given. */
async function file(
  who: Identity,
  type: string,
  headers: Lines,
  {
    id = newContentId(),
    version = 1,
    created = BEFORE,
    body = new Uint8Array(),
    readers = undefined as Identity[] | undefined,
  } = {},
): Promise<Bytes> {
  const outside: Header[] = [
    { key: "id", value: id },
    { key: "version", value: String(version) },
    { key: "created", value: created },
  ];
  const inner: Header[] = [{ key: "type", value: type }, ...headers.map(([key, value]) => ({ key, value }))];
  if (readers === undefined) return writeSigned(who, [...outside, ...inner], body);
  const to = readers.map((r) => ({ publicKey: r.publicKey, encryptKey: encryption.get(r)!.encryptKey }));
  const sealed = await sealContent(who, `${who.publicKey}/${id}/${version}`, to, {
    headers: inner,
    body: body,
  });
  return writeSigned(who, [...outside, { key: "type", value: PRIVATE_TYPE }], sealed);
}

const read = (raw: Bytes, as: Identity = phil) => readItem(raw, undefined, encryption.get(as));
const isOut = (raw: Promise<Bytes>, why: RegExp) =>
  assert.rejects(
    raw.then((r) => read(r)),
    (e) => e instanceof InvalidFile && why.test(e.message),
  );

interface MotionSpec {
  title?: string;
  options?: string[];
  voters?: (Identity | [Identity, "required"])[];
  closes?: string;
  quorum?: string;
  pass?: string;
}

const DEFAULT: Required<MotionSpec> = {
  title: "What do we drink at the meeting?",
  options: ["Tea", "Coffee", "Water"],
  voters: [phil, brian, tester],
  closes: CLOSES,
  quorum: "2",
  pass: "50",
};

const location = (who: Identity) => `https://example.com/${who.publicKey.slice(0, 8)}.git`;

/** The headers of a motion. */
function motionLines(spec: MotionSpec = {}): Lines {
  const m = { ...DEFAULT, ...spec };
  return [
    ["title", m.title],
    ...m.options.map((o): [string, string] => ["option", o]),
    ...m.voters.map((v): [string, string] => {
      const [who, required] = Array.isArray(v) ? v : [v];
      return ["voter", `key=${who.publicKey} location=${location(who)}${required ? " required=yes" : ""}`];
    }),
    ["closes", m.closes],
    ["quorum", m.quorum],
    ["pass", m.pass],
  ];
}

interface Motion {
  readonly item: Item;
  readonly ballot: Ballot;
  readonly hash: string;
  /** For a private motion: who its votes are sealed to, as a voter sees it. */
  readonly readers?: Identity[];
}

const FIXED_ID = "0123456789abcdef0123456789abcdef";

/** A motion by Phil, read back. Private for its voters with `private`. */
async function motion(
  spec: MotionSpec = {},
  { id = FIXED_ID, body = "Bring a cup.", private: isPrivate = false, lines = motionLines(spec) } = {},
): Promise<Motion> {
  const voters = (spec.voters ?? DEFAULT.voters).map((v) => (Array.isArray(v) ? v[0] : v));
  const readers = isPrivate ? voters.filter((v) => v !== phil) : undefined;
  const item = await read(await file(phil, MOTION_TYPE, lines, { id, body: text(body), readers }));
  const ballot = ballotOf(item);
  assert.ok(ballot, "a motion has a ballot");
  return {
    item,
    ballot,
    hash: await ballotHash(ballot),
    ...(isPrivate ? { readers: [...new Set([phil, ...voters])] } : {}),
  };
}

const ref = (m: Motion) => `${m.item.key.author}/${m.item.key.id}/1`;

/** The audience of a vote or a result by `who` on `m`, as the format wants it. */
const audience = (m: Motion, who: Identity): Identity[] | "public" => m.readers?.filter((r) => r !== who) ?? "public";

const proofOf = async (who: Identity, m: Motion, choice: Choice): Promise<Proof> => ({
  publicKey: who.publicKey,
  choice,
  proof: await prove(who, m.hash, choice),
});

/** A vote by `who` on `m`, read back. */
async function vote(
  who: Identity,
  m: Motion,
  choice: Choice,
  { created = BEFORE, seen = [] as Proof[], lines = undefined as Lines | undefined, readers = audience(m, who) } = {},
): Promise<Item> {
  const own = await proofOf(who, m, choice);
  const headers: Lines = lines ?? [
    ["ref", ref(m)],
    ["choice", String(choice)],
    ["proof", own.proof],
    ...seen.map((p): [string, string] => ["seen", formatProof(p)]),
  ];
  return read(
    await file(who, VOTE_TYPE, headers, { created, readers: readers === "public" ? undefined : readers }),
    who,
  );
}

/** A result signed by `who` on `m`, read back. */
async function result(
  who: Identity,
  m: Motion,
  votes: Proof[],
  { created = AFTER, body = m.ballot.text, readers = audience(m, who) } = {},
): Promise<Item> {
  const sortedVotes = [...votes].sort((a, b) => (a.publicKey < b.publicKey ? -1 : 1));
  const headers: Lines = [["ref", ref(m)], ...sortedVotes.map((p): [string, string] => ["vote", formatProof(p)])];
  return read(
    await file(who, RESULT_TYPE, headers, { created, body, readers: readers === "public" ? undefined : readers }),
    who,
  );
}

const NAMES = new Map(
  Object.entries({ phil, brian, tester, stranger, fourth, fifth }).map(([name, who]) => [who.publicKey, name]),
);
const short = (key: string) => NAMES.get(key) ?? key;
const names = (keys: readonly string[]) => keys.map(short).sort();
const counted = (c: { votes: readonly Proof[] }) => c.votes.map((p) => `${short(p.publicKey)}=${p.choice}`).sort();

// 1. The ballot text.

test("the ballot text has one form", async () => {
  const m = await motion({ voters: [phil, [brian, "required"], tester] });
  assert.equal(
    str(m.ballot.text),
    [
      "nntp2 ballot 1",
      `motion: ${phil.publicKey}/${FIXED_ID}/1`,
      `closes: ${CLOSES}`,
      "quorum: 2",
      "pass: 50",
      `voter: ${phil.publicKey}`,
      `voter: ${brian.publicKey} required`,
      `voter: ${tester.publicKey}`,
      "title: What do we drink at the meeting?",
      "option: Tea",
      "option: Coffee",
      "option: Water",
      "",
      "Bring a cup.",
    ].join("\n"),
  );
  assert.match(m.hash, /^[0-9a-f]{64}$/);
});

test("the ballot hash is the same when the motion is sealed, or sealed again", async () => {
  const open = await motion();
  const sealed = await motion({}, { private: true });
  const again = await motion({}, { private: true });
  assert.equal(sealed.item.motion !== undefined, true);
  assert.deepEqual([sealed.hash, again.hash], [open.hash, open.hash]);
  assert.equal(open.ballot.readers, undefined);
  assert.deepEqual(sealed.ballot.readers, [phil, brian, tester].map((w) => w.publicKey).sort());
});

test("any other word, order or number gives another hash", async () => {
  const hashes = await Promise.all([
    motion().then((m) => m.hash),
    motion({ title: "What do we drink at the meeting." }).then((m) => m.hash),
    motion({ options: ["Coffee", "Tea", "Water"] }).then((m) => m.hash),
    motion({ options: ["Tea", "Coffee", "Water", "Juice"] }).then((m) => m.hash),
    motion({ voters: [brian, phil, tester] }).then((m) => m.hash),
    motion({ voters: [phil, [brian, "required"], tester] }).then((m) => m.hash),
    motion({ voters: [phil, brian] }).then((m) => m.hash),
    motion({ closes: "2026-12-20T12:00:01Z" }).then((m) => m.hash),
    motion({ closes: "2026-12-20T13:00:00+01:00" }).then((m) => m.hash),
    motion({ quorum: "3" }).then((m) => m.hash),
    motion({ pass: "51" }).then((m) => m.hash),
    motion({}, { body: "Bring a mug." }).then((m) => m.hash),
    motion({}, { id: newContentId() }).then((m) => m.hash),
    // The body follows a blank line, so it cannot pass for one more option.
    motion({ options: ["Tea", "Coffee"] }, { body: "option: Water\n" }).then((m) => m.hash),
    motion({ options: ["Tea", "Coffee", "Water"] }, { body: "" }).then((m) => m.hash),
  ]);
  assert.equal(new Set(hashes).size, hashes.length);
});

test("a result's body reads back as the ballot, and only text written one way does", async () => {
  const m = await motion({ voters: [phil, [brian, "required"], tester] });
  const signed = await result(phil, m, []);
  const back = ballotIn(signed);
  assert.ok(back);
  assert.deepEqual(
    { ...back, body: str(back.body), text: str(back.text) },
    {
      ...m.ballot,
      body: str(m.ballot.body),
      text: str(m.ballot.text),
    },
  );
  const variants = [
    str(m.ballot.text).replace("nntp2 ballot 1", "nntp2 ballot 2"),
    str(m.ballot.text).replace("quorum: 2", "quorum: 02"),
    str(m.ballot.text).replace("pass: 50\n", "pass: 50\nextra: yes\n"),
    str(m.ballot.text).replace(/(voter: [^\n]*\n)(voter: [^\n]*\n)/, "$2$1"),
    str(m.ballot.text).replace(/option: Water\n/, ""),
  ];
  for (const body of variants) {
    const item = await result(phil, m, [], { body: text(body) });
    const ballot = ballotIn(item);
    // Voters in another order is ballot text for another motion; the rest is none.
    if (ballot !== undefined) assert.notEqual(await ballotHash(ballot), m.hash, body);
  }
  assert.equal(ballotIn(await result(phil, m, [], { body: text("nntp2 ballot 1\nnothing") })), undefined);
});

// 2. The proof.

test("a proof fails for another choice, another motion, another key, and any other file nntp2 signs", async () => {
  const m = await motion();
  const other = await motion({}, { id: newContentId() });
  const p = await proofOf(brian, m, 2);
  assert.equal(await proves(m.hash, p), true);
  assert.equal(await proves(m.hash, { ...p, choice: 1 }), false);
  assert.equal(await proves(m.hash, { ...p, choice: "abstain" }), false);
  assert.equal(await proves(other.hash, p), false);
  assert.equal(await proves(m.hash, { ...p, publicKey: tester.publicKey }), false);
  assert.equal(await proves(m.hash, { ...p, proof: "0".repeat(128) }), false);
  // A signed file's signature is over bytes that start "nntp2: ", and a proof's never do.
  const raw = await file(brian, VOTE_TYPE, [["ref", ref(m)]]);
  const sig = str(raw).slice("sig: ".length, "sig: ".length + 128);
  assert.equal(await proves(m.hash, { ...p, proof: sig }), false);
  assert.equal(str(proofText(m.hash, 2)), `nntp2 vote 1\n${m.hash}\n2\n`);
});

// 3. Each rule, broken one at a time.

test("a motion that breaks a rule is left out, and a good one stands", async () => {
  const good = motionLines();
  const without = (name: string) => good.filter(([k]) => k !== name);
  const replace = (name: string, value: string): Lines => {
    const at = good.findIndex(([k]) => k === name);
    return good.map((line, i) => (i === at ? [name, value] : line));
  };
  const many = (n: number) => Array.from({ length: n }, (_, i): [string, string] => ["option", `Option ${i + 1}`]);
  const keys = (n: number) =>
    Array.from({ length: n }, (_, i): [string, string] => [
      "voter",
      `key=${toHex(new Uint8Array(32).fill(i + 1))} location=https://example.com/${i}.git`,
    ]);
  const options = (list: Lines) => [...without("option"), ...list];
  const voters = (list: Lines) => [...without("voter"), ...list];
  const motionFile = (lines: Lines, more: Parameters<typeof file>[3] = {}) =>
    file(phil, MOTION_TYPE, lines, { body: text("Why."), ...more });

  assert.ok((await read(await motionFile(good))).motion);
  assert.ok((await read(await motionFile(options(many(20))))).motion, "20 options");
  assert.ok((await read(await motionFile(replace("option", "x".repeat(200))))).motion, "200 characters");
  assert.ok((await read(await motionFile(replace("option", "🙂".repeat(200))))).motion, "200 code points");
  assert.ok((await read(await motionFile(voters(keys(100))))).motion, "100 voters");
  assert.ok(
    (await read(await motionFile(replace("voter", `${good.find(([k]) => k === "voter")![1]} other=yes`)))).motion,
  );

  await isOut(motionFile(good, { version: 2 }), /version 1/);
  await isOut(motionFile(without("title")), /title/);
  await isOut(motionFile(replace("title", "")), /title/);
  await isOut(motionFile(options(many(1))), /options/);
  await isOut(motionFile(options(many(21))), /options/);
  await isOut(motionFile(replace("option", "")), /characters/);
  await isOut(motionFile(replace("option", "x".repeat(201))), /characters/);
  await isOut(motionFile(replace("option", "Coffee")), /same/);
  await isOut(motionFile(voters(keys(1))), /voters/);
  await isOut(motionFile(voters(keys(101))), /voters/);
  await isOut(motionFile(replace("voter", `key=${phil.publicKey}`)), /voter/);
  await isOut(motionFile(replace("voter", `key=${phil.publicKey} location=x required=no`)), /voter/);
  await isOut(motionFile(replace("voter", `key=${brian.publicKey} location=x`)), /twice/);
  await isOut(motionFile(without("closes")), /closes/);
  await isOut(motionFile(replace("closes", "2026-12-20 12:00")), /closes/);
  await isOut(motionFile([...good, ["closes", CLOSES]]), /closes/);
  await isOut(motionFile(replace("quorum", "0")), /quorum/);
  await isOut(motionFile(replace("quorum", "4")), /quorum/);
  await isOut(motionFile(replace("quorum", "02")), /quorum/);
  await isOut(motionFile(without("quorum")), /quorum/);
  await isOut(motionFile(replace("pass", "49")), /pass/);
  await isOut(motionFile(replace("pass", "100")), /pass/);
  await isOut(motionFile(replace("pass", "50%")), /pass/);
  await isOut(motionFile(good, { body: new Uint8Array([0xff]) }), /UTF-8/);
  // Private: sealed to exactly its voters.
  assert.ok((await read(await motionFile(good, { readers: [brian, tester] }))).motion);
  await isOut(motionFile(good, { readers: [brian] }), /exactly its voters/);
  await isOut(motionFile(good, { readers: [brian, tester, stranger] }), /exactly its voters/);
});

test("a vote that breaks a rule is left out, and a good one stands", async () => {
  const m = await motion();
  const p = await proofOf(brian, m, 1);
  const seen = formatProof(await proofOf(tester, m, 2));
  const good: Lines = [
    ["ref", ref(m)],
    ["choice", "1"],
    ["proof", p.proof],
    ["seen", seen],
  ];
  const replace = (name: string, value: string): Lines => good.map(([k, v]) => [k, k === name ? value : v]);
  const without = (name: string) => good.filter(([k]) => k !== name);
  const voteFile = (lines: Lines, more: Parameters<typeof file>[3] = {}) => file(brian, VOTE_TYPE, lines, more);

  assert.deepEqual((await read(await voteFile(good))).vote, {
    choice: 1,
    proof: p.proof,
    seen: [await proofOf(tester, m, 2)],
  });
  assert.ok(
    (await read(await voteFile([...good, ...Array<[string, string]>(98).fill(["seen", seen])]))).vote,
    "99 seen",
  );

  await isOut(voteFile([...good, ["title", "Mine"]]), /title/);
  await isOut(voteFile([...good, ["file", `${"0".repeat(64)}.png`]]), /file/);
  await isOut(voteFile(good, { body: text("Because.") }), /body/);
  await isOut(voteFile(without("ref")), /ref/);
  await isOut(voteFile([...good, ["ref", ref(m)]]), /ref/);
  await isOut(voteFile(replace("ref", ref(m).replace(/\/1$/, ""))), /ref/);
  await isOut(voteFile(replace("ref", ref(m).replace(/\/1$/, "/2"))), /ref/);
  await isOut(voteFile(without("choice")), /choice/);
  for (const choice of ["0", "01", "21", "Abstain", "1 "]) await isOut(voteFile(replace("choice", choice)), /choice/);
  await isOut(voteFile(without("proof")), /proof/);
  await isOut(voteFile(replace("proof", p.proof.toUpperCase())), /proof/);
  await isOut(voteFile(replace("seen", seen.replace("choice=2", "choice=two"))), /seen/);
  await isOut(voteFile([...good, ...Array<[string, string]>(99).fill(["seen", seen])]), /seen/);
});

test("a result that breaks a rule is left out, and a good one stands", async () => {
  const m = await motion();
  const votes = (await Promise.all([proofOf(tester, m, 2), proofOf(brian, m, 1)])).sort((a, b) =>
    a.publicKey < b.publicKey ? -1 : 1,
  );
  const good: Lines = [["ref", ref(m)], ...votes.map((v): [string, string] => ["vote", formatProof(v)])];
  const resultFile = (lines: Lines, more: Parameters<typeof file>[3] = {}) =>
    file(phil, RESULT_TYPE, lines, { body: m.ballot.text, ...more });

  assert.deepEqual((await read(await resultFile(good))).result, { votes });
  await isOut(resultFile([...good, ["title", "Done"]]), /title/);
  await isOut(resultFile([...good, ["file", `${"0".repeat(64)}.png`]]), /file/);
  await isOut(resultFile(good.filter(([k]) => k !== "ref")), /ref/);
  await isOut(resultFile([good[0]!, good[2]!, good[1]!]), /sorted/);
  await isOut(resultFile([...good, good[2]!]), /sorted/);
  await isOut(resultFile([...good, ["vote", "key=x"]]), /vote/);
});

test("a vote or a result that does not belong to the motion does not count, and the rest do", async () => {
  const m = await motion();
  const other = await motion({}, { id: newContentId() });
  const good = [await vote(phil, m, 1), await vote(tester, m, 1)];
  const base = await count(m.ballot, good, BEFORE);
  assert.deepEqual(counted(base), ["phil=1", "tester=1"]);

  const bad: Item[] = [
    await vote(stranger, m, 2),
    await vote(brian, other, 2),
    await vote(brian, m, 4),
    await vote(brian, m, 2, {
      lines: [
        ["ref", ref(m)],
        ["choice", "2"],
        ["proof", (await proofOf(brian, m, 3)).proof],
      ],
    }),
    await vote(brian, m, 2, { readers: [phil, tester] }),
    await vote(brian, m, 2, { readers: [] }),
  ];
  for (const item of bad) assert.deepEqual(counted(await count(m.ballot, [...good, item], BEFORE)), counted(base));

  const votes = [await proofOf(phil, m, 1), await proofOf(tester, m, 1)];
  const results: Item[] = [
    await result(stranger, m, votes),
    await result(brian, m, votes, { body: other.ballot.text }),
    await result(brian, m, [votes[0]!, { ...votes[1]!, choice: 2 }]),
    await result(brian, m, [...votes, await proofOf(stranger, m, 2)]),
    await result(brian, m, votes, { readers: [phil, tester] }),
    await result(brian, other, [await proofOf(phil, other, 1)]),
  ];
  for (const item of results) {
    const c = await count(m.ballot, [...good, item], AFTER);
    assert.deepEqual([c.results, counted(c)], [[], counted(base)]);
  }
  assert.equal((await count(m.ballot, [...good, await result(brian, m, votes)], AFTER)).results.length, 1);
});

test("a private motion's votes are private to the same people, and nobody else can read any of it", async () => {
  const m = await motion({}, { private: true });
  const raw = await file(phil, MOTION_TYPE, motionLines(), {
    id: FIXED_ID,
    body: text("Bring a cup."),
    readers: [brian, tester],
  });
  const shown = Buffer.from(raw);
  for (const hidden of ["meeting", "Coffee", "voter", brian.publicKey, tester.publicKey]) {
    assert.equal(shown.indexOf(hidden), -1, hidden);
  }
  const outside = await read(raw, stranger);
  assert.deepEqual([outside.type, outside.motion, ballotOf(outside)], [PRIVATE_TYPE, undefined, undefined]);

  const sealedVote = await vote(brian, m, 1);
  assert.equal(sealedVote.type, VOTE_TYPE);
  const voteRaw = await file(
    brian,
    VOTE_TYPE,
    [
      ["ref", ref(m)],
      ["choice", "1"],
      ["proof", (await proofOf(brian, m, 1)).proof],
    ],
    {
      readers: [phil, tester],
    },
  );
  assert.equal((await read(voteRaw, stranger)).vote, undefined);
  const open = await vote(tester, m, 1, { readers: "public" });
  const c = await count(m.ballot, [sealedVote, open, await vote(phil, m, 1)], BEFORE);
  assert.deepEqual(counted(c), ["brian=1", "phil=1"]);
});

// 4. Counting.

const tally = async (m: Motion, choices: [Identity, Choice, string?][], now = BEFORE) =>
  count(
    m.ballot,
    await Promise.all(choices.map(([who, choice, created]) => vote(who, m, choice, { created: created ?? BEFORE }))),
    now,
  );

test("an option wins with more than `pass` percent of the votes that are not abstentions", async () => {
  const m = await motion();
  const c = await tally(m, [
    [phil, 2],
    [brian, 2],
    [tester, 1],
  ]);
  assert.deepEqual([c.options, c.abstain, c.outcome], [[1, 2, 0], 0, { wins: 2 }]);
  // An abstention is not in the share.
  assert.deepEqual(
    (
      await tally(m, [
        [phil, 2],
        [brian, "abstain"],
      ])
    ).outcome,
    { wins: 2 },
  );
});

test("a tie, all abstaining, and a share of exactly `pass` decide nothing", async () => {
  const m = await motion();
  const none = { tooFew: false, missing: [], short: true };
  assert.deepEqual(
    (
      await tally(m, [
        [phil, 1],
        [brian, 2],
        [tester, "abstain"],
      ])
    ).outcome,
    none,
  );
  assert.deepEqual(
    (
      await tally(m, [
        [phil, "abstain"],
        [brian, "abstain"],
      ])
    ).outcome,
    none,
  );
  const five = { voters: [phil, brian, tester, fourth, fifth] };
  const votes: [Identity, Choice][] = [
    [phil, 1],
    [brian, 1],
    [tester, 1],
    [fourth, 2],
    [fifth, 2],
  ];
  assert.deepEqual((await tally(await motion({ ...five, pass: "60" }), votes)).outcome, none);
  assert.deepEqual((await tally(await motion({ ...five, pass: "59" }), votes)).outcome, { wins: 1 });
});

test("too few voted, or someone required did not, and an abstention counts for both", async () => {
  const m = await motion({ quorum: "3", voters: [phil, [brian, "required"], tester] });
  assert.deepEqual(
    (
      await tally(m, [
        [phil, 1],
        [tester, 1],
      ])
    ).outcome,
    { tooFew: true, missing: [brian.publicKey], short: false },
  );
  assert.deepEqual(
    (
      await tally(m, [
        [phil, 1],
        [brian, "abstain"],
        [tester, 1],
      ])
    ).outcome,
    { wins: 1 },
  );
});

test("a late vote and a vote from someone who is not a voter do not count", async () => {
  const m = await motion();
  const c = await count(
    m.ballot,
    [await vote(phil, m, 1), await vote(brian, m, 2, { created: AFTER }), await vote(stranger, m, 2)],
    AFTER,
  );
  assert.deepEqual(
    [counted(c), names(c.late), c.outcome],
    [["phil=1"], ["brian"], { tooFew: true, missing: [], short: false }],
  );
  // `closes` itself is in time, and an offset is a moment like any other.
  const atClose = await count(m.ballot, [await vote(brian, m, 2, { created: "2026-12-20T13:00:00+01:00" })], AFTER);
  assert.deepEqual(counted(atClose), ["brian=2"]);
});

// 5. The same count, in any order.

test("every reader who has the same files gets the same count, in whatever order", async () => {
  const m = await motion();
  const items = [
    await vote(phil, m, 1),
    await vote(brian, m, 2, { seen: [await proofOf(phil, m, 1)] }),
    await vote(tester, m, 2, { created: AFTER, seen: [await proofOf(brian, m, 2)] }),
    await vote(stranger, m, 1),
    await result(phil, m, [await proofOf(phil, m, 1), await proofOf(brian, m, 2)]),
    await result(brian, m, [await proofOf(phil, m, 1), await proofOf(brian, m, 2), await proofOf(tester, m, 2)]),
  ];
  const first = await count(m.ballot, items, LATER);
  for (let i = 1; i < items.length; i++) {
    const turned = [...items.slice(i), ...items.slice(0, i)];
    assert.deepEqual(await count(m.ballot, turned, LATER), first);
    assert.deepEqual(await count(m.ballot, [...turned.reverse(), ...items.slice(0, i)], LATER), first);
  }
});

// 6. A vote that was removed, a vote that was changed, a false `seen`.

test("a vote that was removed still counts for whoever has it in a `seen`", async () => {
  const m = await motion();
  const brians = await proofOf(brian, m, 2);
  const c = await count(m.ballot, [await vote(tester, m, 2, { seen: [brians] })], BEFORE);
  assert.deepEqual(counted(c), ["brian=2", "tester=2"]);
  // Only from a vote that is in time.
  const late = await count(m.ballot, [await vote(tester, m, 2, { seen: [brians], created: AFTER })], AFTER);
  assert.deepEqual([counted(late), names(late.late)], [[], ["brian", "tester"]]);
  // A late file that someone had when they voted in time was made in time.
  const both = await count(
    m.ballot,
    [await vote(brian, m, 2, { created: AFTER }), await vote(tester, m, 2, { seen: [brians] })],
    AFTER,
  );
  assert.deepEqual([counted(both), both.late], [["brian=2", "tester=2"], []]);
});

test("someone who changed their vote after it was seen voted twice, and none of it counts", async () => {
  const m = await motion();
  const c = await count(
    m.ballot,
    [await vote(brian, m, 1), await vote(tester, m, 2, { seen: [await proofOf(brian, m, 2)] }), await vote(phil, m, 1)],
    BEFORE,
  );
  assert.deepEqual([counted(c), names(c.twice)], [["phil=1", "tester=2"], ["brian"]]);
});

test("a false `seen` line does nothing", async () => {
  const m = await motion();
  const real = await proofOf(brian, m, 1);
  const lies = [
    { ...real, choice: 2 as Choice },
    { ...real, proof: await prove(tester, m.hash, 2) },
    { publicKey: stranger.publicKey, choice: 1 as Choice, proof: await prove(stranger, m.hash, 1) },
    await proofOf(tester, m, 1),
  ];
  const c = await count(m.ballot, [await vote(tester, m, 2, { seen: lies })], BEFORE);
  assert.deepEqual([counted(c), c.twice], [["tester=2"], []]);
});

// 7. Signing.

test("voting is over at `closes`, or at once when every voter has voted", async () => {
  const m = await motion();
  const two = [await vote(phil, m, 1), await vote(brian, m, 2)];
  assert.equal((await count(m.ballot, two, BEFORE)).over, false);
  assert.equal((await count(m.ballot, two, CLOSES)).over, true);
  assert.equal((await count(m.ballot, [...two, await vote(tester, m, "abstain")], BEFORE)).over, true);
  // Someone who voted twice has voted.
  const twice = [await vote(phil, m, 1), await vote(brian, m, 2), await vote(tester, m, 1), await vote(tester, m, 2)];
  assert.equal((await count(m.ballot, twice, BEFORE)).over, true);
});

test("a result is final at more than half of the voters, and not at half", async () => {
  const three = await motion();
  const votes = [await proofOf(phil, three, 1), await proofOf(brian, three, 1)];
  const items = [await vote(phil, three, 1), await vote(brian, three, 1)];
  const one = await count(three.ballot, [...items, await result(phil, three, votes)], AFTER);
  assert.equal(one.final, undefined);
  const final = await count(
    three.ballot,
    [...items, await result(phil, three, votes), await result(tester, three, votes)],
    AFTER,
  );
  assert.deepEqual(names(final.final!.signers), ["phil", "tester"]);

  const four = await motion({ voters: [phil, brian, tester, fourth] });
  const fourVotes = [await proofOf(phil, four, 1), await proofOf(brian, four, 1)];
  const half = await count(
    four.ballot,
    [await result(phil, four, fourVotes), await result(brian, four, fourVotes)],
    AFTER,
  );
  assert.deepEqual([half.final, half.results[0]!.signers.length], [undefined, 2]);
});

test("two different results each say what differs, and signing again replaces the first", async () => {
  const m = await motion();
  const [p, b, t] = [await proofOf(phil, m, 1), await proofOf(brian, m, 2), await proofOf(tester, m, 1)];
  const c = await count(
    m.ballot,
    [
      await result(phil, m, [p, b, t]),
      await result(brian, m, [p, b, { ...t, choice: 2, proof: await prove(tester, m.hash, 2) }]),
      await result(tester, m, [p, t]),
    ],
    AFTER,
  );
  assert.equal(c.results.length, 3);
  for (const r of c.results) assert.ok(r.differs.length > 0);
  assert.deepEqual(names(c.results.find((r) => r.signers[0] === tester.publicKey)!.differs), ["brian", "tester"]);

  const again = await count(
    m.ballot,
    [
      await result(phil, m, [p, b, t]),
      await result(tester, m, [p, t], { created: AFTER }),
      await result(tester, m, [p, b, t], { created: LATER }),
    ],
    LATER,
  );
  assert.deepEqual(
    [again.results.length, names(again.final!.signers), again.final!.differs],
    [1, ["phil", "tester"], []],
  );
});

test("with a final result, a vote that came later changes nothing, and is shown as left out", async () => {
  const m = await motion();
  const [p, t] = [await proofOf(phil, m, 1), await proofOf(tester, m, 2)];
  const signed = [await vote(phil, m, 1), await vote(tester, m, 2, { seen: [await proofOf(brian, m, 2)] })];
  const results = [await result(phil, m, [p, t]), await result(tester, m, [p, t])];
  const before = await count(m.ballot, [...signed, ...results], AFTER);
  const after = await count(m.ballot, [...signed, ...results, await vote(brian, m, 2)], LATER);
  assert.deepEqual([counted(after), after.outcome], [counted(before), before.outcome]);
  assert.deepEqual(counted(after), ["phil=1", "tester=2"]);
  assert.deepEqual(
    after.left.map((l) => [short(l.publicKey), names(l.seenBy)]),
    [["brian", ["tester"]]],
  );
});

// 8. The motion is removed.

test("with the motion removed, a result still shows the question, and a false text fails its proofs", async () => {
  const m = await motion();
  const votes = [await proofOf(phil, m, 1), await proofOf(brian, m, 1)];
  const signed = [await result(phil, m, votes), await result(brian, m, votes)];
  const ballot = ballotIn(signed[0]!);
  assert.ok(ballot);
  assert.deepEqual([ballot.title, ballot.options], [m.ballot.title, m.ballot.options]);
  const c = await count(ballot, signed, AFTER);
  assert.deepEqual([counted(c), c.outcome], [["brian=1", "phil=1"], { wins: 1 }]);

  const falseText = text(str(m.ballot.text).replace("option: Tea", "option: Beer"));
  const forged = await result(phil, m, votes, { body: falseText });
  const forgedBallot = ballotIn(forged);
  assert.ok(forgedBallot);
  assert.deepEqual((await count(forgedBallot, [forged], AFTER)).results, []);
});

// Broken: the app shows what it can, and says why, so that people can start again.

test("a vote with nothing wrong is not broken", async () => {
  const m = await motion();
  const votes = [await proofOf(phil, m, 1), await proofOf(brian, m, 1), await proofOf(tester, m, 2)];
  const items = [
    await vote(phil, m, 1),
    await vote(brian, m, 1, { seen: [votes[0]!] }),
    await vote(tester, m, 2, { seen: votes.slice(0, 2) }),
    await result(phil, m, votes),
    await result(brian, m, votes),
  ];
  assert.deepEqual((await count(m.ballot, items, AFTER)).broken, []);
});

test("a voter who signed another text of the question breaks the vote, and the count stands", async () => {
  const m = await motion();
  // Phil rewrote version 1 after Brian signed: the same motion key, another question.
  const rewritten = await motion({ title: "What do we eat at the meeting?" });
  const items = [await vote(phil, m, 1), await vote(tester, m, 1)];
  const before = await count(m.ballot, items, AFTER);
  const other = await result(brian, rewritten, [await proofOf(brian, rewritten, 2)]);
  const after = await count(m.ballot, [...items, other], AFTER);
  assert.deepEqual(after.broken, [{ why: "two texts", hashes: [rewritten.hash] }]);
  assert.deepEqual([counted(after), after.outcome], [counted(before), before.outcome]);
  // From someone who may not vote, it breaks nothing.
  const fromStranger = await result(stranger, rewritten, []);
  assert.deepEqual((await count(m.ballot, [...items, fromStranger], AFTER)).broken, []);
});

test("with the motion gone, the text with proofs from the most voters is shown, and the vote is broken", async () => {
  const m = await motion();
  const real = [await proofOf(phil, m, 1), await proofOf(brian, m, 1), await proofOf(tester, m, 2)];
  // Tester makes up a text for the same motion that names Tester and a stranger.
  const madeUp = await motion({ title: "Do we cancel the meeting?", voters: [tester, stranger] });
  const items = [
    await vote(phil, m, 1),
    await vote(brian, m, 1),
    await result(phil, m, real),
    await result(tester, madeUp, [await proofOf(tester, madeUp, 1), await proofOf(stranger, madeUp, 1)]),
  ];
  const shown = await ballotFrom(m.item.key, items);
  assert.equal(shown?.title, m.ballot.title);
  const c = await count(shown, items, AFTER);
  assert.deepEqual(c.broken, [{ why: "two texts", hashes: [madeUp.hash] }]);
  // Phil's result names Tester's real vote, so it counts.
  assert.deepEqual(counted(c), ["brian=1", "phil=1", "tester=2"]);
  // Keys made up for it, with proofs in its result, add nothing: nobody reads their trees.
  const socks = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
  const many = await motion({ title: "Do we cancel the meeting?", voters: [tester, ...socks] });
  const stuffed = await result(tester, many, await Promise.all([tester, ...socks].map((w) => proofOf(w, many, 1))));
  assert.equal((await ballotFrom(m.item.key, [...items, stuffed]))?.title, m.ballot.title);
  // In any order, and with no result at all there is nothing to show.
  assert.equal((await ballotFrom(m.item.key, [...items].reverse()))?.title, m.ballot.title);
  assert.equal(await ballotFrom(m.item.key, items.slice(0, 2)), undefined);
});

test("someone who voted twice breaks the vote", async () => {
  const m = await motion();
  const c = await count(m.ballot, [await vote(brian, m, 1), await vote(brian, m, 2), await vote(phil, m, 1)], BEFORE);
  assert.deepEqual(c.broken, [{ why: "voted twice", publicKey: brian.publicKey }]);
});

test("a final result that leaves out a vote one of its signers had breaks the vote", async () => {
  const m = await motion();
  const [p, b, t] = [await proofOf(phil, m, 1), await proofOf(brian, m, 2), await proofOf(tester, m, 2)];
  const files = [await vote(phil, m, 1), await vote(tester, m, 2, { seen: [b] })];
  const knew = await count(m.ballot, [...files, await result(phil, m, [p, t]), await result(tester, m, [p, t])], AFTER);
  assert.deepEqual(knew.broken, [{ why: "left out", publicKey: brian.publicKey, seenBy: [tester.publicKey] }]);
  // When no signer had it, it is only shown as left out.
  const unknown = await count(
    m.ballot,
    [
      await vote(phil, m, 1),
      await vote(tester, m, 2),
      await vote(brian, m, 2),
      await result(phil, m, [p, t]),
      await result(tester, m, [p, t]),
    ],
    AFTER,
  );
  assert.deepEqual([unknown.broken, names(unknown.left.map((l) => l.publicKey))], [[], ["brian"]]);
});
