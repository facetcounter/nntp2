/** Events: something that happens at a time, and who is coming. See "Events" in docs/format.md. */
import {
  eventState,
  eventTitleProblem,
  takesEvents,
  isAnyEvent,
  isLater,
  offerOfEvent,
  peopleOfEvent,
} from "../events.ts";
import { isUnderTag } from "../feed.ts";
import { ImageError } from "../image.ts";
import type { Item } from "../item.ts";
import type { Identity } from "../keys.ts";
import { isOffer, offerState } from "../offers.ts";
import { cancelOwnEvent, type NewImage, writeOwnPost } from "../own/items.ts";
import { formatRef, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { isSealed } from "../private.ts";
import { readVersions } from "../tree.ts";
import type { Events, Signed } from "../views.ts";
import { envelopeOf, refuseStrangers } from "./envelope.ts";
import { feedOf } from "./feed.ts";
import { circleOf, peopleCalled, withField } from "./group.ts";
import {
  field,
  laterTime,
  onlyFields,
  type OwnRef,
  ownRefField,
  stringField,
  tagField,
  textField,
  timeOf,
  titleField,
  yesField,
} from "./input.ts";
import { imagesField } from "./post.ts";
import { ownKeyNotes, refuseLinks, withNotes } from "./readers.ts";
import { defineVerb, NotFound, type Paths, publishedUser, Refused, refusing, WrongInput } from "./verb.ts";

/**
 * Whether `item` is an event, on its own or as one of an offer. `versionsOf`
 * reads what the item names, the oldest first, from where the item came from. A
 * version that the user cannot open counts as not here, as in the feed.
 */
export async function isEventIn(item: Item, versionsOf: (ref: Ref) => Promise<readonly Item[]>): Promise<boolean> {
  const ref = offerOfEvent(item);
  const named = ref === undefined ? undefined : (await versionsOf(ref)).filter((version) => !isSealed(version)).at(-1);
  return isAnyEvent(item, () => named);
}

/** The same, for an item of the user's own. */
export async function isOwnEvent(paths: Paths, identity: Identity, item: Item): Promise<boolean> {
  const encryption = await encryptionOf(identity);
  return isEventIn(item, (ref) => readVersions(paths.meDir, ref, encryption));
}

/** The offer of the user's own that `ref` names. Refuses one that takes no new event. */
async function offerForEvent(paths: Paths, identity: Identity, ref: OwnRef): Promise<Item> {
  if (ref.author !== undefined && ref.author !== identity.publicKey) {
    throw new WrongInput(`that is ${ref.author}'s offer. You can attach events only to your own.`);
  }
  const own = { author: identity.publicKey, id: ref.id };
  const offer = (await readVersions(paths.meDir, own, await encryptionOf(identity))).at(-1);
  if (offer === undefined) throw new WrongInput(`you have no content ${ref.id}`);
  if (!isOffer(offer) || !takesEvents(offer.offer!)) throw new WrongInput("only an offer to teach can have events");
  const state = offerState(offer, Date.now());
  if (state === "ended") throw new WrongInput("that offer has ended, so it takes no new event");
  if (state === "unavailable") throw new WrongInput("that offer is not available, so it takes no new event");
  return offer;
}

interface NewEvent {
  /** Left out only for an event of an offer, which then has the title of the offer. */
  readonly title?: string;
  readonly when: string;
  readonly ends?: string;
  readonly text: string;
  readonly images: readonly NewImage[];
  readonly offer?: OwnRef;
  /** Makes it private, for the user and these people. */
  readonly with?: readonly string[];
}

/**
 * What a private event for `people`, the user among them, is sealed and signed
 * with. A next version is for the same people, whether or not they and the user
 * still follow each other.
 */
export async function eventEnvelope(paths: Paths, event: Item & { readonly to: readonly string[] }) {
  return envelopeOf(paths, await circleOf(paths), peopleOfEvent(event), "next version");
}

/** Whether an event of the user's own is private. */
export const isPrivateEvent = (event: Item): event is Item & { readonly to: readonly string[] } =>
  event.to !== undefined;

/**
 * Signs an event. The text may be empty: the title and the time say what
 * happens. With `offer`, an offer to teach of the user's own, it is attached to that.
 * With `with`, it is private, for those people: each a connection of the user who
 * has the user as one.
 */
export const eventCreate = defineVerb<NewEvent, Signed>({
  thing: "event",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "title", "when", "ends", "text", "images", "offer", "with");
    const offer = field(given, "offer") === undefined ? undefined : ownRefField(given, "offer");
    const invited = field(given, "with") === undefined ? undefined : withField(given, "event");
    if (offer !== undefined && invited !== undefined) throw new Refused("an event of an offer is public");
    const title = titleField(given);
    const problem = title === undefined && offer !== undefined ? undefined : eventTitleProblem(title ?? "");
    if (problem !== undefined) throw new Refused(problem);
    const when = laterTime(stringField(given, "when"), "when");
    const until = stringField(given, "ends");
    const ends = until === undefined ? undefined : timeOf(until, "ends");
    // Both are to the second by now, as a reader compares them.
    if (ends !== undefined && !isLater(ends, when)) throw new Refused('"ends" has to be later than "when"');
    return {
      ...(title === undefined ? {} : { title }),
      ...(offer === undefined ? {} : { offer }),
      when,
      ...(ends === undefined ? {} : { ends }),
      text: textField(given, true),
      images: imagesField(given),
      ...(invited === undefined ? {} : { with: invited }),
    };
  },
  async run(paths, { when, ends, offer: ref, title: given, with: who, ...post }) {
    const user = await publishedUser(paths);
    const titleNow = async () => {
      const offer = ref === undefined ? undefined : await offerForEvent(paths, user.identity, ref);
      const title = given ?? offer?.title ?? "";
      const problem = eventTitleProblem(title);
      // Another tool can give an offer a longer title than ours do.
      if (problem !== undefined) throw new WrongInput(`${problem}. Give the event a title of its own.`);
      return title;
    };
    const title = await titleNow();
    const envelope = who === undefined ? undefined : await invitationTo(paths, who);
    const unopened = await refuseLinks(paths, user, post.text, envelope?.readers);
    const event = {
      when,
      ...(ends === undefined ? {} : { ends }),
      ...(ref === undefined ? {} : { offer: { author: user.identity.publicKey, id: ref.id } }),
    };
    // The offer can be edited, removed or taken back while the images are cleaned.
    const write = writeOwnPost(paths.meDir, user.identity, { ...post, ...envelope, title, event }, titleNow);
    const key = await refusing(write, ImageError);
    const notes = who === undefined ? [] : await ownKeyNotes(user);
    return { key: formatRef(key), feed: await feedOf(paths), ...withNotes(...notes, ...unopened) };
  },
});

/** What a new event for `who` is sealed and signed with. Whether there is a group of these people does not matter. */
async function invitationTo(paths: Paths, who: readonly string[]) {
  const circle = await circleOf(paths);
  const people = peopleCalled(circle, who);
  refuseStrangers(circle, people, "a private event is for");
  return envelopeOf(paths, circle, people, "event");
}

/**
 * Calls off an event of the user's own: signs its next version with
 * `cancelled: yes`. It stays in the list, so that those who answered see it.
 * Nothing takes this back. A private one is refused when one of its people
 * cannot be reached: they would come to an event that does not happen.
 */
export const eventCancel = defineVerb<{ ref: OwnRef }, Signed>({
  thing: "event",
  action: "cancel",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "ref");
    return { ref: ownRefField(given) };
  },
  async run(paths, { ref }) {
    const { identity } = await publishedUser(paths);
    if (ref.author !== undefined && ref.author !== identity.publicKey) {
      throw new Refused(`that is ${ref.author}'s event. You can cancel only your own.`);
    }
    const own = { author: identity.publicKey, id: ref.id };
    const latest = (await readVersions(paths.meDir, own, await encryptionOf(identity))).at(-1);
    if (latest === undefined) throw new NotFound(`you have no content ${ref.id}`);
    if (!(await isOwnEvent(paths, identity, latest))) throw new Refused("that is not an event");
    const state = eventState({ when: latest.when!, ends: latest.ends, cancelled: latest.cancelled }, Date.now());
    if (state === "past") throw new Refused("that event is past");
    if (state === "cancelled") throw new Refused("that event is cancelled already");
    const envelope = isPrivateEvent(latest) ? await eventEnvelope(paths, latest) : undefined;
    const key = await refusing(cancelOwnEvent(paths.meDir, identity, ref.id, envelope));
    return { key: formatRef(key), feed: await feedOf(paths) };
  },
});

/**
 * The events of the user and their connections, the soonest first. With `tag`
 * only those under it, and with `past` also those that are past, after the
 * others and the latest first.
 */
export const eventList = defineVerb<{ tag?: string; past: boolean }, Events>({
  thing: "event",
  action: "list",
  changes: false,
  input(given) {
    onlyFields(given, "tag", "past");
    const tag = tagField(given);
    return { ...(tag === undefined ? {} : { tag }), past: yesField(given, "past") };
  },
  async run(paths, { tag, past }) {
    const { events } = await feedOf(paths);
    return {
      events: events.filter(
        (event) => (tag === undefined || isUnderTag(event, tag)) && (past || event.state !== "past"),
      ),
    };
  },
});
