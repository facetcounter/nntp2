/**
 * Profiles: what a user says about themselves, and who their friends are.
 * A profile is a signed file like an item, but it has no id or version.
 */
import { type Bytes, type Identity, USERID } from "./keys.ts";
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

/**
 * A name a person goes by. It is also used as a directory name, so it must
 * be safe as one: no slashes, no spaces, and no leading dot.
 */
export const HANDLE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** A statement by the profile's owner: "this key is my friend". */
export interface Friend {
  readonly user: string;
  /** The owner's name for this friend, not the friend's own choice. */
  readonly name: string;
  /** Where the friend publishes: a git URL. */
  readonly url: string;
}

export interface Profile {
  readonly user: string;
  /** What the user calls themselves. Anyone can claim any handle. */
  readonly handle?: string;
  /** When this profile was written. A reader prefers the newest it has seen. */
  readonly updated: string;
  readonly friends: readonly Friend[];
  /** Free text about the user. */
  readonly bio: string;
  /**
   * Headers this code does not know, in file order. A newer tool may have
   * written them. Pass them back to `writeProfile` to keep them.
   */
  readonly others: readonly Header[];
}

export interface NewProfile {
  readonly handle?: string;
  /** Defaults to the current time. */
  readonly updated?: string;
  readonly friends?: readonly Friend[];
  readonly bio?: string;
  /** Headers this code does not know, written after the known ones. */
  readonly others?: readonly Header[];
}

/** Headers a profile is read and written with, or must not have. */
const KNOWN = new Set(["nntp2", "author", "handle", "updated", "friend", "id"]);

/** Signs a profile. Returns the file's bytes. */
export async function writeProfile(identity: Identity, profile: NewProfile): Promise<Bytes> {
  const headers: Header[] = [];
  if (profile.handle !== undefined) {
    if (!HANDLE.test(profile.handle)) throw new Error(`bad handle ${JSON.stringify(profile.handle)}`);
    headers.push({ key: "handle", value: profile.handle });
  }
  headers.push({ key: "updated", value: profile.updated ?? now() });
  const seen = new Set<string>();
  for (const friend of profile.friends ?? []) {
    const value = `${friend.user} ${friend.name} ${friend.url}`;
    if (parseFriend(value) === undefined) throw new Error(`bad friend ${JSON.stringify(value)}`);
    if (seen.has(friend.user)) throw new Error(`friend listed twice: ${friend.user}`);
    seen.add(friend.user);
    headers.push({ key: "friend", value });
  }
  for (const header of profile.others ?? []) {
    if (KNOWN.has(header.key)) throw new Error(`"${header.key}" is not an unknown header`);
    headers.push(header);
  }
  return writeSigned(identity, headers, new TextEncoder().encode(profile.bio ?? ""));
}

function parseFriend(value: string): Friend | undefined {
  const [user, name, url, ...extra] = value.split(" ");
  if (user === undefined || name === undefined || url === undefined || extra.length > 0) return undefined;
  if (!USERID.test(user) || !HANDLE.test(name) || url === "" || /\s/.test(url)) return undefined;
  return { user, name, url };
}

/**
 * Parses and verifies a profile file. Throws `InvalidFile` if it is
 * malformed, is not signed by its author, or does not belong to
 * `expectedUser`: the user whose tree it was found in.
 */
export async function readProfile(raw: Bytes, expectedUser?: string): Promise<Profile> {
  const file = parseSigned(raw);
  const user = await verifySigned(file);
  if (expectedUser !== undefined && expectedUser !== user) {
    throw new InvalidFile(`profile is signed by ${user}, not ${expectedUser}`);
  }
  // An item must not pass as a profile.
  if (values(file, "id").length > 0) throw new InvalidFile("this is an item, not a profile");

  const handle = optional(file, "handle");
  if (handle !== undefined && !HANDLE.test(handle)) throw new InvalidFile("bad handle");

  const friends: Friend[] = [];
  for (const value of values(file, "friend")) {
    const friend = parseFriend(value);
    if (friend === undefined) throw new InvalidFile(`bad friend ${JSON.stringify(value)}`);
    if (friends.some((f) => f.user === friend.user)) throw new InvalidFile("friend listed twice");
    friends.push(friend);
  }

  let bio: string;
  try {
    bio = new TextDecoder("utf-8", { fatal: true }).decode(file.body);
  } catch {
    throw new InvalidFile("bio is not valid UTF-8");
  }
  return {
    user,
    ...(handle === undefined ? {} : { handle }),
    updated: time(one(file, "updated"), "updated"),
    friends,
    bio,
    others: file.headers.filter((h) => !KNOWN.has(h.key)),
  };
}
