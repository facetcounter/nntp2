/**
 * What is under a private event, also where something in between is not here.
 * Takes everything as an argument, and is used for the feed and for whatever signs a response. No Node code.
 */
import { isAcknowledgement } from "./acknowledgement.ts";
import { isAnswer } from "./answer.ts";
import { isResult, isVote } from "./ballot.ts";
import { isEvent, peopleOfEvent } from "./events.ts";
import { isReaction, type Item } from "./item.ts";
import { isMessage } from "./message.ts";
import { isSealed } from "./private.ts";
import { formatRef, type Ref } from "./ref.ts";
import { isTrustmark } from "./trustmark.ts";

const idOf = ({ author, id }: Ref): string => formatRef({ author, id });

/** Where private responses belong. Each piece of content is `<public key>/<contentid>`. */
export interface Places {
  /** The event that each is under, at any depth, and for an event itself that event. */
  readonly under: ReadonlyMap<string, string>;
  /** Those of `under` that answer something that is not here, by the event that their own header names. */
  readonly placed: ReadonlyMap<string, string>;
  /** What is under a private event that is not here, by that event. It belongs in no other list. */
  readonly elsewhere: ReadonlyMap<string, string>;
  /** The people of each event. */
  readonly people: ReadonlyMap<string, ReadonlySet<string>>;
  /**
   * The event that decides whose encryption key may come from a copy, for a
   * response to `id`, or an edit of it by its author `me`. None for anything
   * else. Never use a copy's key for someone who is not in `people` of it.
   */
  readonly keyEvent: (id: string, me: string) => string | undefined;
}

/** The people of each private event in `items` that `me` can see, by its `<public key>/<contentid>`. */
function eventsIn(items: Iterable<Item>, me: string, connections: ReadonlySet<string>): Map<string, Set<string>> {
  const events = new Map<string, Set<string>>();
  for (const [id, item] of latestIn(items)) {
    if (item.to === undefined || !isEvent(item)) continue;
    const people = new Set(peopleOfEvent({ key: item.key, to: item.to }));
    if (people.has(me) && (item.key.author === me || connections.has(item.key.author))) events.set(id, people);
  }
  return events;
}

/** The latest version of everything that opens for the user. */
function latestIn(items: Iterable<Item>): Map<string, Item> {
  const latest = new Map<string, Item>();
  for (const item of items) {
    const id = idOf(item.key);
    if (!isSealed(item) && item.key.version > (latest.get(id)?.key.version ?? 0)) latest.set(id, item);
  }
  return latest;
}

/** As `placesIn`, for every private event in `items` that `me` can see. */
export const underEvents = (items: readonly Item[], me: string, connections: ReadonlySet<string>): Places =>
  placesIn(items, eventsIn(items, me, connections));

/**
 * Where the private responses in `items` belong, with `events` as the people of
 * each event. What a response answers decides, when that is here. When it is
 * not, such as the reply of someone whose copy was deleted 30 days after the
 * event, the event that the response names decides. That is its author's claim,
 * so it counts only when everyone who can read the response is among the
 * people of the event. See "Threads" in docs/format.md.
 */
export function placesIn(items: Iterable<Item>, events: ReadonlyMap<string, ReadonlySet<string>>): Places {
  const latest = latestIn(items);
  const children = new Map<string, string[]>();
  const under = new Map<string, string>([...events.keys()].map((id) => [id, id]));
  const placed = new Map<string, string>();
  const elsewhere = new Map<string, string>();
  /** Whether everyone who can read `item` is among the people of `event`. */
  const areInvited = (event: string, { key, to = [] }: Item): boolean => {
    const people = events.get(event);
    return people !== undefined && [key.author, ...to].every((one) => people.has(one));
  };
  for (const [id, item] of latest) {
    const { to, refs, underEvent } = item;
    if (refs.length === 0 || isMessage(item) || isVote(item) || isResult(item)) continue;
    const target = idOf(refs[0]!);
    if (latest.has(target)) {
      children.set(target, [...(children.get(target) ?? []), id]);
      continue;
    }
    if (to === undefined || underEvent === undefined) continue;
    const event = idOf(underEvent);
    const named = latest.get(event);
    if (events.has(event)) {
      if (areInvited(event, item)) placed.set(id, event);
    } else if (named === undefined || (named.to !== undefined && isEvent(named))) elsewhere.set(id, event);
  }
  /** What leads to an event through items that are here, with no `thread` that counts. */
  const led = new Map(under);
  for (const [id, event] of placed) under.set(id, event);
  // A loop closes where something is found already.
  for (const found of [led, under, elsewhere]) {
    for (const [id, event] of found) {
      const item = latest.get(id);
      // Nothing shows under one of these.
      if (item !== undefined && [isAnswer, isAcknowledgement, isTrustmark, isReaction].some((is) => is(item))) continue;
      for (const child of children.get(id) ?? []) if (!found.has(child)) found.set(child, event);
    }
  }
  const keyEvent = (id: string, me: string): string | undefined => {
    const item = latest.get(id);
    if (item === undefined || events.has(id)) return events.has(id) ? id : undefined;
    // For the user's own, only what they said themselves. Where an item is can change with a new version of
    // someone else's, whose `ref` and `thread` are claims, and would choose who gets the user's edit.
    const isOwn = item.key.author === me;
    const event = isOwn ? item.underEvent && idOf(item.underEvent) : under.get(id);
    return event !== undefined && ((!isOwn && led.has(id)) || areInvited(event, item)) ? event : undefined;
  };
  return { under, placed, elsewhere, people: events, keyEvent };
}
