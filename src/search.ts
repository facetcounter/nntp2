/**
 * Search: what matches some words among what the reader shows. The command
 * and the page both run it, on the feed and the groups as they are built
 * already. It keeps nothing. No Node code. See "Search" in the README.
 */
import { isTag } from "./tags.ts";
import type {
  EventView,
  GroupView,
  ItemView,
  OfferView,
  PhotoView,
  SearchKind,
  SearchResult,
  SearchResults,
  ThreadView,
} from "./views.ts";

/** The most results that are given. */
export const MAX_RESULTS = 50;

/** The most characters in the line of a result. */
export const MAX_LINE = 160;

/** How much of the line may stand before the first match. */
const BEFORE = 40;

export const SEARCH_KINDS: readonly SearchKind[] = ["post", "reply", "offer", "event", "photo", "message"];

/** One thing that has to match. Its words are folded, as `fold` does. */
export type Term =
  | { readonly kind: "word"; readonly word: string }
  | { readonly kind: "phrase"; readonly words: readonly string[] }
  | { readonly kind: "tag"; readonly tag: string };

/** What is searched. */
export interface Searched {
  /** The threads of the feed. */
  readonly threads: readonly ThreadView[];
  /** The photos of the feed, which are in no thread. Without them, no photo is found. */
  readonly photos?: readonly PhotoView[];
  /** The offers of the feed, which are in no thread either. Without them, no offer is found, and no reply to one. */
  readonly offers?: readonly OfferView[];
  /** The events of the feed, by the same rule. */
  readonly events?: readonly EventView[];
  readonly groups: readonly GroupView[];
  /** The user's own handle: a group names everyone in it but the user. */
  readonly handle?: string;
}

/** What narrows a search. */
export interface SearchOptions {
  readonly kind?: SearchKind;
  /** The public key of whoever wrote it. */
  readonly by?: string;
  readonly tag?: string;
  /** Leaves out every private item and message. */
  readonly public?: boolean;
  /** How many results to give. Without it, `MAX_RESULTS`. */
  readonly limit?: number;
}

/** A word in a text, folded, and where it stands there. */
interface Word {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** From where to where in a text. */
type Place = readonly [start: number, end: number];

/** One language for everyone, so that the page and the command split a text the same. */
const SEGMENTER = new Intl.Segmenter("en", { granularity: "word" });

/** `text` without its capitals and accents. The two small sigmas are one letter, with one capital. */
const fold = (text: string): string => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("ς", "σ");

/** The words of `text`: each piece that has a letter or a digit in it. */
export function wordsIn(text: string): Word[] {
  const words: Word[] = [];
  for (const { segment, index } of SEGMENTER.segment(text)) {
    if (/[\p{L}\p{N}]/u.test(segment)) words.push({ text: fold(segment), start: index, end: index + segment.length });
  }
  return words;
}

/** Splits what was typed into terms. None when there is no letter or digit in it. */
export function parseQuery(typed: string): Term[] {
  // Every second part is in quotes, and a quote that is not closed ends at the end.
  return typed.split('"').flatMap((part, i): Term[] => {
    if (i % 2 === 0) return part.split(/\s+/).flatMap(termsOf);
    const words = wordsIn(part).map(({ text }) => text);
    return words.length === 0 ? [] : [{ kind: "phrase", words }];
  });
}

/** The terms of what was typed between two spaces: a tag, or each word in it. */
function termsOf(typed: string): Term[] {
  const tag = typed.replace(/[.,;:!?)]+$/, "").toLowerCase();
  if (/^#.*[a-z0-9]/.test(tag) && isTag(tag.slice(1))) return [{ kind: "tag", tag: tag.slice(1) }];
  return wordsIn(typed).map(({ text }) => ({ kind: "word", word: text }));
}

/** A text on one line, ready to look in. It is split into words only when a word can be there. */
interface Text {
  readonly line: string;
  readonly folded: string;
  words(): readonly Word[];
}

function textOf(text = ""): Text {
  const line = text.trim().replace(/\s+/g, " ");
  let words: readonly Word[] | undefined;
  return { line, folded: fold(line), words: () => (words ??= wordsIn(line)) };
}

/** Where `sought` stand in `text`, one straight after the other. The last is the start of a word, the others whole. */
function placesOf(sought: readonly string[], text: Text): Place[] {
  // Quick, and rules most texts out.
  if (!sought.every((word) => text.folded.includes(word))) return [];
  const words = text.words();
  const last = sought.length - 1;
  const places: Place[] = [];
  for (let i = 0; i + last < words.length; i++) {
    const here = sought.every((word, j) => {
      const found = words[i + j]!.text;
      return j === last ? found.startsWith(word) : found === word;
    });
    if (here) places.push([words[i]!.start, words[i + last]!.end]);
  }
  return places;
}

/** One thing that can be found: what its result says, and its texts. */
interface Candidate {
  readonly result: Omit<SearchResult, "line" | "marks">;
  readonly body: string | undefined;
  /** What a picture shows, which matches too. */
  readonly alt?: string;
  readonly tags: readonly string[];
}

/** Every post and reply in the threads, but for those by ghosts, which are not kept. */
function* itemsIn(threads: readonly ThreadView[], top: SearchKind = "post"): Generator<Candidate> {
  // Its own list of what is next, because strangers decide how many replies there are and how deep.
  const next: { readonly threads: readonly ThreadView[]; readonly kind: SearchKind }[] = [{ threads, kind: top }];
  for (let now = next.pop(); now !== undefined; now = next.pop()) {
    for (const { item, motion, replies } of now.threads) {
      if (replies.length > 0) next.push({ threads: replies, kind: "reply" });
      if (item === undefined || item.ghost) continue;
      // The body of a motion is a ballot, and its text is part of that.
      yield candidateOf(item, now.kind, motion?.title ?? item.title, motion?.text ?? item.text);
    }
  }
}

function candidateOf(item: ItemView, kind: SearchKind, title: string | undefined, body: string | undefined): Candidate {
  const { key, author, name, mine, created, tags } = item;
  return {
    result: {
      kind,
      key,
      author,
      ...(name === undefined ? {} : { name }),
      mine,
      created,
      ...(item.private === undefined ? {} : { private: true }),
      ...(title === undefined ? {} : { title }),
    },
    body,
    tags,
  };
}

/** Every photo. Its line is its caption, or what the picture shows when it has none. */
function* photosIn(photos: readonly PhotoView[]): Generator<Candidate> {
  for (const { item, caption, alt } of photos) {
    yield { ...candidateOf(item, "photo", undefined, caption === "" ? alt : caption), alt };
  }
}

/** Every offer or every event, also one that has ended or is past, and every reply under one. */
function* askingIn(list: readonly (OfferView | EventView)[], kind: "offer" | "event"): Generator<Candidate> {
  for (const { item, replies } of list) {
    yield candidateOf(item, kind, item.title, item.text);
    yield* itemsIn(replies, "reply");
  }
}

/** Every message in the groups. */
function* messagesIn(groups: readonly GroupView[], handle: string | undefined): Generator<Candidate> {
  for (const { id, people, messages } of groups) {
    const names = new Map(people.map((p) => [p.publicKey, p.name]));
    for (const { key, author, mine, created, text, tags } of messages) {
      const name = mine ? handle : names.get(author);
      yield {
        result: {
          kind: "message",
          key,
          author,
          ...(name === undefined ? {} : { name }),
          mine,
          created,
          private: true,
          group: id,
        },
        body: text,
        tags,
      };
    }
  }
}

/** Whether the options leave it in. */
function isWithin({ result, tags }: Candidate, options: SearchOptions): boolean {
  if (options.kind !== undefined && result.kind !== options.kind) return false;
  if (options.by !== undefined && result.author !== options.by) return false;
  if (options.tag !== undefined && !tags.includes(options.tag)) return false;
  return !(options.public && result.private);
}

/** Where the terms stand in the body, or undefined when one of them matches nothing. */
function matchOf({ result, alt, tags }: Candidate, body: Text, terms: readonly Term[]): Place[] | undefined {
  const texts = [textOf(result.title), textOf(alt)];
  // Without a name they are shown by the start of their key.
  const rest = [textOf(tags.join(" ")), textOf(result.name ?? result.author)];
  const places: Place[] = [];
  for (const term of terms) {
    if (term.kind === "tag") {
      if (!tags.includes(term.tag)) return undefined;
      continue;
    }
    const sought = term.kind === "word" ? [term.word] : term.words;
    const inBody = placesOf(sought, body);
    const elsewhere = term.kind === "word" ? [...texts, ...rest] : texts;
    if (inBody.length === 0 && !elsewhere.some((text) => placesOf(sought, text).length > 0)) return undefined;
    for (const place of inBody) places.push(place);
  }
  return joined(places);
}

/** The places in order, with those that overlap made one. */
function joined(places: readonly Place[]): Place[] {
  const all: Place[] = [];
  for (const [start, end] of places.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const before = all.at(-1);
    if (before !== undefined && start < before[1]) all[all.length - 1] = [before[0], Math.max(before[1], end)];
    else all.push([start, end]);
  }
  return all;
}

/**
 * The line of a result: the part of `body` around the first of `places`, or
 * its start when there is none, cut between words, with "…" where it was cut.
 * `marks` are the places in that line.
 */
function lineOf(body: Text, places: readonly Place[]): Pick<SearchResult, "line" | "marks"> {
  const { line } = body;
  if (line.length <= MAX_LINE) return { line, marks: places };
  const first = places[0]?.[0] ?? 0;
  // Room for a "…" at each end. A match near the end of the body gets more before it.
  const room = MAX_LINE - 2;
  const earliest = Math.min(first - BEFORE, line.length - room);
  const from = earliest <= 0 ? 0 : (body.words().find(({ start }) => start >= earliest)?.start ?? first);
  let to = line.length;
  if (to - from > room) {
    const most = from + room;
    to = body.words().findLast(({ end }) => end <= most)?.end ?? 0;
    // One word can be longer than the line. It is cut, and not in the middle of a character.
    if (to <= first) to = /[\uDC00-\uDFFF]/.test(line[most]!) ? most - 1 : most;
  }
  const before = from > 0 ? "…" : "";
  const shift = before.length - from;
  return {
    line: `${before}${line.slice(from, to)}${to < line.length ? "…" : ""}`,
    marks: places
      .filter(([start]) => start >= from && start < to)
      .map(([start, end]) => [start + shift, Math.min(end, to) + shift]),
  };
}

/**
 * What matches every term in `typed`, the latest first, and how many there
 * are in all. Nothing matches when there is no term in it.
 */
export function search(
  { threads, photos = [], offers = [], events = [], groups, handle }: Searched,
  typed: string,
  options: SearchOptions = {},
): SearchResults {
  const terms = parseQuery(typed);
  if (terms.length === 0) return { results: [], found: 0 };
  const matched: {
    readonly at: number;
    readonly candidate: Candidate;
    readonly body: Text;
    readonly places: Place[];
  }[] = [];
  const all = [
    itemsIn(threads),
    photosIn(photos),
    askingIn(offers, "offer"),
    askingIn(events, "event"),
    messagesIn(groups, handle),
  ];
  for (const candidates of all) {
    for (const candidate of candidates) {
      if (!isWithin(candidate, options)) continue;
      const body = textOf(candidate.body);
      const places = matchOf(candidate, body, terms);
      if (places !== undefined) matched.push({ at: Date.parse(candidate.result.created), candidate, body, places });
    }
  }
  matched.sort((a, b) => b.at - a.at || (a.candidate.result.key < b.candidate.result.key ? -1 : 1));
  return {
    results: matched
      .slice(0, options.limit ?? MAX_RESULTS)
      .map(({ candidate, body, places }) => ({ ...candidate.result, ...lineOf(body, places) })),
    found: matched.length,
  };
}
