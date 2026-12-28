/**
 * Messages: what one person sends to a fixed list of people, and the groups
 * they make. A group is everyone who wrote or was sent a message, and nothing
 * but its messages says that it exists. See "Messages" in docs/format.md.
 * No Node code, so the browser reader can use it too.
 */
import type { Item } from "./item.ts";
import { type Bytes, PUBLIC_KEY, toHex } from "./keys.ts";
import { titleLength } from "./offers.ts";
import { formatFields, parseFields } from "./profile.ts";
import { formatRef } from "./ref.ts";
import { InvalidFile } from "./signed.ts";

/** The `type` of a message. It is only ever inside a private item. */
export const MESSAGE_TYPE = "application/x-nntp2-message";

/** Whether an item's type is the message type, ignoring case and parameters. */
export function isMessage(item: { readonly type: string }): boolean {
  return item.type.split(";")[0]!.trim().toLowerCase() === MESSAGE_TYPE;
}

/** Where one person in a group, or invited to a private event, publishes, as the author of the item says. */
export interface Member {
  readonly publicKey: string;
  /** A git URL. It is a claim, and a stranger may have made it. */
  readonly location: string;
}

/** The value of a `member` header. */
export const formatMember = ({ publicKey, location }: Member): string =>
  formatFields([
    ["key", publicKey],
    ["location", location],
  ]);

/** Parses the value of a `member` header. Returns undefined if it is malformed. */
export function parseMember(value: string): Member | undefined {
  const fields = parseFields(value);
  const publicKey = fields?.get("key");
  const location = fields?.get("location");
  if (publicKey === undefined || !PUBLIC_KEY.test(publicKey) || location === undefined) return undefined;
  return { publicKey, location };
}

/** The most characters a title of a group may have, once the white space at its ends is taken off. */
export const MAX_GROUP_TITLE = 80;

/** Why `title` cannot be the title of a group, or `undefined` when it can. A reader ignores one that cannot. */
export function groupTitleProblem(title: string): string | undefined {
  const text = title.trim();
  if (text === "") return "the title is empty. Write one.";
  if (/\p{Cc}/u.test(text)) return "the title of a group is one line, with no control characters";
  if (titleLength(text) > MAX_GROUP_TITLE) return `the title of a group has at most ${MAX_GROUP_TITLE} characters`;
  return undefined;
}

/**
 * The title that a message gives its group, from the values of its
 * `group-title` headers. Undefined when there is none, and when it is
 * malformed or there twice: the message is then an ordinary one.
 */
export function groupTitleIn(values: readonly string[]): string | undefined {
  const [title] = values;
  if (values.length !== 1 || title === undefined || groupTitleProblem(title) !== undefined) return undefined;
  return title.trim();
}

/**
 * Who is where, from the values of the `member` headers of a private item.
 * Throws `InvalidFile` unless it is for at least one other person, and there is
 * one for its author and one for each `to`, and for nobody else. `what` is what
 * to call the item, such as "a message".
 */
export function checkMembers(
  what: string,
  author: string,
  to: readonly string[],
  values: readonly string[],
): readonly Member[] {
  if (to.length === 0) throw new InvalidFile(`${what} is for at least one other person`);
  const members = values.map((value) => {
    const member = parseMember(value);
    if (member === undefined) throw new InvalidFile('bad "member" header');
    return member;
  });
  const people = new Set([author, ...to]);
  const named = new Set(members.map((m) => m.publicKey));
  if (members.length !== people.size || named.size !== people.size || [...people].some((key) => !named.has(key))) {
    throw new InvalidFile(`${what} has one "member" for its author and for each "to", and no other`);
  }
  return members;
}

/**
 * Throws `InvalidFile` unless a message keeps the rules of the format, and
 * gives who is where. `to` is undefined for an item that is not private, and
 * `members` has the values of the `member` headers.
 */
export function checkMessage(message: {
  readonly author: string;
  readonly to: readonly string[] | undefined;
  readonly title?: string | undefined;
  readonly refs: readonly unknown[];
  readonly files: readonly string[];
  readonly members: readonly string[];
  readonly body: Bytes;
}): readonly Member[] {
  const { author, to } = message;
  if (to === undefined) throw new InvalidFile("a message is private");
  if (message.title !== undefined) throw new InvalidFile("a message has no title");
  if (message.refs.length > 0) throw new InvalidFile("a message has no ref");
  if (message.files.length > 0) throw new InvalidFile("a message has no file");
  const members = checkMembers("a message", author, to, message.members);
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(message.body);
  } catch {
    throw new InvalidFile("a message's body is not UTF-8");
  }
  return members;
}

/** The id of the group of `people`, in any order. It is never published. */
export async function groupId(people: Iterable<string>): Promise<string> {
  const text = [...new Set(people)].sort().join("\n");
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

/** One message: the highest and the lowest version of it that is here. */
export interface GroupMessage {
  readonly latest: Item;
  /** Its time is the message's place in the list. */
  readonly earliest: Item;
}

export interface Group {
  readonly id: string;
  /** The public key of everyone in it, the user too, sorted. */
  readonly people: readonly string[];
  /** What the latest change of its title says. Absent when no message here changes it. */
  readonly title?: string;
  /** The oldest first. */
  readonly messages: readonly GroupMessage[];
}

/**
 * The groups that `me` can see, the one with the latest message first.
 *
 * `close` is what the user and their connections wrote: a message there makes
 * its group known. `others` is what anyone else wrote, and counts only in a
 * group that is known already, so that a stranger in one group cannot put the
 * user in another. Anything but a message is ignored, and so is one whose
 * group does not have the user: its author gave them a slot and did not say so.
 */
export async function groupsOf(me: string, close: readonly Item[], others: readonly Item[] = []): Promise<Group[]> {
  const groups = new Map<string, { people: readonly string[]; messages: GroupMessage[] }>();
  const add = (message: GroupMessage, makesKnown: boolean) => {
    const { key, to = [] } = message.latest;
    const people = [key.author, ...to].sort();
    if (!people.includes(me)) return;
    const name = people.join("\n");
    const group = groups.get(name);
    if (group !== undefined) group.messages.push(message);
    else if (makesKnown) groups.set(name, { people, messages: [message] });
  };
  for (const message of messagesIn(close)) add(message, true);
  for (const message of messagesIn(others)) add(message, false);

  const found = await Promise.all(
    [...groups.values()].map(async ({ people, messages }) => {
      const title = titleOf(messages);
      return {
        id: await groupId(people),
        people,
        ...(title === undefined ? {} : { title }),
        messages: messages.sort(inOrder),
      };
    }),
  );
  return found.sort((a, b) => -inOrder(a.messages.at(-1)!, b.messages.at(-1)!));
}

/**
 * The title that holds: of the messages whose highest version changes it, the
 * one whose highest version says the latest time. Two at the same time are by
 * item key, which starts with the public key of the author, so that every
 * reader with the same messages has the same title.
 */
function titleOf(messages: readonly GroupMessage[]): string | undefined {
  const changes = messages.flatMap(({ latest }) => (latest.groupTitle === undefined ? [] : [latest]));
  const isAfter = (a: Item, b: Item) => {
    const apart = Date.parse(a.created) - Date.parse(b.created);
    return apart === 0 ? formatRef(a.key) > formatRef(b.key) : apart > 0;
  };
  return changes.reduce<Item | undefined>((a, b) => (a === undefined || isAfter(b, a) ? b : a), undefined)?.groupTitle;
}

/** Each message in `items`, once. What an item is, its highest version says. */
function messagesIn(items: readonly Item[]): GroupMessage[] {
  const byContent = new Map<string, GroupMessage>();
  for (const item of items) {
    const id = formatRef({ author: item.key.author, id: item.key.id });
    const seen = byContent.get(id) ?? { latest: item, earliest: item };
    byContent.set(id, {
      latest: item.key.version > seen.latest.key.version ? item : seen.latest,
      earliest: item.key.version < seen.earliest.key.version ? item : seen.earliest,
    });
  }
  return [...byContent.values()].filter(({ latest }) => isMessage(latest));
}

/** By the moment each was first sent. Two at the same moment are by item key, so that every reader has one order. */
function inOrder(a: GroupMessage, b: GroupMessage): number {
  const [x, y] = [formatRef(a.earliest.key), formatRef(b.earliest.key)];
  return Date.parse(a.earliest.created) - Date.parse(b.earliest.created) || (x < y ? -1 : x > y ? 1 : 0);
}

/**
 * Where to read `publicKey` the first time, for someone who is not a
 * connection: what the earliest message by any of `close` says, the user and
 * their connections. Anyone else in a group could give a false address and an
 * early time. Undefined when none of them wrote in a group with that person.
 */
export function firstLocation(
  publicKey: string,
  groups: readonly Group[],
  close: ReadonlySet<string>,
): string | undefined {
  const messages = groups
    .filter((group) => group.people.includes(publicKey))
    .flatMap((group) => group.messages)
    .filter(({ latest }) => close.has(latest.key.author))
    .sort(inOrder);
  for (const { earliest, latest } of messages) {
    const member = [...(earliest.members ?? []), ...(latest.members ?? [])].find((m) => m.publicKey === publicKey);
    if (member !== undefined) return member.location;
  }
  return undefined;
}
