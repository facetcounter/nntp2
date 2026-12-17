/**
 * Votes: a motion asks, a vote answers, and a result is one person's
 * signature under the whole ballot. This file holds their rules, the ballot
 * text, the proof of a vote, and the count. See "Votes" in docs/format.md.
 * No Node code, so the browser reader can use it too.
 */
import type { Item, ItemKey } from "./item.ts";
import { type Bytes, concat, type Identity, PUBLIC_KEY, toHex, verify } from "./keys.ts";
import { formatFields, parseFields } from "./profile.ts";
import { formatRef, parseRef, VERSION } from "./ref.ts";
import { type Content, formatContent, type Header, InvalidFile, one, parseContent, time, values } from "./signed.ts";

export const MOTION_TYPE = "application/x-nntp2-motion";
export const VOTE_TYPE = "application/x-nntp2-vote";
export const RESULT_TYPE = "application/x-nntp2-result";

const typeIs = (type: string) => (item: { readonly type: string }) =>
  item.type.split(";")[0]!.trim().toLowerCase() === type;
/** Whether an item's type is that of a motion, ignoring case and parameters. */
export const isMotion = typeIs(MOTION_TYPE);
/** Whether an item's type is that of a vote, ignoring case and parameters. */
export const isVote = typeIs(VOTE_TYPE);
/** Whether an item's type is that of a result, ignoring case and parameters. */
export const isResult = typeIs(RESULT_TYPE);

const OPTIONS = { min: 2, max: 20 };
const VOTERS = { min: 2, max: 100 };
/** The most code points in one option. */
const OPTION_LENGTH = 200;
const PASS = { min: 50, max: 99 };
const SIGNATURE = /^[0-9a-f]{128}$/;

/** The number of an option, from 1, or an abstention. */
export type Choice = number | "abstain";

/** One person who may vote, as the motion names them. */
export interface Voter {
  readonly publicKey: string;
  /** A git URL. It is the motion's author's claim. */
  readonly location: string;
  /** The vote is worth nothing without them. */
  readonly required: boolean;
}

/** What a motion says besides its title and its text. */
export interface MotionFields {
  readonly options: readonly string[];
  readonly voters: readonly Voter[];
  /** When voting ends, as the file has it. */
  readonly closes: string;
  readonly quorum: number;
  readonly pass: number;
}

/** One voter's choice, with the signature that proves it. */
export interface Proof {
  readonly publicKey: string;
  readonly choice: Choice;
  /** The voter's signature of `proofText`. */
  readonly proof: string;
}

/** What a vote says. Its voter is the item's author. */
export interface VoteFields {
  readonly choice: Choice;
  readonly proof: string;
  /** Other people's votes that the voter had when they voted. */
  readonly seen: readonly Proof[];
}

/** What a result says: each vote that counts, sorted by key. Its body is the ballot text. */
export interface ResultFields {
  readonly votes: readonly Proof[];
}

/**
 * What people vote on: a motion, without where its voters publish. It comes
 * from the motion, or from the body of a result when the motion is gone.
 */
export interface Ballot {
  /** The motion's item key. Its version is 1. */
  readonly motion: ItemKey;
  readonly title: string;
  readonly options: readonly string[];
  readonly voters: readonly { readonly publicKey: string; readonly required: boolean }[];
  readonly closes: string;
  readonly quorum: number;
  readonly pass: number;
  readonly body: Bytes;
  /** The ballot text: see `ballotText`. */
  readonly text: Bytes;
  /** For a private motion, everyone who can read it, sorted. Undefined for a public one. */
  readonly readers?: readonly string[];
}

// The rules for one item, as `readItem` applies them.

/** The value of a `voter` header. */
export const formatVoter = ({ publicKey, location, required }: Voter): string =>
  formatFields([["key", publicKey], ["location", location], ...(required ? [["required", "yes"] as const] : [])]);

/** Parses the value of a `voter` header. Returns undefined if it is malformed. */
export function parseVoter(value: string): Voter | undefined {
  const fields = parseFields(value);
  const publicKey = fields?.get("key");
  const location = fields?.get("location");
  const required = fields?.get("required");
  if (publicKey === undefined || !PUBLIC_KEY.test(publicKey) || location === undefined) return undefined;
  if (required !== undefined && required !== "yes") return undefined;
  return { publicKey, location, required: required === "yes" };
}

/** A choice as it is written: the number of an option, or `abstain`. */
export const formatChoice = (choice: Choice): string => String(choice);

/** Parses a choice. It is not checked against the number of options. */
export function parseChoice(value: string): Choice | undefined {
  if (value === "abstain") return value;
  return VERSION.test(value) && Number(value) <= OPTIONS.max ? Number(value) : undefined;
}

/** The value of a `seen` header in a vote, or of a `vote` header in a result. */
export const formatProof = ({ publicKey, choice, proof }: Proof): string =>
  formatFields([
    ["key", publicKey],
    ["choice", formatChoice(choice)],
    ["proof", proof],
  ]);

/** Parses the value of a `seen` or a `vote` header. Returns undefined if it is malformed. */
export function parseProof(value: string): Proof | undefined {
  const fields = parseFields(value);
  const publicKey = fields?.get("key");
  const choice = parseChoice(fields?.get("choice") ?? "");
  const proof = fields?.get("proof");
  if (publicKey === undefined || !PUBLIC_KEY.test(publicKey) || choice === undefined) return undefined;
  if (proof === undefined || !SIGNATURE.test(proof)) return undefined;
  return { publicKey, choice, proof };
}

/** The headers that a motion, a vote or a result has besides those of any item, in the order a tool writes them. */
export function votingHeaders({
  motion,
  vote,
  result,
}: {
  readonly motion?: MotionFields | undefined;
  readonly vote?: VoteFields | undefined;
  readonly result?: ResultFields | undefined;
}): Header[] {
  return [
    ...(motion === undefined
      ? []
      : [
          ...motion.options.map((value) => ({ key: "option", value })),
          ...motion.voters.map((v) => ({ key: "voter", value: formatVoter(v) })),
          { key: "closes", value: motion.closes },
          { key: "quorum", value: String(motion.quorum) },
          { key: "pass", value: String(motion.pass) },
        ]),
    ...(vote === undefined
      ? []
      : [
          { key: "choice", value: formatChoice(vote.choice) },
          { key: "proof", value: vote.proof },
          ...vote.seen.map((p) => ({ key: "seen", value: formatProof(p) })),
        ]),
    ...(result?.votes.map((p) => ({ key: "vote", value: formatProof(p) })) ?? []),
  ];
}

/** What a motion, a vote and a result share with any item, for the checks below. */
interface Parts {
  readonly key: ItemKey;
  /** Undefined for an item that is not private. */
  readonly to: readonly string[] | undefined;
  readonly title?: string | undefined;
  readonly refs: readonly { readonly author: string; readonly id: string; readonly version?: number }[];
  readonly files: readonly string[];
  readonly body: Bytes;
}

/** Throws `InvalidFile` unless a motion keeps the rules of the format. */
export function checkMotion(motion: Parts & { readonly content: Content }): MotionFields {
  const { key, content } = motion;
  if (key.version !== 1) throw new InvalidFile("a motion cannot be edited: only version 1 counts");
  const voters = values(content, "voter").map((value) => {
    const voter = parseVoter(value);
    if (voter === undefined) throw new InvalidFile('bad "voter" header');
    return voter;
  });
  const fields = checkFields({
    title: motion.title,
    options: values(content, "option"),
    voters,
    closes: one(content, "closes"),
    quorum: one(content, "quorum"),
    pass: one(content, "pass"),
    body: motion.body,
  });
  if (motion.to !== undefined) {
    const readers = new Set([key.author, ...motion.to]);
    const named = new Set([key.author, ...voters.map((v) => v.publicKey)]);
    if (readers.size !== named.size || [...named].some((k) => !readers.has(k))) {
      throw new InvalidFile("a private motion is for exactly its voters");
    }
  }
  return { ...fields, voters };
}

/** The rules that a motion and the ballot text share. */
function checkFields(motion: {
  readonly title: string | undefined;
  readonly options: readonly string[];
  readonly voters: readonly { readonly publicKey: string }[];
  readonly closes: string;
  readonly quorum: string;
  readonly pass: string;
  readonly body: Bytes;
}): Omit<MotionFields, "voters"> {
  const { title, options, voters } = motion;
  if (title === undefined || title === "") throw new InvalidFile("a motion has a title, which is its question");
  if (options.length < OPTIONS.min || options.length > OPTIONS.max) {
    throw new InvalidFile(`a motion has from ${OPTIONS.min} to ${OPTIONS.max} options`);
  }
  if (options.some((o) => o === "" || [...o].length > OPTION_LENGTH)) {
    throw new InvalidFile(`an option has from 1 to ${OPTION_LENGTH} characters`);
  }
  if (new Set(options).size !== options.length) throw new InvalidFile("no two options are the same");
  if (voters.length < VOTERS.min || voters.length > VOTERS.max) {
    throw new InvalidFile(`a motion has from ${VOTERS.min} to ${VOTERS.max} voters`);
  }
  if (new Set(voters.map((v) => v.publicKey)).size !== voters.length) throw new InvalidFile("no voter is there twice");
  const quorum = whole(motion.quorum);
  if (quorum === undefined || quorum < 1 || quorum > voters.length) {
    throw new InvalidFile('"quorum" is from 1 to the number of voters');
  }
  const pass = whole(motion.pass);
  if (pass === undefined || pass < PASS.min || pass > PASS.max) {
    throw new InvalidFile(`"pass" is from ${PASS.min} to ${PASS.max}`);
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(motion.body);
  } catch {
    throw new InvalidFile("a motion's body is not UTF-8");
  }
  return { options, closes: time(motion.closes, "closes"), quorum, pass };
}

/** A whole number written with no leading zero, or undefined. */
const whole = (value: string): number | undefined => (VERSION.test(value) ? Number(value) : undefined);

/** Throws `InvalidFile` unless a vote keeps the rules that need nothing but the vote. */
export function checkVote(vote: Parts & { readonly content: Content }): VoteFields {
  answers(vote, "vote");
  if (vote.body.length > 0) throw new InvalidFile("a vote has no body");
  const choice = parseChoice(one(vote.content, "choice"));
  if (choice === undefined) throw new InvalidFile('bad "choice" header');
  const proof = one(vote.content, "proof");
  if (!SIGNATURE.test(proof)) throw new InvalidFile('bad "proof" header');
  const seen = proofs(vote.content, "seen");
  if (seen.length > VOTERS.max - 1) throw new InvalidFile(`a vote has at most ${VOTERS.max - 1} "seen"`);
  return { choice, proof, seen };
}

/** Throws `InvalidFile` unless a result keeps the rules that need nothing but the result. */
export function checkResult(result: Parts & { readonly content: Content }): ResultFields {
  answers(result, "result");
  const votes = proofs(result.content, "vote");
  if (votes.length > VOTERS.max) throw new InvalidFile(`a result has at most ${VOTERS.max} "vote"`);
  if (votes.some((v, i) => i > 0 && votes[i - 1]!.publicKey >= v.publicKey)) {
    throw new InvalidFile('a result has its "vote" headers sorted by key, one for each');
  }
  return { votes };
}

/** What a vote and a result share: one `ref` to version 1 of a motion, and no title or file. */
function answers(item: Parts, what: string): void {
  if (item.title !== undefined) throw new InvalidFile(`a ${what} has no title`);
  if (item.files.length > 0) throw new InvalidFile(`a ${what} has no file`);
  if (item.refs.length !== 1 || item.refs[0]!.version !== 1) {
    throw new InvalidFile(`a ${what} has one ref, to version 1 of its motion`);
  }
}

function proofs(content: Content, header: string): Proof[] {
  return values(content, header).map((value) => {
    const proof = parseProof(value);
    if (proof === undefined) throw new InvalidFile(`bad "${header}" header`);
    return proof;
  });
}

// The ballot text and the proof.

const BALLOT_LINE = "nntp2 ballot 1\n";
const PROOF_LINE = "nntp2 vote 1\n";

/** The readers of an item: everyone who can open it, sorted, or undefined when it is public. */
export const readersOf = (item: Pick<Item, "key" | "to">): readonly string[] | undefined =>
  item.to === undefined ? undefined : [...new Set([item.key.author, ...item.to])].sort();

/** The ballot of a motion that `readItem` accepted. Undefined for any other item. */
export function ballotOf(motion: Item): Ballot | undefined {
  if (!isMotion(motion) || motion.motion === undefined || motion.title === undefined) return undefined;
  const voters = motion.motion.voters.map(({ publicKey, required }) => ({ publicKey, required }));
  const fields = { ...motion.motion, voters, motion: motion.key, title: motion.title, body: motion.body };
  const readers = readersOf(motion);
  return { ...fields, text: ballotText(fields), ...(readers === undefined ? {} : { readers }) };
}

/**
 * The ballot text: the first line `nntp2 ballot 1`, then the motion's fields
 * as headers in a fixed order, a blank line, and the motion's body.
 */
export function ballotText(ballot: Omit<Ballot, "text" | "readers">): Bytes {
  const headers: Header[] = [
    { key: "motion", value: formatRef(ballot.motion) },
    { key: "closes", value: ballot.closes },
    { key: "quorum", value: String(ballot.quorum) },
    { key: "pass", value: String(ballot.pass) },
    ...ballot.voters.map((v) => ({ key: "voter", value: v.required ? `${v.publicKey} required` : v.publicKey })),
    { key: "title", value: ballot.title },
    ...ballot.options.map((value) => ({ key: "option", value })),
  ];
  return concat(new TextEncoder().encode(BALLOT_LINE), formatContent({ headers, body: ballot.body }));
}

/**
 * The ballot in a result's body, for when the motion is gone. Undefined
 * unless the body is ballot text that a motion could have given. Nothing but
 * the proofs in it shows that the motion said this.
 */
export function ballotIn(result: Item): Ballot | undefined {
  if (!isResult(result)) return undefined;
  const head = new TextEncoder().encode(BALLOT_LINE);
  const { body } = result;
  if (body.length < head.length || head.some((byte, i) => body[i] !== byte)) return undefined;
  try {
    const content = parseContent(body.subarray(head.length));
    const motion = parseRef(one(content, "motion"));
    if (motion?.version !== 1) return undefined;
    const voters = values(content, "voter").map((value) => {
      const [publicKey = "", required, ...extra] = value.split(" ");
      if (!PUBLIC_KEY.test(publicKey) || (required !== undefined && required !== "required") || extra.length > 0) {
        throw new InvalidFile('bad "voter" line');
      }
      return { publicKey, required: required !== undefined };
    });
    const title = one(content, "title");
    const fields = checkFields({
      title,
      options: values(content, "option"),
      voters,
      closes: one(content, "closes"),
      quorum: one(content, "quorum"),
      pass: one(content, "pass"),
      body: content.body,
    });
    const ballot = { ...fields, motion: { author: motion.author, id: motion.id, version: 1 }, title, voters };
    const text = ballotText({ ...ballot, body: content.body });
    // Written one way only: anything else in it, or in another order, is not a ballot.
    if (text.length !== body.length || text.some((byte, i) => body[i] !== byte)) return undefined;
    const readers = readersOf(result);
    return { ...ballot, body: content.body, text, ...(readers === undefined ? {} : { readers }) };
  } catch (e) {
    if (e instanceof InvalidFile) return undefined;
    throw e;
  }
}

/** The ballot hash: the SHA-256 of the ballot text, in lowercase hex. */
export async function ballotHash(ballot: Pick<Ballot, "text">): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", ballot.text)));
}

/** What a proof signs. Nothing else that nntp2 signs starts with its first line. */
export const proofText = (hash: string, choice: Choice): Bytes =>
  new TextEncoder().encode(`${PROOF_LINE}${hash}\n${formatChoice(choice)}\n`);

/** Signs a choice on the ballot with this hash. */
export const prove = (identity: Identity, hash: string, choice: Choice): Promise<string> =>
  identity.sign(proofText(hash, choice));

/**
 * What identifies a result to sign: the SHA-256 of its `vote` headers and its
 * body, in lowercase hex. Two results are the same when this is.
 */
export async function resultHash(votes: readonly Proof[], ballot: Pick<Ballot, "text">): Promise<string> {
  const lines = new TextEncoder().encode(votes.map((p) => `vote: ${formatProof(p)}\n`).join("") + "\n");
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", concat(lines, ballot.text))));
}

/** Whether a proof is right for the ballot with this hash. Never throws. */
export const proves = (hash: string, { publicKey, choice, proof }: Proof): Promise<boolean> =>
  verify(publicKey, proofText(hash, choice), proof);

// Counting.

/** Why no option won. Each that applies is there. */
export interface NoDecision {
  readonly wins?: undefined;
  /** Fewer than `quorum` voted. */
  readonly tooFew: boolean;
  /** Each required voter who did not vote. */
  readonly missing: readonly string[];
  /** No option had more than `pass` percent of the votes that are not abstentions. A tie is one. */
  readonly short: boolean;
}

export type Outcome = { readonly wins: number } | NoDecision;

/** One result, as everyone who signed the same one signed it. */
export interface Signed {
  /** Each vote in it, sorted by key. */
  readonly votes: readonly Proof[];
  /** Whose newest signature this is, sorted. */
  readonly signers: readonly string[];
  /** The voters whom another result has with another choice, or without whom it has them, sorted. */
  readonly differs: readonly string[];
}

export interface Count {
  /** Voting is over: `closes` has passed, or every voter has voted. */
  readonly over: boolean;
  /** Each vote that counts, sorted by key. */
  readonly votes: readonly Proof[];
  /** How many votes that count each option has, in order. */
  readonly options: readonly number[];
  readonly abstain: number;
  readonly outcome: Outcome;
  /** Who has proofs of two choices, sorted. None of their votes count, and the app names them. */
  readonly twice: readonly string[];
  /** Who voted only after `closes`, as far as anyone can tell, sorted. */
  readonly late: readonly string[];
  /** Each different result, the one with most signers first. */
  readonly results: readonly Signed[];
  /** The result that more than half of the voters signed, if there is one. */
  readonly final?: Signed;
  /**
   * With a final result: each voter with a vote that it leaves out, and
   * which of its signers had that vote in a `seen`. Sorted.
   */
  readonly left: readonly { readonly publicKey: string; readonly seenBy: readonly string[] }[];
  /**
   * Why the vote is broken, if it is. The rest of the count still stands, and
   * people who disagree can start the vote again.
   */
  readonly broken: readonly Broken[];
  /** Every right proof that is known, late, twice or not, with the first of each voter first, each part sorted. */
  readonly proofs: readonly Proof[];
}

/** One reason that a vote is broken. */
export type Broken =
  /** A voter signed a result over another text of the question. Gives the hash of each other text, sorted. */
  | { readonly why: "two texts"; readonly hashes: readonly string[] }
  /** Someone has proofs of two choices. */
  | { readonly why: "voted twice"; readonly publicKey: string }
  /** A final result leaves out a vote that some of its signers had in a `seen`. */
  | { readonly why: "left out"; readonly publicKey: string; readonly seenBy: readonly string[] };

const sorted = <T>(list: Iterable<T>, by: (t: T) => string): T[] =>
  [...list].sort((a, b) => (by(a) < by(b) ? -1 : by(a) > by(b) ? 1 : 0));

/**
 * Counts the votes on `ballot` from everything the reader has: `items` may
 * hold any item from anyone, and everything that is not a vote or a result
 * for this motion, by someone who may vote, is ignored. `now` is the
 * reader's time. The same files give the same count, in any order.
 */
export async function count(ballot: Ballot, items: readonly Item[], now: string): Promise<Count> {
  const hash = await ballotHash(ballot);
  const voters = new Set(ballot.voters.map((v) => v.publicKey));
  const motion = formatRef(ballot.motion);
  const readers = ballot.readers?.join(" ");
  const fits = (item: Item, test: (item: Item) => boolean) =>
    test(item) &&
    voters.has(item.key.author) &&
    item.refs.length === 1 &&
    formatRef(item.refs[0]!) === motion &&
    readersOf(item)?.join(" ") === readers;
  const known = new Map<string, Promise<boolean>>();
  const right = async (p: Proof) => {
    if (!voters.has(p.publicKey) || (p.choice !== "abstain" && p.choice > ballot.options.length)) return false;
    const id = formatProof(p);
    if (!known.has(id)) known.set(id, proves(hash, p));
    return known.get(id)!;
  };

  // Every choice with a right proof, by voter, and the reasons each is in time.
  const proofs = new Map<string, Proof>();
  const inTime = new Set<string>();
  const seenIn = new Map<string, Set<string>>();
  const add = (p: Proof) => proofs.set(`${p.publicKey} ${formatChoice(p.choice)}`, p);

  const files: { item: Item; vote: VoteFields; seen: Proof[] }[] = [];
  for (const item of items.filter((i) => fits(i, isVote) && i.vote !== undefined)) {
    const vote = item.vote!;
    const own = { publicKey: item.key.author, choice: vote.choice, proof: vote.proof };
    if (!(await right(own))) continue;
    add(own);
    if (Date.parse(item.created) <= Date.parse(ballot.closes)) inTime.add(nodeOf(own));
    const seen: Proof[] = [];
    for (const p of vote.seen) if (p.publicKey !== item.key.author && (await right(p))) seen.push(p);
    seen.forEach(add);
    files.push({ item, vote, seen });
  }

  const signed: { item: Item; votes: readonly Proof[] }[] = [];
  const otherTexts = new Set<string>();
  for (const item of items.filter((i) => fits(i, isResult) && i.result !== undefined)) {
    if (!same(item.body, ballot.text)) {
      // The signature covers the body: this voter signed another question.
      const other = ballotIn(item);
      if (other !== undefined && formatRef(other.motion) === motion) otherTexts.add(await ballotHash(other));
      continue;
    }
    const { votes } = item.result!;
    if (!(await all(votes.map(right)))) continue;
    votes.forEach(add);
    votes.forEach((p) => inTime.add(nodeOf(p)));
    signed.push({ item, votes });
  }

  for (const { item, seen } of files) {
    for (const p of seen) seenIn.set(nodeOf(p), (seenIn.get(nodeOf(p)) ?? new Set()).add(item.key.author));
  }
  // What someone had when they voted in time was made in time.
  for (let grew = true; grew;) {
    grew = false;
    for (const { item, vote, seen } of files) {
      if (!inTime.has(nodeOf({ publicKey: item.key.author, choice: vote.choice }))) continue;
      for (const p of seen.filter((p) => !inTime.has(nodeOf(p)))) {
        inTime.add(nodeOf(p));
        grew = true;
      }
    }
  }

  const byVoter = new Map<string, Proof[]>();
  for (const p of sorted(proofs.values(), nodeOf)) byVoter.set(p.publicKey, [...(byVoter.get(p.publicKey) ?? []), p]);
  const twice = [...byVoter].filter(([, ps]) => ps.length > 1).map(([key]) => key);
  const late = [...byVoter].filter(([, ps]) => ps.length === 1 && !inTime.has(nodeOf(ps[0]!))).map(([key]) => key);

  // Only the newest signature of each person counts.
  const newest = new Map<string, { item: Item; votes: readonly Proof[] }>();
  for (const s of signed) {
    const before = newest.get(s.item.key.author);
    if (before === undefined || newer(s.item, before.item)) newest.set(s.item.key.author, s);
  }
  const groups = new Map<string, { votes: readonly Proof[]; signers: string[] }>();
  for (const { item, votes } of newest.values()) {
    const id = votes.map(formatProof).join("\n");
    const group = groups.get(id) ?? { votes, signers: [] };
    group.signers.push(item.key.author);
    groups.set(id, group);
  }
  const results = sorted(groups.values(), (g) => g.votes.map(formatProof).join("\n"))
    .sort((a, b) => b.signers.length - a.signers.length)
    .map(({ votes, signers }, _, all): Signed => {
      const mine = new Map(votes.map((p) => [p.publicKey, formatChoice(p.choice)]));
      const differs = new Set<string>();
      for (const other of all) {
        const theirs = new Map(other.votes.map((p) => [p.publicKey, formatChoice(p.choice)]));
        for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
          if (mine.get(key) !== theirs.get(key)) differs.add(key);
        }
      }
      return { votes, signers: signers.sort(), differs: [...differs].sort() };
    });
  const final = results.find((r) => r.signers.length * 2 > voters.size);

  const votes = final
    ? final.votes
    : [...byVoter.values()].filter((ps) => ps.length === 1 && inTime.has(nodeOf(ps[0]!))).map((ps) => ps[0]!);
  const options = ballot.options.map((_, i) => votes.filter((p) => p.choice === i + 1).length);
  const abstain = votes.filter((p) => p.choice === "abstain").length;
  const cast = votes.length - abstain;
  const winner = options.findIndex((n) => n * 100 > ballot.pass * cast);
  const voted = new Set(votes.map((p) => p.publicKey));
  const tooFew = votes.length < ballot.quorum;
  const missing = ballot.voters.filter((v) => v.required && !voted.has(v.publicKey)).map((v) => v.publicKey);
  const outcome: Outcome =
    !tooFew && missing.length === 0 && winner >= 0
      ? { wins: winner + 1 }
      : { tooFew, missing: missing.sort(), short: winner < 0 };

  const left = final
    ? [...byVoter]
        .filter(([key]) => !voted.has(key))
        .map(([publicKey, ps]) => ({
          publicKey,
          seenBy: [...new Set(ps.flatMap((p) => [...(seenIn.get(nodeOf(p)) ?? [])]))]
            .filter((key) => final.signers.includes(key))
            .sort(),
        }))
    : [];

  const broken: Broken[] = [
    ...(otherTexts.size > 0 ? [{ why: "two texts" as const, hashes: [...otherTexts].sort() }] : []),
    ...twice.map((publicKey) => ({ why: "voted twice" as const, publicKey })),
    ...left.filter((l) => l.seenBy.length > 0).map((l) => ({ why: "left out" as const, ...l })),
  ];

  return {
    over: Date.parse(now) >= Date.parse(ballot.closes) || byVoter.size === voters.size,
    votes,
    options,
    abstain,
    outcome,
    twice,
    late,
    results,
    ...(final === undefined ? {} : { final }),
    left,
    broken,
    proofs: [...[...byVoter.values()].map((ps) => ps[0]!), ...[...byVoter.values()].flatMap((ps) => ps.slice(1))],
  };
}

/**
 * The ballot of the motion `motion` when the motion itself is gone, from the
 * ballot text in the results in `items`. Of two texts, it is the one that
 * more of its own voters have their own file for: a vote whose proof is over
 * it, or a result whose body it is. Then the one with the lesser hash. A
 * `seen` or a `vote` line does not count here, as anyone can make keys and
 * sign with them, and a reader only has the files of people it reads.
 * `count` says the vote is broken when there is more than one text.
 */
export async function ballotFrom(motion: ItemKey, items: readonly Item[]): Promise<Ballot | undefined> {
  const id = formatRef({ ...motion, version: 1 });
  const answers = items.filter(
    (i) => (isVote(i) || isResult(i)) && i.refs.length === 1 && formatRef(i.refs[0]!) === id,
  );
  const own: Proof[] = answers.flatMap((i) =>
    i.vote ? [{ publicKey: i.key.author, choice: i.vote.choice, proof: i.vote.proof }] : [],
  );
  const texts = new Map<string, Ballot>();
  for (const item of answers.filter(isResult)) {
    const ballot = ballotIn(item);
    if (ballot !== undefined && formatRef(ballot.motion) === id) texts.set(await ballotHash(ballot), ballot);
  }
  const scored = await Promise.all(
    [...texts].map(async ([hash, ballot]) => {
      const voters = new Set(ballot.voters.map((v) => v.publicKey));
      const right = await Promise.all(own.map(async (p) => voters.has(p.publicKey) && (await proves(hash, p))));
      const signers = answers.filter((i) => isResult(i) && voters.has(i.key.author) && same(i.body, ballot.text));
      const people = [...own.filter((_, i) => right[i]).map((p) => p.publicKey), ...signers.map((i) => i.key.author)];
      return { hash, ballot, score: new Set(people).size };
    }),
  );
  scored.sort((a, b) => b.score - a.score || (a.hash < b.hash ? -1 : 1));
  return scored[0]?.ballot;
}

const nodeOf = (p: Pick<Proof, "publicKey" | "choice">) => `${p.publicKey} ${formatChoice(p.choice)}`;

const same = (a: Bytes, b: Bytes) => a.length === b.length && a.every((byte, i) => byte === b[i]);

const all = async (checks: readonly Promise<boolean>[]) => (await Promise.all(checks)).every(Boolean);

/** Whether `a` was signed after `b`: by `created`, then by item key, so that every reader agrees. */
function newer(a: Item, b: Item): boolean {
  const by = Date.parse(a.created) - Date.parse(b.created);
  return by > 0 || (by === 0 && formatRef(a.key) > formatRef(b.key));
}
