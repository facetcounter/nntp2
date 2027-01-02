/** Who can read something private: choosing them, and keeping an answer to it among them. */
import path from "node:path";
import { contentKey, feedNames } from "../feed.ts";
import { type Circle, peopleOf, profileOf } from "../groups.ts";
import type { Item, NewItem } from "../item.ts";
import type { Identity } from "../keys.ts";
import { linksIn } from "../links.ts";
import { personName } from "../privacy.ts";
import { audienceOf, isSealed, type Reader } from "../private.ts";
import { isMessage } from "../message.ts";
import { connectionsCalled, type Profile } from "../profile.ts";
import { parseRef, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { readContent, readProfiles, readVersions } from "../tree.ts";
import { underEvents } from "../underevents.ts";
import { circleWith, inFeed, type Library, readLibrary, votingItems } from "./feed.ts";
import { type Paths, Refused, WrongInput } from "./verb.ts";

/** Who can read what is about to be signed, and what the user should know about that. */
export interface Readers {
  /** Absent: it is public. */
  readonly readers?: readonly Reader[];
  /** For a response to a private event, or to something under one: that event. */
  readonly underEvent?: Ref;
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
 * Checks the links to items in a text that is about to be signed. `readers` are
 * who can read it, and undefined when it is public. A public one with a link to
 * an item that is on disk and private is refused. Of a private one the result
 * says who cannot open what it links to, as far as the user can know: that of an
 * item of their own, and of a message. See "Links to items" in docs/format.md.
 */
export async function refuseLinks(
  paths: Paths,
  user: User,
  text: string,
  readers: readonly Pick<Reader, "publicKey">[] | undefined,
): Promise<string[]> {
  const links = linksIn(text);
  const me = user.profile.publicKey;
  const leftOut = new Set<string>();
  for (const link of links) {
    const { read, grouped } = await versionsHere(paths, user, link);
    const versions = [...read, ...grouped];
    if (readers === undefined) {
      if (versions.some((item) => isSealed(item) || item.to !== undefined)) {
        const written = text.slice(link.start, link.end);
        throw new WrongInput(`something public cannot have a link to something private. Take out ${written}`);
      }
      continue;
    }
    const opened = versions.filter((item) => item.to !== undefined);
    const isKnown = opened.some((item) => item.key.author === me || isMessage(item));
    if (!isKnown) continue;
    // Someone who was left out of the latest version still opens the one before.
    const canOpen = new Set(opened.flatMap((item) => [item.key.author, ...item.to!]));
    for (const { publicKey } of readers) {
      if (publicKey !== me && !canOpen.has(publicKey)) leftOut.add(publicKey);
    }
  }
  if (leftOut.size === 0) return [];
  const circle = await circleWith(paths, await readLibrary(paths));
  const names = new Intl.ListFormat("en").format(peopleOf(circle, [...leftOut]).map(personName));
  const what = new Set(links.map(contentKey)).size === 1 ? "what this links to" : "everything that this links to";
  return [`${names} cannot open ${what}.`];
}

/** What the user has, with what the copies of the people of private events and of voters hold, and their circle. */
async function everythingHere(paths: Paths): Promise<{ items: Item[]; circle: Circle; library: Library }> {
  const library = await readLibrary(paths);
  const circle = await circleWith(paths, library);
  return {
    items: [...(await votingItems(paths, library)), ...library.sealed, ...circle.invitedItems],
    circle,
    library,
  };
}

/**
 * Who can read an answer to the content `ref` names, or an edit of it. The
 * same people, if it is private: its `ref` would show everyone else what it
 * answers. For a private event and what is under it, the encryption key of
 * someone invited to it whom the user does not follow comes from the copy of
 * them, if there is one, as `keyEvent` in src/underevents.ts allows.
 * For anyone else only a connection's key is taken. Refuses when it is private
 * and does not open for the user, when it is a message, which nothing answers,
 * and when it, or the version that `ref` names, is not here: it can have been private, with nothing here to say so.
 */
export async function sameReaders(paths: Paths, user: User, ref: Ref): Promise<Readers> {
  const { profile } = user;
  const { publicKey, connections } = profile;
  const { read: versions, grouped } = await versionsHere(paths, user, ref);
  // A message by someone who is not a connection is in the copy for groups, and an answer to it would be public.
  if ([...versions, ...grouped].some(isMessage)) {
    throw new Refused("a message cannot be answered. Send another to the same group.");
  }
  // A reply by someone invited to the same event is in the copy for groups too, and is private.
  const here = [...versions, ...grouped];
  if (here.length === 0) {
    // What a check or a lookup found is in no copy of these, and is on the page.
    const found = await inFeed(paths, ref);
    if (found === undefined) {
      throw new Refused(
        "that is not here, so nntp2 cannot tell who may read an answer to it, and nothing was signed. Fetch your " +
          "connections. If you do not follow its author, look them up, follow them and fetch.",
      );
    }
    here.push(found);
  }
  if (ref.version !== undefined && !here.some((item) => item.key.version === ref.version)) {
    throw new Refused(
      `version ${ref.version} of that is not here, and nothing was signed. The latest here is version ` +
        `${Math.max(...here.map((item) => item.key.version))}. Fetch, or answer one that is here.`,
    );
  }
  const opened = here.filter((item): item is Item & { to: readonly string[] } => item.to !== undefined).at(-1);
  if (opened === undefined) {
    if (here.some(isSealed)) throw new Refused("that is private, and your key does not open it");
    return PUBLIC;
  }
  const profiles = await readProfiles(paths.connectionsDir, connections);
  const { items, circle, library } = await everythingHere(paths);
  const id = contentKey(ref);
  const { under, elsewhere, people, keyEvent } = underEvents(
    items,
    publicKey,
    library.options.connections ?? new Set(),
  );
  const invited = people.get(keyEvent(id, publicKey) ?? "");
  const audience = audienceOf(
    opened,
    publicKey,
    (key) => profiles.get(key)?.encryptKey ?? (invited?.has(key) ? profileOf(circle, key)?.encryptKey : undefined),
  );
  const leftOut = peopleOf(circle, audience.leftOut).map(personName);
  const event = under.get(id);
  // Nobody outside the event learns of it, and a reader would not take it from them.
  const isAmongThem = (of: string) => audience.readers.every((reader) => people.get(of)!.has(reader.publicKey));
  // One that is not here is passed on as the item that is answered has it.
  const named = event === undefined ? elsewhere.get(id) : isAmongThem(event) ? event : undefined;
  return {
    readers: audience.readers,
    ...(named === undefined ? {} : { underEvent: parseRef(named)! }),
    leftOut,
    notes: [
      ...(leftOut.length === 0
        ? []
        : [`Left out, because you do not have their encryption key: ${leftOut.join(", ")}.`]),
      ...(await ownKeyNotes(user)),
    ],
  };
}

/** The part of a verb's result that has `notes`, if there are any. */
export const withNotes = (...notes: readonly string[]): { notes?: readonly string[] } =>
  notes.length === 0 ? {} : { notes };

/** The same, for who can read what was signed. */
export const notesOf = ({ notes }: Readers): { notes?: readonly string[] } => withNotes(...notes);

/** The part of a new item that says who can read it. */
export const readersOf = ({ readers }: Readers): { readers?: readonly Reader[] } =>
  readers === undefined ? {} : { readers };

/** The part of a new reply or reaction that says who can read it, and which private event it is under. */
export const responseOf = (who: Readers): Pick<NewItem, "readers" | "underEvent"> => ({
  ...readersOf(who),
  ...(who.underEvent === undefined ? {} : { underEvent: who.underEvent }),
});
