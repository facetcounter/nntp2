/** Results: one voter's signature under the whole count. See "Votes" in docs/format.md. */
import { count, formatChoice, isResult, resultHash } from "../ballot.ts";
import { feedNames } from "../feed.ts";
import { formatRef, type Ref } from "../ref.ts";
import { writeOwnItem } from "../own/items.ts";
import type { SignedResult } from "../views.ts";
import { feedOf } from "./feed.ts";
import { onlyFields, refField, stringField } from "./input.ts";
import { motionAt, motionRef, readersLike, refuseNonVoter } from "./motion.ts";
import { outcomeText } from "../votes.ts";
import { now } from "../signed.ts";
import { defineVerb, publishedUser, Refused } from "./verb.ts";

/**
 * Signs the result as the user has it now. Without `shown` it signs nothing,
 * and gives the result to show, with its hash and a question. With `shown`,
 * it signs, unless the result is another by now.
 */
export const resultCreate = defineVerb<{ ref: Ref; shown?: string }, SignedResult>({
  thing: "result",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "ref", "shown");
    const shown = stringField(given, "shown");
    return { ref: refField(given), ...(shown === undefined ? {} : { shown }) };
  },
  async run(paths, { ref, shown }) {
    const user = await publishedUser(paths);
    const found = await motionAt(paths, ref);
    const { ballot, items, profile } = found;
    refuseNonVoter(found, user, "sign the result");
    const at = new Date().toISOString();
    const counted = await count(ballot, items, at);
    if (!counted.over) {
      throw new Refused(
        `voting is not over until ${ballot.closes}, or until everyone has voted. Sign the result then.`,
      );
    }
    const votes = counted.final?.votes ?? counted.votes;
    const hash = await resultHash(votes, ballot);
    const names = feedNames(profile);
    const name = (key: string) => (key === profile.publicKey ? "you" : (names.get(key) ?? `${key.slice(0, 16)}…`));
    const view = {
      shown: hash,
      outcome: outcomeText(ballot, { ...counted, votes }, name),
      votes: votes.map((p) => ({ publicKey: p.publicKey, name: name(p.publicKey), choice: p.choice })),
    };
    if (shown === undefined) {
      const lines = view.votes.map((v) => `${v.name}: ${v.choice === "abstain" ? "abstains" : formatChoice(v.choice)}`);
      return {
        ...view,
        question:
          `${view.outcome} ${lines.length === 0 ? "Nobody voted." : `The votes: ${lines.join(", ")}.`} Sign this ` +
          "result? Your signature is published, and others keep it.",
      };
    }
    if (shown !== hash) {
      throw new Refused(
        "the result is another by now: votes came in since it was shown. Look at it again, and sign that.",
      );
    }
    const motion = formatRef(motionRef(found));
    const signedBefore = items
      .filter((i) => i.key.author === profile.publicKey && isResult(i) && formatRef(i.refs[0]!) === motion)
      .sort((a, b) => Date.parse(a.created) - Date.parse(b.created))
      .at(-1);
    if (signedBefore?.result !== undefined && (await resultHash(signedBefore.result.votes, ballot)) === hash) {
      return { ...view, feed: await feedOf(paths) };
    }
    const readers = readersLike(user, found);
    const key = await writeOwnItem(paths.meDir, user.identity, {
      refs: [motionRef(found)],
      body: ballot.text,
      // Signing again has to be the newest, also within one second.
      created: now({ milliseconds: true }),
      result: { votes },
      ...(readers === undefined ? {} : { readers }),
    });
    return { ...view, key: formatRef(key), feed: await feedOf(paths) };
  },
});
