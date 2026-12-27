/**
 * The signed file format shared by items and profiles:
 *
 *     sig: <signature>
 *     key: value
 *     key: value
 *
 *     body
 *
 * The signature covers every byte after the first line.
 */
import { CHANGESETS } from "./changesets/index.ts";
import { type Bytes, concat, type Identity, verify } from "./keys.ts";
import { VERSION } from "./ref.ts";

/** Thrown when a file is malformed, or is not signed by its stated author. */
export class InvalidFile extends Error {}

/** Thrown for a file that its author did sign, in a format version later than this code knows. */
export class NewerFormat extends InvalidFile {}

export interface Header {
  readonly key: string;
  readonly value: string;
}

/** What a signed file says, without what every version has alike: `sig`, `nntp2` and `author`. */
export interface Content {
  /** In file order. */
  readonly headers: readonly Header[];
  readonly body: Bytes;
}

/**
 * Takes one file from one format version to the next. It is a pure function
 * of the file, and keeps every header it does not know. See the
 * changing-the-format skill.
 */
export interface Changeset {
  /** What changed, in one sentence, for the page that offers the upgrade. */
  readonly what: string;
  profile(content: Content): Content;
  item(content: Content): Content;
}

interface SignedFile extends Content {
  readonly sig: string;
  /** Every byte after the first line: what the signature covers. */
  readonly signed: Bytes;
}

/** A file whose signature is good, as the newest format version has it. */
export interface SignedContent extends Content {
  /** The author's public key. */
  readonly author: string;
  /** The format version the file itself is at. */
  readonly format: number;
  /** What the file itself says, before it was brought forward. */
  readonly before: Content;
}

/** The format version this code writes, in the `nntp2` header. It reads every one up to it. */
export const FORMAT = CHANGESETS.length + 1;

const NEWLINE = 0x0a;
const HEADER_KEY = /^[a-z0-9-]+$/;
const SIG_PREFIX = "sig: ";

/** Splits a file into its parts. Checks syntax only; see `readSigned`. */
function parseSigned(raw: Bytes): SignedFile {
  const { sig, signed } = splitSigned(raw);
  return { sig, signed, ...parseContent(signed) };
}

/** Splits a file into its signature and what that covers. Checks nothing else. */
function splitSigned(raw: Bytes): Pick<SignedFile, "sig" | "signed"> {
  const firstEnd = raw.indexOf(NEWLINE);
  if (firstEnd < 0) throw new InvalidFile("no signature line");
  const first = decode(raw.subarray(0, firstEnd));
  if (!first.startsWith(SIG_PREFIX)) throw new InvalidFile('first line must start with "sig: "');
  return { sig: first.slice(SIG_PREFIX.length), signed: raw.subarray(firstEnd + 1) };
}

/**
 * What a file has after its first line, when `publicKey` signed it, and
 * undefined when they did not. Goes by nothing that the file says of itself.
 */
export async function signedBy(raw: Bytes, publicKey: string): Promise<Bytes | undefined> {
  try {
    const { sig, signed } = splitSigned(raw);
    return (await verify(publicKey, signed, sig)) ? signed : undefined;
  } catch (e) {
    if (e instanceof InvalidFile) return undefined;
    throw e;
  }
}

/** Splits headers, a blank line and a body: what a signed file has after its first line. */
export function parseContent(bytes: Bytes): Content {
  let blank = -1;
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (bytes[i] === NEWLINE && bytes[i + 1] === NEWLINE) {
      blank = i;
      break;
    }
  }
  if (blank < 0) throw new InvalidFile("no blank line between headers and body");

  const headers = decode(bytes.subarray(0, blank))
    .split("\n")
    .map((line): Header => {
      const split = line.indexOf(": ");
      const key = line.slice(0, split < 0 ? 0 : split);
      const value = line.slice(split + 2);
      if (!HEADER_KEY.test(key) || value.includes("\r")) {
        throw new InvalidFile(`bad header line ${JSON.stringify(line)}`);
      }
      return { key, value };
    });

  return { headers, body: bytes.subarray(blank + 2) };
}

function decode(bytes: Bytes): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new InvalidFile("headers are not valid UTF-8");
  }
}

/** Every value of a header, in file order. */
export function values(file: Pick<Content, "headers">, key: string): string[] {
  return file.headers.filter((h) => h.key === key).map((h) => h.value);
}

/** The value of a header that must appear exactly once. */
export function one(file: Pick<Content, "headers">, key: string): string {
  const found = values(file, key);
  if (found.length !== 1 || found[0] === undefined) {
    throw new InvalidFile(`want exactly one "${key}" header, found ${found.length}`);
  }
  return found[0];
}

/** The value of a header that may appear once, or not at all. */
export function optional(file: Pick<Content, "headers">, key: string): string | undefined {
  const found = values(file, key);
  if (found.length > 1) throw new InvalidFile(`more than one "${key}" header`);
  return found[0];
}

/** The `type` of the file that holds a user's private memory. See `src/memory.ts`. */
export const MEMORY_TYPE = "application/x-nntp2-private-memory";

/** The headers that the code around a changeset reads and writes. */
const ENVELOPE = new Set(["nntp2", "author"]);

/**
 * What no changeset may change. `to` is in a private item, and says who can
 * open it: an upgrade keeps exactly those people.
 */
const FIXED = new Set([...ENVELOPE, "id", "version", "to"]);

/**
 * Parses a file, checks its signature over the bytes as they are, and brings
 * what it says forward to the newest format version, in memory only. Throws
 * `InvalidFile` if it is malformed or not signed by its author, or by
 * `expected`: the public key whose tree it was found in. Throws `NewerFormat`
 * if that is all in order and the file is in a version still to come.
 */
export async function readSigned(raw: Bytes, expected?: string): Promise<SignedContent> {
  const file = parseSigned(raw);
  const author = one(file, "author");
  if (!(await verify(author, file.signed, file.sig))) {
    throw new InvalidFile("signature does not match the author and content");
  }
  if (expected !== undefined && expected !== author) {
    throw new InvalidFile(`file is signed by ${author}, not ${expected}`);
  }
  const format = checkFormat(one(file, "nntp2"));
  const headers = file.headers.filter((h) => !ENVELOPE.has(h.key));
  const before = { headers, body: file.body };
  return { ...forward(before, format), author, format, before };
}

/**
 * The format version that a file says it is in. Throws `NewerFormat` when it
 * is later than this code knows, and `InvalidFile` when it is no version.
 */
export function checkFormat(version: string): number {
  if (!VERSION.test(version)) throw new InvalidFile(`bad format version ${JSON.stringify(version)}`);
  const format = Number(version);
  if (format > FORMAT) {
    throw new NewerFormat(
      `this file is in version ${version} of the format, and this nntp2 reads up to ${FORMAT}. Update nntp2 to read it.`,
    );
  }
  return format;
}

/** Runs every changeset that a file at version `format` needs, in order. */
export function forward(content: Content, format: number): Content {
  // What tells an item from a profile, in every version. A private memory is neither, and no changeset sees it: its
  // headers are part of what opens it, so an app seals it anew in place of taking it forward.
  const kind =
    values(content, "id").length > 0 ? "item" : values(content, "type").includes(MEMORY_TYPE) ? "memory" : "profile";
  if (kind === "memory") return content;
  const fixed = ({ headers }: Content) => JSON.stringify(headers.filter((h) => FIXED.has(h.key)));
  return CHANGESETS.slice(format - 1).reduce((before, changeset, i) => {
    const after = changeset[kind](before);
    if (fixed(after) !== fixed(before)) {
      throw new Error(`the changeset to version ${format + i + 1} changed a header that no version may change`);
    }
    return after;
  }, content);
}

/** What changed in the format since version `format`, oldest first. */
export function changesSince(format: number): string[] {
  return CHANGESETS.slice(format - 1).map((changeset) => changeset.what);
}

/**
 * Builds and signs a file. The `nntp2` and `author` headers are added first;
 * `headers` follow in the order given.
 */
export async function writeSigned(identity: Identity, headers: readonly Header[], body: Bytes): Promise<Bytes> {
  const all = [{ key: "nntp2", value: String(FORMAT) }, { key: "author", value: identity.publicKey }, ...headers];
  const signed = formatContent({ headers: all, body });
  const sig = await identity.sign(signed);
  return concat(new TextEncoder().encode(`${SIG_PREFIX}${sig}\n`), signed);
}

/** The bytes that `parseContent` splits. */
export function formatContent({ headers, body }: Content): Bytes {
  let head = "";
  for (const { key, value } of headers) {
    if (!HEADER_KEY.test(key)) throw new Error(`bad header name ${JSON.stringify(key)}`);
    if (/[\r\n]/.test(value)) throw new Error(`"${key}" must be a single line`);
    head += `${key}: ${value}\n`;
  }
  return concat(new TextEncoder().encode(head + "\n"), body);
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Checks that a header value is an RFC 3339 time, and returns it unchanged. */
export function time(value: string, header: string): string {
  if (!TIME.test(value) || Number.isNaN(Date.parse(value))) {
    throw new InvalidFile(`"${header}" is not an RFC 3339 time`);
  }
  return value;
}

/**
 * The current time, as it is written in headers: to the second, or to the
 * millisecond where two in one second have to stay in order.
 */
export function now({ milliseconds = false } = {}): string {
  const time = new Date().toISOString();
  return milliseconds ? time : time.replace(/\.\d+Z$/, "Z");
}
