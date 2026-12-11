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
import { type Bytes, type Identity, verify } from "./keys.ts";

/** Thrown when a file is malformed, or is not signed by its stated author. */
export class InvalidFile extends Error {}

export interface Header {
  readonly key: string;
  readonly value: string;
}

export interface SignedFile {
  readonly sig: string;
  /** Every byte after the first line: what the signature covers. */
  readonly signed: Bytes;
  readonly headers: readonly Header[];
  readonly body: Bytes;
}

/** The format version this code reads and writes, in the `nntp2` header. */
export const FORMAT = "1";

const NEWLINE = 0x0a;
const HEADER_KEY = /^[a-z0-9-]+$/;
const SIG_PREFIX = "sig: ";

/** Splits a file into its parts. Checks syntax only; see `verifySigned`. */
export function parseSigned(raw: Bytes): SignedFile {
  const firstEnd = raw.indexOf(NEWLINE);
  if (firstEnd < 0) throw new InvalidFile("no signature line");
  const first = decode(raw.subarray(0, firstEnd));
  if (!first.startsWith(SIG_PREFIX)) throw new InvalidFile('first line must start with "sig: "');
  const signed = raw.subarray(firstEnd + 1);

  let blank = -1;
  for (let i = 0; i + 1 < signed.length; i++) {
    if (signed[i] === NEWLINE && signed[i + 1] === NEWLINE) {
      blank = i;
      break;
    }
  }
  if (blank < 0) throw new InvalidFile("no blank line between headers and body");

  const headers = decode(signed.subarray(0, blank))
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

  return { sig: first.slice(SIG_PREFIX.length), signed, headers, body: signed.subarray(blank + 2) };
}

function decode(bytes: Bytes): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new InvalidFile("headers are not valid UTF-8");
  }
}

/** Every value of a header, in file order. */
export function values(file: SignedFile, key: string): string[] {
  return file.headers.filter((h) => h.key === key).map((h) => h.value);
}

/** The value of a header that must appear exactly once. */
export function one(file: SignedFile, key: string): string {
  const found = values(file, key);
  if (found.length !== 1 || found[0] === undefined) {
    throw new InvalidFile(`want exactly one "${key}" header, found ${found.length}`);
  }
  return found[0];
}

/** The value of a header that may appear once, or not at all. */
export function optional(file: SignedFile, key: string): string | undefined {
  const found = values(file, key);
  if (found.length > 1) throw new InvalidFile(`more than one "${key}" header`);
  return found[0];
}

/** Checks the format version and the signature. Returns the author's public key. */
export async function verifySigned(file: SignedFile): Promise<string> {
  const format = one(file, "nntp2");
  if (format !== FORMAT) throw new InvalidFile(`unsupported format version ${JSON.stringify(format)}`);
  const author = one(file, "author");
  if (!(await verify(author, file.signed, file.sig))) {
    throw new InvalidFile("signature does not match the author and content");
  }
  return author;
}

/**
 * Builds and signs a file. The `nntp2` and `author` headers are added first;
 * `headers` follow in the order given.
 */
export async function writeSigned(
  identity: Identity,
  headers: readonly Header[],
  body: Bytes,
): Promise<Bytes> {
  const all = [{ key: "nntp2", value: FORMAT }, { key: "author", value: identity.publicKey }, ...headers];
  let head = "";
  for (const { key, value } of all) {
    if (!HEADER_KEY.test(key)) throw new Error(`bad header name ${JSON.stringify(key)}`);
    if (/[\r\n]/.test(value)) throw new Error(`"${key}" must be a single line`);
    head += `${key}: ${value}\n`;
  }
  const signed = concat(new TextEncoder().encode(head + "\n"), body);
  const sig = await identity.sign(signed);
  return concat(new TextEncoder().encode(`${SIG_PREFIX}${sig}\n`), signed);
}

function concat(a: Uint8Array, b: Uint8Array): Bytes {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Checks that a header value is an RFC 3339 time, and returns it unchanged. */
export function time(value: string, header: string): string {
  if (!TIME.test(value) || Number.isNaN(Date.parse(value))) {
    throw new InvalidFile(`"${header}" is not an RFC 3339 time`);
  }
  return value;
}

/** The current time, to the second, as it is written in headers. */
export function now(): string {
  return new Date().toISOString().replace(/\.\d+Z$/, "Z");
}
