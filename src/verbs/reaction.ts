/** Reactions: one emoji on one piece of content. */
import { isEmoji } from "../item.ts";
import { formatRef, type Ref } from "../ref.ts";
import { sentOf } from "../own/host.ts";
import { react, unreact } from "../own/items.ts";
import type { Reacted, Unreacted } from "../views.ts";
import { feedOf } from "./feed.ts";
import { refField, stringField } from "./input.ts";
import { notesOf, responseOf, sameReaders } from "./readers.ts";
import { defineVerb, publishedUser, Refused } from "./verb.ts";

interface Reaction {
  readonly ref: Ref;
  readonly emoji: string;
}

function input(given: unknown): Reaction {
  const ref = refField(given);
  const emoji = stringField(given, "emoji");
  if (emoji === undefined || !isEmoji(emoji)) throw new Refused('"emoji" must be one emoji');
  return { ref, emoji };
}

/** A reaction to something private is private, to the same people. Refuses one to something that is not here. */
export const reactionCreate = defineVerb<Reaction, Reacted>({
  thing: "reaction",
  action: "create",
  changes: true,
  publishes: "content",
  input,
  async run(paths, { ref, emoji }) {
    const user = await publishedUser(paths);
    const who = await sameReaders(paths, user, ref);
    const key = await react(paths.meDir, user.identity, ref, emoji, responseOf(who));
    const feed = await feedOf(paths);
    return key === undefined ? { feed } : { key: formatRef(key), feed, ...notesOf(who) };
  },
});

export const reactionRemove = defineVerb<Reaction, Unreacted>({
  thing: "reaction",
  action: "remove",
  changes: true,
  publishes: "content",
  input,
  async run(paths, { ref, emoji }) {
    const { identity } = await publishedUser(paths);
    const removed = await unreact(paths.meDir, identity, ref, emoji);
    const sent = sentOf(paths.meDir, identity.publicKey)!;
    const each = new Set(removed.map((id) => sent(`${identity.publicKey}/${id}/`)));
    return {
      ...(await feedOf(paths)),
      removed: removed.length,
      sent: each.has("yes") ? "yes" : each.has("maybe") ? "maybe" : "no",
    };
  },
});
