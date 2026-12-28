/** What a message or a private event is sealed and signed with, whichever verb signs it: its readers, and where each of its people publishes. */
import { type Circle, locationOf, peopleOf, profileOf } from "../groups.ts";
import { publicAddress } from "../githubaddress.ts";
import type { Member } from "../message.ts";
import { groupName, personName } from "../privacy.ts";
import type { Reader } from "../private.ts";
import { type Paths, Refused, statusOf } from "./verb.ts";

/** Why all of them have to get it, for each kind of thing, and what else the user can do about one who cannot. */
const KINDS = {
  message: { why: "nothing was sent, because a message goes to the whole group", or: "" },
  event: { why: "nothing was signed, because an event is for everyone invited", or: "" },
  "next version": {
    why: "nothing was signed, because everyone invited has to hear of a change",
    or: " You can also write to the others.",
  },
} as const;

/**
 * Refuses to start something for `people` unless the user and each of them
 * follow each other. Everyone then fetches it, and nobody gets one from a
 * stranger. `rule` is the start of the sentence that says so.
 */
export function refuseStrangers(circle: Circle, people: readonly string[], rule: string): void {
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
  if (why.length > 0) throw new Refused(`${rule} people who follow each other. First, ${why.join(", and ")}.`);
}

/**
 * What something for `people`, the user among them, is sealed and signed with.
 * Refuses when one person cannot get it: without them it is another group, or
 * another event.
 */
export async function envelopeOf(
  paths: Paths,
  circle: Circle,
  people: readonly string[],
  kind: keyof typeof KINDS = "message",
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
  const { why, or } = KINDS[kind];
  const list = (names: readonly string[]) => new Intl.ListFormat("en").format(names);
  if (noKey.length > 0) {
    throw new Refused(
      `${why}, and you do not have the encryption key of ${list(noKey)}. Fetch, and try again. If that does not ` +
        `help, they have to sign their profile with a newer version of nntp2, and publish it.${or}`,
    );
  }
  if (noAddress.length > 0) {
    throw new Refused(
      `${why}, and the others could not read ${list(noAddress)}: the address you have for them is not one that ` +
        `anyone can read. Add them again as a connection, with an HTTPS address.${or}`,
    );
  }
  return { readers, members };
}

/** An address to give the group, with no user name, password or token in it. Undefined when nobody could read there. */
export function addressOf(location: string | undefined): string | undefined {
  const address = location === undefined ? undefined : publicAddress(location);
  return address === undefined || /\s/.test(address) ? undefined : address;
}
