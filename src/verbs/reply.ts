/** Replies. */
import { isReaction, type Item } from "../item.ts";
import { isMessage } from "../message.ts";
import { isSealed } from "../private.ts";
import { formatRef, type Ref } from "../ref.ts";
import { writeOwnItem } from "../own/items.ts";
import { tagsIn } from "../tags.ts";
import type { Signed } from "../views.ts";
import { isEventIn } from "./event.ts";
import { feedOf, inFeed } from "./feed.ts";
import { refField, textField } from "./input.ts";
import { refuseLinks, responseOf, sameReaders, withNotes } from "./readers.ts";
import { defineVerb, type Paths, publishedUser } from "./verb.ts";

/**
 * The thread that a public answer to what `ref` names is in: a post itself, or
 * the thread that a reply names. An event of an offer starts a thread, as any
 * event does, although it names the offer in a `thread` of its own. None when
 * what `ref` names is not here, or is not public.
 * Nothing is worked out for a reply that names none. See "Threads" in docs/format.md.
 */
async function threadUnder(paths: Paths, ref: Ref): Promise<Ref | undefined> {
  const answered = await inFeed(paths, ref);
  if (answered === undefined || answered.to !== undefined || isSealed(answered) || isMessage(answered))
    return undefined;
  if (isReaction(answered)) return undefined;
  const versionsOf = async (named: Ref): Promise<Item[]> => {
    const item = await inFeed(paths, named);
    return item === undefined ? [] : [item];
  };
  const isTop = answered.refs.length === 0 || (await isEventIn(answered, versionsOf));
  return isTop ? { author: answered.key.author, id: answered.key.id } : answered.thread;
}

/** A reply to something private is private, to the same people. Refuses one to something that is not here. */
export const replyCreate = defineVerb<{ ref: Ref; text: string }, Signed>({
  thing: "reply",
  action: "create",
  changes: true,
  publishes: "content",
  input: (given) => ({ ref: refField(given), text: textField(given) }),
  async run(paths, { ref, text }) {
    const user = await publishedUser(paths);
    const who = await sameReaders(paths, user, ref);
    const unopened = await refuseLinks(paths, user, text, who.readers);
    const body = new TextEncoder().encode(text);
    const thread = who.readers === undefined ? await threadUnder(paths, ref) : undefined;
    const key = await writeOwnItem(paths.meDir, user.identity, {
      refs: [ref],
      ...(thread === undefined ? {} : { thread }),
      tags: tagsIn(text),
      body,
      ...responseOf(who),
    });
    return { key: formatRef(key), feed: await feedOf(paths), ...withNotes(...who.notes, ...unopened) };
  },
});
