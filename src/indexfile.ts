/**
 * The index: one file that lists everything a user publishes, with the hash
 * of each file, for a reader that cannot list a directory. See "The index" in
 * docs/format.md. It is not signed, so nothing in it is shown before the file
 * it names is fetched and verified. No Node code.
 */
import { isFileName } from "./image.ts";
import type { Item } from "./item.ts";
import type { Bytes } from "./keys.ts";
import { isSealed, PRIVATE_TYPE } from "./private.ts";
import { formatRef, ID, parseRef, type Ref, VERSION } from "./ref.ts";
import { isTag } from "./tags.ts";
import { checkFormat, FORMAT, InvalidFile, time } from "./signed.ts";

/** The name of the index in a user's tree. */
export const INDEX = "index.json";

/** What an index says about one content id. All but `versions` is a claim about the latest version. */
export interface IndexedItem {
  /** The SHA-256 of each version's file, by the version. */
  readonly versions: ReadonlyMap<number, string>;
  readonly created: string;
  readonly type: string;
  readonly title?: string;
  readonly refs: readonly Ref[];
  readonly tags: readonly string[];
}

export interface Index {
  /** The public key of the user whose tree it lists. */
  readonly author: string;
  /** The SHA-256 of `profile.txt`. */
  readonly profile: string;
  /** By content id. */
  readonly items: ReadonlyMap<string, IndexedItem>;
  /** The names of the images and the sealed files in `files/`. */
  readonly files: readonly string[];
}

/** What `readTree` gives that an index is made from. */
interface Listed {
  readonly items: readonly Item[];
  readonly sealed: readonly Item[];
  readonly files: readonly string[];
  readonly hashes: ReadonlyMap<string, string>;
}

/**
 * The text of the index of the tree of `publicKey`. The same tree gives the
 * same text, in whatever order it was read, and whether or not its private
 * items were opened.
 */
export function buildIndex(publicKey: string, tree: Listed): string {
  const hash = (file: string): string => {
    const found = tree.hashes.get(file);
    if (found === undefined) throw new Error(`no hash for ${file}`);
    return found;
  };
  const byId = new Map<string, Item[]>();
  for (const item of [...tree.items, ...tree.sealed]) {
    const versions = byId.get(item.key.id);
    if (versions === undefined) byId.set(item.key.id, [item]);
    else versions.push(item);
  }
  const items = [...byId]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, versions]) => {
      versions.sort((a, b) => a.key.version - b.key.version);
      const hashes = versions.map(({ key }) => [String(key.version), hash(`${formatRef(key)}.txt`)] as const);
      return [id, { versions: Object.fromEntries(hashes), ...claims(versions.at(-1)!) }] as const;
    });
  const index = {
    nntp2: FORMAT,
    author: publicKey,
    profile: hash(`${publicKey}/profile.txt`),
    items: Object.fromEntries(items),
    files: [...tree.files].sort(),
  };
  return `${JSON.stringify(index, undefined, 2)}\n`;
}

/** What the index says about the latest version. For a private item, only what anyone can read in its file. */
function claims(item: Item) {
  const { created, type, title, refs, tags } = item;
  if (item.to !== undefined || isSealed(item)) return { created, type: PRIVATE_TYPE };
  return {
    created,
    type,
    ...(title === undefined ? {} : { title }),
    ...(refs.length === 0 ? {} : { refs: refs.map(formatRef) }),
    ...(tags.length === 0 ? {} : { tags }),
  };
}

const HASH = /^[0-9a-f]{64}$/;
/** A file of a kind that this code may not know. */
export const ANY_FILE = /^[0-9a-f]{64}\.[a-z0-9]+$/;

/**
 * Parses the index of the tree of `publicKey`. Checks every name and hash, so
 * that each is safe to make a path from. Throws `InvalidFile` if anything is
 * malformed, and `NewerFormat` if it is in a version still to come. It ignores
 * members it does not know, and leaves out files of a kind it does not know.
 */
export function readIndex(raw: Bytes, publicKey: string): Index {
  const index = object(parse(raw), "the index");
  // First: anything else may have another shape in a newer version.
  if (typeof index["nntp2"] !== "number") throw new InvalidFile('"nntp2" in the index is not a number');
  checkFormat(String(index["nntp2"]));
  if (index["author"] !== publicKey) throw new InvalidFile(`the index is not that of ${publicKey}`);
  return {
    author: publicKey,
    profile: hashIn(index["profile"], "profile"),
    items: new Map(
      Object.entries(object(index["items"], '"items"')).map(([id, item]) => {
        if (!ID.test(id)) throw new InvalidFile(`bad content id ${JSON.stringify(id)} in the index`);
        return [id, itemIn(object(item, id), id)];
      }),
    ),
    files: strings(index["files"], "files").filter((name) => {
      if (!ANY_FILE.test(name)) throw new InvalidFile(`bad file name ${JSON.stringify(name)} in the index`);
      return isFileName(name);
    }),
  };
}

/** Each file that the index names, by its path in the tree, with its SHA-256. The profile is first. */
export function indexedFiles(index: Index): (readonly [string, string])[] {
  const items = [...index.items].flatMap(([id, { versions }]) =>
    [...versions].map(([version, hash]) => [`${id}/${version}.txt`, hash] as const),
  );
  // Each is named by its hash. A list from someone else can hold a name twice.
  const files = [...new Set(index.files)].map((name) => [`files/${name}`, name.slice(0, 64)] as const);
  return [["profile.txt", index.profile], ...items, ...files];
}

function itemIn(item: Readonly<Record<string, unknown>>, id: string): IndexedItem {
  const versions = Object.entries(object(item["versions"], `"versions" of ${id}`)).map(([name, hash]) => {
    const version = Number(name);
    if (!VERSION.test(name) || !Number.isSafeInteger(version)) {
      throw new InvalidFile(`bad version ${JSON.stringify(name)} of ${id} in the index`);
    }
    return [version, hashIn(hash, `${id}/${name}`)] as const;
  });
  if (versions.length === 0) throw new InvalidFile(`the index has no version of ${id}`);
  const refs = item["refs"] === undefined ? [] : strings(item["refs"], "refs");
  return {
    versions: new Map(versions),
    created: time(string(item["created"], "created"), "created"),
    type: string(item["type"], "type"),
    ...(item["title"] === undefined ? {} : { title: string(item["title"], "title") }),
    refs: refs.map((text) => {
      const ref = parseRef(text);
      if (ref === undefined) throw new InvalidFile(`bad ref ${JSON.stringify(text)} in the index`);
      return ref;
    }),
    tags: (item["tags"] === undefined ? [] : strings(item["tags"], "tags")).map((tag) => {
      if (!isTag(tag)) throw new InvalidFile(`bad tag ${JSON.stringify(tag)} in the index`);
      return tag;
    }),
  };
}

function parse(raw: Bytes): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    throw new InvalidFile("the index is not JSON in UTF-8");
  }
}

function object(value: unknown, what: string): Readonly<Record<string, unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidFile(`${what} is not a JSON object`);
  }
  return value as Readonly<Record<string, unknown>>;
}

function string(value: unknown, name: string): string {
  if (typeof value !== "string") throw new InvalidFile(`"${name}" in the index is not a string`);
  return value;
}

function strings(value: unknown, name: string): string[] {
  if (!Array.isArray(value)) throw new InvalidFile(`"${name}" in the index is not a list`);
  return value.map((each) => string(each, name));
}

function hashIn(value: unknown, name: string): string {
  if (typeof value !== "string" || !HASH.test(value)) throw new InvalidFile(`bad hash of ${name} in the index`);
  return value;
}
