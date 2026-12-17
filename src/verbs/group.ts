/** Groups: the people that messages are sent to, and reading what they wrote. See "Messages" in docs/format.md. */
import { type Circle, groupViews, peopleOf, pullMembers, readCircle } from "../groups.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { groupId, type Group } from "../message.ts";
import { votersToRead } from "../motions.ts";
import { setStopped } from "../own/stopped.ts";
import { groupName } from "../privacy.ts";
import { connectionsCalled } from "../profile.ts";
import { encryptionOf, MAX_READERS } from "../seal.ts";
import type { Groups } from "../views.ts";
import { readLibrary } from "./feed.ts";
import { field, nothing, onlyFields } from "./input.ts";
import { defineVerb, NotFound, type Paths, readyUser, Refused } from "./verb.ts";

/** The user's groups, from what is on disk. No network. */
export async function circleOf(paths: Paths): Promise<Circle> {
  const { identity } = await readyUser(paths);
  const { profile, items, profiles, names } = await readLibrary(paths);
  const { meDir, membersDir } = paths;
  const encryption = await encryptionOf(identity);
  return readCircle({
    meDir,
    ...(membersDir === undefined ? {} : { membersDir }),
    encryption,
    profile,
    items,
    profiles,
    names,
  });
}

export const groupsNow = async (paths: Paths): Promise<Groups> => ({ groups: groupViews(await circleOf(paths)) });

/** The `with` of a group: everyone in it but the user, each by a name or a public key. */
export function withField(given: unknown): string[] {
  const list = field(given, "with") ?? [];
  if (!Array.isArray(list) || list.some((who) => typeof who !== "string" || who.trim() === "")) {
    throw new Refused('"with" must be a list of names or public keys');
  }
  if (list.length === 0) throw new Refused("say who is in the group (--with <who>), for each person in it but you");
  if (list.length >= MAX_READERS) throw new Refused(`a group has at most ${MAX_READERS} people`);
  return list.map((who: string) => who.trim());
}

/** The public key of everyone in the group with `who`, the user too. */
export function peopleCalled({ profile, groups }: Circle, who: readonly string[]): string[] {
  const known = new Set(groups.flatMap((group) => group.people));
  const keys = who.map((name) => {
    if (name === profile.publicKey) throw new Refused("leave yourself out. You are in every group of yours.");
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

/** Works from the copies of connections as they are: `connection pull` is what makes a new group known. */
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

const choose = (stopped: boolean) =>
  defineVerb<{ with: string[] }, Groups>({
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
      const group = await groupWith(circle, people);
      if (group === undefined) {
        throw new NotFound(`you have no messages with exactly ${groupName({ people: peopleOf(circle, people) })}`);
      }
      await setStopped(paths.meDir, group.id, stopped);
      return groupsNow(paths);
    },
  });

/** Hides a group, and reads nobody any more whom the user knows only through it. The others are not told. */
export const groupStop = choose(true);
export const groupResume = choose(false);
