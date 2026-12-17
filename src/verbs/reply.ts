/** Replies. */
import { formatRef, type Ref } from "../ref.ts";
import { writeOwnItem } from "../own/items.ts";
import type { Signed } from "../views.ts";
import { feedOf } from "./feed.ts";
import { refField, textField } from "./input.ts";
import { notesOf, readersOf, sameReaders } from "./readers.ts";
import { defineVerb, publishedUser } from "./verb.ts";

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
    const body = new TextEncoder().encode(text);
    const key = await writeOwnItem(paths.meDir, user.identity, { refs: [ref], body, ...readersOf(who) });
    return { key: formatRef(key), feed: await feedOf(paths), ...notesOf(who) };
  },
});
