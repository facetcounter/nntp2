/**
 * The motions the user can see, and the voters on them who are not
 * connections: whom to read, and what to take from their copies. Takes every
 * path as an argument. See "Votes" in the connections skill.
 */
import { type Ballot, ballotOf, count, isMotion, isResult, isVote } from "./ballot.ts";
import { type Copy, readCopy } from "./copies.ts";
import type { Item } from "./item.ts";
import type { Profile } from "./profile.ts";
import { formatRef } from "./ref.ts";
import type { Encryption } from "./seal.ts";

/** How long after `closes` the voters of a motion that is not final are still read. */
export const READ_FOR = 30 * 24 * 60 * 60 * 1000;

/** A motion that the user can see, with its ballot. */
export interface Seen {
  readonly motion: Item;
  readonly ballot: Ballot;
}

/**
 * Every motion in `items`: what the user and their connections wrote. Only
 * those make a motion known: a stranger could otherwise name the user in one,
 * and choose addresses for the user's computer to read.
 */
export function motionsIn(items: readonly Item[]): Seen[] {
  return items.flatMap((motion) => {
    const ballot = isMotion(motion) && motion.key.version === 1 ? ballotOf(motion) : undefined;
    return ballot === undefined ? [] : [{ motion, ballot }];
  });
}

/** The voters of `motions` who are not the user or a connection, each with where the motion says they publish. */
export function strangersOf(profile: Profile, motions: readonly Seen[]): Map<string, string> {
  const close = new Set([profile.publicKey, ...profile.connections.map((c) => c.publicKey)]);
  const found = new Map<string, string>();
  for (const { motion } of motions) {
    for (const voter of motion.motion?.voters ?? []) {
      if (!close.has(voter.publicKey) && !found.has(voter.publicKey)) found.set(voter.publicKey, voter.location);
    }
  }
  return found;
}

/** What the copies of some voters hold that is for the user: their profiles, and their votes and results on `motions`. */
export interface VoterCopies {
  readonly items: readonly Item[];
  readonly profiles: ReadonlyMap<string, Profile>;
  /** The address each copy was read from. */
  readonly locations: ReadonlyMap<string, string>;
}

/**
 * Reads the copies of `keys` in `membersDir`, and takes from each only its
 * profile, and its votes and results on `motions`. No network.
 */
export async function readVoterCopies(
  membersDir: string | undefined,
  keys: Iterable<string>,
  motions: readonly Seen[],
  encryption: Encryption,
): Promise<VoterCopies> {
  const known = new Set(motions.map(({ motion }) => formatRef({ ...motion.key, version: 1 })));
  const items: Item[] = [];
  const profiles = new Map<string, Profile>();
  const locations = new Map<string, string>();
  if (membersDir === undefined) return { items, profiles, locations };
  const copies = await Promise.all(
    [...new Set(keys)].map(async (key): Promise<[string, Copy | undefined]> => [
      key,
      await readCopy(membersDir, key, encryption),
    ]),
  );
  for (const [key, copy] of copies) {
    if (copy === undefined) continue;
    if (copy.profile !== undefined) profiles.set(key, copy.profile);
    if (copy.location !== undefined) locations.set(key, copy.location);
    items.push(
      ...copy.items.filter(
        (i) => (isVote(i) || isResult(i)) && i.refs.length === 1 && known.has(formatRef(i.refs[0]!)),
      ),
    );
  }
  return { items, profiles, locations };
}

/** Whether the voters of a motion are still read: its result is not final, and it closed less than 30 days ago. */
export async function stillRead({ ballot }: Seen, items: readonly Item[], now: string): Promise<boolean> {
  if (Date.parse(now) > Date.parse(ballot.closes) + READ_FOR) return false;
  return (await count(ballot, items, now)).final === undefined;
}

/**
 * Whom to read for motions, and whose copies to keep: the voters who are not
 * connections, of each motion that is still read. `read` is only for motions
 * that name the user, as the others are read only when the user asks; `keep`
 * is for all. Each with the address of their copy, or else the one the motion gives.
 */
export async function votersToRead(
  profile: Profile,
  items: readonly Item[],
  membersDir: string | undefined,
  encryption: Encryption,
  now: string,
): Promise<{ read: Map<string, string>; keep: Set<string> }> {
  const motions = motionsIn(items);
  const copies = await readVoterCopies(membersDir, strangersOf(profile, motions).keys(), motions, encryption);
  const all = [...items, ...copies.items];
  const open = (await Promise.all(motions.map(async (m) => ((await stillRead(m, all, now)) ? [m] : [])))).flat();
  const named = open.filter(({ ballot }) => ballot.voters.some((v) => v.publicKey === profile.publicKey));
  const read = new Map(
    [...strangersOf(profile, named)].map(([key, location]) => [key, copies.locations.get(key) ?? location] as const),
  );
  return { read, keep: new Set(strangersOf(profile, open).keys()) };
}
