/** What a fetch brought that the user gets an alert for: messages, replies to them, and invitations. */
import type { Named } from "../../src/privacy.ts";
import type { Connections, Feed, Groups, ItemView, ThreadView } from "../types.ts";
import { lastFetched } from "./fetches.ts";
import { everyVersion } from "./itemKey.ts";
import { isAfter } from "./marks.ts";
import type { Had } from "./queries.ts";

/** One thing that arrived: who it is from, when it was made, and its `ref`, `<public key>/<contentid>`. It holds no word of it. */
export interface Arrival {
  readonly from: Named;
  readonly made: string;
  readonly ref: string;
}

/** What arrived, by kind. */
export interface Arrived {
  readonly messages: readonly Arrival[];
  readonly replies: readonly Arrival[];
  readonly invitations: readonly Arrival[];
}

export const NOTHING: Arrived = { messages: [], replies: [], invitations: [] };

const arrivalOf = (item: ItemView): Arrival => ({
  from: {
    publicKey: item.author,
    ...(item.name === undefined ? {} : { name: item.name }),
    ...(item.followed === undefined ? {} : { followed: item.followed }),
  },
  made: item.created,
  ref: everyVersion(item),
});

/** The messages by anyone but the user. */
const messagesIn = ({ groups }: Groups): Arrival[] =>
  groups.flatMap(({ people, messages }) =>
    messages
      .filter((m) => !m.mine)
      .map((m) => ({
        from: people.find((p) => p.publicKey === m.author) ?? { publicKey: m.author },
        made: m.updated ?? m.created,
        ref: everyVersion(m),
      })),
  );

/** The replies by others to anything the user wrote, also under an offer or an event. */
function repliesIn({ threads, offers, events }: Feed): Arrival[] {
  const found: Arrival[] = [];
  // Its own list of what is next, because strangers decide how deep replies go.
  const next: Pick<ThreadView, "item" | "replies">[] = [...threads, ...offers, ...events];
  for (let parent = next.pop(); parent !== undefined; parent = next.pop()) {
    for (const reply of parent.replies) {
      if (parent.item?.mine && reply.item !== undefined && !reply.item.mine) found.push(arrivalOf(reply.item));
      next.push(reply);
    }
  }
  return found;
}

/** The private events of others, which the user sees only when invited. */
const invitationsIn = ({ events }: Feed): Arrival[] =>
  events.filter(({ item }) => item.private !== undefined && !item.mine).map(({ item }) => arrivalOf(item));

/** Those that the user can still come to. One that is cancelled or past when it arrives invites nobody. */
const openInvitationsIn = ({ events, ...feed }: Feed): Arrival[] =>
  invitationsIn({ ...feed, events: events.filter(({ state }) => state === "coming") });

/**
 * Whether something was made late enough to be news, by the rule that the dots
 * on the tabs go by: after the fetch before the last one that brought something
 * from its author. For someone whom the user does not follow there are no such
 * times, so it goes by when the page last fetched anything before this fetch.
 */
function isNews(before: Connections, now: Connections): (arrival: Arrival) => boolean {
  const last = lastFetched(before);
  const known = new Map(now.connections.map((c) => [c.connection.publicKey, c.brought?.before]));
  return ({ from: { publicKey }, made }) => {
    const since = known.has(publicKey) ? known.get(publicKey) : last;
    return since !== undefined && isAfter(made, since);
  };
}

/**
 * What arrived for the user between two states of the page: nothing of what it
 * had not read before, and nothing that is old. An edit of what was there is
 * nothing new, also when it moves an event that was past to a later day.
 */
export function arrived(before: Had, now: Had): Arrived {
  if (before.connections === undefined || now.connections === undefined) return NOTHING;
  const news = isNews(before.connections, now.connections);
  /** What is in `has` and was not in `had`, in any version. */
  const added = (had: readonly Arrival[], has: readonly Arrival[]) => {
    const refs = new Set(had.map(({ ref }) => ref));
    return has.filter((arrival) => !refs.has(arrival.ref) && news(arrival));
  };
  const feeds = before.feed !== undefined && now.feed !== undefined;
  return {
    messages: before.groups && now.groups ? added(messagesIn(before.groups), messagesIn(now.groups)) : [],
    replies: feeds ? added(repliesIn(before.feed), repliesIn(now.feed)) : [],
    invitations: feeds ? added(invitationsIn(before.feed), openInvitationsIn(now.feed)) : [],
  };
}

/** Both together, each thing once. */
export function together(a: Arrived, b: Arrived): Arrived {
  const all = (kind: keyof Arrived) => [...new Map([...a[kind], ...b[kind]].map((each) => [each.ref, each])).values()];
  return { messages: all("messages"), replies: all("replies"), invitations: all("invitations") };
}
