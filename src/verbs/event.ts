/** Events: something that happens at a time, and who is coming. See "Events" in docs/format.md. */
import { eventState, eventTitleProblem, isEvent, isLater } from "../events.ts";
import { isUnderTag } from "../feed.ts";
import { ImageError } from "../image.ts";
import { cancelOwnEvent, type NewImage, writeOwnPost } from "../own/items.ts";
import { formatRef } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { readVersions } from "../tree.ts";
import type { Events, Signed } from "../views.ts";
import { feedOf } from "./feed.ts";
import {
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
import { refuseLinks } from "./readers.ts";
import { defineVerb, NotFound, publishedUser, Refused, refusing } from "./verb.ts";

interface NewEvent {
  readonly title: string;
  readonly when: string;
  readonly ends?: string;
  readonly text: string;
  readonly images: readonly NewImage[];
}

/** Signs an event. The text may be empty: the title and the time say what happens. */
export const eventCreate = defineVerb<NewEvent, Signed>({
  thing: "event",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "title", "when", "ends", "text", "images");
    const title = titleField(given) ?? "";
    const problem = eventTitleProblem(title);
    if (problem !== undefined) throw new Refused(problem);
    const when = laterTime(stringField(given, "when"), "when");
    const until = stringField(given, "ends");
    const ends = until === undefined ? undefined : timeOf(until, "ends");
    // Both are to the second by now, as a reader compares them.
    if (ends !== undefined && !isLater(ends, when)) throw new Refused('"ends" has to be later than "when"');
    return {
      title,
      when,
      ...(ends === undefined ? {} : { ends }),
      text: textField(given, true),
      images: imagesField(given),
    };
  },
  async run(paths, { when, ends, ...post }) {
    const user = await publishedUser(paths);
    await refuseLinks(paths, user, post.text, false);
    const event = { when, ...(ends === undefined ? {} : { ends }) };
    const key = await refusing(writeOwnPost(paths.meDir, user.identity, { ...post, event }), ImageError);
    return { key: formatRef(key), feed: await feedOf(paths) };
  },
});

/**
 * Calls off an event of the user's own: signs its next version with
 * `cancelled: yes`. It stays in the list, so that those who answered see it.
 * Nothing takes this back.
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
    if (!isEvent(latest)) throw new Refused("that is not an event");
    const state = eventState({ when: latest.when!, ends: latest.ends, cancelled: latest.cancelled }, Date.now());
    if (state === "past") throw new Refused("that event is past");
    if (state === "cancelled") throw new Refused("that event is cancelled already");
    const key = await refusing(cancelOwnEvent(paths.meDir, identity, ref.id));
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
