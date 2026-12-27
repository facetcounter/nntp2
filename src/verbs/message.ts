/** Messages: what the user sends to everyone in a group, and to nobody else. */
import { type Circle, peopleOf } from "../groups.ts";
import { groupId } from "../message.ts";
import { writeOwnItem } from "../own/items.ts";
import { groupName } from "../privacy.ts";
import { formatRef } from "../ref.ts";
import type { SentMessage } from "../views.ts";
import { envelopeOf } from "./envelope.ts";
import { circleOf, groupsNow, groupWith, peopleCalled, refuseStopped, withField } from "./group.ts";
import { onlyFields, textField } from "./input.ts";
import { ownKeyNotes, refuseLinks } from "./readers.ts";
import { defineVerb, publishedUser, Refused } from "./verb.ts";

/**
 * Refuses to start a group unless the user and each person follow each other.
 * Everyone then fetches the first message, and nobody gets one from a stranger.
 */
function refuseStrangers(circle: Circle, people: readonly string[]): void {
  const { profile, profiles } = circle;
  const others = peopleOf(circle, people);
  const notAdded = others.filter((p) => !p.connection);
  const notBack = others.filter(
    (p) => p.connection && !profiles.get(p.publicKey)?.connections.some((c) => c.publicKey === profile.publicKey),
  );
  const why: string[] = [];
  if (notAdded.length > 0) why.push(`you have to add ${groupName({ people: notAdded })} as a connection`);
  if (notBack.length > 0) {
    const [who, has] = [groupName({ people: notBack }), notBack.length === 1 ? "has" : "have"];
    why.push(`${who} ${has} to add you, and publish that, and you have to fetch it`);
  }
  if (why.length > 0)
    throw new Refused(`a group starts with people who follow each other. First, ${why.join(", and ")}.`);
}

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
    await refuseLinks(paths, user, text, true);
    const circle = await circleOf(paths);
    const people = peopleCalled(circle, who);
    const group = await groupWith(circle, people);
    refuseStopped(circle, group);
    if (group === undefined) refuseStrangers(circle, people);
    const envelope = await envelopeOf(paths, circle, people);
    const key = await writeOwnItem(paths.meDir, user.identity, { ...envelope, body: new TextEncoder().encode(text) });
    const notes = await ownKeyNotes(user);
    return {
      key: formatRef(key),
      group: await groupId(people),
      started: group === undefined,
      ...(notes.length === 0 ? {} : { notes }),
      ...(await groupsNow(paths)),
    };
  },
});
