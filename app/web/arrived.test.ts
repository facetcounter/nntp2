import { expect, test, vi } from "vitest";
import { arrived, NOTHING, together } from "./arrived.ts";
import type { Had } from "./queries.ts";
import {
  answered,
  BRIAN,
  connection,
  connections,
  event,
  feed,
  group,
  groups,
  item,
  ME,
  message,
  MONDAY,
  offer,
  person,
  PHIL,
  thread,
  TUESDAY,
} from "./testing.tsx";
import type { EventView, ItemView, MessageView, ThreadView } from "../types.ts";

vi.mock("./api.ts");

const SUNDAY = "2026-12-06T10:00:00.000Z";
const PRIVATE: NonNullable<ItemView["private"]> = { to: [], hidden: 0 } as unknown as NonNullable<ItemView["private"]>;

/** Brian and Phil, from whom a fetch brought something on Tuesday, and one on Sunday before that. */
const brought = { before: SUNDAY, last: TUESDAY };
const both = connections([connection(BRIAN, "brian", { brought }), connection(PHIL, "phil", { brought })]);

/** What a page has with these. Everything in it was made on Monday, unless it says. */
const has = (threads: ThreadView[] = [], events: EventView[] = [], messages: MessageView[] = []): Had => ({
  connections: both,
  feed: { ...feed(...threads), events },
  groups: groups(group("1", [person(BRIAN, "brian"), person(PHIL, "phil")], messages)),
});
const from = (publicKey: string, name: string, id: string) => ({
  from: expect.objectContaining({ publicKey, name }) as unknown,
  made: MONDAY,
  ref: `${publicKey}/${id}`,
});
const mine = (...replies: ThreadView[]) => thread(item(ME, "mine"), replies);
const reply = (author: string, id: string, name: string, replies: ThreadView[] = []) =>
  thread(item(author, id, { name }), replies);
const invitation = (author: string, id: string, change: Partial<EventView> = {}, name = "brian") =>
  event(author, id, { item: item(author, id, { name, private: PRIVATE }), invited: [], ...change });

test("a message by someone else arrives, and one of the user's own does not", () => {
  const now = has([], [], [message(BRIAN, "old"), message(BRIAN, "new"), message(ME, "own")]);
  expect(arrived(has([], [], [message(BRIAN, "old")]), now)).toEqual({
    ...NOTHING,
    messages: [from(BRIAN, "brian", "new")],
  });
});

test("a reply to the user arrives, at any depth, and one to someone else or by the user does not", () => {
  const theirs = reply(BRIAN, "theirs", "brian", [
    reply(PHIL, "to-brian", "phil"),
    thread(item(ME, "own"), [reply(PHIL, "to-me", "phil")]),
  ]);
  const toMyself = thread(item(ME, "to-myself"));
  const found = arrived(has([mine()]), has([theirs, mine(reply(BRIAN, "r", "brian"), toMyself)]));
  expect({ ...found, replies: found.replies.toSorted((a, b) => (a.ref < b.ref ? -1 : 1)) }).toEqual({
    ...NOTHING,
    replies: [from(BRIAN, "brian", "r"), from(PHIL, "phil", "to-me")],
  });
});

test("a reply under an offer or an event of the user arrives", () => {
  const before: Had = { ...has(), feed: { ...feed(), offers: [offer(ME, "o")], events: [event(ME, "e")] } };
  const now: Had = {
    ...before,
    feed: {
      ...feed(),
      offers: [offer(ME, "o", { replies: [reply(BRIAN, "1", "brian")] })],
      events: [event(ME, "e", { replies: [reply(PHIL, "2", "phil")] })],
    },
  };
  expect(
    arrived(before, now)
      .replies.map(({ ref }) => ref)
      .sort(),
  ).toEqual([`${BRIAN}/1`, `${PHIL}/2`]);
});

test("an invitation arrives, and a public event, the user's own and one that is cancelled or past do not", () => {
  const now = has(
    [],
    [
      invitation(BRIAN, "invited"),
      event(BRIAN, "public"),
      invitation(ME, "own"),
      invitation(BRIAN, "past", { state: "past" }),
      invitation(BRIAN, "cancelled", { state: "cancelled" }),
    ],
  );
  expect(arrived(has(), now)).toEqual({ ...NOTHING, invitations: [from(BRIAN, "brian", "invited")] });
});

test("a post, a reaction and an answer to an event are nothing", () => {
  const heart = { emoji: "❤️", count: 1, mine: false, names: ["brian"], people: [BRIAN] };
  const before = has([mine()], [event(ME, "e")]);
  const now = has(
    [thread(item(BRIAN, "post")), thread(item(ME, "mine"), [], [heart])],
    [event(ME, "e", { yes: answered({ name: "brian", publicKey: BRIAN }) })],
  );
  expect(arrived(before, now)).toEqual(NOTHING);
});

test("an edit of what was there is nothing new", () => {
  const before = has([mine(reply(BRIAN, "r", "brian"))], [invitation(BRIAN, "e")], [message(BRIAN, "m")]);
  const second = (id: string) => ({ key: `${BRIAN}/${id}/2`, edited: true });
  const now = has(
    [mine(thread(item(BRIAN, "r", second("r"))))],
    [invitation(BRIAN, "e", { item: item(BRIAN, "e", { ...second("e"), private: PRIVATE }) })],
    [message(BRIAN, "m", second("m"))],
  );
  expect(arrived(before, now)).toEqual(NOTHING);
});

test("an event that was past and is moved to a later day is no new invitation", () => {
  const before = has([], [invitation(BRIAN, "e", { state: "past" })]);
  expect(arrived(before, has([], [invitation(BRIAN, "e")]))).toEqual(NOTHING);
});

test("nothing arrives when the page had read nothing before", () => {
  const now = has([mine(reply(BRIAN, "r", "brian"))], [invitation(BRIAN, "e")], [message(BRIAN, "m")]);
  expect(arrived({ ...now, feed: undefined, groups: undefined }, now)).toEqual(NOTHING);
  expect(arrived({ ...now, feed: undefined, groups: groups() }, now).messages, "each half by itself").toHaveLength(1);
});

test("only what was made after the fetch before the last that brought something from them is news, as for the dots", () => {
  const old = { created: "2026-12-05T10:00:00Z" };
  const now = has(
    [mine(thread(item(BRIAN, "old-reply", old)), reply(BRIAN, "reply", "brian"))],
    [invitation(BRIAN, "old-event", { item: item(BRIAN, "old-event", { ...old, private: PRIVATE }) })],
    [message(BRIAN, "old", old), message(BRIAN, "new"), message(BRIAN, "edited", { ...old, updated: MONDAY })],
  );
  const { messages, replies, invitations } = arrived(has([mine()]), now);
  expect(messages.map(({ ref }) => ref)).toEqual([`${BRIAN}/new`, `${BRIAN}/edited`]);
  expect(replies.map(({ ref }) => ref)).toEqual([`${BRIAN}/reply`]);
  expect(invitations).toEqual([]);
  // Nothing of someone just added is: one fetch at most brought something from them.
  const added = connections([connection(BRIAN, "brian")]);
  const earlier = connections([connection(PHIL, "phil", { fetchedAt: SUNDAY })]);
  expect(arrived({ ...has([mine()]), connections: earlier }, { ...now, connections: added })).toEqual(NOTHING);
});

test("for someone whom the user does not follow it goes by the last fetch before this one", () => {
  const fetched = (at: string) => connections([connection(BRIAN, "brian", { brought, fetchedAt: at })]);
  const now = { ...has([], [], [message(PHIL, "m")]), connections: fetched(TUESDAY) };
  expect(arrived({ ...has(), connections: fetched(SUNDAY) }, now).messages).toHaveLength(1);
  expect(arrived({ ...has(), connections: fetched(TUESDAY) }, now).messages, "older than that").toEqual([]);
  expect(arrived({ ...has(), connections: connections() }, now).messages, "nothing was ever fetched").toEqual([]);
});

test("two fetches together have each thing once", () => {
  const one = arrived(has(), has([], [], [message(BRIAN, "1")]));
  const two = arrived(has(), has([], [invitation(BRIAN, "e")], [message(BRIAN, "1"), message(BRIAN, "2")]));
  const all = together(one, two);
  expect(all.messages.map(({ ref }) => ref)).toEqual([`${BRIAN}/1`, `${BRIAN}/2`]);
  expect(all.invitations).toHaveLength(1);
  expect(together(NOTHING, one)).toEqual(one);
});
