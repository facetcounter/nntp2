/** Items: one version of one piece of content, signed by its author. */
import { type Bytes, type Identity, toHex } from "./keys.ts";
import { formatRef, parseRef, type Ref } from "./ref.ts";
import {
  type Header,
  InvalidFile,
  now,
  one,
  optional,
  parseSigned,
  time,
  values,
  verifySigned,
  writeSigned,
} from "./signed.ts";

/** The full key of one version of an item. */
export interface ItemKey {
  /** The author's public key. */
  readonly author: string;
  readonly id: string;
  readonly version: number;
}

export interface Item {
  readonly key: ItemKey;
  /** When this version was made, as claimed by the author. */
  readonly created: string;
  /** Media type of the body. */
  readonly type: string;
  readonly title?: string;
  /** The items this one responds to. */
  readonly refs: readonly Ref[];
  readonly body: Bytes;
}

export interface NewItem {
  /** Omit for new content. Give the existing id to publish an edit. */
  readonly id?: string;
  /** Defaults to 1. An edit uses the previous version plus 1. */
  readonly version?: number;
  /** Defaults to the current time. */
  readonly created?: string;
  /** Defaults to text/markdown. */
  readonly type?: string;
  readonly title?: string;
  readonly refs?: readonly Ref[];
  readonly body: Bytes;
}

/** The `type` of a reaction. See "Reactions" in docs/format.md. */
export const REACTION_TYPE = "application/x-nntp2-reaction";

/** The most bytes a reaction's emoji may take. */
const MAX_EMOJI_BYTES = 64;

/**
 * Whether `text` is one emoji as the format allows in a reaction: at most
 * 64 bytes of UTF-8, no whitespace or control characters, and a single
 * grapheme cluster.
 */
export function isEmoji(text: string): boolean {
  if (text === "" || new TextEncoder().encode(text).length > MAX_EMOJI_BYTES) return false;
  if (/[\s\p{Cc}]/u.test(text)) return false;
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  let count = 0;
  for (const _ of segments) if (++count > 1) return false;
  return count === 1;
}

/** Whether an item's type is the reaction type, ignoring case and parameters. */
export function isReaction(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === REACTION_TYPE;
}

/** The emoji a reaction holds. Only for an item `readItem` accepted. */
export function reactionEmoji(item: Item): string {
  return new TextDecoder().decode(item.body);
}

/**
 * Throws `InvalidFile` unless a reaction has exactly one `ref`, no title, and
 * a body that is one emoji. Items of other types pass.
 */
function checkReaction(item: { readonly type: string; readonly title?: string | undefined; readonly refs: readonly Ref[]; readonly body: Bytes }): void {
  if (!isReaction(item)) return;
  if (item.refs.length !== 1) throw new InvalidFile("a reaction has exactly one ref");
  if (item.title !== undefined) throw new InvalidFile("a reaction has no title");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(item.body);
  } catch {
    throw new InvalidFile("a reaction's body is not UTF-8");
  }
  if (!isEmoji(text)) throw new InvalidFile("a reaction's body is not one emoji");
}

/** A new random content id. */
export function newContentId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

/** Signs one version of an item. Returns the file's bytes and its key. */
export async function writeItem(identity: Identity, item: NewItem): Promise<{ raw: Bytes; key: ItemKey }> {
  const key: ItemKey = {
    author: identity.publicKey,
    id: item.id ?? newContentId(),
    version: item.version ?? 1,
  };
  // Signing a reaction that readers would reject would publish nothing they can show.
  checkReaction({ type: item.type ?? "text/markdown", title: item.title, refs: item.refs ?? [], body: item.body });
  // Parsing the key back catches a bad id or version before anything is signed.
  if (parseRef(formatRef(key))?.version !== key.version) {
    throw new Error(`bad content id or version: ${key.id}/${key.version}`);
  }
  const headers: Header[] = [
    { key: "id", value: key.id },
    { key: "version", value: String(key.version) },
    { key: "created", value: item.created ?? now() },
    { key: "type", value: item.type ?? "text/markdown" },
  ];
  if (item.title !== undefined) headers.push({ key: "title", value: item.title });
  for (const ref of item.refs ?? []) headers.push({ key: "ref", value: formatRef(ref) });
  return { raw: await writeSigned(identity, headers, item.body), key };
}

/**
 * Parses and verifies an item file. Throws `InvalidFile` if it is malformed,
 * is not signed by its author, or is not the item `expected`: the key its
 * path says it should have.
 */
export async function readItem(raw: Bytes, expected?: ItemKey): Promise<Item> {
  const file = parseSigned(raw);
  const author = await verifySigned(file);

  const self = parseRef(`${author}/${one(file, "id")}/${one(file, "version")}`);
  if (self?.version === undefined) throw new InvalidFile("bad id or version header");
  const key: ItemKey = { author, id: self.id, version: self.version };
  if (expected !== undefined && formatRef(expected) !== formatRef(key)) {
    throw new InvalidFile(`file is ${formatRef(key)}, not ${formatRef(expected)}`);
  }

  const refs = values(file, "ref").map((text) => {
    const ref = parseRef(text);
    if (ref === undefined) throw new InvalidFile(`bad ref ${JSON.stringify(text)}`);
    return ref;
  });
  const title = optional(file, "title");
  const type = one(file, "type");
  checkReaction({ type, title, refs, body: file.body });
  return {
    key,
    created: time(one(file, "created"), "created"),
    type,
    ...(title === undefined ? {} : { title }),
    refs,
    body: file.body,
  };
}
