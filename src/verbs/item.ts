/** The user's own posts and replies, once they are written. */
import { isMotion, isResult, isVote } from "../ballot.ts";
import { buildThreads, contentKey } from "../feed.ts";
import { fetchedOf, fetchItem, keepFetched, NO_ADDRESS } from "../ghosts.ts";
import type { Item } from "../item.ts";
import type { Identity } from "../keys.ts";
import { isMessage } from "../message.ts";
import { comingEvents, eventsStay, eventState, takesEvents, isLater } from "../events.ts";
import { isOffer } from "../offers.ts";
import { MOTION_REMOVED } from "../privacy.ts";
import type { Profile } from "../profile.ts";
import { formatRef, type Ref } from "../ref.ts";
import { editOwnItem, removeOwnItem, removeOwnVersion } from "../own/items.ts";
import { sentOf } from "../own/host.ts";
import { encryptionOf } from "../seal.ts";
import { readVersions } from "../tree.ts";
import type { Feed, FoundItem, RemovedItem, Signed } from "../views.ts";
import { eventEnvelope, isOwnEvent, isPrivateEvent } from "./event.ts";
import { addressesOf, circleWith, feedOf, linksTo, readLibrary, wholeLibrary } from "./feed.ts";
import { envelopeOf } from "./envelope.ts";
import { circleOf, groupsNow, groupWith, refuseStopped } from "./group.ts";
import {
  field,
  flagField,
  onlyFields,
  type OwnRef,
  ownRefField,
  refField,
  stringField,
  textField,
  timeOf,
  titleField,
} from "./input.ts";
import { ownKeyNotes, readersOf, refuseLinks, sameReaders, withNotes } from "./readers.ts";
import { defineVerb, type Paths, publishedUser, Refused, refusing, WrongInput } from "./verb.ts";

/** The user. Refuses a `ref` to someone else's content. */
async function ownerOf(paths: Paths, ref: OwnRef): Promise<{ identity: Identity; profile: Profile }> {
  const user = await publishedUser(paths);
  if (ref.author !== undefined && ref.author !== user.identity.publicKey) {
    throw new Refused(`that is ${ref.author}'s content. You can change only your own.`);
  }
  return user;
}

/** The latest version of the user's own content that `id` names. */
async function ownLatest(paths: Paths, identity: Identity, id: string): Promise<Item | undefined> {
  const ref = { author: identity.publicKey, id };
  return (await readVersions(paths.meDir, ref, await encryptionOf(identity))).at(-1);
}

/** The message of the user's own that `id` names, or undefined when it is anything else. */
async function ownMessage(paths: Paths, identity: Identity, id: string): Promise<Item | undefined> {
  const latest = await ownLatest(paths, identity, id);
  return latest !== undefined && isMessage(latest) ? latest : undefined;
}

/** What a vote or a result is called, or undefined for anything else. */
const castName = (item: Item | undefined) =>
  item === undefined ? undefined : isVote(item) ? "vote" : isResult(item) ? "signature under a result" : undefined;

/** Signs the next version of a message, for the whole group or not at all, with where each person in it is now. */
async function editMessage(
  paths: Paths,
  user: { readonly identity: Identity; readonly profile: Profile },
  message: Item,
  { from, text }: { readonly from: number | undefined; readonly text: string },
): Promise<Signed> {
  const { identity } = user;
  const people = [identity.publicKey, ...(message.to ?? [])];
  const circle = await circleOf(paths);
  refuseStopped(circle, await groupWith(circle, people));
  const envelope = await envelopeOf(paths, circle, people);
  const unopened = await refuseLinks(paths, user, text, envelope.readers);
  const change = { ...envelope, from, body: new TextEncoder().encode(text) };
  const key = await refusing(editOwnItem(paths.meDir, identity, message.key.id, change));
  return { key: formatRef(key), feed: await feedOf(paths), ...(await groupsNow(paths)), ...withNotes(...unopened) };
}

interface EditedItem {
  readonly ref: OwnRef;
  readonly title?: string;
  /** Left out only when `ends` is given. */
  readonly text?: string;
  readonly ends?: string | null;
  readonly leaveOut: boolean;
}

/**
 * With a version in `ref`, refuses when there is a newer one: whoever wrote
 * the text has not seen that. Without one, it is an edit of the latest.
 * Without a title it stays as it was, and an empty one removes it. What is
 * private keeps its readers. If one of them cannot be reached now, this
 * refuses and names them, unless `leaveOut` says to sign it without them. A
 * message always goes to its whole group, and a private event to all its people. An offer keeps its kind and its
 * state: `offer edit` changes those. An event keeps its start and whether it
 * is cancelled, and an event of an offer stays one. `ends` is a new end for one, and `null` or `none` takes the
 * end off, until the event is past. With an `ends`, the text can be left out,
 * and stays as it was.
 */
export const itemEdit = defineVerb<EditedItem, Signed>({
  thing: "item",
  action: "edit",
  changes: true,
  publishes: "content",
  input(given) {
    const title = titleField(given);
    const asked = field(given, "ends");
    const ends = asked === null || asked === "none" ? null : stringField(given, "ends");
    const text = stringField(given, "text");
    return {
      ref: ownRefField(given),
      ...(title === undefined ? {} : { title }),
      // Only the disk can tell whether it is an offer or an event, whose text may be empty.
      ...(text === undefined && ends !== undefined ? {} : { text: textField(given, true) }),
      ...(ends === undefined ? {} : { ends: ends === null ? null : timeOf(ends, "ends") }),
      leaveOut: flagField(given, "leaveOut"),
    };
  },
  async run(paths, { ref, title, text: given, ends, leaveOut }) {
    const user = await ownerOf(paths, ref);
    const latest = await ownLatest(paths, user.identity, ref.id);
    const isEvent = latest !== undefined && (await isOwnEvent(paths, user.identity, latest));
    if (ends !== undefined) {
      if (latest === undefined) throw new Refused(`you have no content ${ref.id}`);
      if (!isEvent) throw new WrongInput("only an event has an end");
      const state = eventState({ when: latest.when!, ends: latest.ends, cancelled: latest.cancelled }, Date.now());
      // A later end would bring it back, with the answers to a day that is over.
      if (state === "past") throw new Refused("that event is past, so its end cannot be changed. Its words can.");
      if (ends !== null && !isLater(ends, latest.when!)) {
        throw new WrongInput(`the event has to end after it starts, at ${latest.when!}`);
      }
    }
    const text = given ?? new TextDecoder().decode(latest?.body);
    if (text.trim() === "" && !(latest !== undefined && (isOffer(latest) || isEvent))) {
      throw new WrongInput("the text is empty. Write something.");
    }
    if (latest !== undefined && (isMotion(latest) || castName(latest) !== undefined)) {
      throw new Refused(
        isMotion(latest)
          ? "a vote cannot be edited, or a vote on it could end up under other words. Remove it and start another."
          : `a ${castName(latest)} cannot be edited.`,
      );
    }
    const message = await ownMessage(paths, user.identity, ref.id);
    if (message !== undefined) {
      if (message.groupTitle !== undefined) {
        throw new Refused(
          "a change of a group's title cannot be edited. Change the title again (group set), or remove it (item remove).",
        );
      }
      if (title !== undefined) throw new Refused("a message has no title");
      return editMessage(paths, user, message, { from: ref.version, text });
    }
    if (isEvent && isPrivateEvent(latest)) {
      if (leaveOut) {
        throw new Refused("nobody can be left out of a private event. Cancel it, and write another for the others.");
      }
      const envelope = await eventEnvelope(paths, latest);
      const unopened = await refuseLinks(paths, user, text, envelope.readers);
      const change = {
        from: ref.version,
        ...(title === undefined ? {} : { title: title === "" ? null : title }),
        body: new TextEncoder().encode(text),
        ...(ends === undefined ? {} : { ends }),
        ...envelope,
      };
      const key = await refusing(editOwnItem(paths.meDir, user.identity, ref.id, change));
      const notes = await ownKeyNotes(user);
      return { key: formatRef(key), feed: await feedOf(paths), ...withNotes(...notes, ...unopened) };
    }
    if (latest === undefined) throw new Refused(`you have no content ${ref.id}`);
    const who = await sameReaders(paths, user, { author: user.identity.publicKey, id: ref.id });
    const unopened = await refuseLinks(paths, user, text, who.readers);
    if (who.leftOut.length > 0 && !leaveOut) {
      throw new Refused(
        `you do not have the encryption key of everyone who could read this, so they could not read the new version: ` +
          `${who.leftOut.join(", ")}. Fetch your connections, or leave them out (--leave-out).`,
      );
    }
    const change = {
      from: ref.version,
      ...(title === undefined ? {} : { title: title === "" ? null : title }),
      body: new TextEncoder().encode(text),
      ...(ends === undefined ? {} : { ends }),
      ...readersOf(who),
    };
    const key = await refusing(editOwnItem(paths.meDir, user.identity, ref.id, change));
    return { key: formatRef(key), feed: await feedOf(paths), ...withNotes(...who.notes, ...unopened) };
  },
});

/**
 * Reads one item that is not here from its author's repository, which the
 * user or a connection says where to find. Uses the network, and keeps no
 * copy: what it found shows in the links to it until this process ends. For
 * an item that is here it reads nothing but the disk.
 */
export const itemFind = defineVerb<{ ref: Ref }, FoundItem>({
  thing: "item",
  action: "find",
  changes: false,
  network: true,
  input(given) {
    onlyFields(given, "ref");
    const ref = refField(given);
    if (ref.version !== undefined) throw new Refused("leave the version out: a link is to the item as it is now");
    return { ref };
  },
  async run(paths, { ref }) {
    const library = wholeLibrary(paths, await readLibrary(paths));
    const { profile, items, names, options } = library;
    // What is private in the copy of someone in a group is here, and asking their host for it would only tell on the user.
    const circle = await circleWith(paths, library);
    if (linksTo(paths, library, circle)(ref, false).missing !== undefined) {
      const addresses = addressesOf(ref.author, library);
      if (addresses.length === 0) throw new Refused(NO_ADDRESS);
      keepFetched(paths.meDir, ref, await fetchItem(ref, addresses, paths.branch));
    }
    const linkOf = linksTo(paths, library, circle);
    const link = linkOf(ref, false);
    const id = contentKey(ref);
    const fetched = fetchedOf(paths.meDir).get(id)?.item;
    const versions = items.filter((item) => contentKey(item.key) === id);
    const shown = versions.length > 0 || fetched === undefined ? versions : [fetched];
    const followed = () => link.item?.followed;
    const built =
      link.item === undefined
        ? undefined
        : buildThreads(shown, profile.publicKey, names, { ...options, linkOf, followed, roots: [id] });
    // A photo is in no thread: something stands in its place there.
    const item = built?.threads[0]?.item ?? built?.photos[0]?.item;
    return { ...(item === undefined ? {} : { item }), link, feed: await feedOf(paths) };
  },
});

/** What to ask before an offer goes that has events to come, or undefined when it has none. */
function eventsQuestion({ offers }: Feed, ref: string): string | undefined {
  const offer = offers.find(({ item }) => item.key.startsWith(`${ref}/`));
  const coming = comingEvents(offer?.dates);
  return coming === 0 ? undefined : `${eventsStay(coming)} Remove the offer?`;
}

/**
 * With a version in `ref`, removes that version. Without one, removes them
 * all. Removing an offer that has events to come gives a question first, and
 * `confirm` is a yes to it.
 */
export const itemRemove = defineVerb<{ ref: OwnRef; confirm: boolean }, RemovedItem>({
  thing: "item",
  action: "remove",
  changes: true,
  publishes: "content",
  input: (given) => ({ ref: ownRefField(given), confirm: flagField(given, "confirm") }),
  async run(paths, { ref, confirm }) {
    const { identity } = await ownerOf(paths, ref);
    const { publicKey } = identity;
    const { id, version } = ref;
    const message = await ownMessage(paths, identity, id);
    const latest = await ownLatest(paths, identity, id);
    const cast = castName(latest);
    const sent = sentOf(paths.meDir, publicKey)?.(`${publicKey}/${id}/`) ?? "no";
    if (cast !== undefined && sent === "yes") {
      throw new Refused(`your ${cast} is published, and it is for good: it cannot be removed.`);
    }
    if (cast !== undefined && sent === "maybe") {
      throw new Refused(
        `a publish of your ${cast} failed, and it may have arrived. Publish again, which asks your host, and it is ` +
          "for good if it is there, or discard what is not published.",
      );
    }
    if (!confirm && latest !== undefined && isOffer(latest) && takesEvents(latest.offer!)) {
      const own = { author: publicKey, id };
      const versions = await readVersions(paths.meDir, own, await encryptionOf(identity));
      const goes = version === undefined || (versions.length === 1 && latest.key.version === version);
      const feed = goes ? await feedOf(paths) : undefined;
      const question = feed && eventsQuestion(feed, `${publicKey}/${id}`);
      if (feed !== undefined && question !== undefined) return { ...feed, sent, question };
    }
    const found =
      version === undefined
        ? await removeOwnItem(paths.meDir, identity, id)
        : await removeOwnVersion(paths.meDir, identity, id, version);
    if (!found) throw new Refused(`you have no content ${version === undefined ? id : `${id}/${version}`}`);
    const removed = version === undefined ? `${publicKey}/${id}/` : `${publicKey}/${id}/${version}.txt`;
    return {
      ...(await feedOf(paths)),
      ...(message === undefined ? {} : await groupsNow(paths)),
      sent: sentOf(paths.meDir, publicKey)!(removed),
      ...(latest !== undefined && isMotion(latest) ? { notes: [MOTION_REMOVED] } : {}),
    };
  },
});
