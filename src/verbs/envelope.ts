/** What a message is sealed and signed with, whichever verb sends it: its readers, and where each person in its group publishes. */
import { type Circle, locationOf, peopleOf, profileOf } from "../groups.ts";
import { publicAddress } from "../githubaddress.ts";
import type { Member } from "../message.ts";
import { personName } from "../privacy.ts";
import type { Reader } from "../private.ts";
import { type Paths, Refused, statusOf } from "./verb.ts";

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
