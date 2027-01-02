/** Groups: the people that messages are sent to, and reading what they wrote. See "Messages" in docs/format.md. */
import { type Circle, peopleOf, pullMembers } from "../groups.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { groupId, groupTitleProblem, type Group } from "../message.ts";
import { votersToRead } from "../motions.ts";
import { writeOwnItem } from "../own/items.ts";
import { NotKept, setStopped } from "../own/stopped.ts";
import { groupName } from "../privacy.ts";
import { connectionsCalled } from "../profile.ts";
import { formatRef } from "../ref.ts";
import { MAX_READERS, MemoryFull } from "../seal.ts";
import type { ChosenGroups, Groups, TitledGroup } from "../views.ts";
import { envelopeOf } from "./envelope.ts";
import { circleWith, groupsIn, readLibrary } from "./feed.ts";
import { field, nothing, onlyFields, stringField } from "./input.ts";
import { ownKeyNotes } from "./readers.ts";
import { defineVerb, identityOf, NotFound, type Paths, publishedUser, Refused, refusing } from "./verb.ts";

/** The user's groups, from what is on disk. No network. */
export async function circleOf(paths: Paths): Promise<Circle> {
  return circleWith(paths, await readLibrary(paths));
}

export async function groupsNow(paths: Paths): Promise<Groups> {
  const library = await readLibrary(paths);
  return { groups: groupsIn(paths, library, await circleWith(paths, library)) };
}

/** The `with` of a group or a private event: everyone in it but the user, each by a name or a public key. */
export function withField(given: unknown, what: "group" | "event" = "group"): string[] {
  const list = field(given, "with") ?? [];
  if (!Array.isArray(list) || list.some((who) => typeof who !== "string" || who.trim() === "")) {
    throw new Refused('"with" must be a list of names or public keys');
  }
  if (list.length === 0) {
    const who = what === "group" ? "is in the group" : "is invited";
    throw new Refused(`say who ${who} (--with <who>), for each person in it but you`);
  }
  if (list.length >= MAX_READERS)
    throw new Refused(`${what === "group" ? "a group" : "an event"} has at most ${MAX_READERS} people`);
  return list.map((who: string) => who.trim());
}

/** The public key of everyone in the group or the event with `who`, the user too. */
export function peopleCalled({ profile, groups }: Circle, who: readonly string[]): string[] {
  const known = new Set(groups.flatMap((group) => group.people));
  const keys = who.map((name) => {
    if (name === profile.publicKey) throw new Refused("leave yourself out. You are always one of them.");
    const found = connectionsCalled(profile.connections, name);
    if (found.length > 1) throw new Refused(`${found.length} connections are called ${name}. Give a public key.`);
    if (found.length === 1) return found[0]!.publicKey;
    if (known.has(name)) return name;
    throw new Refused(
      PUBLIC_KEY.test(name)
        ? `${name.slice(0, 16)}… is no connection of yours, and in no group that you can see. Add them as a connection first.`
        : `you have no connection called ${name}`,
    );
  });
  return [...new Set([profile.publicKey, ...keys])];
}

/** The group of exactly `people`, if the user can see a message in it. */
export async function groupWith({ groups }: Circle, people: readonly string[]): Promise<Group | undefined> {
  const id = await groupId(people);
  return groups.find((group) => group.id === id);
}

/** The group of exactly `people`. Refuses when the user can see no message in it: nothing else makes a group. */
async function knownGroup(circle: Circle, people: readonly string[]): Promise<Group> {
  const group = await groupWith(circle, people);
  if (group === undefined) {
    throw new NotFound(`you have no messages with exactly ${groupName({ people: peopleOf(circle, people) })}`);
  }
  return group;
}

/** Refuses when the user does not read the group: they would not see an answer. */
export function refuseStopped(circle: Circle, group: Group | undefined): void {
  if (group !== undefined && circle.stopped.has(group.id)) {
    throw new Refused("you stopped reading that group. Read it again first (group resume).");
  }
}

export const groupList = defineVerb<void, Groups>({
  thing: "group",
  action: "list",
  changes: false,
  input: nothing,
  run: groupsNow,
});

/**
 * Reads the people in the user's groups, those invited to the same private events
 * and the voters, as far as they are not connections. Works from the copies of
 * connections as they are: `connection pull` is what makes a new group or event known.
 */
export const groupPull = defineVerb<void, Groups>({
  thing: "group",
  action: "pull",
  changes: true,
  publishes: "nothing",
  input: (given) => onlyFields(given),
  async run(paths) {
    if (paths.membersDir === undefined) throw new Error("group pull needs the directory of the copies it makes");
    const circle = await circleOf(paths);
    const { profile, items, encryption } = circle;
    const motions = await votersToRead(profile, items, paths.membersDir, encryption, new Date().toISOString());
    await pullMembers(circle, paths.membersDir, paths.branch, motions);
    return groupsNow(paths);
  },
});

/** Gives a group a title, with a message that says so to everyone in it. The latest one holds, whoever wrote it. */
export const groupSet = defineVerb<{ with: string[]; title: string }, TitledGroup>({
  thing: "group",
  action: "set",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "with", "title");
    const title = stringField(given, "title")?.trim();
    if (title === undefined) throw new Refused("say what the title is (--title <title>)");
    const problem = groupTitleProblem(title);
    if (problem !== undefined) throw new Refused(problem);
    return { with: withField(given), title };
  },
  async run(paths, { with: who, title }) {
    const user = await publishedUser(paths);
    const circle = await circleOf(paths);
    const people = peopleCalled(circle, who);
    const group = await knownGroup(circle, people);
    refuseStopped(circle, group);
    const key = await writeOwnItem(paths.meDir, user.identity, {
      ...(await envelopeOf(paths, circle, people)),
      groupTitle: title,
      body: new TextEncoder().encode(title),
    });
    const notes = await ownKeyNotes(user);
    return {
      key: formatRef(key),
      group: group.id,
      ...(notes.length === 0 ? {} : { notes }),
      ...(await groupsNow(paths)),
    };
  },
});

const choose = (stopped: boolean) =>
  defineVerb<{ with: string[] }, ChosenGroups>({
    thing: "group",
    action: stopped ? "stop" : "resume",
    changes: true,
    publishes: "nothing",
    input(given) {
      onlyFields(given, "with");
      return { with: withField(given) };
    },
    async run(paths, { with: who }) {
      const circle = await circleOf(paths);
      const people = peopleCalled(circle, who);
      const group = await knownGroup(circle, people);
      const identity = await identityOf(paths);
      const said = await refusing(setStopped(paths.meDir, identity, group.id, stopped), NotKept, MemoryFull);
      return { ...(await groupsNow(paths)), ...(said === undefined ? {} : { memoryProblem: said }) };
    },
  });

/** Hides a group, and reads nobody any more whom the user knows only through it. The others are not told. */
export const groupStop = choose(true);
export const groupResume = choose(false);
