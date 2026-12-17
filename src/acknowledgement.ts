/**
 * Acknowledgements: a reader tells the author that they read one version of
 * an item, and the author signs that back with a confirmation. The writer and
 * the reader share these rules. See "Acknowledgements" in docs/format.md.
 */
import type { Item, ItemKey } from "./item.ts";
import { type Bytes, toHex } from "./keys.ts";
import type { Ref } from "./ref.ts";
import { InvalidFile } from "./signed.ts";

/** The `type` of an acknowledgement and of a confirmation. */
export const ACKNOWLEDGEMENT_TYPE = "application/x-nntp2-ack";

/** Whether an item's type is the acknowledgement type, ignoring case and parameters. */
export function isAcknowledgement(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === ACKNOWLEDGEMENT_TYPE;
}

/** What an acknowledgement says, once it is read and checked. */
export interface Acknowledgement {
  /** The SHA-256 of the file its `ref` names, as 64 lowercase hex characters. */
  readonly hash: string;
  /** Set on a confirmation: the acknowledgement it holds a copy of, read and verified. */
  readonly confirms?: Item;
}

const HASH = /^[0-9a-f]{64}$/;
const HASH_LENGTH = 64;
/** What is between the hash and the copy in a confirmation: an empty line. */
const GAP = [10, 10];

/** The SHA-256 of exact bytes, as 64 lowercase hex characters. */
export async function sha256Hex(raw: Bytes): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", raw)));
}

/**
 * The body of an acknowledgement of the file `raw`. With `confirming`, `raw`
 * is someone's acknowledgement, and the body is that of a confirmation of it,
 * which holds a copy.
 */
export async function acknowledgementBody(raw: Bytes, confirming: boolean): Promise<Bytes> {
  const hash = new TextEncoder().encode(await sha256Hex(raw));
  if (!confirming) return hash;
  const body = new Uint8Array(hash.length + GAP.length + raw.length);
  body.set(hash);
  body.set(GAP, hash.length);
  body.set(raw, hash.length + GAP.length);
  return body;
}

/** The hash in a body, and the copy in a confirmation's. Undefined when the body breaks the rules. */
function partsOf(body: Bytes): { hash: string; copy?: Bytes } | undefined {
  if (body.length < HASH_LENGTH) return undefined;
  const hash = String.fromCharCode(...body.subarray(0, HASH_LENGTH));
  if (!HASH.test(hash)) return undefined;
  if (body.length === HASH_LENGTH) return { hash };
  if (body.length <= HASH_LENGTH + GAP.length || GAP.some((b, i) => body[HASH_LENGTH + i] !== b)) return undefined;
  return { hash, copy: body.subarray(HASH_LENGTH + GAP.length) };
}

/**
 * Throws `InvalidFile` unless an acknowledgement by `author` has exactly one
 * `ref`, which names a version of someone else's item, no title, no file,
 * and a body that is a hash, or a hash, an empty line and a copy. Items of
 * other types pass. What the copy holds is checked by `withAcknowledgement`.
 */
export function checkAcknowledgement(item: {
  readonly author: string;
  readonly type: string;
  readonly title?: string | undefined;
  readonly refs: readonly Ref[];
  readonly files: readonly string[];
  readonly body: Bytes;
}): void {
  if (!isAcknowledgement(item)) return;
  if (item.refs.length !== 1) throw new InvalidFile("an acknowledgement has exactly one ref");
  const [ref] = item.refs as [Ref];
  if (ref.version === undefined) throw new InvalidFile("an acknowledgement's ref names a version");
  if (ref.author === item.author) throw new InvalidFile("nobody acknowledges their own item");
  if (item.title !== undefined) throw new InvalidFile("an acknowledgement has no title");
  if (item.files.length > 0) throw new InvalidFile("an acknowledgement has no file");
  if (partsOf(item.body) === undefined) {
    throw new InvalidFile("an acknowledgement's body is a SHA-256 in hex, with a copy after an empty line or none");
  }
}

/**
 * An acknowledgement that `checkAcknowledgement` let through, with what it
 * says, and with no `thread`. In a confirmation, reads the copy with
 * `readCopy` and throws `InvalidFile` unless it is the acknowledgement the
 * `ref` names, its hash is the one given, and it acknowledges an item by the
 * confirmer. `inCopy` is set for a copy, which may not be a confirmation.
 */
export async function withAcknowledgement(
  item: Item,
  inCopy: boolean,
  readCopy: (raw: Bytes, key: ItemKey) => Promise<Item>,
): Promise<Item> {
  // A reader ignores a `thread` on an acknowledgement, as "Threads" in docs/format.md says.
  const rest: Item = { ...item };
  delete (rest as { thread?: unknown }).thread;
  const { hash, copy } = partsOf(item.body)!;
  if (copy === undefined) return { ...rest, acknowledgement: { hash } };
  if (inCopy) throw new InvalidFile("nobody confirms a confirmation");
  if ((await sha256Hex(copy)) !== hash) throw new InvalidFile("a confirmation's copy does not have its hash");
  const confirms = await readCopy(copy, item.refs[0] as ItemKey);
  if (!isAcknowledgement(confirms)) throw new InvalidFile("a confirmation holds an acknowledgement");
  if (confirms.refs[0]!.author !== item.key.author) {
    throw new InvalidFile("a confirmation is of an acknowledgement of the confirmer's own item");
  }
  return { ...rest, acknowledgement: { hash, confirms } };
}
