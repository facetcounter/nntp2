/**
 * The feed: what the reader shows, built from items already read and
 * verified. No Node code, so the browser reader can use it too.
 */
import { isAcknowledgement } from "./acknowledgement.ts";
import { type AnswerWord, answerWord, countingAnswers, isAnswer, knownAnswer } from "./answer.ts";
import { isMotion, isResult, isVote } from "./ballot.ts";
import { canBeMarked, isMarkdown, type Item, type ItemKey, isReaction, reactionEmoji } from "./item.ts";
import { linksIn, startOfText } from "./links.ts";
import { isMessage } from "./message.ts";
import {
  EVENT_ANSWERS,
  eventState,
  takesEvents,
  inOrder,
  isAnyEvent,
  isEvent,
  offerOfEvent,
  peopleOfEvent,
} from "./events.ts";
import { gathersInterest, isOffer, offerAnswers, offerState } from "./offers.ts";
import { HEART, isPhoto, photoParts } from "./photos.ts";
import { personName } from "./privacy.ts";
import { audienceOf, isSealed } from "./private.ts";
import { type Connection, type Profile, trustOf } from "./profile.ts";
import { formatRef, type Ref } from "./ref.ts";
import { isTrustmark, markedHash } from "./trustmark.ts";
import { underEvents } from "./underevents.ts";
import type {
  AcknowledgementView,
  AnsweredView,
  EventView,
  Feed,
  FeedPage,
  FollowerView,
  GroupView,
  ItemView,
  LinkedItem,
  LinkView,
  MessageView,
  MissingView,
  MotionView,
  Newest,
  OfferView,
  PersonView,
  PhotoView,
  PrivateView,
  ReactionView,
  ReaderView,
  Sent,
  StandInView,
  TaggedKind,
  TagView,
  ThreadView,
  TrustmarkView,
} from "./views.ts";

export type { EventView, Feed, ItemView, MissingView, OfferView, PhotoView, ReactionView, ThreadView };

/**
 * What you call each author: your own handle for yourself, and for each
 * connection your alias, else the handle in your `connection` line. Never
 * the handle a stranger's profile claims. See "Trust" in the README.
 */
export function feedNames(own: Profile): Map<string, string> {
  const names = new Map<string, string>();
  for (const c of own.connections) {
    const name = c.alias ?? c.handle;
    if (name !== undefined && !names.has(c.publicKey)) names.set(c.publicKey, name);
  }
  if (own.handle !== undefined) names.set(own.publicKey, own.handle);
  return names;
}

/** One piece of content: the highest and lowest versions of it you have. */
interface Content {
  latest: Item;
  earliest: Item;
}

/**
 * How deep replies sit under each other. A deeper one comes after what it
 * answers, at the same depth. The page, the command and JSON all follow a
 * thread by its depth, and a chain with no limit stops them.
 */
export const MAX_DEPTH = 50;

/** Content to add to a thread. */
interface Next {
  readonly id: string;
  /** The list it goes in. */
  readonly siblings: ThreadView[];
  readonly depth: number;
  /** The version shown of what it answers. */
  readonly shownVersion?: number;
  /** Set when it is a stand-in under its post. Only public answers go under it. */
  readonly standIn?: true;
}

/** `<public key>/<contentid>`: one piece of content, whatever the version. */
export function contentKey(ref: Ref): string {
  return `${ref.author}/${ref.id}`;
}

/** What else a feed is built from. */
export interface FeedOptions {
  /** The encryption key of each person it is known for. */
  readonly encryptKeys?: ReadonlyMap<string, string>;
  /** The same for the people of private events whom you do not follow. It is used only as `keyEvent` in src/underevents.ts allows. */
  readonly strangerKeys?: ReadonlyMap<string, string>;
  /** The public keys of your connections. Without it, everyone in `names`. Anyone else but you is a ghost. */
  readonly connections?: ReadonlySet<string>;
  /** By the public key of a ghost, what to say about an item of theirs: who follows them, and as whom. */
  readonly followed?: (item: Item) => FollowerView | undefined;
  /** The people of private events whom you do not follow, by public key. Each is shown under what someone you follow calls them. */
  readonly strangers?: ReadonlyMap<string, PersonView>;
  /** What stops you from seeing every answer to a private event, by its `<public key>/<contentid>`. */
  readonly warnings?: (event: string) => readonly string[];
  /** Builds only the threads that these start, each `<public key>/<contentid>`, and leaves none out. */
  readonly roots?: readonly string[];
  /** Tells whether any version of an item of yours was published. */
  readonly sent?: (key: ItemKey) => Sent;
  /**
   * More stand-ins, as lookups left them: by the missing item, the post whose
   * thread it is in. Each is `<public key>/<contentid>`.
   */
  readonly placed?: ReadonlyMap<string, string>;
  /** What to say about a stand-in, by the missing item, and the public key of each who answered it. */
  readonly standIn?: (ref: string, answeredBy: readonly string[]) => StandInView;
  /** Each motion as `motionViews` in `src/votes.ts` counts it, by `<public key>/<contentid>`. A removed one starts a thread. */
  readonly motions?: ReadonlyMap<string, MotionView>;
  /** The text hash of each version that a trust mark names, as `markedTexts` in `src/trustmark.ts` gives it. Without it, no mark is shown. */
  readonly texts?: ReadonlyMap<string, string>;
  /** What a link to an item names, as `linkViews` gives it. Without it, no item says what its links name. */
  readonly linkOf?: LinkOf;
  /** The public key of each person whose profile, as the user's copy has it, lists the user. Without it, nobody. */
  readonly readers?: ReadonlySet<string>;
  /** The moment to tell by whether an offer has ended or an event is past, as `Date.now` gives it. Without it, now. */
  readonly clock?: number;
}

/** What `item find` read of one item: the item, or that it is private, or why there is nothing. */
export interface Fetched {
  readonly item?: Item;
  readonly private?: true;
  readonly problem?: string;
}

/** Says what a link to `ref` names. `inPrivate` is whether the item that has the link is private. */
export type LinkOf = (ref: Ref, inPrivate: boolean) => LinkView;

/** What each link to an item in the Markdown `text` names, each item once. */
export const linksNamed = (text: string, linkOf: LinkOf, inPrivate: boolean): LinkView[] =>
  [...new Map(linksIn(text).map((link) => [contentKey(link), link])).values()].map((link) => linkOf(link, inPrivate));

/**
 * Gives what a link to an item names, from `items`, which are all that the
 * reader has, and then from what `item find` read. What is private is said to
 * be. The item comes with that only for a link in something private, and when
 * it opens. What is no post, reply, motion or message is in no thread and no
 * chat, so it counts as missing.
 */
export function linkViews(
  items: readonly Item[],
  me: string,
  names: ReadonlyMap<string, string>,
  from: {
    /** As in `FeedOptions`. */
    readonly connections?: ReadonlySet<string>;
    /** What to say about a ghost, by their public key. */
    readonly followed?: (author: string) => FollowerView | undefined;
    /** By `<public key>/<contentid>`. */
    readonly fetched?: ReadonlyMap<string, Fetched>;
    /** Whether anyone says where someone publishes, by their public key. */
    readonly located?: (author: string) => boolean;
    /** The people of groups and private events whom the user does not follow, by public key. */
    readonly strangers?: ReadonlyMap<string, PersonView>;
    /** What those people wrote in private, as `<public key>/<contentid>`. One that is not in `items` is only said to be private. */
    readonly unseen?: ReadonlySet<string>;
  } = {},
): LinkOf {
  const { connections = new Set(names.keys()), followed, fetched, located, strangers, unseen } = from;
  /** Made for the first link: most feeds have none. */
  let byContent: Map<string, Item[]> | undefined;
  const isEventHere = (item: Item) => isAnyEvent(item, (to) => latestOf(items, to));
  const linked = (versions: readonly Item[], foundOnly: boolean): LinkedItem | undefined => {
    const [first] = versions;
    if (first === undefined) return undefined;
    const pick = (better: (a: number, b: number) => boolean) =>
      versions.reduce((a, b) => (better(b.key.version, a.key.version) ? b : a));
    const latest = pick((a, b) => a > b);
    const { author } = latest.key;
    const created = pick((a, b) => a < b).created;
    if (isMessage(latest)) {
      // The rule of `groupsOf`: its author can give someone a slot without saying that they are in the group.
      if (author !== me && !latest.to?.includes(me)) return undefined;
      const { groupTitle } = latest;
      // Never the body of a change of title, which can say something else than its header.
      const start = groupTitle ?? startOfText(new TextDecoder().decode(latest.body), true);
      return {
        kind: "message",
        created,
        ...(groupTitle === undefined ? {} : { groupTitle: true }),
        ...(start === "" ? {} : { start }),
      };
    }
    if (!canBeMarked(latest) && !isMotion(latest)) return undefined;
    const text = asText(latest);
    const start = text === undefined ? "" : startOfText(text, isMarkdown(latest));
    const ghost = author !== me && !connections.has(author) && latest.to === undefined;
    const follower = ghost ? followed?.(author) : undefined;
    return {
      kind: isMotion(latest)
        ? "vote"
        : isEventHere(latest)
          ? "event"
          : latest.refs.length > 0
            ? "reply"
            : isOffer(latest)
              ? "offer"
              : "post",
      created,
      ...(latest.title === undefined ? {} : { title: latest.title }),
      ...(start === "" ? {} : { start }),
      ...(ghost ? { ghost } : {}),
      ...(follower === undefined ? {} : { followed: follower }),
      ...(foundOnly ? { foundOnly } : {}),
    };
  };
  return ({ author, id }, inPrivate) => {
    byContent ??= Map.groupBy(items, (item) => contentKey(item.key));
    const ref = contentKey({ author, id });
    // Something public says nothing of who is in a group with the user.
    const stranger = inPrivate ? strangers?.get(author) : undefined;
    const name = names.get(author) ?? (stranger?.followed === undefined ? undefined : personName(stranger));
    const base = { ref, author, ...(name === undefined ? {} : { name }) };
    const versions = byContent.get(ref) ?? [];
    const looked = fetched?.get(ref);
    if (versions.some((item) => isSealed(item) || item.to !== undefined)) {
      // As in the feed, where a version that does not open is not here.
      const opened = inPrivate ? versions.filter((item) => !isSealed(item)) : [];
      const item = linked(opened, false);
      return { ...base, private: true, ...(item === undefined ? {} : { item }) };
    }
    if (versions.length === 0 && (looked?.private || unseen?.has(ref))) return { ...base, private: true };
    const item =
      versions.length > 0 ? linked(versions, false) : linked(looked?.item === undefined ? [] : [looked.item], true);
    if (item !== undefined) return { ...base, item };
    const problem = looked?.problem;
    return {
      ...base,
      missing: { located: located?.(author) ?? false, ...(problem === undefined ? {} : { problem }) },
    };
  };
}

/** The latest version in `items` of the content `ref` names, unless it is private and does not open. */
export function latestOf(items: Iterable<Item>, ref: Ref): Item | undefined {
  let latest: Item | undefined;
  for (const item of items) {
    if (item.key.id !== ref.id || item.key.author !== ref.author || isSealed(item)) continue;
    if (latest === undefined || item.key.version > latest.key.version) latest = item;
  }
  return latest;
}

/** The threads, and what connections wrote in a thread whose missing top is by a ghost. */
export interface Threads {
  readonly threads: ThreadView[];
  /** The photos, which are in no thread, the latest first. */
  readonly photos: PhotoView[];
  /** The offers, which are in no thread either, the latest first. */
  readonly offers: OfferView[];
  /** The events, which are in no thread either: those to come, the soonest first, and then those that are past. */
  readonly events: EventView[];
  readonly ghostContent: readonly GhostContent[];
  /** As in `Feed`. */
  readonly newest: Newest;
  /**
   * Each stand-in in the threads, by the missing item: the post it is under,
   * or itself at the top of a thread. Each is `<public key>/<contentid>`.
   */
  readonly standIns: ReadonlyMap<string, string>;
}

/**
 * One item of a connection's that answers a ghost: in a thread that a ghost
 * started and that you do not have the top of, or straight under a stand-in.
 */
export interface GhostContent {
  /** The version shown. */
  readonly item: Item;
  /** The missing content: `<public key>/<contentid>`. Its author is the ghost. */
  readonly top: string;
}

/**
 * Counts, for each connection that answers ghosts, the ghosts it answered in
 * the last fetch that brought something from it: each person once, however often. `added` has
 * the paths of the files that came with it, by public key. With none for a
 * connection, all of theirs is new.
 */
export function countGhosts(
  content: readonly GhostContent[],
  added: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): Feed["ghosts"] {
  const people = new Map<string, Set<string>>();
  for (const { item, top } of content) {
    const { author } = item.key;
    const of = people.get(author) ?? new Set<string>();
    people.set(author, of);
    if (added.get(author)?.has(itemPath(item.key)) ?? true) of.add(top.split("/")[0]!);
  }
  return Object.fromEntries([...people].map(([author, of]) => [author, { latest: of.size }]));
}

const itemPath = (key: ItemKey): string => `${formatRef(key)}.txt`;

/** The feed, for someone whose connections were all copied just now. See `buildThreads`. */
export function buildFeed(
  items: readonly Item[],
  me: string,
  names: ReadonlyMap<string, string>,
  options: FeedOptions = {},
): Feed {
  const { threads, photos, offers, events, ghostContent, newest } = buildThreads(items, me, names, options);
  return { threads, photos, offers, events, ghosts: countGhosts(ghostContent), newest };
}

/**
 * Builds the feed as threads. Each piece of content shows its highest
 * version. A post, which has no `ref`, starts a thread. A reply sits under
 * the content its first `ref` names. A reaction is counted on the content
 * its `ref` names and never shown as a reply. So is an acknowledgement, which
 * never moves a thread either, and a trust mark, which makes no placeholder.
 * Content that responses refer
 * to and that is not here becomes a placeholder, which starts a thread of
 * its own. The thread with the latest activity is first. Activity is a post, a
 * reply, a reaction or an edit anywhere in the thread, at the time its author
 * claims.
 *
 * A thread whose top is missing and was written by a ghost is left out, unless
 * something in it is yours. What connections wrote in it is in `ghostContent`.
 * The top of one that stays is a stand-in, when something public answers it or
 * reacts to it. What only private items answer may be private itself, and is
 * never looked for.
 *
 * A missing reply by a ghost is a stand-in under a post instead, when public
 * answers to it by you or a connection say that it is in the thread of that
 * post, and none says another. The post must be here, public, and yours or a
 * connection's. Only public answers go under it. See "Ghosts" in the README.
 *
 * A missing item by a ghost that private items answer is under the private
 * event it belongs to, as `underEvents` finds it, with those answers under it.
 *
 * A private item that was not opened is left out, with no placeholder, and so
 * is a message: `groupsOf` in `src/message.ts` has those.
 *
 * An offer starts no thread: it is in `offers`, with the replies to it under
 * it. An answer is in no thread and moves none. Who is interested in an offer
 * is with the offer. A reaction to an offer is in no list. The same holds for
 * an event, which is in `events` with who answered it. An event of an
 * offer is there too, and is no reply to the offer, which has those that are
 * not past in `dates`. A private event whose people do not have the user among
 * them is left out, with whatever answers it: its author gave them a slot and
 * did not say so. Another has the answers of all its people, and only theirs.
 *
 * A vote and a result are in no thread. Each is activity on its motion, which
 * shows the count from `options.motions`. A motion that was removed is a
 * placeholder with its count, when `options.motions` has it.
 */
export function buildThreads(
  items: readonly Item[],
  me: string,
  names: ReadonlyMap<string, string>,
  options: FeedOptions = {},
): Threads {
  const connections = options.connections ?? new Set(names.keys());
  const isGhost = (publicKey: string) => publicKey !== me && !connections.has(publicKey);
  const byContent = new Map<string, Content>();
  for (const item of items) {
    if (isSealed(item)) continue;
    const id = contentKey(item.key);
    const seen = byContent.get(id);
    if (seen === undefined) {
      byContent.set(id, { latest: item, earliest: item });
      continue;
    }
    if (item.key.version > seen.latest.key.version) seen.latest = item;
    if (item.key.version < seen.earliest.key.version) seen.earliest = item;
  }
  const places = underEvents(items, me, connections);
  // Before anything is taken out: the offer that an event names would seem not to be here.
  const own = new Map(
    [...byContent].map(([id, { latest }]) => [id, ownFeed(latest, (ref) => byContent.get(contentKey(ref))?.latest)]),
  );
  for (const [id, { latest }] of byContent) if (isMessage(latest)) byContent.delete(id);
  const apart = takeApart(byContent, own, me);
  /** Whether it answers something in a thread. An event of an offer has a `ref`, and starts a thread of its own. */
  const isReply = (id: string, { refs }: Item) => refs.length > 0 && own.get(id) !== "events";

  /**
   * What is not here and is under a private event, by a key of its own: the
   * same one can be under two events, and in a thread among the posts too,
   * each with the responses that say so.
   */
  const gaps = new Map<string, { readonly missing: string; readonly event: string }>();
  /** What the response `id` goes under: what it answers, or the gap where that would be. */
  const targetOf = (id: string, { refs }: Item): string => {
    const missing = contentKey(refs[0]!);
    const event = places.placed.get(id);
    if (event === undefined || !byContent.has(event)) return missing;
    const gap = `${missing} ${event}`;
    gaps.set(gap, { missing, event });
    return gap;
  };

  /** Content shown in a thread: everything but reactions. */
  const shown = new Map<string, Content>();
  /** For each piece of content, the replies to it. */
  const children = new Map<string, string[]>();
  /** For each piece of content, each emoji and the public keys that added it. */
  const reactions = new Map<string, Map<string, Set<string>>>();
  /** For each piece of content, when its latest reaction was made. */
  const lastReaction = new Map<string, number>();
  /** For each piece of content, the reactions to it. */
  const reactionItems = new Map<string, Item[]>();
  /** For each piece of content, what else was done to it that shows there: votes, results, acknowledgements, trust marks. */
  const marksOn = new Map<string, Item[]>();
  const noteOn = (target: string, item: Item) => {
    const all = marksOn.get(target) ?? [];
    marksOn.set(target, all);
    all.push(item);
  };
  /** Acknowledgements and confirmations. They are in no thread and do not move one. */
  const acknowledgements: Item[] = [];
  /** Trust marks, which are in no thread and do not move one either. */
  const trustmarks: Item[] = [];

  for (const [id, content] of byContent) {
    const { latest } = content;
    // Its event is not here, and nothing else says what it is about. Whoever asks for its thread still gets it.
    if (options.roots === undefined && places.elsewhere.has(id)) continue;
    if (isReaction(latest)) {
      const target = targetOf(id, latest);
      const emoji = reactionEmoji(latest);
      const byEmoji = reactions.get(target) ?? new Map<string, Set<string>>();
      reactions.set(target, byEmoji);
      const who = byEmoji.get(emoji) ?? new Set<string>();
      byEmoji.set(emoji, who);
      who.add(latest.key.author);
      const all = reactionItems.get(target) ?? [];
      reactionItems.set(target, all);
      all.push(latest);
      lastReaction.set(target, Math.max(lastReaction.get(target) ?? -Infinity, Date.parse(latest.created)));
    } else if (isAcknowledgement(latest)) {
      acknowledgements.push(latest);
      noteOn(contentKey((latest.acknowledgement!.confirms ?? latest).refs[0]!), latest);
    } else if (isTrustmark(latest)) {
      // Anyone could make many keys and mark their own posts with them.
      if (!isGhost(latest.key.author)) trustmarks.push(latest);
    } else if (isVote(latest) || isResult(latest)) {
      const target = contentKey(latest.refs[0]!);
      noteOn(target, latest);
      lastReaction.set(target, Math.max(lastReaction.get(target) ?? -Infinity, Date.parse(latest.created)));
    } else {
      shown.set(id, content);
      if (!isReply(id, latest)) continue;
      const target = targetOf(id, latest);
      const replies = children.get(target) ?? [];
      children.set(target, replies);
      replies.push(id);
    }
  }

  const standIns = standInsOf(shown, children, isGhost, isReply, options.placed);
  for (const [missing, post] of standIns) {
    const replies = children.get(post) ?? [];
    children.set(post, replies);
    replies.push(missing);
  }
  for (const [gap, { event }] of gaps) {
    const replies = children.get(event) ?? [];
    children.set(event, replies);
    replies.push(gap);
  }
  /** The answers that go under a stand-in: public ones. */
  const isPublic = (id: string) => shown.get(id)?.latest.to === undefined;

  const visited = new Set<string>();
  const roots: { at: number; key: string; thread: ThreadView }[] = [];
  /** By each offer and each event, the thread that it starts. */
  const offered = new Map<string, ThreadView>();
  const ghostContent: GhostContent[] = [];
  /** The stand-ins at the top of a thread. */
  const tops = new Set<string>();
  const newest: Record<FeedPage, Record<string, string>> = { posts: {}, votes: {}, photos: {}, offers: {}, events: {} };
  /** Notes when something that shows on `page` was made, when a connection made it. */
  const noteNewest = (page: FeedPage, { key: { author }, created }: Item) => {
    if (author === me || !connections.has(author)) return;
    const known = newest[page][author];
    if (known === undefined || Date.parse(created) > Date.parse(known)) newest[page][author] = created;
  };

  const reactionViews = (id: string): ReactionView[] =>
    [...(reactions.get(id) ?? new Map<string, Set<string>>())]
      .map(([emoji, who]) => ({
        emoji,
        count: who.size,
        mine: who.has(me),
        names: [...who].flatMap((key) => names.get(key) ?? []).sort(),
        people: [...who].sort(),
      }))
      .sort((a, b) => b.count - a.count || compare(a.emoji, b.emoji));

  const acknowledged = acknowledgementsOf(acknowledgements, byContent);
  const hashes = new Map(items.map((item) => [formatRef(item.key), item.hash]));
  const acknowledgementViews = (id: string): { acknowledgements?: AcknowledgementView[] } => {
    const all = acknowledged.get(id);
    if (all === undefined) return {};
    const shownVersion = shown.get(id)?.latest.key.version;
    const views = all.map(({ item, confirmed }): AcknowledgementView => {
      const author = item.key.author;
      const name = names.get(author);
      const to = item.refs[0]!;
      const version = to.version!;
      const hash = hashes.get(formatRef(to));
      return {
        publicKey: author,
        ...(name === undefined ? {} : { name }),
        mine: author === me,
        key: formatRef(item.key),
        version,
        ...(shownVersion !== undefined && version < shownVersion ? { earlier: true } : {}),
        ...(hash !== undefined && hash !== item.acknowledgement!.hash ? { otherText: true } : {}),
        ...(confirmed ? { confirmed: true } : {}),
      };
    });
    return { acknowledgements: views };
  };

  const marked = options.texts === undefined ? undefined : trustmarksOf(trustmarks, shown, options.texts);
  for (const [target, all] of marked ?? []) for (const { item } of all) noteOn(target, item);
  const trustmarkViews = (id: string): { trustmarks?: TrustmarkView[] } => {
    const all = marked?.get(id);
    if (all === undefined) return {};
    const views = all.map(({ item, holds }): TrustmarkView => {
      const { author } = item.key;
      const name = names.get(author);
      return {
        publicKey: author,
        ...(name === undefined ? {} : { name }),
        mine: author === me,
        ...(holds ? {} : { otherText: true }),
      };
    });
    return { trustmarks: views };
  };

  const viewOf = ({ latest, earliest }: Content): ItemView => {
    // The same as `sameReaders` in src/verbs/readers.ts, so that the page names whoever that leaves out.
    const invited = places.people.get(places.keyEvent(contentKey(latest.key), me) ?? "");
    const strangerKeys = [...(options.strangerKeys ?? [])].filter(([key]) => invited?.has(key));
    const encryptKeys = new Map([...strangerKeys, ...(options.encryptKeys ?? [])]);
    const view = itemView(latest, earliest.created, me, names, { ...options, encryptKeys });
    if (!isGhost(latest.key.author)) return view;
    const followed = options.followed?.(latest) ?? options.strangers?.get(latest.key.author)?.followed;
    return { ...view, ghost: true, ...(followed === undefined ? {} : { followed }) };
  };

  /**
   * The content `id`, or a placeholder for it, with `replies`. `shownVersion`
   * is the version shown of what it answers. `answeredBy` is set on a stand-in.
   */
  const threadView = (
    id: string,
    replies: readonly ThreadView[],
    shownVersion: number | undefined,
    answeredBy?: readonly string[],
  ): ThreadView => {
    const motion = options.motions?.get(id);
    const base = {
      replies,
      reactions: reactionViews(id),
      ...acknowledgementViews(id),
      ...trustmarkViews(id),
      ...(motion === undefined ? {} : { motion }),
    };
    const content = shown.get(id);
    if (content === undefined) {
      const ref = gaps.get(id)?.missing ?? id;
      const [author] = ref.split("/") as [string];
      const stranger = options.strangers?.get(author);
      const name = names.get(author) ?? (stranger === undefined ? undefined : personName(stranger));
      const known = answeredBy && (options.standIn?.(id, answeredBy) ?? { located: false, earlier: true });
      const ghost: StandInView | undefined =
        known !== undefined && tops.has(id) ? { ...known, earlier: false, top: true } : known;
      return {
        missing: {
          ref,
          author,
          ...(name === undefined ? {} : { name }),
          ...(ghost === undefined ? {} : { ghost }),
        },
        ...base,
      };
    }
    const toVersion = content.latest.refs[0]?.version;
    const other = shownVersion !== undefined && toVersion !== undefined && toVersion !== shownVersion;
    return {
      item: viewOf(content),
      ...(other ? { toVersion } : {}),
      ...base,
    };
  };

  /** When `id` was first made, or for a stand-in, when the earliest public answer to it was. For a gap any answer counts. */
  const madeAt = (id: string): number => {
    const content = shown.get(id);
    if (content !== undefined) return Date.parse(content.earliest.created);
    const counts = gaps.has(id) ? () => true : isPublic;
    return Math.min(...(children.get(id) ?? []).filter(counts).map(madeAt));
  };

  /** Whether what is missing at the top of a thread is a stand-in there, with `under` as the replies to it. */
  const isTop = (id: string, under: readonly string[]): boolean =>
    options.roots === undefined &&
    !shown.has(id) &&
    isGhost(id.split("/")[0]!) &&
    // One in a post's thread already has only private answers left. A removed vote shows its count.
    !standIns.has(id) &&
    !options.motions?.has(id) &&
    (under.some(isPublic) || (reactionItems.get(id) ?? []).some((reaction) => reaction.to === undefined));

  /** The replies to `id` that are in no thread yet, oldest first. One that is in a thread is where a loop closes. */
  const repliesTo = (id: string): string[] =>
    (children.get(id) ?? [])
      .filter((child) => !visited.has(child))
      .sort((a, b) => madeAt(a) - madeAt(b) || compare(a, b));

  /**
   * Adds the thread that `root` starts. It keeps its own list of what is next
   * and does not call itself, because a stranger decides how long a chain is.
   */
  const start = (root: string) => {
    const top: ThreadView[] = [];
    let at = -Infinity;
    const all: Item[] = [];
    const marks: Item[] = [];
    const next: Next[] = [{ id: root, siblings: top, depth: 0 }];
    for (let now = next.pop(); now !== undefined; now = next.pop()) {
      const { id, siblings, depth, shownVersion, standIn } = now;
      visited.add(id);
      const latest = shown.get(id)?.latest;
      at = Math.max(
        at,
        latest === undefined ? -Infinity : Date.parse(latest.created),
        lastReaction.get(id) ?? -Infinity,
      );
      if (latest !== undefined) all.push(latest);
      for (const reaction of reactionItems.get(id) ?? []) all.push(reaction);
      for (const mark of marksOn.get(id) ?? []) marks.push(mark);
      const replies: ThreadView[] = [];
      // What is private stays with the ghost, out of this thread.
      const under = standIn ? repliesTo(id).filter(isPublic) : repliesTo(id);
      const isAtTop = id === root && isTop(id, under);
      if (isAtTop) tops.add(id);
      const answeredBy =
        standIn || isAtTop ? [...new Set(under.map((child) => shown.get(child)!.latest.key.author))] : undefined;
      siblings.push(threadView(id, replies, shownVersion, answeredBy));
      if (standIn) {
        for (const child of under) {
          const answer = shown.get(child)!.latest;
          if (connections.has(answer.key.author)) ghostContent.push({ item: answer, top: id });
        }
      }
      const deeper = depth < MAX_DEPTH;
      // The last one added is taken first, so the oldest goes last.
      for (const child of under.reverse()) {
        next.push({
          id: child,
          siblings: deeper ? replies : siblings,
          depth: deeper ? depth + 1 : depth,
          ...(latest === undefined ? {} : { shownVersion: latest.key.version }),
          ...(standIns.get(child) === id && !visited.has(child) ? { standIn: true } : {}),
        });
      }
    }
    if (!shown.has(root) && isGhost(root.split("/")[0]!)) {
      for (const item of all) if (connections.has(item.key.author)) ghostContent.push({ item, top: root });
      if (options.roots === undefined && !all.some((item) => item.key.author === me)) {
        tops.delete(root);
        return;
      }
    }
    const content = shown.get(root);
    // Whoever asks for the threads of some roots gets each of them, also one that is an offer or an event.
    const isApart = options.roots === undefined && content !== undefined && own.get(root) !== undefined;
    const page = own.get(root) ?? (options.motions?.has(root) ? "votes" : "posts");
    for (const item of [...all, ...marks]) noteNewest(page, item);
    if (isApart) offered.set(root, top[0]!);
    else roots.push({ key: root, at, thread: top[0]! });
  };
  const finish = (): Threads => {
    roots.sort((a, b) => b.at - a.at || compare(a.key, b.key));
    const photos = [...apart.photos]
      // A ghost is in the feed only where someone the user reads answered them.
      .filter(([, { latest }]) => options.roots !== undefined || !isGhost(latest.key.author))
      .sort(([a, x], [b, y]) => Date.parse(y.earliest.created) - Date.parse(x.earliest.created) || compare(a, b))
      .map(([id, { latest, earliest }]): PhotoView => {
        const given = apart.hearts.get(id) ?? [];
        for (const each of [latest, ...given]) noteNewest("photos", each);
        const who = new Set(given.map(({ key }) => key.author));
        return {
          item: itemView(latest, earliest.created, me, names, options),
          ...photoParts(latest)!,
          hearts: {
            emoji: HEART,
            count: who.size,
            mine: who.has(me),
            names: [...who].flatMap((key) => names.get(key) ?? []).sort(),
            people: [...who].sort(),
          },
        };
      });
    const allStandIns = new Map([...standIns, ...[...tops].map((id) => [id, id] as const)]);
    const clock = options.clock ?? Date.now();
    const listed = (feed: "offers" | "events") =>
      [...offered]
        .map(([id, thread]) => ({ id, thread, ...shown.get(id)! }))
        .filter(({ id, latest }) => own.get(id) === feed && !isGhost(latest.key.author));
    /**
     * Who gave the answer `word` to `id`. Someone the user does not read could be anyone, with any number of keys, but
     * for a private event, whose author chose its people: only their answers are here.
     */
    const answered = (id: string, word: AnswerWord): AnsweredView => {
      const isPrivate = shown.get(id)?.latest.to !== undefined;
      const who = [...(apart.answered.get(id) ?? [])].filter(
        ([key, said]) => said.word === word && (isPrivate || !isGhost(key)),
      );
      for (const [, { item }] of who) noteNewest(own.get(id)!, item);
      const people = who.map(([key]) => key).sort();
      const named = (key: string) => {
        const stranger = options.strangers?.get(key);
        return names.get(key) ?? (stranger === undefined ? [] : personName(stranger));
      };
      return { count: people.length, mine: people.includes(me), names: people.flatMap(named).sort(), people };
    };
    /** Who a private event is for, and whose answer is missing. Nothing on a public one. */
    const invitedTo = (id: string, { key, to }: Item): Pick<EventView, "invited" | "waiting" | "warnings"> => {
      if (to === undefined) return {};
      const invited = peopleOfEvent({ key, to })
        .filter((publicKey) => publicKey !== me)
        .map((publicKey): PersonView => {
          const name = names.get(publicKey);
          const connection = !isGhost(publicKey);
          const known = { publicKey, ...(name === undefined ? {} : { name }), connection };
          return options.strangers?.get(publicKey) ?? known;
        })
        .sort((a, b) => personName(a).localeCompare(personName(b), "en") || compare(a.publicKey, b.publicKey));
      const gave = apart.gave.get(id);
      return {
        invited,
        waiting: invited.map((p) => p.publicKey).filter((publicKey) => !gave?.has(publicKey)),
        warnings: options.warnings?.(id) ?? [],
      };
    };
    const readsYou = (author: string) => author === me || (options.readers?.has(author) ?? false);
    const events = listed("events")
      .map(({ id, thread, latest, earliest }) => {
        const { when, ends, cancelled } = latest;
        const state = eventState({ when: when!, ends, cancelled }, clock);
        return { id, thread, latest, state, when: when!, created: earliest.created };
      })
      .sort(inOrder)
      .map(({ id, thread, latest, state, when }): EventView => {
        const [yes, maybe, no] = EVENT_ANSWERS.map((word) => answered(id, word)) as [
          AnsweredView,
          AnsweredView,
          AnsweredView,
        ];
        const of = offerOfEvent(latest);
        const title = of === undefined ? undefined : shown.get(contentKey(of))?.latest.title;
        return {
          item: thread.item!,
          when,
          ...(latest.ends === undefined ? {} : { ends: latest.ends }),
          state,
          ...(of === undefined ? {} : { offer: { ref: contentKey(of), ...(title === undefined ? {} : { title }) } }),
          replies: thread.replies,
          ...trustmarkViews(id),
          readsYou: readsYou(latest.key.author),
          yes,
          maybe,
          no,
          ...invitedTo(id, latest),
        };
      });
    const ofOffer = Map.groupBy(
      events.filter(({ state }) => state !== "past"),
      ({ offer }) => offer?.ref,
    );
    const offers = listed("offers")
      .sort((a, b) => Date.parse(b.earliest.created) - Date.parse(a.earliest.created) || compare(a.id, b.id))
      .map(({ id, thread, latest }): OfferView => {
        const kind = latest.offer!;
        return {
          item: thread.item!,
          kind,
          state: offerState(latest, clock),
          ...(latest.until === undefined ? {} : { until: latest.until }),
          replies: thread.replies,
          ...trustmarkViews(id),
          readsYou: readsYou(latest.key.author),
          ...(gathersInterest(kind) ? { interested: answered(id, "interested") } : {}),
          ...(takesEvents(kind) ? { dates: ofOffer.get(id) ?? [] } : {}),
        };
      });
    return { threads: roots.map((r) => r.thread), photos, offers, events, ghostContent, newest, standIns: allStandIns };
  };

  if (options.roots !== undefined) {
    for (const id of options.roots) if (!visited.has(id)) start(id);
    return finish();
  }

  for (const [id, { latest }] of shown) {
    if (isReply(id, latest)) continue;
    start(id);
  }
  for (const id of new Set([...children.keys(), ...reactions.keys(), ...(options.motions?.keys() ?? [])])) {
    if (shown.has(id)) continue;
    // A stand-in is in its post's thread. What is left of it is private, and starts one as before.
    // A gap is in the thread of its event.
    if (gaps.has(id) || (standIns.has(id) && repliesTo(id).length === 0)) continue;
    start(id);
  }
  // What is left is replies in a loop, which no post or placeholder leads to.
  // The earliest of each loop starts a thread.
  const left = [...shown]
    .filter(([id]) => !visited.has(id))
    .sort(([a, x], [b, y]) => Date.parse(x.earliest.created) - Date.parse(y.earliest.created) || compare(a, b));
  for (const [id] of left) {
    if (visited.has(id)) continue;
    start(id);
  }

  return finish();
}

/**
 * The feed of its own that a piece of content belongs to, by its latest
 * version, or `undefined` for what is in the threads. This is the one place
 * that decides it: a kind of content with a tab of its own is added here.
 * `latestOf` gives the latest version of other content: whether an item is a
 * event can depend on what it names.
 */
export function ownFeed(item: Item, latestOf: (ref: Ref) => Item | undefined): OwnFeed | undefined {
  return isPhoto(item) ? "photos" : isOffer(item) ? "offers" : isAnyEvent(item, latestOf) ? "events" : undefined;
}

type OwnFeed = "photos" | "offers" | "events";

/** One person's answer that counts, and its word. */
interface Answered {
  readonly word: AnswerWord;
  readonly item: Item;
}

/**
 * Takes out of `byContent` what belongs to the feed of photos, and whatever
 * answers that at any depth: a reply or a reaction to a photo is in no list.
 * Gives the photos, and for each the hearts that it was given.
 *
 * An offer and an event stay, with the replies to them, and each starts a
 * thread that `buildThreads` puts among the offers or the events. What goes is
 * every answer, with whatever answers one, and each reaction to an offer or an
 * event. Gives for each of those who answered it, and with which word: the
 * answer that counts for each person. A word we do not know is left out,
 * and whoever gave one is in `gave` all the same. A private event that is not
 * for `me` goes too, with whatever answers it.
 * `own` has the feed of each that has one, as `ownFeed` gives it.
 */
function takeApart(
  byContent: Map<string, Content>,
  own: ReadonlyMap<string, OwnFeed | undefined>,
  me: string,
): {
  photos: Map<string, Content>;
  hearts: Map<string, Item[]>;
  answered: Map<string, Map<string, Answered>>;
  gave: Map<string, ReadonlySet<string>>;
} {
  const photos = new Map([...byContent].filter(([id]) => own.get(id) === "photos"));
  const hearts = new Map<string, Item[]>();
  const answered = new Map<string, Map<string, Answered>>();
  const gave = new Map<string, ReadonlySet<string>>();
  /** The people of each private event. */
  const invited = new Map<string, ReadonlySet<string>>();
  for (const [id, { latest }] of byContent) {
    const { key, to } = latest;
    if (to !== undefined && isEvent(latest)) invited.set(id, new Set(peopleOfEvent({ key, to })));
  }
  const elsewhere = [...invited].filter(([, people]) => !people.has(me)).map(([id]) => id);
  const given = [...byContent].filter(([, { latest }]) => isAnswer(latest));
  /** The words that each offer and each event can be answered with. */
  const words = new Map<string, readonly AnswerWord[]>();
  for (const [id, { latest }] of byContent) {
    const feed = own.get(id);
    if (feed === "offers") words.set(id, offerAnswers(latest.offer!));
    else if (feed === "events") words.set(id, EVENT_ANSWERS);
  }
  if (photos.size === 0 && given.length === 0 && words.size === 0) return { photos, hearts, answered, gave };
  for (const [target, by] of countingAnswers(
    given.map(([, { latest }]) => latest),
    (target) => words.get(target) ?? [],
    (target) => invited.get(target),
  )) {
    gave.set(target, new Set(by.keys()));
    const said = [...by].map(([key, item]) => [key, item, knownAnswer(answerWord(item))] as const);
    answered.set(
      target,
      new Map(said.flatMap(([key, item, word]) => (word === undefined ? [] : [[key, { word, item }]]))),
    );
  }
  const answers = new Map<string, string[]>();
  for (const [id, { latest }] of byContent) {
    for (const ref of [latest.refs[0], latest.thread]) {
      if (ref === undefined) continue;
      const target = contentKey(ref);
      const all = answers.get(target) ?? [];
      answers.set(target, all);
      all.push(id);
    }
  }
  // A loop closes where an answer is found already.
  const gone = new Set([...photos.keys(), ...given.map(([id]) => id), ...elsewhere]);
  for (const id of gone) for (const answer of answers.get(id) ?? []) gone.add(answer);
  for (const asked of words.keys()) {
    for (const id of answers.get(asked) ?? []) if (isReaction(byContent.get(id)!.latest)) gone.add(id);
  }
  for (const id of gone) {
    const latest = byContent.get(id)?.latest;
    byContent.delete(id);
    if (latest === undefined || !isReaction(latest) || reactionEmoji(latest) !== HEART) continue;
    const target = contentKey(latest.refs[0]!);
    if (!photos.has(target)) continue;
    const given = hearts.get(target) ?? [];
    hearts.set(target, given);
    given.push(latest);
  }
  return { photos, hearts, answered, gave };
}

/** One person's acknowledgement of one piece of content, and whether its author confirmed it. */
interface Acked {
  readonly item: Item;
  readonly confirmed: boolean;
}

/**
 * By the content each names, `<public key>/<contentid>`, the acknowledgements
 * among `items`, with those that confirmations hold a copy of, and the earliest
 * first. Each person counts once, by the latest version they acknowledged. One
 * of an acknowledgement is left out. See "Acknowledgements" in docs/format.md.
 */
function acknowledgementsOf(items: readonly Item[], byContent: ReadonlyMap<string, Content>): Map<string, Acked[]> {
  const found = new Map<string, Item>();
  const confirmed = new Set<string>();
  for (const item of items) {
    const { confirms } = item.acknowledgement!;
    if (confirms === undefined) found.set(formatRef(item.key), item);
    else {
      confirmed.add(formatRef(confirms.key));
      // The copy stands for an acknowledgement that is no longer in its author's tree, or is not here.
      if (!found.has(formatRef(confirms.key))) found.set(formatRef(confirms.key), confirms);
    }
  }
  /** By the content, by who acknowledged it, the one that counts. */
  const each = new Map<string, Map<string, Acked>>();
  for (const [key, item] of found) {
    const to = item.refs[0]!;
    const target = contentKey(to);
    const named = byContent.get(target)?.latest;
    if (named !== undefined && isAcknowledgement(named)) continue;
    const by = each.get(target) ?? new Map<string, Acked>();
    each.set(target, by);
    const now = { item, confirmed: confirmed.has(key) };
    const seen = by.get(item.key.author);
    const before = seen?.item.refs[0]!.version ?? 0;
    if (seen === undefined || to.version! > before || (to.version === before && now.confirmed && !seen.confirmed)) {
      by.set(item.key.author, now);
    }
  }
  return new Map(
    [...each].map(([target, by]) => [
      target,
      [...by.values()].sort(
        (a, b) =>
          Date.parse(a.item.created) - Date.parse(b.item.created) || compare(a.item.key.author, b.item.key.author),
      ),
    ]),
  );
}

/** One person's trust mark on one piece of content, and whether it is for the text shown. */
interface Marking {
  readonly item: Item;
  readonly holds: boolean;
}

/**
 * By the content each names, `<public key>/<contentid>`, the trust marks among
 * `marks`, the earliest first. Each person counts once, by one that holds if
 * they have it. One on content that is not here, on the marker's own, or on
 * something that cannot be marked is left out. See "Trust marks" in docs/format.md.
 */
function trustmarksOf(
  marks: readonly Item[],
  shown: ReadonlyMap<string, Content>,
  texts: ReadonlyMap<string, string>,
): Map<string, Marking[]> {
  const each = new Map<string, Map<string, Marking>>();
  for (const item of marks) {
    const to = item.refs[0]!;
    const target = contentKey(to);
    const latest = shown.get(target)?.latest;
    if (latest === undefined || !canBeMarked(latest) || to.author === item.key.author) continue;
    const holds = to.version === latest.key.version && texts.get(formatRef(to)) === markedHash(item);
    const by = each.get(target) ?? new Map<string, Marking>();
    each.set(target, by);
    const seen = by.get(item.key.author);
    if (seen === undefined || (holds && !seen.holds)) by.set(item.key.author, { item, holds });
  }
  return new Map(
    [...each].map(([target, by]) => [
      target,
      [...by.values()].sort(
        (a, b) =>
          Date.parse(a.item.created) - Date.parse(b.item.created) || compare(a.item.key.author, b.item.key.author),
      ),
    ]),
  );
}

/**
 * The stand-ins: by each missing reply by a ghost, the post whose thread it is
 * in. Public answers by you or a connection name the post in their `thread`,
 * and none names another. The post is here, public, starts a thread, and is
 * yours or a connection's. `isReply` says what starts none: an event of an offer
 * does, although it has a `ref`. `placed` adds those that lookups left.
 */
function standInsOf(
  shown: ReadonlyMap<string, Content>,
  children: ReadonlyMap<string, readonly string[]>,
  isGhost: (publicKey: string) => boolean,
  isReply: (id: string, item: Item) => boolean,
  placed: ReadonlyMap<string, string> = new Map(),
): Map<string, string> {
  const isPost = (id: string) => {
    const latest = shown.get(id)?.latest;
    return latest !== undefined && !isReply(id, latest) && latest.to === undefined && !isGhost(latest.key.author);
  };
  const missing = (id: string) => !shown.has(id) && isGhost(id.split("/")[0]!);
  const found = new Map<string, string>();
  for (const [target, replies] of children) {
    if (!missing(target)) continue;
    const named = new Set<string>();
    for (const reply of replies) {
      const { latest } = shown.get(reply)!;
      if (latest.thread === undefined || latest.to !== undefined || isGhost(latest.key.author)) continue;
      named.add(contentKey(latest.thread));
    }
    // Two that differ cannot both be right, and nothing says which is.
    const [post] = named;
    if (named.size === 1 && isPost(post!)) found.set(target, post!);
  }
  for (const [target, post] of placed) {
    if (!found.has(target) && missing(target) && isPost(post) && children.has(target)) found.set(target, post);
  }
  return found;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The items in `theirs` that answer `post`, at any depth: each replies to the
 * post, to another reply there, or to one in `items`. Every version of each.
 * Reactions, acknowledgements, trust marks, votes and results are left out. So
 * are the events of an offer, with the replies to them: each starts a
 * thread of its own. `post` is `<public key>/<contentid>`.
 */
export function repliesUnder(post: string, items: readonly Item[], theirs: readonly Item[]): Item[] {
  const latest = new Map<string, Item>();
  for (const item of [...items, ...theirs]) {
    const id = contentKey(item.key);
    if (item.key.version > (latest.get(id)?.key.version ?? 0)) latest.set(id, item);
  }
  const readable = (ref: Ref) => {
    const named = latest.get(contentKey(ref));
    return named === undefined || isSealed(named) ? undefined : named;
  };
  const children = new Map<string, string[]>();
  for (const [id, item] of latest) {
    if (isSealed(item) || isReaction(item) || isVote(item) || isResult(item)) continue;
    if (isAcknowledgement(item) || isTrustmark(item) || isAnswer(item)) continue;
    if (item.refs.length === 0 || isAnyEvent(item, readable)) continue;
    const target = contentKey(item.refs[0]!);
    const replies = children.get(target) ?? [];
    children.set(target, replies);
    replies.push(id);
  }
  // A loop closes where a reply is found already.
  const found = new Set<string>([post]);
  for (const id of found) for (const child of children.get(id) ?? []) found.add(child);
  return theirs.filter((item) => found.has(contentKey(item.key)));
}

/**
 * Whether `author` wrote or reacted to anything under `top`, at any depth, as
 * a thread shows it. `top` is `<public key>/<contentid>`, and need not be in `items`.
 */
export function isInThread(author: string, top: string, items: readonly Item[]): boolean {
  const answers = Map.groupBy(
    items.filter(
      (item) =>
        item.refs.length > 0 &&
        ![isSealed, isAcknowledgement, isTrustmark, isAnswer, isVote, isResult].some((is) => is(item)),
    ),
    (item) => contentKey(item.refs[0]!),
  );
  // A loop closes where an answer is found already.
  const found = new Set([top]);
  for (const id of found) {
    for (const { key } of answers.get(id) ?? []) {
      if (key.author === author) return true;
      found.add(contentKey(key));
    }
  }
  return false;
}

/** What a follower's profile calls someone, from the `connection` line it has for them. */
export function followerView(
  publicKey: string,
  line: Pick<Connection, "handle" | "alias" | "trust">,
  names: ReadonlyMap<string, string>,
): FollowerView {
  const name = names.get(publicKey);
  const trust = trustOf(line);
  return {
    publicKey,
    ...(name === undefined ? {} : { name }),
    ...(line.handle === undefined ? {} : { handle: line.handle }),
    ...(line.alias === undefined ? {} : { alias: line.alias }),
    ...(trust === undefined ? {} : { trust }),
  };
}

/** Who can read a private item, as its author says. */
function privateView(
  { key, to }: { readonly key: Item["key"]; readonly to: readonly string[] },
  me: string,
  names: ReadonlyMap<string, string>,
  encryptKeys: ReadonlyMap<string, string>,
  strangers: ReadonlyMap<string, PersonView> = new Map(),
): PrivateView {
  const reader = (publicKey: string): ReaderView => {
    const stranger = strangers.get(publicKey);
    const name = names.get(publicKey) ?? (stranger === undefined ? undefined : personName(stranger));
    return { publicKey, ...(name === undefined ? {} : { name }), me: publicKey === me };
  };
  const { leftOut } = audienceOf({ key, to }, me, (publicKey) => encryptKeys.get(publicKey));
  return { to: to.map(reader), leftOut: leftOut.map(reader) };
}

/** One item as the reader shows it. `created` is the time of the earliest version of it. */
function itemView(
  item: Item,
  created: string,
  me: string,
  names: ReadonlyMap<string, string>,
  { encryptKeys = new Map(), sent, linkOf, strangers }: FeedOptions = {},
): ItemView {
  const name = names.get(item.key.author);
  const text = asText(item);
  // A photo's caption is text, so what looks like a link in it is none.
  const plain = linkOf === undefined || !isMarkdown(item) || isPhoto(item);
  const links = plain ? [] : linksNamed(text ?? "", linkOf, item.to !== undefined);
  return {
    key: formatRef(item.key),
    author: item.key.author,
    ...(name === undefined ? {} : { name }),
    mine: item.key.author === me,
    created,
    edited: item.key.version !== 1,
    type: item.type,
    ...(item.title === undefined ? {} : { title: item.title }),
    ...(text === undefined ? {} : { text }),
    tags: item.tags,
    files: item.files,
    ...(links.length === 0 ? {} : { links }),
    ...(item.to === undefined
      ? {}
      : { private: privateView({ key: item.key, to: item.to }, me, names, encryptKeys, strangers) }),
    ...(item.key.author === me && sent !== undefined ? { sent: sent(item.key) } : {}),
  };
}

/**
 * `feed` with only the threads in which the post or any reply has `tag`,
 * each of them whole, and only the photos, the offers and the events that have it. A placeholder has no tags.
 */
export function withTag(feed: Feed, tag: string): Feed {
  return {
    ...feed,
    threads: feed.threads.filter((thread) => hasTag(thread, tag)),
    photos: feed.photos.filter((photo) => photo.item.tags.includes(tag)),
    offers: feed.offers.filter((offer) => isUnderTag(offer, tag)),
    events: feed.events.filter((event) => isUnderTag(event, tag)),
  };
}

/** Whether an offer or an event, or any reply under it, has `tag`. */
export const isUnderTag = ({ item, replies }: OfferView | EventView, tag: string): boolean =>
  hasTag({ item, replies }, tag);

function hasTag(thread: Pick<ThreadView, "item" | "replies">, tag: string): boolean {
  return thread.item?.tags.includes(tag) === true || thread.replies.some((reply) => hasTag(reply, tag));
}

/** Each message in `groups` that has `tag`, with its group, the latest first. The feed has no message. */
export const messagesWithTag = (
  groups: readonly GroupView[],
  tag: string,
): { readonly group: GroupView; readonly message: MessageView }[] =>
  groups
    .flatMap((group) => group.messages.map((message) => ({ group, message })))
    .filter(({ message }) => message.tags.includes(tag))
    .sort((a, b) => Date.parse(b.message.created) - Date.parse(a.message.created));

/**
 * Every tag that `withTag` gives anything in `feed` for, or `messagesWithTag` in `groups`, with how many of each kind
 * they give and how many people wrote something in them that has the tag. The tag that the most people use comes first, since someone who writes a great
 * deal counts once, and of those with as many people the one with the most of all kinds together.
 */
export function tagsOf(
  { threads, photos, offers, events }: Pick<Feed, TaggedKind>,
  groups: readonly GroupView[],
): TagView[] {
  type Kind = TaggedKind | "messages";
  type Seen = Record<Kind, number> & { readonly people: Set<string> };
  const found = new Map<string, Seen>();
  const count = (kind: Kind, all: readonly Tagged[]) => {
    for (const one of all) {
      for (const [tag, authors] of taggersOf(one)) {
        const seen: Seen = found.get(tag) ?? {
          ...{ threads: 0, photos: 0, offers: 0, events: 0, messages: 0 },
          people: new Set(),
        };
        found.set(tag, seen);
        seen[kind]++;
        for (const author of authors) seen.people.add(author);
      }
    }
  };
  count("threads", threads);
  count(
    "photos",
    photos.map(({ item }) => ({ item, replies: [] })),
  );
  count("offers", offers);
  count("events", events);
  count(
    "messages",
    groups.flatMap(({ messages }) => messages.map((item) => ({ item, replies: [] }))),
  );
  const all = (tag: TagView) => tag.threads + tag.photos + tag.offers + tag.events + tag.messages;
  return [...found]
    .map(([tag, { people, ...counts }]) => ({ tag, ...counts, people: people.size }))
    .sort((a, b) => b.people - a.people || all(b) - all(a) || compare(a.tag, b.tag));
}

/** A thread, or anything else that can have a tag, which has no replies when it can have none. */
interface Tagged {
  readonly item?: Pick<ItemView, "tags" | "author">;
  readonly replies: readonly Tagged[];
}

/** Each tag in a thread, and who wrote something there that has it. */
function taggersOf(thread: Tagged, found = new Map<string, Set<string>>()) {
  for (const tag of thread.item?.tags ?? []) {
    found.set(tag, (found.get(tag) ?? new Set()).add(thread.item!.author));
  }
  for (const reply of thread.replies) taggersOf(reply, found);
  return found;
}

/** The types whose body the reader can show. The front end renders Markdown. */
const TEXT_TYPES = new Set(["text/markdown", "text/plain"]);

/** An item's media type, without its parameters. */
const mediaType = (item: Item): string => item.type.split(";")[0]!.trim().toLowerCase();

/** The body as text, if the type is a text type and the body is valid UTF-8. */
function asText(item: Item): string | undefined {
  if (!TEXT_TYPES.has(mediaType(item))) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(item.body);
  } catch {
    return undefined;
  }
}
