/** Messages: what the user sends to everyone in a group, and to nobody else. */
import { type Circle, locationOf, peopleOf, profileOf } from "../groups.ts";
import { publicAddress } from "../githubaddress.ts";
import { groupId, type Member } from "../message.ts";
import { writeOwnItem } from "../own/items.ts";
import { groupName, personName } from "../privacy.ts";
import type { Reader } from "../private.ts";
import { formatRef } from "../ref.ts";
import type { SentMessage } from "../views.ts";
import { circleOf, groupsNow, groupWith, peopleCalled, refuseStopped, withField } from "./group.ts";
import { onlyFields, textField } from "./input.ts";
import { ownKeyNotes, refuseLinks } from "./readers.ts";
import { defineVerb, type Paths, publishedUser, Refused, statusOf } from "./verb.ts";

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

/**
 * What a message to `people`, the user among them, is sealed and signed with.
 * Refuses when one person cannot get it: without them it is another group.
 */
export async function envelopeOf(
  paths: Paths,
  circle: Circle,
  people: readonly string[],
): Promise<{ readers: Reader[]; members: Member[] }> {
  const me = circle.profile.publicKey;
  const { location } = await statusOf(paths);
  const own = addressOf(location);
  if (own === undefined) {
    throw new Refused(
      "the others could not read you: your content repository has no address that people can read. Give its origin one " +
        `first. "nntp2 identity show" says how.`,
    );
  }
  const readers: Reader[] = [];
  const members: Member[] = [{ publicKey: me, location: own }];
  const noKey: string[] = [];
  const noAddress: string[] = [];
  for (const person of peopleOf(circle, people)) {
    const { publicKey } = person;
    const encryptKey = profileOf(circle, publicKey)?.encryptKey;
    const at = addressOf(locationOf(circle, publicKey));
    if (encryptKey === undefined) noKey.push(personName(person));
    else if (at === undefined) noAddress.push(personName(person));
    else {
      readers.push({ publicKey, encryptKey });
      members.push({ publicKey, location: at });
    }
  }
  const list = (names: readonly string[]) => new Intl.ListFormat("en").format(names);
  if (noKey.length > 0) {
    throw new Refused(
      `nothing was sent, because a message goes to the whole group, and you do not have the encryption key of ` +
        `${list(noKey)}. Fetch, and try again. If that does not help, they have to sign their profile with a newer ` +
        "version of nntp2, and publish it.",
    );
  }
  if (noAddress.length > 0) {
    throw new Refused(
      `nothing was sent, because the others could not read ${list(noAddress)}: the address you have for them is not ` +
        "one that anyone can read. Add them again as a connection, with an HTTPS address.",
    );
  }
  return { readers, members };
}

/** An address to give the group, with no user name, password or token in it. Undefined when nobody could read there. */
export function addressOf(location: string | undefined): string | undefined {
  const address = location === undefined ? undefined : publicAddress(location);
  return address === undefined || /\s/.test(address) ? undefined : address;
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
