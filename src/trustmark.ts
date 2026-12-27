/**
 * Trust marks: someone says, with their signature, that they believe what one
 * version of an item says. The writer and the reader share these rules. See
 * "Trust marks" in docs/format.md. How well someone knows a person is another
 * thing: see `src/trust.ts`.
 */
import { sha256Hex } from "./acknowledgement.ts";
import type { Item } from "./item.ts";
import type { Bytes } from "./keys.ts";
import { formatRef, type Ref } from "./ref.ts";
import { InvalidFile } from "./signed.ts";

/** The `type` of a trust mark. */
export const TRUSTMARK_TYPE = "application/x-nntp2-trustmark";

/** Whether an item's type is the trust mark type, ignoring case and parameters. */
export function isTrustmark(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === TRUSTMARK_TYPE;
}

const HASH = /^[0-9a-f]{64}$/;

/** The text hash in a trust mark's body. Undefined when the body is anything else. */
function hashIn(body: Bytes): string | undefined {
  if (body.length !== 64) return undefined;
  const hash = String.fromCharCode(...body);
  return HASH.test(hash) ? hash : undefined;
}

/** The text hash that a trust mark holds. Only for an item `readItem` accepted. */
export const markedHash = (mark: Item): string => hashIn(mark.body)!;

/**
 * Throws `InvalidFile` unless a trust mark has exactly one `ref`, which names
 * a version, no title, no file, and a body that is a text hash. Items of other
 * types pass.
 */
export function checkTrustmark(item: {
  readonly type: string;
  readonly title?: string | undefined;
  readonly refs: readonly Ref[];
  readonly files: readonly string[];
  readonly body: Bytes;
}): void {
  if (!isTrustmark(item)) return;
  if (item.refs.length !== 1) throw new InvalidFile("a trust mark has exactly one ref");
  if (item.refs[0]!.version === undefined) throw new InvalidFile("a trust mark's ref names a version");
  if (item.title !== undefined) throw new InvalidFile("a trust mark has no title");
  if (item.files.length > 0) throw new InvalidFile("a trust mark has no file");
  if (hashIn(item.body) === undefined) throw new InvalidFile("a trust mark's body is a SHA-256 in hex");
}

/**
 * The text hash of a version: the SHA-256 of what it says, as 64 lowercase hex
 * characters. It is not a hash of the file, so bringing the file forward to a
 * newer format does not change it. For a private item, give it opened.
 *
 * The keys of its sealed files are in it. The body names such a file by the
 * hash of its encrypted bytes, and a file can be made that opens to another
 * picture with another key. Without the key, its author could change the
 * picture under a mark. A public item has no keys, and its body says enough.
 */
export async function textHash(item: Pick<Item, "type" | "title" | "refs" | "body" | "fileKeys">): Promise<string> {
  const lines = [
    `type: ${item.type}`,
    ...(item.title === undefined ? [] : [`title: ${item.title}`]),
    ...item.refs.map((ref) => `ref: ${formatRef(ref)}`),
    ...[...(item.fileKeys ?? [])].map(([name, key]) => `file: ${name} ${key}`),
  ];
  const head = new TextEncoder().encode(`${lines.join("\n")}\n\n`);
  const all = new Uint8Array(head.length + item.body.length);
  all.set(head);
  all.set(item.body, head.length);
  return sha256Hex(all);
}

/**
 * The text hash of each version among `items` that a trust mark there names, by
 * `<public key>/<contentid>/<version>`. The feed is built from these, because
 * building it cannot wait for a hash.
 */
export async function markedTexts(items: readonly Item[]): Promise<Map<string, string>> {
  const marked = new Set(items.filter(isTrustmark).map((mark) => formatRef(mark.refs[0]!)));
  const versions = items.filter((item) => marked.has(formatRef(item.key)));
  return new Map(await Promise.all(versions.map(async (v) => [formatRef(v.key), await textHash(v)] as const)));
}
