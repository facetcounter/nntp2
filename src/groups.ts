/**
 * The groups that the user's messages are in, and the private events that the
 * user can see, with the copies of the people in them who are not connections.
 * `src/message.ts` says what a group is, and `src/invited.ts` which events.
 * Takes every path as an argument. See "Groups" and "Events" in the connections skill.
 */
import { copiesIn, type Copy, deleteCopy, fewAtOnce, makeCopy, noteProblem, problemOf, readCopy } from "./copies.ts";
import { followerView, type LinkOf, linksNamed } from "./feed.ts";
import { isRepository, unpushedFiles } from "./git.ts";
import type { Item } from "./item.ts";
import { type Invitation, invitedLocation, invitedStrangers, isStillRead, knownEvents, takenFrom } from "./invited.ts";
import { firstLocation, type Group, type GroupMessage, groupsOf, isMessage } from "./message.ts";
import { personName } from "./privacy.ts";
import type { Profile } from "./profile.ts";
import { formatRef } from "./ref.ts";
import type { Encryption } from "./seal.ts";
import { sentOf } from "./own/host.ts";
import { stoppedGroups } from "./own/stopped.ts";
import { ownChanges } from "./tree.ts";
import type { GroupView, MessageView, PersonView } from "./views.ts";

/** The most people who are not connections to read in one fetch. A message can name 254. */
export const MOST_READ = 100;

/** What the groups are worked out from. */
export interface GroupSource {
  readonly meDir: string;
  /** Absent: nobody who is not a connection is read. */
  readonly membersDir?: string;
  readonly encryption: Encryption;
  readonly profile: Profile;
  /** What the user and their connections wrote, with what is private opened. */
  readonly items: readonly Item[];
  /** Each connection's own profile, by public key. */
  readonly profiles: ReadonlyMap<string, Profile>;
  readonly names: ReadonlyMap<string, string>;
}

/** The groups and the private events, and what is known about the people in them. */
export interface Circle extends GroupSource {
  readonly groups: readonly Group[];
  /** The id of each group that the user does not read. */
  readonly stopped: ReadonlySet<string>;
  /** Every private event that the user can see, the soonest first. */
  readonly events: readonly Invitation[];
  /** Those whose strangers are still read. */
  readonly openEvents: readonly Invitation[];
  /** The answers and the replies of strangers to those, from their copies. */
  readonly invitedItems: readonly Item[];
  /** The copy of each person who is in a group that is read or in an open event and is not a connection, if there is one. */
  readonly copies: ReadonlyMap<string, Copy>;
}

const isConnection = ({ profile }: GroupSource, key: string) => profile.connections.some((c) => c.publicKey === key);

/** Everyone in a group that is read who is not a connection, those of the groups with the latest messages first. */
const strangersIn = (source: GroupSource, groups: readonly Group[], stopped: ReadonlySet<string>): string[] => [
  ...new Set(
    groups
      .filter((group) => !stopped.has(group.id))
      .flatMap((group) => group.people)
      .filter((key) => key !== source.profile.publicKey && !isConnection(source, key)),
  ),
];

/** Every group and every private event that the user can see at `now`, from what is on disk. No network. */
export async function readCircle(source: GroupSource, now = Date.now()): Promise<Circle> {
  const { meDir, membersDir, encryption, profile, items } = source;
  const stopped = await stoppedGroups(meDir, source.profile.publicKey, encryption);
  const known = await groupsOf(profile.publicKey, items);
  const events = knownEvents(profile, items, now);
  const openEvents = events.filter((event) => isStillRead(event, now));
  const inGroups = strangersIn(source, known, stopped);
  const copies = new Map<string, Copy>();
  if (membersDir !== undefined) {
    await Promise.all(
      [...new Set([...inGroups, ...invitedStrangers(profile, openEvents)])].map(async (key) => {
        const copy = await readCopy(membersDir, key, encryption);
        if (copy !== undefined) copies.set(key, copy);
      }),
    );
  }
  // A copy that is here only for an event gives no message.
  const others = inGroups.flatMap((key) => copies.get(key)?.items ?? []).filter(isMessage);
  return {
    ...source,
    stopped,
    copies,
    events,
    openEvents,
    invitedItems: takenFrom(copies, openEvents, items),
    groups: await groupsOf(profile.publicKey, items, others),
  };
}

/**
 * Where to read someone in a group or an event: for a connection, what the user's
 * profile says. For anyone else, the address of the copy that was made when they
 * were first seen, or, before there is one, the first that the user or a
 * connection gave in a message, or else in an event.
 */
export function locationOf(circle: Circle, publicKey: string): string | undefined {
  const { profile, copies, groups, events } = circle;
  const line = profile.connections.find((c) => c.publicKey === publicKey);
  if (line !== undefined) return line.location;
  const close = new Set([profile.publicKey, ...profile.connections.map((c) => c.publicKey)]);
  return (
    copies.get(publicKey)?.location ?? firstLocation(publicKey, groups, close) ?? invitedLocation(publicKey, events)
  );
}

/** Someone's verified profile, from their copy. */
export const profileOf = ({ profiles, copies }: Circle, publicKey: string): Profile | undefined =>
  profiles.get(publicKey) ?? copies.get(publicKey)?.profile;

/**
 * Reads everyone in a group from the network who is not a connection, then those
 * in an open event, the soonest first, and then the voters in `motions.read`,
 * and deletes the copies that no group, no open event and not `motions.keep` needs. It reads no more than `MOST_READ` in all:
 * one person must not be able to keep the user's computer busy.
 */
export async function pullMembers(
  circle: Circle,
  membersDir: string,
  branch?: string,
  motions: { readonly read: ReadonlyMap<string, string>; readonly keep: ReadonlySet<string> } = {
    read: new Map(),
    keep: new Set(),
  },
): Promise<void> {
  const strangers = [
    ...new Set([
      ...strangersIn(circle, circle.groups, circle.stopped),
      ...invitedStrangers(circle.profile, circle.openEvents),
    ]),
  ];
  const needed = new Set([...strangers, ...motions.keep]);
  for (const key of await copiesIn(membersDir)) if (!needed.has(key)) await deleteCopy(membersDir, key);
  const reading = [
    ...strangers.map((key) => [key, locationOf(circle, key)] as const),
    ...[...motions.read].filter(([key]) => !strangers.includes(key)),
  ];
  await readStrangers(membersDir, reading, branch);
}

/**
 * Makes or updates the copy of each of `people`, at most `MOST_READ`, from the
 * address beside them, and notes why for each that was not read.
 */
export async function readStrangers(
  membersDir: string,
  people: readonly (readonly [string, string | undefined])[],
  branch?: string,
): Promise<void> {
  await fewAtOnce(people.slice(0, MOST_READ), async ([key, location]) => {
    if (location === undefined) return;
    // `problemOf` has why, for the warning on each group, event or vote they are in.
    await makeCopy(membersDir, key, [location], branch).catch(() => undefined);
  });
  for (const [key] of people.slice(MOST_READ)) {
    noteProblem(membersDir, key, `A fetch reads at most ${MOST_READ} people whom you do not follow.`);
  }
}

/** What to show of each group. `linkOf` says what a link in a message names, as `linkViews` gives it. */
export function groupViews(circle: Circle, linkOf: LinkOf): GroupView[] {
  const me = circle.profile.publicKey;
  const unpublished = unpublishedPaths(circle.meDir, me);
  const sent = sentOf(circle.meDir, me);
  return circle.groups.map((group) => {
    const reading = !circle.stopped.has(group.id);
    const people = peopleOf(circle, group.people);
    return {
      id: group.id,
      people,
      ...(group.title === undefined ? {} : { title: group.title }),
      reading,
      messages: reading ? group.messages.map((m) => messageView(m, me, unpublished, sent, linkOf)) : [],
      warnings: reading ? people.flatMap((person) => warningsOf(circle, person, IN_GROUP)) : [],
    };
  });
}

/** Everyone of `keys` but the user, in the order of their names. */
export function peopleOf(circle: Circle, keys: readonly string[]): PersonView[] {
  const { profile, names } = circle;
  const person = (publicKey: string): PersonView => {
    const name = names.get(publicKey);
    const followed = name === undefined ? followerOf(circle, publicKey) : undefined;
    const connection = isConnection(circle, publicKey);
    const location = connection ? undefined : locationOf(circle, publicKey);
    return {
      publicKey,
      ...(name === undefined ? {} : { name }),
      ...(followed === undefined ? {} : { followed }),
      connection,
      ...(location === undefined ? {} : { location }),
    };
  };
  return keys
    .filter((key) => key !== profile.publicKey)
    .map(person)
    .sort((a, b) => personName(a).localeCompare(personName(b), "en") || (a.publicKey < b.publicKey ? -1 : 1));
}

/** The first connection, in the order of the user's profile, who has a name for `publicKey`. */
function followerOf({ profile, profiles, names }: GroupSource, publicKey: string) {
  for (const { publicKey: follower } of profile.connections) {
    const line = profiles.get(follower)?.connections.find((c) => c.publicKey === publicKey);
    if (line?.handle !== undefined || line?.alias !== undefined) return followerView(follower, line, names);
  }
  return undefined;
}

/** What it means that someone was not read, by where they are. */
interface Missing {
  readonly unread: string;
  readonly unfetched: string;
  readonly noKey: string;
}

const IN_GROUP: Missing = {
  unread: "newer messages may be missing",
  unfetched: "their messages are not here",
  noKey: "nothing can be sent here",
};

const IN_EVENT: Missing = {
  unread: "a newer answer or reply may be missing",
  unfetched: "what they wrote here is not shown",
  noKey: "nothing you write here reaches them",
};

/** What stops the user from seeing every answer to the private event `id`, or from reaching everyone with theirs. */
export function eventWarnings(circle: Circle, id: string): string[] {
  const event = circle.events.find((known) => known.id === id);
  if (event === undefined) return [];
  const people = peopleOf(circle, event.people);
  if (circle.openEvents.includes(event)) return people.flatMap((person) => warningsOf(circle, person, IN_EVENT));
  const strangers = people.filter((person) => !person.connection);
  if (strangers.length === 0) return [];
  const who = new Intl.ListFormat("en").format(strangers.map(personName));
  return [
    `This was over more than 30 days ago, so what people you do not follow wrote here is not shown any more: ${who}. What you and your connections wrote stays.`,
  ];
}

function warningsOf(circle: Circle, person: PersonView, missing: Missing): string[] {
  const { publicKey, connection } = person;
  const who = personName(person);
  const warnings: string[] = [];
  const problem = connection || circle.membersDir === undefined ? undefined : problemOf(circle.membersDir, publicKey);
  if (problem !== undefined) warnings.push(`${who} could not be read, so ${missing.unread}. ${problem}`);
  const profile = profileOf(circle, publicKey);
  if (profile === undefined) {
    if (warnings.length === 0) warnings.push(`${who} has not been fetched yet, so ${missing.unfetched}.`);
  } else if (profile.encryptKey === undefined) {
    warnings.push(
      `${who} has no encryption key, so ${missing.noKey}. They have to sign their profile with a newer ` +
        "version of nntp2, and publish it.",
    );
  }
  if (circle.copies.get(publicKey)?.newer === true) {
    warnings.push(`${who} publishes with a newer version of nntp2. Update nntp2 to read everything.`);
  }
  return warnings;
}

/** The path of each item of the user's that is saved or committed, and not pushed. */
function unpublishedPaths(meDir: string, publicKey: string): ReadonlySet<string> {
  if (!isRepository(meDir)) return new Set();
  return new Set([
    ...ownChanges(meDir, [publicKey]).map((c) => c.path),
    ...unpushedFiles(meDir).flatMap((files) => files.map((f) => f.path)),
  ]);
}

function messageView(
  { latest, earliest }: GroupMessage,
  me: string,
  unpublished: ReadonlySet<string>,
  sent: ReturnType<typeof sentOf>,
  linkOf: LinkOf,
): MessageView {
  const key = formatRef(latest.key);
  const mine = latest.key.author === me;
  // Never the body of a change of title, which can say something else than its header.
  const text = latest.groupTitle ?? new TextDecoder().decode(latest.body);
  const links = latest.groupTitle === undefined ? linksNamed(text, linkOf, true) : [];
  return {
    key,
    author: latest.key.author,
    mine,
    created: earliest.created,
    edited: latest.key.version !== 1,
    ...(latest === earliest ? {} : { updated: latest.created }),
    text,
    ...(links.length === 0 ? {} : { links }),
    tags: latest.tags,
    ...(latest.groupTitle === undefined ? {} : { groupTitle: latest.groupTitle }),
    ...(latest.partly === undefined ? {} : { partly: latest.partly }),
    ...(mine && unpublished.has(`${key}.txt`) ? { unpublished: true } : {}),
    ...(mine && sent !== undefined ? { sent: sent(`${me}/${latest.key.id}/`) } : {}),
  };
}
