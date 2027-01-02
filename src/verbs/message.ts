/** Messages: what the user sends to everyone in a group, and to nobody else. */
import { groupId } from "../message.ts";
import { writeOwnItem } from "../own/items.ts";
import { formatRef } from "../ref.ts";
import { tagsIn } from "../tags.ts";
import type { SentMessage } from "../views.ts";
import { envelopeOf, refuseStrangers } from "./envelope.ts";
import { circleOf, groupsNow, groupWith, peopleCalled, refuseStopped, withField } from "./group.ts";
import { onlyFields, textField } from "./input.ts";
import { ownKeyNotes, refuseLinks, withNotes } from "./readers.ts";
import { defineVerb, publishedUser } from "./verb.ts";

export const messageCreate = defineVerb<{ with: string[]; text: string }, SentMessage>({
  thing: "message",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "with", "text");
    return { with: withField(given), text: textField(given) };
  },
  async run(paths, { with: who, text }) {
    const user = await publishedUser(paths);
    const circle = await circleOf(paths);
    const people = peopleCalled(circle, who);
    const group = await groupWith(circle, people);
    refuseStopped(circle, group);
    if (group === undefined) refuseStrangers(circle, people, "a group starts with");
    const envelope = await envelopeOf(paths, circle, people);
    const unopened = await refuseLinks(paths, user, text, envelope.readers);
    const key = await writeOwnItem(paths.meDir, user.identity, {
      ...envelope,
      tags: tagsIn(text),
      body: new TextEncoder().encode(text),
    });
    const notes = await ownKeyNotes(user);
    return {
      key: formatRef(key),
      group: await groupId(people),
      started: group === undefined,
      ...withNotes(...notes, ...unopened),
      ...(await groupsNow(paths)),
    };
  },
});
