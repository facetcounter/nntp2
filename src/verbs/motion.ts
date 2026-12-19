/** Motions: a question that the people it names vote on. See "Votes" in docs/format.md. */
import type { Ballot, MotionFields, Voter } from "../ballot.ts";
import { problemOf } from "../copies.ts";
import { readStrangers } from "../groups.ts";
import { motionsIn, readVoterCopies, strangersOf, votersToRead } from "../motions.ts";
import { encryptionOf } from "../seal.ts";
import type { Item } from "../item.ts";
import type { Reader } from "../private.ts";
import { connectionsCalled, type Profile } from "../profile.ts";
import { formatRef, type Ref } from "../ref.ts";
import { readProfiles } from "../tree.ts";
import type { Motions, MotionView, PulledVoters, Signed } from "../views.ts";
import { motionViews } from "../votes.ts";
import { feedOf, readLibrary, votingItems } from "./feed.ts";
import { field, flagField, nothing, onlyFields, refField, textField, titleField } from "./input.ts";
import { addressOf } from "./message.ts";
import { nameOf, ownKeyNotes } from "./readers.ts";
import { defineVerb, NotFound, type Paths, publishedUser, readyUser, Refused, statusOf } from "./verb.ts";
import { writeOwnItem } from "../own/items.ts";

const OPTIONS = { min: 2, max: 20 };
const VOTERS = { min: 2, max: 100 };
const OPTION_LENGTH = 200;

type User = Awaited<ReturnType<typeof publishedUser>>;

/** A motion that the user can see, with its ballot, and everything it is counted from. */
export interface Found {
  readonly motion: Item;
  readonly ballot: Ballot;
  /** What the user and their connections wrote, and the votes and results in the copies of the other voters. */
  readonly items: readonly Item[];
  readonly profile: Profile;
  /** The encryption key of each connection and each voter with a copy, by public key. */
  readonly encryptKeys: ReadonlyMap<string, string>;
  /** The voters who are not connections, each with where to read them. */
  readonly strangers: ReadonlyMap<string, string>;
}

/**
 * The motion that `ref` names, among what the user and their connections
 * wrote, with what the copies of its other voters hold. Refuses one that is
 * not there. No network.
 */
export async function motionAt(paths: Paths, ref: Ref): Promise<Found> {
  const { identity } = await readyUser(paths);
  const library = await readLibrary(paths);
  const { profile, profiles } = library;
  const seen = motionsIn(library.items).find(
    ({ motion }) => motion.key.author === ref.author && motion.key.id === ref.id,
  );
  if (seen === undefined) {
    throw new NotFound(
      `there is no vote ${formatRef({ author: ref.author, id: ref.id })} that you can see. Fetch first.`,
    );
  }
  const named = strangersOf(profile, [seen]);
  const copies = await readVoterCopies(paths.membersDir, named.keys(), [seen], await encryptionOf(identity));
  const encryptKeys = new Map<string, string>();
  for (const [key, { encryptKey }] of [...copies.profiles, ...profiles]) {
    if (encryptKey !== undefined) encryptKeys.set(key, encryptKey);
  }
  const strangers = new Map([...named].map(([key, at]) => [key, copies.locations.get(key) ?? at] as const));
  return { ...seen, items: [...library.items, ...copies.items], profile, encryptKeys, strangers };
}

/** The motion's key, as a vote or a result names it. */
export const motionRef = ({ motion }: Pick<Found, "motion">): Ref => ({ ...motion.key, version: 1 });

/** Refuses anyone who may not vote on it. */
export function refuseNonVoter({ ballot }: Pick<Found, "ballot">, user: User, what: string): void {
  if (!ballot.voters.some((v) => v.publicKey === user.identity.publicKey)) {
    throw new Refused(`you are not one of the people who may vote on this, so you cannot ${what}`);
  }
}

/**
 * Who a vote or a result on this motion is sealed to: everyone who can read
 * the motion but the user. Refuses when one of them cannot be reached, as the
 * format wants exactly the same people. Undefined for a public motion.
 */
export function readersLike(user: User, found: Found): Reader[] | undefined {
  const { ballot, profile, encryptKeys } = found;
  if (ballot.readers === undefined) return undefined;
  const readers: Reader[] = [];
  const missing: string[] = [];
  for (const publicKey of ballot.readers.filter((key) => key !== user.identity.publicKey)) {
    const encryptKey = encryptKeys.get(publicKey);
    if (encryptKey === undefined) missing.push(nameOf(profile, publicKey));
    else readers.push({ publicKey, encryptKey });
  }
  if (missing.length > 0) {
    throw new Refused(
      `nothing was signed, because this is private to everyone who may vote, and you do not have the encryption key of ` +
        `${new Intl.ListFormat("en").format(missing)}. Fetch, and try again.`,
    );
  }
  return readers;
}

/** The voters as the user names them, each a connection. Refuses anyone else. */
function votersCalled(profile: Profile, names: readonly string[]): string[] {
  return names.map((name) => {
    if (name === profile.publicKey || name.toLowerCase() === profile.handle?.toLowerCase()) {
      throw new Refused("leave yourself out of the voters. You vote unless you pass --not-voting.");
    }
    const found = connectionsCalled(profile.connections, name);
    if (found.length > 1) throw new Refused(`${found.length} connections are called ${name}. Give a public key.`);
    if (found.length === 0) throw new Refused(`you have no connection called ${name}`);
    return found[0]!.publicKey;
  });
}

/** A list field of strings, each without the spaces around it. */
function listField(given: unknown, name: string): string[] {
  const list = field(given, name) ?? [];
  if (!Array.isArray(list) || list.some((v) => typeof v !== "string")) throw new Refused(`"${name}" must be a list`);
  return list.map((v: string) => v.trim());
}

/** A whole number field, or undefined. */
function numberField(given: unknown, name: string): number | undefined {
  const value = field(given, name);
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) throw new Refused(`"${name}" must be a whole number`);
  return value;
}

interface NewMotion {
  readonly title: string;
  readonly text: string;
  readonly options: readonly string[];
  /** The others who may vote, each by a name or a public key. */
  readonly voters: readonly string[];
  /** Those of `voters`, and the user, whose vote is needed. */
  readonly required: readonly string[];
  /** When voting ends, in UTC. */
  readonly closes: string;
  readonly quorum?: number;
  readonly pass: number;
  readonly private: boolean;
  /** The user does not vote. */
  readonly notVoting: boolean;
}

/**
 * Each motion the user can see, counted: first those that wait for the user,
 * then the open ones, closing first, then those that are over, the latest
 * first. No network.
 */
export const motionList = defineVerb<void, Motions>({
  thing: "motion",
  action: "list",
  changes: false,
  input: nothing,
  async run(paths) {
    const library = await readLibrary(paths);
    const { profile, names, options } = library;
    const items = await votingItems(paths, library);
    const views = await motionViews(items, profile.publicKey, names, options.connections, new Date().toISOString());
    const rank = (m: MotionView) => (m.todo !== undefined ? 0 : m.over ? 2 : 1);
    const closes = (m: MotionView) => Date.parse(m.closes) * (m.over ? -1 : 1);
    return { motions: [...views.values()].sort((a, b) => rank(a) - rank(b) || closes(a) - closes(b)) };
  },
});

/** Signs a motion. The user is a voter unless `notVoting`. */
export const motionCreate = defineVerb<NewMotion, Signed>({
  thing: "motion",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(
      given,
      "title",
      "text",
      "options",
      "voters",
      "required",
      "closes",
      "quorum",
      "pass",
      "private",
      "notVoting",
    );
    const title = titleField(given);
    if (title === undefined || title === "") throw new Refused("ask a question: give a title");
    const options = listField(given, "options");
    if (options.length < OPTIONS.min || options.length > OPTIONS.max) {
      throw new Refused(`give from ${OPTIONS.min} to ${OPTIONS.max} options`);
    }
    if (options.some((o) => o === "" || /[\r\n]/.test(o) || [...o].length > OPTION_LENGTH)) {
      throw new Refused(`an option is one line of 1 to ${OPTION_LENGTH} characters`);
    }
    if (new Set(options).size !== options.length) throw new Refused("two options are the same");
    const voters = listField(given, "voters");
    const closesText = field(given, "closes");
    const closes = typeof closesText === "string" ? Date.parse(closesText) : NaN;
    if (typeof closesText !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(closesText) || Number.isNaN(closes)) {
      throw new Refused('"closes" must be a time such as 2026-12-20T12:00:00Z');
    }
    const quorum = numberField(given, "quorum");
    const pass = numberField(given, "pass") ?? 50;
    if (pass < 50 || pass > 99) throw new Refused('"pass" is a share in percent, from 50 to 99');
    return {
      title,
      text: textField(given, true),
      options,
      voters,
      required: listField(given, "required"),
      closes: new Date(closes).toISOString().replace(/\.\d+Z$/, "Z"),
      ...(quorum === undefined ? {} : { quorum }),
      pass,
      private: flagField(given, "private"),
      notVoting: flagField(given, "notVoting"),
    };
  },
  async run(paths, motion) {
    const user = await publishedUser(paths);
    const { profile } = user;
    if (Date.parse(motion.closes) <= Date.now()) throw new Refused("the vote has to close later than now");
    const others = [...new Set(votersCalled(profile, motion.voters))];
    const keys = [...(motion.notVoting ? [] : [profile.publicKey]), ...others];
    if (keys.length < VOTERS.min || keys.length > VOTERS.max) {
      throw new Refused(`a vote has from ${VOTERS.min} to ${VOTERS.max} voters, you among them unless --not-voting`);
    }
    const quorum = motion.quorum ?? Math.ceil(keys.length / 2);
    if (quorum < 1 || quorum > keys.length)
      throw new Refused(`"quorum" is from 1 to the number of voters, ${keys.length}`);

    const required = new Set(
      motion.required.map((name) => {
        const isMe = name === profile.publicKey || name.toLowerCase() === profile.handle?.toLowerCase();
        const key = isMe ? profile.publicKey : votersCalled(profile, [name])[0]!;
        if (!keys.includes(key)) throw new Refused(`${name} is required, and is not a voter`);
        return key;
      }),
    );

    // Everyone reads everyone, so each has to have added the user.
    const profiles = await readProfiles(paths.connectionsDir, profile.connections);
    const notBack = others.filter(
      (key) => !profiles.get(key)?.connections.some((c) => c.publicKey === profile.publicKey),
    );
    if (notBack.length > 0) {
      const who = new Intl.ListFormat("en").format(notBack.map((key) => nameOf(profile, key)));
      throw new Refused(
        `a vote is among people who follow each other. First, ${who} ${notBack.length === 1 ? "has" : "have"} to add ` +
          "you, and publish that, and you have to fetch it.",
      );
    }
    const own = addressOf((await statusOf(paths)).location);
    const voters: Voter[] = keys.map((publicKey) => {
      const line = profile.connections.find((c) => c.publicKey === publicKey);
      const location = publicKey === profile.publicKey ? own : addressOf(line?.location);
      if (location === undefined) {
        throw new Refused(
          publicKey === profile.publicKey
            ? `the others could not read your vote: your content repository has no address that people can read. ` +
                `Give its origin one first. "nntp2 identity show" says how.`
            : `the others could not read ${nameOf(profile, publicKey)}: the address you have for them is not one that ` +
                "anyone can read. Add them again as a connection, with an HTTPS address.",
        );
      }
      return { publicKey, location, required: required.has(publicKey) };
    });

    let readers: Reader[] | undefined;
    if (motion.private) {
      const missing = others.filter((key) => profiles.get(key)?.encryptKey === undefined);
      if (missing.length > 0) {
        const who = new Intl.ListFormat("en").format(missing.map((key) => nameOf(profile, key)));
        throw new Refused(
          `${who} cannot be sent anything private yet. They have to sign their profile with a newer version of nntp2, ` +
            "and publish it, and you have to fetch it.",
        );
      }
      readers = others.map((publicKey) => ({ publicKey, encryptKey: profiles.get(publicKey)!.encryptKey! }));
    }
    const fields: MotionFields = { options: motion.options, voters, closes: motion.closes, quorum, pass: motion.pass };
    const key = await writeOwnItem(paths.meDir, user.identity, {
      title: motion.title,
      body: new TextEncoder().encode(motion.text),
      motion: fields,
      ...(readers === undefined ? {} : { readers }),
    });
    const notes = readers === undefined ? [] : await ownKeyNotes(user);
    return { key: formatRef(key), feed: await feedOf(paths), ...(notes.length === 0 ? {} : { notes }) };
  },
});

/**
 * Reads the voters who are not connections: those of the motion `ref` names,
 * or without one, those of each motion that names the user and is still read.
 * Someone who may not vote on a motion is asked first, with a `question`, as
 * reading tells those people's hosts who reads them. Never deletes a copy.
 */
export const motionPull = defineVerb<{ ref?: Ref; confirm: boolean }, PulledVoters>({
  thing: "motion",
  action: "pull",
  changes: true,
  publishes: "nothing",
  input(given) {
    onlyFields(given, "ref", "confirm");
    return {
      ...(field(given, "ref") === undefined ? {} : { ref: refField(given) }),
      confirm: flagField(given, "confirm"),
    };
  },
  async run(paths, { ref, confirm }) {
    const { membersDir } = paths;
    if (membersDir === undefined) throw new Error("motion pull needs the directory of the copies it makes");
    const { identity, profile } = await readyUser(paths);
    let people: (readonly [string, string])[];
    if (ref !== undefined) {
      const found = await motionAt(paths, ref);
      const votes = found.ballot.voters.some((v) => v.publicKey === profile.publicKey);
      people = [...found.strangers];
      if (!votes && !confirm && people.length > 0) {
        return {
          question:
            `This reads ${people.length === 1 ? "one voter" : `${people.length} voters`} whom you do not follow. ` +
            "Their hosts can see that you read them. Read them?",
          people: [],
        };
      }
    } else {
      const { items } = await readLibrary(paths);
      const now = new Date().toISOString();
      people = [...(await votersToRead(profile, items, membersDir, await encryptionOf(identity), now)).read];
    }
    await readStrangers(membersDir, people, paths.branch);
    return {
      people: people.map(([publicKey]) => {
        const problem = problemOf(membersDir, publicKey);
        return { publicKey, name: nameOf(profile, publicKey), ...(problem === undefined ? {} : { problem }) };
      }),
    };
  },
});
