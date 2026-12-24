/** Who can read something private: choosing them, and keeping an answer to it among them. */
import path from "node:path";
import { feedNames } from "../feed.ts";
import type { Item } from "../item.ts";
import type { Identity } from "../keys.ts";
import { linksIn } from "../links.ts";
import { audienceOf, isSealed, type Reader } from "../private.ts";
import { isMessage } from "../message.ts";
import { connectionsCalled, type Profile } from "../profile.ts";
import type { Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { readContent, readProfiles, readVersions } from "../tree.ts";
import { type Paths, Refused, WrongInput } from "./verb.ts";

/** Who can read what is about to be signed, and what the user should know about that. */
export interface Readers {
  /** Absent: it is public. */
  readonly readers?: readonly Reader[];
  /** What to call each person it should reach and cannot. */
  readonly leftOut: readonly string[];
  readonly notes: readonly string[];
}

const PUBLIC: Readers = { leftOut: [], notes: [] };

type User = { readonly identity: Identity; readonly profile: Profile };

export const nameOf = (profile: Profile, publicKey: string) =>
  feedNames(profile).get(publicKey) ?? `${publicKey.slice(0, 16)}…`;

/** What to say when nobody could answer privately: the key they would need is not in the user's profile. */
export async function ownKeyNotes({ identity, profile }: User): Promise<string[]> {
  const { encryptKey } = await encryptionOf(identity);
  return profile.encryptKey === encryptKey
    ? []
    : [
        "Nobody can write to you privately yet, not even to answer this. " +
          `Sign your profile again on the Profile page or with "nntp2 identity set", and publish it.`,
      ];
}

/** The connections that `to` names, each by its name or its public key. Refuses one that nothing can be sealed to. */
export async function chosenReaders(paths: Paths, user: User, to: readonly string[]): Promise<Readers> {
  const { profile } = user;
  const profiles = await readProfiles(paths.connectionsDir, profile.connections);
  const readers = new Map<string, Reader>();
  const notes: string[] = [];
  for (const who of to) {
    const found = connectionsCalled(profile.connections, who);
    if (found.length === 0) throw new Refused(`you have no connection called ${who}`);
    if (found.length > 1) throw new Refused(`${found.length} connections are called ${who}. Give a public key.`);
    const { publicKey } = found[0]!;
    if (readers.has(publicKey)) continue;
    const name = nameOf(profile, publicKey);
    const theirs = profiles.get(publicKey);
    if (theirs?.encryptKey === undefined) {
      throw new Refused(
        `${name} cannot be sent anything private yet. They have to sign their profile with a newer version of nntp2, ` +
          "and publish it, and you have to fetch it.",
      );
    }
    readers.set(publicKey, { publicKey, encryptKey: theirs.encryptKey });
    if (!theirs.connections.some((c) => c.publicKey === profile.publicKey)) {
      notes.push(`${name} does not have you as a connection, so they will not see this until they add you.`);
    }
  }
  return { readers: [...readers.values()], leftOut: [], notes: [...notes, ...(await ownKeyNotes(user))] };
}

/**
 * Every version on disk of the content `ref` names, oldest first: `read` in
 * your tree or a connection's copy, or else `grouped` in a copy for groups.
 */
async function versionsHere(
  paths: Paths,
  { identity, profile }: User,
  ref: Ref,
): Promise<{ read: Item[]; grouped: Item[] }> {
  const { meDir, connectionsDir, membersDir } = paths;
  const encryption = await encryptionOf(identity);
  const { publicKey, connections } = profile;
  const read = await readContent(ref, meDir, publicKey, connectionsDir, connections, encryption);
  if (read.length > 0 || membersDir === undefined) return { read, grouped: [] };
  return { read, grouped: await readVersions(path.join(membersDir, ref.author), ref, encryption) };
}

/**
 * Refuses a text with a link to an item when what it is for is private, and one
 * with a link to an item that is on disk and private. See "Links to items" in docs/format.md.
 */
export async function refuseLinks(paths: Paths, user: User, text: string, isPrivate: boolean): Promise<void> {
  for (const link of linksIn(text)) {
    const written = text.slice(link.start, link.end);
    if (isPrivate) {
      throw new WrongInput(`something private cannot have a link to an item yet. Take out ${written}`);
    }
    const { read, grouped } = await versionsHere(paths, user, link);
    if ([...read, ...grouped].some((item) => isSealed(item) || item.to !== undefined)) {
      throw new WrongInput(`a link cannot be to something private. Take out ${written}`);
    }
  }
}

/**
 * Who can read an answer to the content `ref` names, or an edit of it. The
 * same people, if it is private: its `ref` would show everyone else what it
 * answers. Refuses when it is private and does not open for the user, and when
 * it is a message, which nothing answers.
 */
export async function sameReaders(paths: Paths, user: User, ref: Ref): Promise<Readers> {
  const { profile } = user;
  const { publicKey, connections } = profile;
  const { read: versions, grouped } = await versionsHere(paths, user, ref);
  // A message by someone who is not a connection is in the copy for groups, and an answer to it would be public.
  if ([...versions, ...grouped].some(isMessage)) {
    throw new Refused("a message cannot be answered. Send another to the same group.");
  }
  const opened = versions.filter((item): item is Item & { to: readonly string[] } => item.to !== undefined).at(-1);
  if (opened === undefined) {
    if (versions.some(isSealed)) throw new Refused("that is private, and your key does not open it");
    return PUBLIC;
  }
  const profiles = await readProfiles(paths.connectionsDir, connections);
  const audience = audienceOf(opened, publicKey, (key) => profiles.get(key)?.encryptKey);
  const leftOut = audience.leftOut.map((key) => nameOf(profile, key));
  return {
    readers: audience.readers,
    leftOut,
    notes: [
      ...(leftOut.length === 0
        ? []
        : [`Left out, because you do not have their encryption key: ${leftOut.join(", ")}.`]),
      ...(await ownKeyNotes(user)),
    ],
  };
}

/** The part of a verb's result that says who can read what it signed. */
export const notesOf = ({ notes }: Readers): { notes?: readonly string[] } => (notes.length === 0 ? {} : { notes });

/** The part of a new item that says who can read it. */
export const readersOf = ({ readers }: Readers): { readers?: readonly Reader[] } =>
  readers === undefined ? {} : { readers };
