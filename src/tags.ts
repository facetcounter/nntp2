/**
 * Tags: what a tag may be, and which ones an author wrote in a text. See
 * "Tags" in docs/format.md. The tool and the app share it, so that what is
 * signed and what shows as a link do not differ. No Node code.
 */

/** The most tags an item may have. */
export const MAX_TAGS = 8;

const TAG = /^[a-z0-9-]{1,64}$/;

/** Whether `value` is a tag as the format defines it. */
export const isTag = (value: string): boolean => TAG.test(value);

/** The tags that readers use of these `tag` headers: each once, without the malformed ones, and no more than `MAX_TAGS`. */
export const usableTags = (values: readonly string[]): string[] =>
  [...new Set(values.filter(isTag))].slice(0, MAX_TAGS);

/** What to call one of each kind of thing that has a tag, and several. */
const USES = [
  ["threads", "thread", "threads"],
  ["photos", "photo", "photos"],
  ["offers", "offer", "offers"],
  ["events", "event", "events"],
  ["messages", "message", "messages"],
  ["people", "person", "people"],
] as const;

/** How much a tag is used, in words, without the kinds that nothing has it in. The command and the page both say it so. */
export const tagUse = (used: Readonly<Record<(typeof USES)[number][0], number>>): string =>
  USES.filter(([kind]) => used[kind] > 0)
    .map(([kind, one, several]) => `${used[kind]} ${used[kind] === 1 ? one : several}`)
    .join(", ");

/** A tag that stands in a text, and where: from its `#` to its end, without the punctuation after it. */
export interface WrittenTag {
  readonly tag: string;
  readonly start: number;
  readonly end: number;
}

/**
 * Each tag that is written in `text`, also one that repeats another. It takes
 * the whole of `text` for words, so code and addresses must be out of it.
 */
export function writtenTags(text: string): WrittenTag[] {
  const written: WrittenTag[] = [];
  for (const { 0: word, index: start } of text.matchAll(/(?<=^|[\s(])#\S+/g)) {
    let length = word.length;
    while (".,;:!?)".includes(word[length - 1]!)) length--;
    const name = word.slice(1, length);
    // Checked before the capitals go: a few letters that are not ASCII become ASCII ones.
    if (/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(name)) {
      written.push({ tag: name.toLowerCase(), start, end: start + length });
    }
  }
  return written;
}

/**
 * The tags of a Markdown body, in the order they first occur, and no more than
 * `MAX_TAGS`. It leaves out code and the addresses of links by a scan, and does
 * not parse the Markdown.
 */
export function tagsIn(text: string): string[] {
  const words = blocksOf(text).map(({ start, end }) =>
    withoutAddresses(withoutSpans(withoutDefinitions(text.slice(start, end)))),
  );
  return usableTags(words.flatMap((block) => writtenTags(block).map(({ tag }) => tag)));
}

/** What stands in place of what is taken out. It is no space, so nothing next to it begins or ends a tag. */
const GONE = "`";

/** What a line may start with before a fence: the marks of quotes and lists around it. */
const FENCE = /^((?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*)(`{3,}|~{3,})(.*)$/;
/** A line that starts a block of its own: an item of a list or a heading. */
const STARTS = /^[ \t>]*(?:[-*+]|\d{1,9}[.)]|#{1,6})[ \t]/;
/** The line that gives a link its address, as in `[bread]: https://example.org/#top "Bread"`. */
const DEFINITION = /^( {0,3}\[(?!\^)(?:[^\]\\]|\\.)+\]:[ \t]*)\S+(?:[ \t]+["'(].*|[ \t]*)$/;

/** A part of a text: from `start` up to `end`. */
export interface Part {
  readonly start: number;
  readonly end: number;
}

/** The parts of the text that a code span or a link cannot reach out of, without the fenced blocks of code. */
export function blocksOf(text: string): Part[] {
  const blocks: Part[] = [];
  /** Where the block that is going on began and where its last line ends. */
  let block: { start: number; end: number } | undefined;
  const close = () => {
    if (block !== undefined) blocks.push(block);
    block = undefined;
  };
  let fence: { readonly mark: string; readonly quoted: boolean } | undefined;
  for (const { 0: line, index: start } of text.matchAll(/(?<=^|\r\n|\n|\r(?!\n))[^\r\n]*/g)) {
    if (fence !== undefined) {
      // A quote that ends takes the code in it along.
      const left = fence.quoted && !/^\s*>/.test(line);
      const rest = line.replace(/^[ \t>]+/, "").trimEnd();
      const closed = rest.length >= fence.mark.length && rest === fence.mark[0]!.repeat(rest.length);
      if (left || closed) fence = undefined;
      if (!left) continue;
    }
    const [, before, mark, after] = FENCE.exec(line) ?? [];
    // With a backtick after them, three backticks begin a code span and no block.
    if (mark !== undefined && !(mark.startsWith("`") && after!.includes("`"))) {
      fence = { mark, quoted: before!.includes(">") };
      close();
    } else if (/^[\s>]*$/.test(line)) close();
    else {
      if (STARTS.test(line)) close();
      block ??= { start, end: start };
      block.end = start + line.length;
    }
  }
  close();
  return blocks;
}

/** `block` without the addresses that its lines give to links. */
const withoutDefinitions = (block: string): string =>
  block
    .split(/\r\n|\n|\r/)
    .map((line) => line.replace(DEFINITION, `$1${GONE}`))
    .join("\n");

/** The code spans in a block: each from some backticks to the next that are as many. */
export function spansOf(text: string): Part[] {
  const runs = [...text.matchAll(/`+/g)];
  /** How many backticks nothing further on closes, so that a long text is not searched again for each. */
  const open = new Set<number>();
  const spans: Part[] = [];
  for (let i = 0; i < runs.length; i++) {
    const { 0: run, index } = runs[i]!;
    // A backslash makes the first one a character like any other.
    const escaped = isEscaped(text, index) ? 1 : 0;
    const size = run.length - escaped;
    if (size === 0 || open.has(size)) continue;
    let close = i + 1;
    while (close < runs.length && runs[close]![0].length !== size) close++;
    if (close === runs.length) {
      open.add(size);
      continue;
    }
    spans.push({ start: index + escaped, end: runs[close]!.index + size });
    i = close;
  }
  return spans;
}

/** `text` without its code spans. */
function withoutSpans(text: string): string {
  let words = "";
  let from = 0;
  for (const { start, end } of spansOf(text)) {
    words += text.slice(from, start) + GONE;
    from = end;
  }
  return words + text.slice(from);
}

/** `text` without what is in the `(…)` of each link and image, which closes where its last bracket does. */
function withoutAddresses(text: string): string {
  /** Where each bracket that is open began, and whether it is that of a link. */
  const open: { readonly at: number; readonly link: boolean }[] = [];
  const addresses: { readonly from: number; readonly to: number }[] = [];
  for (const { 0: bracket, index } of text.matchAll(/[()]/g)) {
    if (isEscaped(text, index)) continue;
    if (bracket === "(") {
      open.push({ at: index, link: text[index - 1] === "]" });
      continue;
    }
    const began = open.pop();
    if (began?.link !== true) continue;
    // One inside this one goes with it.
    while (addresses.length > 0 && addresses.at(-1)!.from > began.at) addresses.pop();
    addresses.push({ from: began.at, to: index + 1 });
  }
  let words = "";
  let from = 0;
  for (const address of addresses) {
    words += text.slice(from, address.from) + GONE;
    from = address.to;
  }
  return words + text.slice(from);
}

/** Whether the character at `index` has a backslash before it that is not itself escaped. */
function isEscaped(text: string, index: number): boolean {
  let slashes = 0;
  while (text[index - 1 - slashes] === "\\") slashes++;
  return slashes % 2 === 1;
}
