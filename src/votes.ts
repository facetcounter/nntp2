/**
 * Votes as the reader shows them: each motion the user can see, counted from
 * everything they have. No Node code, so the browser reader can use it too.
 * See "Votes" in docs/format.md.
 */
import {
  type Ballot,
  ballotFrom,
  ballotOf,
  type Broken,
  type Count,
  count,
  isMotion,
  isResult,
  isVote,
  resultHash,
} from "./ballot.ts";
import type { Item } from "./item.ts";
import { formatRef } from "./ref.ts";
import type { MotionView, VoterView } from "./views.ts";

/** A motion that the user can see, with its ballot. */
export interface Seen {
  readonly motion: Item;
  readonly ballot: Ballot;
}

/**
 * Every motion in `items`: what the user and their connections wrote. Only
 * those make a motion known: a stranger could otherwise name the user in one,
 * and choose addresses for the user's computer to read.
 */
export function motionsIn(items: readonly Item[]): Seen[] {
  return items.flatMap((motion) => {
    const ballot = isMotion(motion) && motion.key.version === 1 ? ballotOf(motion) : undefined;
    return ballot === undefined ? [] : [{ motion, ballot }];
  });
}

/** The outcome in words, as the count has it now. */
export function outcomeText(ballot: Ballot, counted: Count, names: (publicKey: string) => string): string {
  const { outcome } = counted;
  const of = `${counted.votes.length} of ${ballot.voters.length} voted`;
  if (outcome.wins !== undefined) {
    const option = `Option ${outcome.wins}, "${ballot.options[outcome.wins - 1]}"`;
    return `${option} ${counted.final !== undefined ? "won" : counted.over ? "wins" : "leads"}. ${of}.`;
  }
  const why = [
    ...(outcome.tooFew ? [`fewer than ${ballot.quorum} voted`] : []),
    ...outcome.missing.map((key) => `${names(key)} has to vote and did not`),
    ...(outcome.short ? [`no option has more than ${ballot.pass}% of the votes that are not abstentions`] : []),
  ];
  return `No decision${counted.over ? "" : " yet"}: ${why.join(", ")}. ${of}.`;
}

/** What to call someone in a sentence: "you", what the user calls them, or the start of their key. */
export const calledBy =
  (me: string, names: ReadonlyMap<string, string>) =>
  (publicKey: string): string =>
    publicKey === me ? "you" : (names.get(publicKey) ?? `${publicKey.slice(0, 16)}…`);

/**
 * The view of each motion that the user can see, by `<public key>/<contentid>`.
 * `items` is what the user and their connections wrote, and the votes and
 * results in the copies of other voters. A motion that was removed shows
 * when its author is the user or one of `close`, and a vote or a result on it
 * is here: its question comes from a result. `now` is the reader's time.
 */
export async function motionViews(
  items: readonly Item[],
  me: string,
  names: ReadonlyMap<string, string>,
  close: ReadonlySet<string>,
  now: string,
): Promise<Map<string, MotionView>> {
  const seen = motionsIn(items);
  const here = new Set(seen.map(({ motion }) => formatRef({ ...motion.key, version: 1 })));
  const gone = new Map<string, Item["key"]>();
  for (const item of items) {
    if (!(isVote(item) || isResult(item)) || item.refs.length !== 1) continue;
    const ref = item.refs[0]!;
    const id = formatRef(ref);
    if (here.has(id) || gone.has(id) || ref.version !== 1) continue;
    if (ref.author === me || close.has(ref.author)) gone.set(id, { author: ref.author, id: ref.id, version: 1 });
  }
  const found = [
    ...seen.map(({ ballot }) => ({ ballot, gone: false })),
    ...(await Promise.all([...gone.values()].map((key) => ballotFrom(key, items)))).flatMap((ballot) =>
      ballot === undefined ? [] : [{ ballot, gone: true }],
    ),
  ];
  const views = await Promise.all(found.map(({ ballot, gone }) => motionView(ballot, gone, items, me, names, now)));
  return new Map(views.map((view) => [view.key.split("/").slice(0, 2).join("/"), view]));
}

/** One motion as the user can count it. */
async function motionView(
  ballot: Ballot,
  gone: boolean,
  items: readonly Item[],
  me: string,
  names: ReadonlyMap<string, string>,
  now: string,
): Promise<MotionView> {
  const counted = await count(ballot, items, now);
  const called = calledBy(me, names);
  const voter = (publicKey: string): VoterView => {
    const name = names.get(publicKey);
    return { publicKey, ...(name === undefined ? {} : { name }), me: publicKey === me };
  };
  const key = formatRef(ballot.motion);
  const may = ballot.voters.some((v) => v.publicKey === me);
  const voted = new Set(counted.votes.map((p) => p.publicKey));
  const mine = counted.proofs.find((p) => p.publicKey === me)?.choice;
  const leading = counted.final ?? counted.results[0];
  const finalAt = Math.floor(ballot.voters.length / 2) + 1;
  const of = ballot.voters.length;
  const signing =
    leading === undefined
      ? undefined
      : counted.final !== undefined
        ? `Final, signed by ${leading.signers.length} of ${of}.`
        : `Signed by ${leading.signers.length} of ${of}, final at ${finalAt}.`;

  const notes: string[] = [];
  if (!may) notes.push("You may not vote on this, so the count is only as far as you can see.");
  if (gone) notes.push("The motion was removed. The question is the one that the results keep, with proof.");
  for (const { publicKey, seenBy } of counted.left) {
    notes.push(
      `${sentence(called(publicKey))} voted, and ${publicKey === me ? "are" : "is"} not in this result.` +
        (seenBy.length === 0 ? "" : ` ${list(seenBy.map(called))} signed it, and had that vote.`),
    );
  }
  if (counted.final === undefined) {
    for (const publicKey of counted.late.filter((k) => !counted.twice.includes(k))) {
      notes.push(`${sentence(called(publicKey))} voted after it closed, and it does not count.`);
    }
    const differs = counted.results.length > 1 ? counted.results[0]!.differs : [];
    if (differs.length > 0) {
      notes.push(
        `Results that people signed differ on the votes of ${list(differs.map(called))}. Fetch, and sign again.`,
      );
    }
  }
  const broken = counted.broken.map((b) => brokenText(b, called));

  let todo: MotionView["todo"];
  if (may && !counted.over && mine === undefined) todo = "vote";
  else if (may && counted.over && counted.final === undefined) {
    const signedBefore = items
      .filter(
        (i) =>
          i.key.author === me &&
          isResult(i) &&
          i.result !== undefined &&
          i.refs.length === 1 &&
          formatRef(i.refs[0]!) === key,
      )
      .sort((a, b) => Date.parse(a.created) - Date.parse(b.created) || compare(formatRef(a.key), formatRef(b.key)))
      .at(-1);
    const now = await resultHash(counted.votes, ballot);
    if (signedBefore === undefined || (await resultHash(signedBefore.result!.votes, ballot)) !== now) todo = "sign";
  }

  return {
    key,
    title: ballot.title,
    text: new TextDecoder().decode(ballot.body),
    options: ballot.options.map((text, i) => ({
      text,
      count: counted.options[i]!,
      voters: counted.votes.filter((p) => p.choice === i + 1).map((p) => voter(p.publicKey)),
    })),
    abstain: counted.votes.filter((p) => p.choice === "abstain").map((p) => voter(p.publicKey)),
    notVoted: ballot.voters.filter((v) => !voted.has(v.publicKey)).map((v) => voter(v.publicKey)),
    voters: of,
    required: ballot.voters.filter((v) => v.required).map((v) => voter(v.publicKey)),
    closes: ballot.closes,
    quorum: ballot.quorum,
    pass: ballot.pass,
    over: counted.over,
    ...(counted.outcome.wins === undefined ? {} : { wins: counted.outcome.wins }),
    outcome: outcomeText(ballot, counted, called),
    signed: (leading?.signers ?? []).map(voter),
    finalAt,
    final: counted.final !== undefined,
    ...(signing === undefined ? {} : { signing }),
    notes,
    ...(broken.length === 0 ? {} : { broken }),
    voter: may,
    ...(mine === undefined ? {} : { mine }),
    ...(todo === undefined ? {} : { todo }),
    private: ballot.readers !== undefined,
    ...(gone ? { gone: true as const } : {}),
  };
}

/** Why a vote is broken, in a sentence. */
function brokenText(broken: Broken, called: (publicKey: string) => string): string {
  switch (broken.why) {
    case "two texts":
      return "Someone who may vote signed a result over another text of this question.";
    case "voted twice":
      return `${sentence(called(broken.publicKey))} voted twice, with different choices, and neither vote counts.`;
    case "left out":
      return (
        `The final result leaves out the vote of ${called(broken.publicKey)}, which ` +
        `${list(broken.seenBy.map(called))} had when they signed.`
      );
  }
}

/** "you" at the start of a sentence. A handle keeps its case. */
const sentence = (text: string): string => (text === "you" ? "You" : text);

const list = (parts: readonly string[]): string => new Intl.ListFormat("en").format(parts);

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
