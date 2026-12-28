/** Answers: one word to an offer or an event. See "Answers" in docs/format.md. */
import { ANSWER_WORDS, type AnswerWord } from "../answer.ts";
import { EVENT_ANSWERS, eventAnswer, eventState, peopleOfEvent } from "../events.ts";
import type { Item } from "../item.ts";
import { gathersInterest, isOffer, offerAnswers } from "../offers.ts";
import { sentOf } from "../own/host.ts";
import { answer, unanswer } from "../own/items.ts";
import { isSealed } from "../private.ts";
import { formatRef, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { readContent } from "../tree.ts";
import type { Signed, Unreacted } from "../views.ts";
import { isEventIn } from "./event.ts";
import { feedOf } from "./feed.ts";
import { onlyFields, refField, stringField } from "./input.ts";
import { notesOf, sameReaders } from "./readers.ts";
import { defineVerb, publishedUser, Refused, WrongInput } from "./verb.ts";

/** The content that an answer is to. An answer names no version: it stays when the content is edited. */
function contentField(given: unknown): Ref {
  const { author, id } = refField(given);
  return { author, id };
}

/**
 * The words that `latest` can be answered with now, if `word` is one of them.
 * Refuses otherwise. `isEvent` is whether it is an event, also one of an offer.
 */
function takes(latest: Item, isEvent: boolean, word: AnswerWord, isMine: boolean): readonly AnswerWord[] {
  if (isEvent) {
    if (eventAnswer(word) === undefined) throw new WrongInput("an event is answered with yes, no or maybe");
    const state = eventState({ when: latest.when!, ends: latest.ends, cancelled: latest.cancelled }, Date.now());
    if (state === "cancelled") throw new Refused("that event is cancelled");
    if (state === "past") throw new Refused("that event is past");
    return EVENT_ANSWERS;
  }
  if (!isOffer(latest) || !gathersInterest(latest.offer!)) {
    throw new WrongInput("only an event, or an offer of help or of teaching, can be answered. Reply to anything else.");
  }
  if (word !== "interested") throw new WrongInput('an offer is answered with "interested"');
  if (isMine) throw new WrongInput("that is your own offer");
  return offerAnswers(latest.offer!);
}

/**
 * Says that the user is interested in an offer of help or of teaching, or
 * whether they are coming to an event, also one of their own. Everyone who
 * reads them sees it. An answer to a private event is private, for the people of
 * the event. Whoever's encryption key is not at hand is left out, and named. It writes the next version of the answer they have to it
 * already.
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
    return { ref: contentField(given), word };
  },
  async run(paths, { ref, word }) {
    const { identity, profile } = await publishedUser(paths);
    const me = identity.publicKey;
    const encryption = await encryptionOf(identity);
    const versionsOf = (of: Ref) =>
      readContent(of, paths.meDir, me, paths.connectionsDir, profile.connections, encryption);
    const latest = (await versionsOf(ref)).at(-1);
    if (latest === undefined) {
      throw new WrongInput("you do not have that in a connection's copy. Pull, then try again.");
    }
    if (isSealed(latest)) throw new Refused("that is private, and your key does not open it");
    const words = takes(latest, await isEventIn(latest, versionsOf), word, ref.author === me);
    const { to } = latest;
    if (to === undefined) {
      const key = await answer(paths.meDir, identity, ref, word, words);
      return { key: formatRef(key), feed: await feedOf(paths) };
    }
    if (!peopleOfEvent({ key: latest.key, to }).includes(me)) {
      throw new Refused("that event does not name you among those it is for, so nobody would count your answer");
    }
    const who = await sameReaders(paths, { identity, profile }, ref);
    const event = { key: latest.key, to, readers: who.readers ?? [] };
    const key = await answer(paths.meDir, identity, ref, word, words, event);
    return { key: formatRef(key), feed: await feedOf(paths), ...notesOf(who) };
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
