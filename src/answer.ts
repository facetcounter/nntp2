/**
 * Answers: one word that someone gives to an offer or an event. The writer
 * and the reader share these rules. See "Answers" in docs/format.md. How often
 * one person answered another is another thing: see `src/answers.ts`. No Node
 * code.
 */
import type { Bytes } from "./keys.ts";
import type { Ref } from "./ref.ts";

/** The `type` of an answer. */
export const ANSWER_TYPE = "application/x-nntp2-answer";

/** The words an answer can be. `interested` is for an offer, and the others are for an event. */
export const ANSWER_WORDS = ["interested", "yes", "no", "maybe"] as const;

export type AnswerWord = (typeof ANSWER_WORDS)[number];

/** Whether an item's type is the answer type, ignoring case and parameters. */
export function isAnswer(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === ANSWER_TYPE;
}

/** What an answer's body may be. One word, also one that a newer tool added. */
const WORD = /^[a-z0-9-]{1,64}$/;

/** The word that an answer holds, which may be one we do not know. Only for an item `readItem` accepted. */
export const answerWord = (answer: { readonly body: Bytes }): string => String.fromCharCode(...answer.body);

/** `word` as one of the four, or undefined for a word that our tool does not write. */
export const knownAnswer = (word: string): AnswerWord | undefined => ANSWER_WORDS.find((known) => known === word);

/**
 * Why an item of the answer type is no answer, or `undefined` for one that
 * is, and for an item of any other type. A word we do not know is no problem.
 */
export function answerProblem(item: {
  readonly type: string;
  readonly title?: string | undefined;
  readonly refs: readonly Ref[];
  readonly files: readonly string[];
  readonly body: Bytes;
}): string | undefined {
  if (!isAnswer(item)) return undefined;
  if (item.refs.length !== 1) return "an answer has exactly one ref";
  if (item.refs[0]!.version !== undefined) return "an answer's ref names no version";
  if (item.title !== undefined) return "an answer has no title";
  if (item.files.length > 0) return "an answer has no file";
  if (item.body.length > 64 || !WORD.test(answerWord(item))) {
    return "an answer's body is one word of lowercase letters, digits and hyphens";
  }
  return undefined;
}

/** As much of an item as picking the answer that counts needs. */
interface Given {
  readonly key: { readonly author: string; readonly id: string; readonly version: number };
  readonly created: string;
  readonly refs: readonly Ref[];
  readonly body: Bytes;
  /** Set on a private item. */
  readonly to?: readonly string[] | undefined;
}

/**
 * The answer that counts for each person, by the content it answers,
 * `<public key>/<contentid>`, and then by who gave it. `latest` has the
 * latest version of each answer, and `takes` gives the words that a piece of
 * content can be answered with: none for what takes no answer. An answer with
 * another of the words we know is treated as missing, so an earlier one with a
 * right word still counts. `peopleOf` gives the people of a private event, and
 * undefined for what is public. An answer to a private event is private and by
 * one of them, and one to anything public is public. Any other is treated as
 * missing too. Of two by one person to one piece of content, the one that was made
 * later counts, and between two of one moment the one whose id sorts last.
 *
 * The one given may hold a word we do not know: that person took back what
 * they said before, and is to be counted under no word.
 */
export function countingAnswers<T extends Given>(
  latest: Iterable<T>,
  takes: (target: string) => readonly AnswerWord[],
  peopleOf: (target: string) => ReadonlySet<string> | undefined,
): Map<string, Map<string, T>> {
  const all = new Map<string, Map<string, T>>();
  for (const answer of latest) {
    const to = answer.refs[0]!;
    const target = `${to.author}/${to.id}`;
    const words = takes(target);
    const word = knownAnswer(answerWord(answer));
    if (words.length === 0 || (word !== undefined && !words.includes(word))) continue;
    const people = peopleOf(target);
    if ((answer.to !== undefined) !== (people !== undefined)) continue;
    if (people !== undefined && !people.has(answer.key.author)) continue;
    const by = all.get(target) ?? new Map<string, T>();
    all.set(target, by);
    const before = by.get(answer.key.author);
    if (before === undefined || isLater(answer, before)) by.set(answer.key.author, answer);
  }
  return all;
}

function isLater(a: Given, b: Given): boolean {
  const [at, other] = [Date.parse(a.created), Date.parse(b.created)];
  return at > other || (at === other && a.key.id > b.key.id);
}
