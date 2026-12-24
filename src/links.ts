/**
 * Links to items: which ones an author wrote in a text, and the words of an
 * item that a card shows. See "Links to items" in docs/format.md. The tool and
 * the app share it. No Node code.
 */
import { PUBLIC_KEY } from "./keys.ts";
import { formatRef, ID, type Ref } from "./ref.ts";
import { blocksOf, spansOf } from "./tags.ts";

const SCHEME = "nntp2:";

/** The item that `address` is a link to, or undefined when it is no such link: one with a version is none. */
export function linkedBy(address: string): Ref | undefined {
  if (!address.startsWith(SCHEME)) return undefined;
  const [author = "", id = "", ...rest] = address.slice(SCHEME.length).split("/");
  return rest.length === 0 && PUBLIC_KEY.test(author) && ID.test(id) ? { author, id } : undefined;
}

/** A link to an item, as it stands in a text. */
export interface Link {
  readonly author: string;
  readonly id: string;
  /** What the author wrote between the brackets. */
  readonly words: string;
  /** Whether nothing else is in its paragraph. */
  readonly alone: boolean;
  /** Where it is in the text: from its first bracket up to the end of its address. */
  readonly start: number;
  readonly end: number;
}

/** What a scan for links stops at. The second is an address that stands for its own words. */
const STOPS = /\\[^]|<(nntp2:[^<>\s]*)>|[[\]]/g;
/** The address of a link and its title, straight after the words. */
const ADDRESS =
  /\([ \t\r\n]*(?:<(nntp2:[^<>\r\n]*)>|(nntp2:[^\s()<>]*))(?:[ \t\r\n]+(?:"(?:[^"\\]|\\[^]){0,1000}"|'(?:[^'\\]|\\[^]){0,1000}'))?[ \t\r\n]*\)/y;
/** What a paragraph may have before its first word: the marks of the quotes and lists around it. */
const AROUND = /^(?:[ \t>]|(?:[-*+]|\d{1,9}[.)])[ \t])*/;

/**
 * The links to items in a Markdown body, in order. As `tagsIn` does, it leaves
 * out code by a scan and does not parse the Markdown. A link whose address
 * is on a line of its own, as in `[words][1]`, is not found.
 */
export function linksIn(text: string): Link[] {
  if (!text.includes(SCHEME)) return [];
  const links: Link[] = [];
  for (const { start: from, end } of blocksOf(text)) {
    const block = text.slice(from, end);
    if (!block.includes(SCHEME)) continue;
    const found = linksInBlock(block);
    const before = AROUND.exec(block)![0].length;
    for (const { address, words, start, end } of found) {
      const ref = linkedBy(address);
      if (ref === undefined) continue;
      const alone = start === before && block.slice(end).trim() === "";
      links.push({ ...ref, words, alone, start: from + start, end: from + end });
    }
  }
  return links;
}

/** Every link in one block whose address starts as one to an item does. */
function linksInBlock(block: string): { address: string; words: string; start: number; end: number }[] {
  // As long as the block, so that a place in one is the same place in the other.
  let scanned = "";
  for (const { start, end } of spansOf(block)) {
    scanned += block.slice(scanned.length, start) + "`".repeat(end - start);
  }
  scanned += block.slice(scanned.length);
  const links: { address: string; words: string; start: number; end: number }[] = [];
  /** Where each bracket that is open is. */
  let open: number[] = [];
  STOPS.lastIndex = 0;
  for (let stop = STOPS.exec(scanned); stop !== null; stop = STOPS.exec(scanned)) {
    const { 0: mark, 1: address, index } = stop;
    if (mark === "[") open.push(index);
    else if (address !== undefined) {
      links.push({ address, words: address, start: index, end: index + mark.length });
      open = [];
    } else if (mark === "]") {
      const start = open.pop();
      ADDRESS.lastIndex = index + 1;
      const [whole, pointed, plain] = (start === undefined ? null : ADDRESS.exec(scanned)) ?? [];
      if (whole === undefined) continue;
      const end = index + 1 + whole.length;
      STOPS.lastIndex = end;
      // An image shows its description, and is no link. It can be inside one.
      if (scanned[start! - 1] === "!" && scanned[start! - 2] !== "\\") continue;
      links.push({ address: (pointed ?? plain)!, words: block.slice(start! + 1, index), start: start!, end });
      // A link cannot be in a link.
      open = [];
    }
  }
  return links;
}

/** `text` with each link to an item as its words and the reference after them, for a terminal. */
export function withReferences(text: string): string {
  let shown = "";
  let from = 0;
  for (const { author, id, words, start, end } of linksIn(text)) {
    shown += `${text.slice(from, start)}${words} (${formatRef({ author, id })})`;
    from = end;
  }
  return shown + text.slice(from);
}

/** How many characters of an item's text a card shows. */
export const START_LENGTH = 200;

/**
 * The first words of a text, on one line and with no more than `START_LENGTH`
 * characters. With `markdown` they are without its marks and its images. This
 * is for a glance, so an unusual mark can be left in.
 */
export function startOfText(text: string, markdown: boolean): string {
  // Enough for the marks to go and the words to be left. A stranger decides how long the whole is.
  const words = markdown ? withoutMarks(text.slice(0, START_LENGTH * 10)) : text.slice(0, START_LENGTH * 10);
  const line = [...words.replace(/\s+/g, " ").trim()];
  return line.length <= START_LENGTH ? line.join("") : `${line.slice(0, START_LENGTH).join("").trimEnd()}…`;
}

const withoutMarks = (text: string): string =>
  text
    .replace(/^[ \t>]*(?:`{3,}|~{3,}).*$/gm, "")
    .replace(/^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)]|#{1,6})[ \t]+)?/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*{1,3}|~~|`+)(?=\S)([^*~`\n]*[^\s*~`])\1/g, "$2")
    .replace(/(?<!\w)(_{1,2})(?=\S)([^_\n]*[^\s_])\1(?!\w)/g, "$2");
