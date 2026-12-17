/** Votes: one choice on a motion, once and for good. See "Votes" in docs/format.md. */
import { ballotHash, type Choice, count, formatChoice, isVote, prove } from "../ballot.ts";
import { formatRef, type Ref } from "../ref.ts";
import { writeOwnItem } from "../own/items.ts";
import type { Voted } from "../views.ts";
import { feedOf } from "./feed.ts";
import { field, onlyFields, refField } from "./input.ts";
import { motionAt, motionRef, readersLike, refuseNonVoter } from "./motion.ts";
import { ownKeyNotes } from "./readers.ts";
import { defineVerb, publishedUser, Refused } from "./verb.ts";

/** The most `seen` headers a vote has. */
const MOST_SEEN = 99;

/** The `choice`: the number of an option, or "abstain". */
function choiceField(given: unknown): Choice {
  const value = field(given, "choice");
  if (value === "abstain") return value;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Refused('"choice" must be the number of an option, from 1, or "abstain"');
  }
  return value;
}

/**
 * Signs the user's vote, with every other vote they know of in `seen`. A vote
 * is for good: with one there already, this writes nothing for the same choice
 * and refuses another.
 */
export const voteCreate = defineVerb<{ ref: Ref; choice: Choice }, Voted>({
  thing: "vote",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "ref", "choice");
    return { ref: refField(given), choice: choiceField(given) };
  },
  async run(paths, { ref, choice }) {
    const user = await publishedUser(paths);
    const found = await motionAt(paths, ref);
    const { ballot, items } = found;
    refuseNonVoter(found, user, "vote");
    if (choice !== "abstain" && choice > ballot.options.length) {
      throw new Refused(`there are ${ballot.options.length} options. Choose one of them by its number, or abstain.`);
    }
    const me = user.identity.publicKey;
    const motion = formatRef(motionRef(found));
    const mine = items.filter(
      (i) => i.key.author === me && isVote(i) && i.vote !== undefined && formatRef(i.refs[0]!) === motion,
    );
    if (mine.length > 0) {
      if (mine.every((i) => i.vote!.choice === choice)) return { feed: await feedOf(paths) };
      const was = mine[0]!.vote!.choice;
      throw new Refused(
        `you voted already, ${was === "abstain" ? "to abstain" : `for option ${formatChoice(was)}`}. A vote is for ` +
          "good: it cannot be changed or taken back.",
      );
    }
    const now = new Date().toISOString();
    if (Date.parse(now) > Date.parse(ballot.closes)) throw new Refused(`voting closed at ${ballot.closes}`);
    const known = await count(ballot, items, now);
    const hash = await ballotHash(ballot);
    const readers = readersLike(user, found);
    const key = await writeOwnItem(paths.meDir, user.identity, {
      refs: [motionRef(found)],
      body: new Uint8Array(),
      vote: {
        choice,
        proof: await prove(user.identity, hash, choice),
        seen: known.proofs.filter((p) => p.publicKey !== me).slice(0, MOST_SEEN),
      },
      ...(readers === undefined ? {} : { readers }),
    });
    const notes = readers === undefined ? [] : await ownKeyNotes(user);
    return { key: formatRef(key), feed: await feedOf(paths), ...(notes.length === 0 ? {} : { notes }) };
  },
});
