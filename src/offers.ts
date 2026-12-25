/**
 * Offers: what makes a post an offer, its kinds and its state. See "Offers"
 * in docs/format.md. The writer and the reader share it, so that nothing is
 * signed that a reader would show as a post. No Node code.
 */

import type { AnswerWord } from "./answer.ts";

/** The `feed` of an offer. */
export const OFFERS_FEED = "offers";

/** The kinds that our tool writes. The format lets a kind be any word. */
export const OFFER_KINDS = ["give", "lend", "help", "teach"] as const;

export type OfferKind = (typeof OFFER_KINDS)[number];

/** The most characters the title of an offer may have, in our tool. */
export const MAX_OFFER_TITLE = 100;

/** What a kind may be: one word, as a `feed` is. */
const KIND = /^[a-z0-9-]{1,64}$/;

/** Whether `value` can be an `offer` header. */
export const isOfferWord = (value: string): boolean => KIND.test(value);

/** `kind` as one of the four, or undefined for a word that our tool does not write. */
export const knownKind = (kind: string): OfferKind | undefined => OFFER_KINDS.find((known) => known === kind);

/** Whether people can be interested in an offer of this kind: help and teaching, and no thing. */
export const gathersInterest = (kind: string): boolean => kind === "help" || kind === "teach";

/** The words that an offer of this kind can be answered with. See "Answers" in docs/format.md. */
export const offerAnswers = (kind: string): readonly AnswerWord[] => (gathersInterest(kind) ? ["interested"] : []);

/** How an offer stands. See "What an offer is" in the README. */
export type OfferState = "available" | "unavailable" | "ended";

/** The parts of an item that decide whether it is an offer. */
interface Candidate {
  readonly type: string;
  readonly feed?: string | undefined;
  readonly offer?: string | undefined;
  readonly title?: string | undefined;
  readonly refs: readonly unknown[];
  /** Set on a private item. */
  readonly to?: readonly string[] | undefined;
}

/**
 * Whether an item is an offer, for a reader with a list of offers. One that is
 * not is an ordinary post, and never invalid.
 */
export function isOffer(item: Candidate): boolean {
  if (item.feed !== OFFERS_FEED || item.offer === undefined || !isOfferWord(item.offer)) return false;
  if (item.type.split(";")[0]!.trim().toLowerCase() !== "text/markdown") return false;
  return item.title !== undefined && item.title.trim() !== "" && item.refs.length === 0 && item.to === undefined;
}

/**
 * The state of an offer, from its latest version and `clock`, in milliseconds
 * as `Date.now` gives them. An offer has ended when its `until` is not after
 * the clock, whether it is available or not.
 */
export function offerState(
  offer: { readonly available?: boolean | undefined; readonly until?: string | undefined },
  clock: number,
): OfferState {
  if (offer.until !== undefined && !(Date.parse(offer.until) > clock)) return "ended";
  return offer.available === false ? "unavailable" : "available";
}

/** How many characters `title` has, as a person counts them in a box. */
export const titleLength = (title: string): number => [...title].length;

/** Why `title` cannot be the title of an offer in our tool, or `undefined` when it can. */
export function offerTitleProblem(title: string): string | undefined {
  if (title.trim() === "") return "an offer needs a title";
  if (titleLength(title.trim()) > MAX_OFFER_TITLE)
    return `the title of an offer has at most ${MAX_OFFER_TITLE} characters`;
  return undefined;
}

/**
 * Throws unless an item with `feed: offers` keeps the rules for writers, and
 * unless only such an item has the headers of an offer. An item with another
 * `feed`, or none, and none of those headers passes.
 */
export function checkOffer(
  item: Candidate & {
    readonly thread?: unknown;
    readonly available?: boolean | undefined;
    readonly until?: string | undefined;
  },
): void {
  if (item.feed !== OFFERS_FEED) {
    if (item.offer !== undefined || item.available !== undefined || item.until !== undefined) {
      throw new Error("only an offer has a kind, a last day or a switch for whether it is available");
    }
    return;
  }
  if (item.to !== undefined) throw new Error("an offer is never private");
  if (item.offer === undefined || !isOfferWord(item.offer)) {
    throw new Error("the kind of an offer is one word of lowercase letters, digits and hyphens");
  }
  if (item.title === undefined || item.title.trim() === "") throw new Error("an offer needs a title");
  if (item.refs.length > 0 || item.thread !== undefined) throw new Error("an offer answers nothing");
  // Only `no` is written: an offer with no such header is available.
  if (item.available === true) throw new Error("an offer that is available says nothing about it");
}
