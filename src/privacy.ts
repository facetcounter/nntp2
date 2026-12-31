/**
 * What the command and the app both say about what is private, and how they
 * divide what is not published. Words and types only, so that a page can use it.
 */
import type {
  AcknowledgementView,
  Change,
  Discarded,
  GroupView,
  ItemView,
  PersonView,
  Publishes,
  PublishState,
  ReaderView,
  Sent,
  TrustmarkView,
} from "./views.ts";

/** Shown before anything private is signed, and before it is published. */
export const PRIVATE_WARNING =
  "Only the people you chose can open this. It stays encrypted in public for good. " +
  "If one of their keys ever leaks, it can be read. They can also copy it.";

/** Shown after `PRIVATE_WARNING` where what is private can have images, and before any of it is published. */
export const PRIVATE_IMAGES_NOTE =
  "An image in it is encrypted too. Anyone can see that the image is there, and roughly how large it is.";

/** Shown after those two before a private event is signed: an answer is in the repository of whoever gave it. */
export const EVENT_PEOPLE_NOTE =
  "Everyone you invite sees who else is invited, who is coming, and where each of you publishes. " +
  "Their computers read the repositories of the others, and that tells their hosts.";

/** Shown before a vote is signed. Others keep proof of a vote on purpose: see the content skill. */
/** Said when a motion is removed, and before. */
export const MOTION_REMOVED = "The votes and results that people made on it stay in their repositories.";

export const VOTE_WARNING =
  "You vote once. After it is published you cannot change it or take it back, and others keep proof of it.";

/** Shown where the user makes or changes their profile, which publishes itself. */
export const PROFILE_PUBLIC = "Your handle, your bio and your public key become public, for good.";

/** Shown where the user adds a connection, which is in the profile. */
export const CONNECTION_PUBLIC = "A connection is public: anyone who reads your profile can see whom you pull from.";

/** Beside the choice of how well the user knows a connection: the step is in the profile. */
export const TRUST_PUBLIC =
  "Anyone can read this in your profile, and so can they. Older copies of your profile keep it after you change it.";

/** Shown before a publish that commits something. It writes the index, which is not in the list of changes. */
export const INDEX_NOTE = "The list of what you publish is updated too.";

/** What removing something of the user's own leaves behind. See "Published is permanent" in the content skill. */
export const SENT_NOTE: Readonly<Record<Sent, string>> = {
  no: "This was never published, so nobody has it.",
  yes: "Copies may remain.",
  maybe: "An earlier publish may have sent it.",
};

/** What to say after something is removed. */
export const removedNote = (sent: Sent): string => `Removed from your repository. ${SENT_NOTE[sent]}`;

/** What becomes of a file when the user discards what is not published. */
export const BECOMES: Readonly<Record<Discarded["becomes"], string>> = {
  deleted: "deleted",
  undone: "goes back to what you published",
  back: "comes back",
};

/** Shown before anything is discarded. */
export const DISCARD_NOTE = "This cannot be undone. What you never published exists nowhere else.";

/** Shown with what an earlier publish had, where the user is asked whether to discard. */
export const DISCARD_UNSURE =
  "An earlier publish of these failed, and may have arrived all the same. This is looked up first. What did arrive " +
  "stays published, and you get it back as it was sent.";

const AT_ONCE_TIMES =
  "The time of each thing you do can be seen by anyone, also for private posts. Two people who write to each other " +
  "privately, minutes apart, can be seen to be talking.";

/**
 * Shown beside the button that makes and publishes the first profile: whoever is new starts with publishing at once,
 * and is not asked. `change` says where to choose otherwise.
 */
export const startsAtOnce = (change: string): readonly string[] => [
  "After this, everything you do here is published at once, without asking: posts, replies, reactions, edits and " +
    `removals. Publishing is permanent. ${change}`,
  AT_ONCE_TIMES,
];

/** Said once, when a choice about when to publish came from another computer of the user. `change` says how to undo "at once". */
export const chosenElsewhere = (when: Publishes, change: string): string =>
  when === "at-once"
    ? "You chose on another computer to publish at once, so that holds here too. What waits here goes out with the " +
      `next thing you do. ${change}`
    : 'You chose on another computer to press "Publish" yourself, so that holds here too.';

/** What changes that choice, for the command, for the app, and for a message that both can show. */
export const CHANGE_WITH_COMMAND = '"nntp2 repository set --publish on-demand" changes it.';
export const CHANGE_IN_SETTINGS = '"When to publish" under "Settings" changes it.';
export const CHANGE_EITHER_WAY =
  '"When to publish" under "Settings" changes it, and so does "nntp2 repository set --publish on-demand".';

/** Said once going back to "on-demand" has reached the host, and nothing else went there. */
const CHOICE_PUBLISHED = "Published your choice, for your other computers. Nothing that you wrote went with it.";

/** Said in its place when "at once" came back with that publish. `chosenElsewhere` then says what holds. */
const CHOICE_LOST =
  "Your choice was not kept, because one that you made on another computer has a later time. If you made that one " +
  "first, one of the two clocks is wrong.";

/** Said after a publish of the private memory alone, which brought the choice `arrived`, if any. */
export const choicePublished = (arrived: Publishes | undefined): string =>
  arrived === "at-once" ? CHOICE_LOST : CHOICE_PUBLISHED;

/** Said when that failed. It does not say what holds here: a later choice can have come from the host before that. */
export const CHOICE_NOT_PUBLISHED = "Your other computers have not got your choice yet.";

/** Shown before the user chooses to publish at once, which is their yes to every publish after it. */
export const AT_ONCE_NOTES: readonly string[] = [
  "From now on, everything you do here is published at once: posts, replies, reactions, edits and removals. " +
    "You will not be asked again.",
  "This holds on every computer where you use nntp2, from its next publish. What waits there then goes out too, with " +
    "the next thing you do there.",
  AT_ONCE_TIMES,
];

/** Shown the first time the user acknowledges something. `author` is what they call its author. */
export const acknowledgeWarning = (author = "the author"): string =>
  "Everyone who follows you can see that you acknowledged this, and when. " +
  `If ${author} confirms it, ${author} keeps a signed copy that you cannot take back.`;

/** Shown when the user takes back an acknowledgement that was confirmed. */
export const CONFIRMED_COPY = "It was confirmed, and the confirmation holds a signed copy of it, which stays.";

/** What one acknowledgement says about itself: whether it is confirmed, and what was read. */
function acknowledgementNotes(a: AcknowledgementView): string[] {
  return [
    ...(a.confirmed ? ["confirmed"] : []),
    ...(a.otherText ? ["another text of this version"] : a.earlier ? ["an earlier version"] : []),
  ];
}

/**
 * The line under an item that says who acknowledged it, as in "Acknowledged by
 * Brian and Phil" or "Acknowledged by Brian, confirmed". Undefined when nobody did.
 */
export function acknowledgedLine(acknowledgements: readonly AcknowledgementView[]): string | undefined {
  if (acknowledgements.length === 0) return undefined;
  const each = acknowledgements.map((a) =>
    [a.mine ? "you" : (a.name ?? `${a.publicKey.slice(0, 8)}…`), ...acknowledgementNotes(a)].join(", "),
  );
  const noted = acknowledgements.some((a) => acknowledgementNotes(a).length > 0);
  return `Acknowledged by ${noted ? each.join("; ") : new Intl.ListFormat("en").format(each)}`;
}

/** What the user's own acknowledgement of someone else's item says, as in "You acknowledged this, and Phil confirmed". */
export function ownAcknowledgement(a: AcknowledgementView, author: string): string {
  const what = a.otherText
    ? "You acknowledged another text of this version"
    : a.earlier
      ? "You acknowledged an earlier version"
      : "You acknowledged this";
  return a.confirmed ? `${what}, and ${author} confirmed` : what;
}

/** Shown by the command before it marks something, where who can read that is not known yet. */
export const TRUSTMARK_NOTE =
  "This says that you believe what it says. Everyone who can read it and follows you can see that, with your name. " +
  "If its author edits it, your mark stays with the text you read.";

/** Shown before the user marks `item` as trustworthy. For a private item, it names who can read the mark. */
export function trustmarkNote(item: ItemView, what: "post" | "reply"): string {
  const author = item.name ?? `${item.author.slice(0, 8)}…`;
  const leftOut = new Set(item.private?.leftOut.map((r) => r.publicKey));
  const readers: ReaderView[] = [
    { publicKey: item.author, ...(item.name === undefined ? {} : { name: item.name }), me: false },
    ...(item.private?.to.filter((r) => !r.me) ?? []),
  ].filter((r) => !leftOut.has(r.publicKey));
  const who =
    item.private === undefined
      ? "Everyone who follows you can see it, with your name."
      : readers.length === 0
        ? "Only you can see it."
        : `${readerNames(readers)} can see it, with your name.`;
  return (
    `This says that you believe what this ${what} says. ${who} ` +
    `If ${author} edits the ${what}, your mark stays with the text you read.`
  );
}

/**
 * The lines under an item that name who marked it as trustworthy: those whose
 * mark is for the text shown, and those whose mark is for another. They say who
 * believes it, and never that it is trustworthy.
 */
export function trustmarkLines(marks: readonly TrustmarkView[] = []): { shown?: string; other?: string } {
  const who = (some: readonly TrustmarkView[]) => {
    const names = some.filter((m) => !m.mine).map((m) => m.name ?? `${m.publicKey.slice(0, 8)}…`);
    return new Intl.ListFormat("en").format([...(some.some((m) => m.mine) ? ["You"] : []), ...names]);
  };
  const shown = marks.filter((m) => !m.otherText);
  const other = marks.filter((m) => m.otherText);
  return {
    ...(shown.length === 0 ? {} : { shown: `${who(shown)} marked this as trustworthy` }),
    ...(other.length === 0 ? {} : { other: `${who(other)} marked a different version of this as trustworthy` }),
  };
}

/** What to say where the user chose nobody. */
export const ONLY_YOU = "Only you can read this.";

/** What to call some people, in a list. One with no name is the start of their key. */
export function readerNames(readers: readonly ReaderView[]): string {
  const names = readers.map((r) => (r.me ? "you" : (r.name ?? `${r.publicKey.slice(0, 8)}…`)));
  // You first, as in "for you and Phil".
  const sorted = [...names.filter((n) => n === "you"), ...names.filter((n) => n !== "you")];
  return new Intl.ListFormat("en").format(sorted);
}

/** Who can read a private item, as its author says: a file cannot prove it. Undefined for a public one. */
export function whoCanRead(item: ItemView): string | undefined {
  if (item.private === undefined) return undefined;
  const { to } = item.private;
  if (item.mine) return to.length === 0 ? ONLY_YOU : `You sent this to ${readerNames(to)}.`;
  const author = item.name ?? `${item.author.slice(0, 8)}…`;
  return `${author} says this is for ${readerNames(to)}.`;
}

/** Someone, with what is known of what to call them. */
export type Named = Pick<PersonView, "publicKey" | "name" | "followed">;

/**
 * What to call someone in a group. A name that one of the user's connections
 * has for them is always said to be that connection's.
 */
export function personName({ publicKey, name, followed }: Named): string {
  if (name !== undefined) return name;
  const theirs = followed?.handle ?? followed?.alias;
  if (theirs === undefined) return `${publicKey.slice(0, 8)}…`;
  return `${theirs} (as ${followed!.name ?? `${followed!.publicKey.slice(0, 8)}…`} follows them)`;
}

/** What to call a group: everyone in it but the user. */
export const groupName = ({ people }: Pick<GroupView, "people">): string =>
  new Intl.ListFormat("en").format(people.map(personName));

/** What to show a group under: the title that its messages give it, or its people when it has none. */
export const groupLabel = (group: Pick<GroupView, "people" | "title">): string => group.title ?? groupName(group);

/** What someone did who changed the title of a group. The title is theirs, as they wrote it. `mine` is for the user. */
export const titleChange = (title: string, name: string, mine: boolean): string =>
  mine ? `You changed the group's title to: ${title}` : `${name} changed the group's title to: ${title}`;

/** Said once a message made a new group, so that a slip in the list of people does not go unseen. */
export const startsGroup = (group: Pick<GroupView, "people">): string =>
  `This starts a group with ${groupName(group)}.`;

/** What reading a group tells others, for where one is first opened. */
export const GROUP_NOTE =
  "Everyone in a group learns where everyone else in it publishes. Your computer reads their repositories, " +
  "also of people you do not follow, and that tells their hosts that someone at your address reads them.";

/** What to say where the user is asked whether to stop reading a group. */
export const STOP_NOTE =
  "Its messages are hidden, and people you know only through it are not read any more. " +
  "The others are not told, and can go on writing. You can read it again at any time.";

/** The two halves of what is not published. Each has a warning of its own. */
export type Section = "public" | "private";

/** What one section holds: its changes, and how many commits that are not pushed changed something in it. */
export interface SectionState {
  readonly changes: readonly Change[];
  readonly unpushed: number;
  readonly empty: boolean;
}

export function sectionOf(state: PublishState, section: Section): SectionState {
  const changes = state.changes.filter((c) => c.private === (section === "private"));
  const unpushed = section === "private" ? state.unpushedPrivate : state.unpushedPublic;
  return { changes, unpushed, empty: changes.length === 0 && unpushed === 0 };
}
