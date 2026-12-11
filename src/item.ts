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
  return {
    key,
    created: time(one(file, "created"), "created"),
    type: one(file, "type"),
    ...(title === undefined ? {} : { title }),
    refs,
    body: file.body,
  };
}
