/**
 * Photos: what makes a post a photo, and its picture, description and
 * caption. See "Photos" in docs/format.md. The writer and the reader share
 * it, so that nothing is signed that a reader would show as a post. No Node
 * code.
 */
import { FILE_NAME } from "./image.ts";

/** The `feed` of a photo. */
export const PHOTOS_FEED = "photos";

/** The most characters a caption may have. */
export const MAX_CAPTION = 280;

/** The most pixels a photo may have on a side. */
export const MAX_PHOTO_SIDE = 1080;

/** The emoji of a heart, the one reaction a photo shows: U+2764 U+FE0F. */
export const HEART = "\u2764\ufe0f";

/** What a value of `feed` may be: one word, as a kind of connection is. */
const FEED = /^[a-z0-9-]{1,64}$/;

/** Whether `value` can be a `feed` header. */
export const isFeed = (value: string): boolean => FEED.test(value);

/** What a photo is made of, as its body has it. */
export interface PhotoParts {
  /** The name of the picture, in the author's `files/`. */
  readonly file: string;
  /** What the picture shows, as its author says. Empty when they said nothing. */
  readonly alt: string;
  /** The words under it, no longer than `MAX_CAPTION`. Text, and not Markdown. */
  readonly caption: string;
}

/** The parts of an item that decide whether it is a photo. */
interface Candidate {
  readonly type: string;
  readonly feed?: string | undefined;
  readonly title?: string | undefined;
  readonly refs: readonly unknown[];
  readonly files: readonly string[];
  /** Set on a private item. */
  readonly to?: readonly string[] | undefined;
  readonly body: Uint8Array;
}

/** The image a photo's body starts with: its description, then its name. */
const IMAGE = /^!\[((?:[^\]\\]|\\.)*)\]\(files\/([0-9a-f]{64}\.(?:jpg|png|gif|webp))\)/;

/** The first `count` characters of `text`, never half of one. */
function cut(text: string, count: number): string {
  const characters = [...text];
  return characters.length <= count ? text : characters.slice(0, count).join("");
}

/** How many characters `text` has, as a person counts them in a box. */
export const captionLength = (text: string): number => [...text].length;

/**
 * The parts of a photo, or `undefined` for an item that is not one: it is
 * then an ordinary post, and never invalid. The caption is cut at
 * `MAX_CAPTION`, as the rules for readers say.
 */
export function photoParts(item: Candidate): PhotoParts | undefined {
  if (item.feed !== PHOTOS_FEED) return undefined;
  if (item.type.split(";")[0]!.trim().toLowerCase() !== "text/markdown") return undefined;
  if (item.title !== undefined || item.refs.length > 0 || item.to !== undefined) return undefined;
  if (item.files.length !== 1 || !FILE_NAME.test(item.files[0]!)) return undefined;
  let body: string;
  try {
    body = new TextDecoder("utf-8", { fatal: true }).decode(item.body);
  } catch {
    return undefined;
  }
  const found = IMAGE.exec(body);
  if (found === null || found[2] !== item.files[0]) return undefined;
  return {
    file: item.files[0]!,
    alt: found[1]!.replace(/\\(.)/g, "$1"),
    caption: cut(body.slice(found[0].length).trim(), MAX_CAPTION),
  };
}

/** Whether an item is a photo, for a reader with a feed of pictures. */
export const isPhoto = (item: Candidate): boolean => photoParts(item) !== undefined;

/** Why `caption` cannot be the caption of a photo, or `undefined` when it can. */
export function captionProblem(caption: string): string | undefined {
  if (captionLength(caption.trim()) > MAX_CAPTION) return `a caption has at most ${MAX_CAPTION} characters`;
  if (/\n[ \t]*\r?\n/.test(caption.trim())) return "a caption is one paragraph, with no empty line in it";
  return undefined;
}

/**
 * Throws unless an item with `feed: photos` keeps the rules for writers that
 * can be seen without the picture. An item with another `feed`, or none, passes.
 */
export function checkPhoto(item: Candidate & { readonly thread?: unknown }): void {
  if (item.feed !== PHOTOS_FEED) return;
  if (item.to !== undefined) throw new Error("a photo is never private");
  if (item.title !== undefined || item.refs.length > 0 || item.thread !== undefined) {
    throw new Error("a photo has no title, and answers nothing");
  }
  if (item.files.length !== 1) throw new Error("a photo has exactly one picture");
  const body = new TextDecoder().decode(item.body);
  const found = IMAGE.exec(body);
  if (found === null || found[2] !== item.files[0]) throw new Error("a photo starts with its picture");
  const rest = body.slice(found[0].length);
  if (rest.trim() !== "" && !/^\r?\n[ \t]*\r?\n/.test(rest)) {
    throw new Error("a caption follows the picture after one empty line");
  }
  const problem = captionProblem(rest);
  if (problem !== undefined) throw new Error(problem);
}
