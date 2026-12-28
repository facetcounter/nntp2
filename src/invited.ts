/**
 * The private events that the user can see, and the people invited to them who
 * are not connections: whom to read, and what to take from their copies. Takes
 * nothing from disk or the network itself. See "Events" in the connections skill.
 */
import { isAcknowledgement } from "./acknowledgement.ts";
import { isAnswer } from "./answer.ts";
import type { Copy } from "./copies.ts";
import { eventState, inOrder, isEvent, peopleOfEvent } from "./events.ts";
import { contentKey } from "./feed.ts";
import { isSealed } from "./private.ts";
import { isReaction, type Item } from "./item.ts";
import { READ_FOR } from "./motions.ts";
import type { Profile } from "./profile.ts";
import { isTrustmark } from "./trustmark.ts";
import { placesIn } from "./underevents.ts";

/** A private event that the user is one of the people of. */
export interface Invitation {
  /** `<public key>/<contentid>`. */
  readonly id: string;
  /** The public key of its author and of everyone invited, the user among them. */
  readonly people: readonly string[];
  readonly latest: Item;
  readonly earliest: Item;
}

const closeTo = (profile: Profile): Set<string> =>
  new Set([profile.publicKey, ...profile.connections.map((c) => c.publicKey)]);

/**
 * Every private event in `items` that has the user among its people: those to
 * come first, the soonest first. `items` is what the user and their connections
 * wrote. Only those make an event known: a stranger could otherwise invite the
 * user, and choose addresses for the user's computer to read.
 */
export function knownEvents(profile: Profile, items: readonly Item[], now: number): Invitation[] {
  const close = closeTo(profile);
  const byContent = new Map<string, { latest: Item; earliest: Item }>();
  for (const item of items) {
    if (isSealed(item) || !close.has(item.key.author)) continue;
    const id = contentKey(item.key);
    const seen = byContent.get(id) ?? { latest: item, earliest: item };
    byContent.set(id, {
      latest: item.key.version > seen.latest.key.version ? item : seen.latest,
      earliest: item.key.version < seen.earliest.key.version ? item : seen.earliest,
    });
  }
  return [...byContent]
    .flatMap(([id, { latest, earliest }]) => {
      const { key, to, when, ends, cancelled } = latest;
      if (to === undefined || when === undefined || !isEvent(latest)) return [];
      const people = peopleOfEvent({ key, to });
      if (!people.includes(profile.publicKey)) return [];
      const placed = { id, when, created: earliest.created, state: eventState({ when, ends, cancelled }, now) };
      return [{ placed, event: { id, people, latest, earliest } }];
    })
    .sort((a, b) => inOrder(a.placed, b.placed))
    .map(({ event }) => event);
}

/** Whether the strangers of an event are still read: until 30 days after it is over, also when it was cancelled. */
export const isStillRead = ({ latest: { when, ends } }: Invitation, now: number): boolean =>
  now <= Date.parse(ends ?? when!) + READ_FOR;

/** The people of `events` who are neither the user nor a connection, those of the first event first. */
export function invitedStrangers(profile: Profile, events: readonly Invitation[]): string[] {
  const close = closeTo(profile);
  return [...new Set(events.flatMap((event) => event.people).filter((key) => !close.has(key)))];
}

/** Where `events` say that `publicKey` publishes: what the one that was made first says. */
export function invitedLocation(publicKey: string, events: readonly Invitation[]): string | undefined {
  const byAge = events.toSorted(
    (a, b) => Date.parse(a.earliest.created) - Date.parse(b.earliest.created) || (a.id < b.id ? -1 : 1),
  );
  for (const { earliest, latest } of byAge) {
    const member = [...(earliest.members ?? []), ...(latest.members ?? [])].find((m) => m.publicKey === publicKey);
    if (member !== undefined) return member.location;
  }
  return undefined;
}

/**
 * What the copies of strangers hold on `events`: the private answers to one, and
 * the private replies under it at any depth, each by one of its people. Nothing
 * else in a copy is for the user. `items` is what the user and their
 * connections wrote, which a reply can be under.
 */
export function takenFrom(
  copies: ReadonlyMap<string, Copy>,
  events: readonly Invitation[],
  items: readonly Item[],
): Item[] {
  return events.flatMap(({ id, people }) => {
    const theirs = people.flatMap((key) => copies.get(key)?.items ?? []).filter((item) => item.to !== undefined);
    const answers = theirs.filter((item) => isAnswer(item) && contentKey(item.refs[0]!) === id);
    const { under } = placesIn([...items, ...theirs], new Map([[id, new Set(people)]]));
    const replies = theirs.filter(
      (item) =>
        under.get(contentKey(item.key)) === id &&
        ![isAnswer, isReaction, isAcknowledgement, isTrustmark].some((is) => is(item)),
    );
    return [...answers, ...replies];
  });
}
