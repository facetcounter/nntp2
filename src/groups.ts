/**
 * The groups that the user's messages are in, with the copies of the people
 * in them who are not connections. `src/message.ts` says what a group is.
 * Takes every path as an argument. See "Groups" in the connections skill.
 */
import { copiesIn, type Copy, deleteCopy, fewAtOnce, makeCopy, noteProblem, problemOf, readCopy } from "./copies.ts";
import { followerView } from "./feed.ts";
import { isRepository, unpushedFiles } from "./git.ts";
import type { Item } from "./item.ts";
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

/** The groups, and what is known about the people in them. */
export interface Circle extends GroupSource {
  readonly groups: readonly Group[];
  /** The id of each group that the user does not read. */
  readonly stopped: ReadonlySet<string>;
  /** The copy of each person who is in a group that is read and is not a connection, if there is one. */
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

/** Every group that the user can see, from what is on disk. No network. */
export async function readCircle(source: GroupSource): Promise<Circle> {
  const { meDir, membersDir, encryption, profile, items } = source;
  const stopped = await stoppedGroups(meDir, source.profile.publicKey, encryption);
  const known = await groupsOf(profile.publicKey, items);
  const copies = new Map<string, Copy>();
  if (membersDir !== undefined) {
    await Promise.all(
      strangersIn(source, known, stopped).map(async (key) => {
        const copy = await readCopy(membersDir, key, encryption);
        if (copy !== undefined) copies.set(key, copy);
      }),
    );
  }
  const others = [...copies.values()].flatMap((copy) => copy.items).filter(isMessage);
  return { ...source, stopped, copies, groups: await groupsOf(profile.publicKey, items, others) };
}

/**
 * Where to read someone in a group: for a connection, what the user's profile
 * says. For anyone else, the address of the copy that was made when they were
 * first seen, or, before there is one, the first that the user or a connection gave.
 */
export function locationOf(circle: Circle, publicKey: string): string | undefined {
  const { profile, copies, groups } = circle;
  const line = profile.connections.find((c) => c.publicKey === publicKey);
  if (line !== undefined) return line.location;
  const close = new Set([profile.publicKey, ...profile.connections.map((c) => c.publicKey)]);
  return copies.get(publicKey)?.location ?? firstLocation(publicKey, groups, close);
}

/** Someone's verified profile, from their copy. */
export const profileOf = ({ profiles, copies }: Circle, publicKey: string): Profile | undefined =>
  profiles.get(publicKey) ?? copies.get(publicKey)?.profile;

/**
 * Reads everyone in a group from the network who is not a connection, and
 * then the voters in `motions.read`, and deletes the copies that neither a
 * group nor `motions.keep` needs. It reads no more than `MOST_READ` in all:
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
  const strangers = strangersIn(circle, circle.groups, circle.stopped);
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
    // `problemOf` has why, for the warning on each group or vote they are in.
    await makeCopy(membersDir, key, [location], branch).catch(() => undefined);
  });
  for (const [key] of people.slice(MOST_READ)) {
    noteProblem(membersDir, key, `A fetch reads at most ${MOST_READ} people whom you do not follow.`);
  }
}

/** What to show of each group. */
export function groupViews(circle: Circle): GroupView[] {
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
      messages: reading ? group.messages.map((m) => messageView(m, me, unpublished, sent)) : [],
      warnings: reading ? people.flatMap((person) => warningsOf(circle, person)) : [],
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

function warningsOf(circle: Circle, person: PersonView): string[] {
  const { publicKey, connection } = person;
  const who = personName(person);
  const warnings: string[] = [];
  const problem = connection || circle.membersDir === undefined ? undefined : problemOf(circle.membersDir, publicKey);
  if (problem !== undefined) warnings.push(`${who} could not be read, so newer messages may be missing. ${problem}`);
  const profile = profileOf(circle, publicKey);
  if (profile === undefined) {
    if (warnings.length === 0) warnings.push(`${who} has not been fetched yet, so their messages are not here.`);
  } else if (profile.encryptKey === undefined) {
    warnings.push(
      `${who} has no encryption key, so nothing can be sent here. They have to sign their profile with a newer ` +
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
): MessageView {
  const key = formatRef(latest.key);
  const mine = latest.key.author === me;
  return {
    key,
    author: latest.key.author,
    mine,
    created: earliest.created,
    edited: latest.key.version !== 1,
    ...(latest === earliest ? {} : { updated: latest.created }),
    // Never the body of a change of title, which can say something else than its header.
    text: latest.groupTitle ?? new TextDecoder().decode(latest.body),
    ...(latest.groupTitle === undefined ? {} : { groupTitle: latest.groupTitle }),
    ...(mine && unpublished.has(`${key}.txt`) ? { unpublished: true } : {}),
    ...(mine && sent !== undefined ? { sent: sent(`${me}/${latest.key.id}/`) } : {}),
  };
}
