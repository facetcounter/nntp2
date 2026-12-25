/** Answers: one word to an offer or an event. See "Answers" in docs/format.md. */
import { ANSWER_WORDS, type AnswerWord } from "../answer.ts";
import { gathersInterest, isOffer, offerAnswers } from "../offers.ts";
import { sentOf } from "../own/host.ts";
import { answer, unanswer } from "../own/items.ts";
import { formatRef, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { readContent } from "../tree.ts";
import type { Signed, Unreacted } from "../views.ts";
import { feedOf } from "./feed.ts";
import { onlyFields, refField, stringField } from "./input.ts";
import { defineVerb, publishedUser, Refused, WrongInput } from "./verb.ts";

/** The content that an answer is to. An answer names no version: it stays when the content is edited. */
function contentField(given: unknown): Ref {
  const { author, id } = refField(given);
  return { author, id };
}

/**
 * Says that the user is interested in an offer of help or of teaching, which
 * everyone who reads them sees. It writes the next version of the answer they
 * have to it already. The words for an event are refused until there are events.
 */
export const answerCreate = defineVerb<{ ref: Ref; word: AnswerWord }, Signed>({
  thing: "answer",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "ref", "word");
    const word = ANSWER_WORDS.find((known) => known === stringField(given, "word"));
    if (word === undefined) throw new Refused(`an answer is one of ${ANSWER_WORDS.join(", ")}`);
    if (word !== "interested") {
      throw new Refused(`"${word}" answers an event, and there are no events yet. An offer takes "interested".`);
    }
    return { ref: contentField(given), word };
  },
  async run(paths, { ref, word }) {
    const { identity, profile } = await publishedUser(paths);
    const me = identity.publicKey;
    const encryption = await encryptionOf(identity);
    const versions = await readContent(ref, paths.meDir, me, paths.connectionsDir, profile.connections, encryption);
    const latest = versions.at(-1);
    if (latest === undefined) {
      throw new WrongInput("you do not have that in a connection's copy. Pull, then try again.");
    }
    if (!isOffer(latest) || !gathersInterest(latest.offer!)) {
      throw new WrongInput("only an offer of help or of teaching can be answered. Reply to anything else.");
    }
    if (ref.author === me) throw new WrongInput("that is your own offer");
    const key = await answer(paths.meDir, identity, ref, word, offerAnswers(latest.offer!));
    return { key: formatRef(key), feed: await feedOf(paths) };
  },
});

/** Takes back the user's answer to the content `ref` names. Copies may remain. */
export const answerRemove = defineVerb<{ ref: Ref }, Unreacted>({
  thing: "answer",
  action: "remove",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "ref");
    return { ref: contentField(given) };
  },
  async run(paths, { ref }) {
    const { identity } = await publishedUser(paths);
    const removed = await unanswer(paths.meDir, identity, ref);
    const sent = sentOf(paths.meDir, identity.publicKey)!;
    const each = new Set(removed.map((id) => sent(`${identity.publicKey}/${id}/`)));
    return {
      ...(await feedOf(paths)),
      removed: removed.length,
      sent: each.has("yes") ? "yes" : each.has("maybe") ? "maybe" : "no",
    };
  },
});
