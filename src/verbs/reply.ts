/** Replies. */
import { isReaction, type Item } from "../item.ts";
import { isMessage } from "../message.ts";
import { isSealed } from "../private.ts";
import { formatRef, type Ref } from "../ref.ts";
import { writeOwnItem } from "../own/items.ts";
import { tagsIn } from "../tags.ts";
import type { Signed } from "../views.ts";
import { feedOf, inFeed } from "./feed.ts";
import { refField, textField } from "./input.ts";
import { notesOf, readersOf, refuseLinks, sameReaders } from "./readers.ts";
import { defineVerb, publishedUser } from "./verb.ts";

/**
 * The thread that a public answer to `answered` is in: the post itself, or the
 * thread that a reply names. None when it is not here, or is not public.
 * Nothing is worked out for a reply that names none. See "Threads" in docs/format.md.
 */
function threadOf(answered: Item | undefined): Ref | undefined {
  if (answered === undefined || answered.to !== undefined || isSealed(answered) || isMessage(answered))
    return undefined;
  if (isReaction(answered)) return undefined;
  return answered.refs.length === 0 ? { author: answered.key.author, id: answered.key.id } : answered.thread;
}

/** A reply to something private is private, to the same people. */
export const replyCreate = defineVerb<{ ref: Ref; text: string }, Signed>({
  thing: "reply",
  action: "create",
  changes: true,
  publishes: "content",
  input: (given) => ({ ref: refField(given), text: textField(given) }),
  async run(paths, { ref, text }) {
    const user = await publishedUser(paths);
    const who = await sameReaders(paths, user, ref);
    await refuseLinks(paths, user, text, who.readers !== undefined);
    const body = new TextEncoder().encode(text);
    const thread = who.readers === undefined ? threadOf(await inFeed(paths, ref)) : undefined;
    const key = await writeOwnItem(paths.meDir, user.identity, {
      refs: [ref],
      ...(thread === undefined ? {} : { thread }),
      tags: tagsIn(text),
      body,
      ...readersOf(who),
    });
    return { key: formatRef(key), feed: await feedOf(paths), ...notesOf(who) };
  },
});
