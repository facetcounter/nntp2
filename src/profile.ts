/**
 * Profiles: what a user says about themselves, and their connections. A
 * profile is a signed file like an item, but it has no id or version.
 */
import { type Bytes, type Identity, PUBLIC_KEY } from "./keys.ts";
import { ENCRYPT_KEY, isUsable } from "./seal.ts";
import { type Header, InvalidFile, now, one, optional, readSigned, time, values, writeSigned } from "./signed.ts";

/**
/**
 * A name a person goes by: a handle they choose, or an alias you give them.
 * It is also used as a directory name, so it must be safe as one: no
 * slashes, no spaces, and no leading dot.
 */
export const HANDLE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** A connection type. The first is `pull`. A reader treats types it does not know as `pull`. */
export const TYPE = /^[a-z0-9-]+$/;

/**
 * A statement by the profile's owner: "I pull content from this public key,
 * from this location".
 */
export interface Connection {
  readonly publicKey: string;
  /** What kind of connection this is. `pull`: they did nothing to be added. */
  readonly type: string;
  /** Where they publish: a git URL. */
  readonly location: string;
  /** What they called themselves when the connection was made. */
  readonly handle?: string;
  /** A name the profile's owner gives them. */
  readonly alias?: string;
  /**
   * How far the profile's owner knows and trusts them, as it was written.
   * `trustOf` gives the step. Any text is kept, because a newer tool may have
   * written it.
   */
  readonly trust?: string;
  /**
   * Fields this code does not know, in order. A newer tool may have written
   * them. Pass them back to keep them.
   */
  readonly others: readonly (readonly [string, string])[];
}

/**
 * The directory a connection's copy lives in, inside the connections
 * directory: the alias, else the handle, else the start of the public key.
 */
export function dirName(c: Connection): string {
  return c.alias ?? c.handle ?? c.publicKey.slice(0, 16);
}

/** The connections that `name` means: the one with that public key, or else each called that, without case. */
export function connectionsCalled(connections: readonly Connection[], name: string): Connection[] {
  const byKey = connections.filter((c) => c.publicKey === name);
  return byKey.length > 0 ? byKey : connections.filter((c) => dirName(c).toLowerCase() === name.toLowerCase());
}

export interface Profile {
  readonly publicKey: string;
  /** What the user calls themselves. Anyone can claim any handle. */
  readonly handle?: string;
  /** When this profile was written. A reader prefers the newest it has seen. */
  readonly updated: string;
  readonly connections: readonly Connection[];
  /** Free text about the user. */
  readonly bio: string;
  /**
   * The public half of their encryption key, which is what a private item is
   * sealed to. Absent when they have none yet, or published one that does not work.
   */
  readonly encryptKey?: string;
  /**
   * Where they say they publish now, which they write when they move. Absent
   * when they never did, or wrote one that is malformed. A stranger wrote it:
   * never read it unless the user asks, and then only over HTTPS.
   */
  readonly location?: string;
  /**
   * Headers this code does not know, in file order. A newer tool may have
   * written them. Pass them back to `writeProfile` to keep them.
   */
  readonly others: readonly Header[];
  /** The format version of its file. The rest is as the newest version has it. */
  readonly format: number;
}

export interface NewProfile {
  readonly handle?: string;
  /** Defaults to the current time. */
  readonly updated?: string;
  readonly connections?: readonly Connection[];
  readonly bio?: string;
  /** Headers this code does not know, written after the known ones. */
  readonly others?: readonly Header[];
  /** The public half of the user's encryption key. Without it, nobody can seal anything to them. */
  readonly encryptKey?: string;
  /** Where the user publishes now, once they have moved. */
  readonly location?: string;
}

/** Headers a profile is read and written with, or must not have. */
const KNOWN = new Set(["nntp2", "author", "handle", "updated", "connection", "encrypt", "location", "id"]);

/** The value of an `encrypt` header. The number is the one the key was derived with. */
export const encryptHeader = (encryptKey: string): Header => ({ key: "encrypt", value: `1 ${encryptKey}` });

/** The encryption key in a profile, unless the header is malformed, of another kind, or there twice. */
async function encryptKeyIn(headers: readonly Header[]): Promise<string | undefined> {
  const [value, ...more] = values({ headers }, "encrypt");
  const key = value?.startsWith("1 ") === true ? value.slice(2) : "";
  return more.length === 0 && (await isUsable(key)) ? key : undefined;
}

/** The address in a `location` header is one word. Whether anything is there is not known until it is read. */
const LOCATION = /^[^\s\p{Cc}]+$/u;

/** Where a profile says its owner publishes now, unless the header is malformed or there twice. */
function locationIn(headers: readonly Header[]): string | undefined {
  const [value, ...more] = values({ headers }, "location");
  return value !== undefined && more.length === 0 && LOCATION.test(value) ? value : undefined;
}

/** Fields of a `connection` header, in the order they are written. */
export const FIELDS: readonly string[] = ["key", "type", "location", "handle", "alias", "trust"];

/** A step of `trust`: how far the owner of a profile knows and trusts a connection. See "Connections" in docs/format.md. */
export type Trust = 1 | 2 | 3 | 4 | 5;
export const TRUST = /^[1-5]$/;

/** The step a connection's `trust` says, or undefined when it says none or one this code does not know. */
export function trustOf(c: { readonly trust?: string }): Trust | undefined {
  return c.trust !== undefined && TRUST.test(c.trust) ? (Number(c.trust) as Trust) : undefined;
}
export const FIELD_NAME = /^[a-z0-9-]+$/;

/** Signs a profile. Returns the file's bytes. */
export async function writeProfile(identity: Identity, profile: NewProfile): Promise<Bytes> {
  const headers: Header[] = [];
  if (profile.handle !== undefined) {
    if (!HANDLE.test(profile.handle)) throw new Error(`bad handle ${JSON.stringify(profile.handle)}`);
    headers.push({ key: "handle", value: profile.handle });
  }
  headers.push({ key: "updated", value: profile.updated ?? now() });
  if (profile.encryptKey !== undefined) {
    if (!ENCRYPT_KEY.test(profile.encryptKey)) throw new Error("bad encryption key");
    headers.push(encryptHeader(profile.encryptKey));
  }
  if (profile.location !== undefined) {
    if (!LOCATION.test(profile.location)) throw new Error(`bad location ${JSON.stringify(profile.location)}`);
    headers.push({ key: "location", value: profile.location });
  }
  const seen = new Set<string>();
  for (const connection of profile.connections ?? []) {
    const value = formatConnection(connection);
    if (parseConnection(value) === undefined) throw new Error(`bad connection ${JSON.stringify(value)}`);
    if (seen.has(connection.publicKey)) throw new Error(`connection listed twice: ${connection.publicKey}`);
    seen.add(connection.publicKey);
    headers.push({ key: "connection", value });
  }
  for (const header of profile.others ?? []) {
    if (KNOWN.has(header.key)) throw new Error(`"${header.key}" is not an unknown header`);
    headers.push(header);
  }
  return writeSigned(identity, headers, new TextEncoder().encode(profile.bio ?? ""));
}

/** The value of a `connection` header. */
export function formatConnection(c: Connection): string {
  const fields: [string, string][] = [
    ["key", c.publicKey],
    ["type", c.type],
    ["location", c.location],
  ];
  if (c.handle !== undefined) fields.push(["handle", c.handle]);
  if (c.alias !== undefined) fields.push(["alias", c.alias]);
  if (c.trust !== undefined) fields.push(["trust", c.trust]);
  for (const [name, value] of c.others) {
    if (FIELDS.includes(name)) throw new Error(`"${name}" is not an unknown field`);
    fields.push([name, value]);
  }
  return formatFields(fields);
}

/** A header's value that is made of fields: `name=value`, with a space between them. */
export const formatFields = (fields: readonly (readonly [string, string])[]): string =>
  fields.map(([name, value]) => `${name}=${value}`).join(" ");

/** Parses a value that is made of fields, by name and in order. Returns undefined if it is malformed. */
export function parseFields(value: string): Map<string, string> | undefined {
  const fields = new Map<string, string>();
  for (const part of value.split(" ")) {
    const eq = part.indexOf("=");
    if (eq <= 0) return undefined;
    const name = part.slice(0, eq);
    const v = part.slice(eq + 1);
    if (!FIELD_NAME.test(name) || v === "" || fields.has(name)) return undefined;
    fields.set(name, v);
  }
  return fields;
}

/** Parses the value of a `connection` header. Returns undefined if it is malformed. */
export function parseConnection(value: string): Connection | undefined {
  const fields = parseFields(value);
  if (fields === undefined) return undefined;
  const publicKey = fields.get("key");
  const type = fields.get("type");
  const location = fields.get("location");
  const handle = fields.get("handle");
  const alias = fields.get("alias");
  // Any text in `trust` is kept and means nothing: `trustOf` reads it.
  const trust = fields.get("trust");
  if (publicKey === undefined || !PUBLIC_KEY.test(publicKey)) return undefined;
  if (type === undefined || !TYPE.test(type) || location === undefined) return undefined;
  if (handle !== undefined && !HANDLE.test(handle)) return undefined;
  if (alias !== undefined && !HANDLE.test(alias)) return undefined;
  return {
    publicKey,
    type,
    location,
    ...(handle === undefined ? {} : { handle }),
    ...(alias === undefined ? {} : { alias }),
    ...(trust === undefined ? {} : { trust }),
    others: [...fields].filter(([name]) => !FIELDS.includes(name)),
  };
}

/**
 * Parses and verifies a profile file. Throws `InvalidFile` if it is
 * malformed, is not signed by its author, or is not signed by `expected`:
 * the public key whose tree it was found in. Throws `NewerFormat` as
 * `readSigned` does.
 */
export async function readProfile(raw: Bytes, expected?: string): Promise<Profile> {
  const file = await readSigned(raw, expected);
  // An item must not pass as a profile.
  if (values(file, "id").length > 0) throw new InvalidFile("this is an item, not a profile");

  const handle = optional(file, "handle");
  if (handle !== undefined && !HANDLE.test(handle)) throw new InvalidFile("bad handle");

  const connections: Connection[] = [];
  for (const value of values(file, "connection")) {
    const connection = parseConnection(value);
    if (connection === undefined) throw new InvalidFile(`bad connection ${JSON.stringify(value)}`);
    if (connections.some((c) => c.publicKey === connection.publicKey)) {
      throw new InvalidFile("connection listed twice");
    }
    connections.push(connection);
  }

  let bio: string;
  try {
    bio = new TextDecoder("utf-8", { fatal: true }).decode(file.body);
  } catch {
    throw new InvalidFile("bio is not valid UTF-8");
  }
  const encryptKey = await encryptKeyIn(file.headers);
  const location = locationIn(file.headers);
  return {
    publicKey: file.author,
    ...(handle === undefined ? {} : { handle }),
    updated: time(one(file, "updated"), "updated"),
    connections,
    bio,
    ...(encryptKey === undefined ? {} : { encryptKey }),
    ...(location === undefined ? {} : { location }),
    others: file.headers.filter((h) => !KNOWN.has(h.key)),
    format: file.format,
  };
}
