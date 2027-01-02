/**
 * What a verb is: one thing a user can do, with the one check of its input
 * and the one definition of what it does. A command in `src/cli.ts` and a
 * route in `app/api.ts` both call it. See the verbs skill.
 */
import { readingElsewhere } from "../connections.ts";
import { exists } from "../files.ts";
import { isPublished, isRepository } from "../git.ts";
import type { Identity } from "../keys.ts";
import type { Profile } from "../profile.ts";
import { NewerFormat } from "../signed.ts";
import { keepBytesOf } from "../own/bytes.ts";
import { committedKeys, loadKeyFile, needsKeyOf } from "../own/keyfile.ts";
import { Busy } from "../own/lock.ts";
import { movingNow, toldOldPlace } from "../own/place.ts";
import { readOwnProfile } from "../own/profile.ts";
import { otherOwner, ownStatus } from "../own/repository.ts";
import type { MovingView, Stage, Status } from "../views.ts";

/** Where the user's files are. */
export interface Paths {
  readonly meDir: string;
  readonly keyFile: string;
  readonly connectionsDir: string;
  /** Holds the ghost copies. Only the verbs of `ghost` need it, and `connection create` deletes from it. */
  readonly ghostsDir?: string;
  /** Holds the copies of people in groups who are not connections. Without it, none is read, and `group pull` needs it. */
  readonly membersDir?: string;
  /** Holds the key that nntp2 made at Backblaze. Only the verbs of `hosting` and `guest` use it, and they need it. */
  readonly hostingDir?: string;
  /** The branch to publish to and read from. Absent: the default branch. */
  readonly branch?: string;
  /** The checkout of the code that runs. Only the verbs of `app` and `sign-in` use it, and they need it. */
  readonly root?: string;
  /** The environment that nntp2 was started with, before `.env` was read. Only the verbs of `sign-in` use it, and they need it. */
  readonly startEnv?: Readonly<NodeJS.ProcessEnv>;
}

/** Something the user can fix. The message says what. */
export class Refused extends Error {}

/** Refused because of what was given, when only the disk could tell. A command exits with 2, as for any wrong argument. */
export class WrongInput extends Refused {}

/** Refused because what was asked for is not there. */
export class NotFound extends Refused {}

export interface Verb<Input = unknown, Result = unknown> {
  /** What it acts on, such as `connection`. */
  readonly thing: string;
  /** What it does to it, such as `create`. */
  readonly action: string;
  /** Whether it changes something on disk or anywhere else, or only reads. */
  readonly changes: boolean;
  /** Set on one that changes nothing and uses the network, so it runs only when the user asks for it. */
  readonly network?: true;
  /**
   * What is published after it. Every verb that `changes` something says. The
   * verb only saves, so a slow network never holds up a save, and whoever calls
   * it for the user does the rest:
   *
   * - `profile`: it signs the user's profile again. Next is `repository
   *   publish` with `only: "profile"`. `repository move` signs nothing when it
   *   ends a move, and then there is nothing to publish.
   * - `content`: it changes what the user wrote. With "at once" chosen, next is
   *   `repository publish` with `atOnce`, and then `connection pull`. After
   *   `repository set` with "on-demand" it is `repository publish` with `only: "memory"`.
   * - `nothing`: it changes neither, or publishes by itself.
   */
  readonly publishes?: "profile" | "content" | "nothing";
  /** Checks a plain object that came from JSON or from a command's arguments. Throws `Refused`. */
  input(given: unknown): Input;
  run(paths: Paths, input: Input): Promise<Result>;
}

/** The method of a verb's route. A `GET` only reads the disk. */
export const methodOf = (verb: Verb): "GET" | "POST" => (verb.changes || verb.network ? "POST" : "GET");

/**
 * Makes a verb. One that changes something first has git keep the exact bytes
 * of the user's files, because one that git changed would stop it. It is
 * refused when another change takes too long.
 */
export function defineVerb<Input, Result>(verb: Verb<Input, Result>): Verb<Input, Result> {
  if (!verb.changes) return verb;
  return {
    ...verb,
    async run(paths, input) {
      await refusing(keepBytesOf(paths.meDir, paths.keyFile), Busy);
      return refusing(verb.run(paths, input), Busy);
    },
  };
}

/**
 * Waits for `work`, and turns an error of one of `kinds` into `Refused`.
 * Without `kinds`, every error: for work whose errors all tell the user what
 * to do.
 */
export async function refusing<T>(work: Promise<T>, ...kinds: (new (message: string) => Error)[]): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof Error && (kinds.length === 0 || kinds.some((kind) => e instanceof kind))) {
      throw new Refused(e.message, { cause: e });
    }
    throw e;
  }
}

/**
 * The command that does each step of setting up. No command puts a key file in
 * place: at `wrong-key`, and at `no-key` in a repository that belongs to
 * someone, `keyProblem` says what to do.
 */
export const SETUP: Readonly<Record<Exclude<Stage, "ready" | "wrong-key">, string>> = {
  "no-repo": "nntp2 repository create <handle>-nntp2",
  "no-key": "nntp2 identity create",
  "no-profile": "nntp2 identity set --handle <h>",
  "not-published": "nntp2 repository publish --only profile",
};

/** What to do when the content repository belongs to `owner`, and the key file is missing or is that of `publicKey`. */
export function keyProblem(owner: string, keyFile: string, publicKey?: string): string {
  if (publicKey === undefined) return needsKeyOf(owner, keyFile);
  return (
    `The key file ${keyFile} is for ${publicKey}, and this content repository holds the identity ${owner}. ` +
    "Keep that key file somewhere else, outside the content repository, because it may be the only copy. " +
    `Then copy the key file of ${owner} to ${keyFile}.`
  );
}

/** Who the user is, and how far setting up has got. */
export async function statusOf(paths: Paths): Promise<Status> {
  const status = await refusing(ownStatus(paths.meDir, paths.keyFile), NewerFormat);
  const moving = await movingOf(paths, status);
  return {
    ...status,
    ...(paths.branch === undefined ? {} : { branch: paths.branch }),
    ...(moving === undefined ? {} : { moving }),
  };
}

/** The move that is going on, with who still reads the user at the old place, as far as the copies here say. */
async function movingOf(
  { meDir, connectionsDir }: Paths,
  { profile, location }: Status,
): Promise<MovingView | undefined> {
  if (profile === undefined || location === undefined) return undefined;
  const moving = movingNow(meDir);
  if (moving === undefined) return undefined;
  const { publicKey, connections } = profile;
  return {
    from: moving.from,
    told: await toldOldPlace(meDir, publicKey),
    stillThere: await readingElsewhere(connectionsDir, connections, publicKey, location),
  };
}

/** The user's identity. Refuses before there is a content repository with its own key. Does not read the profile. */
export async function identityOf(paths: Paths): Promise<Identity> {
  // Without its own repository, git would find the one that holds `meDir`.
  if (!isRepository(paths.meDir)) {
    throw new Refused(`there is no content repository at ${paths.meDir}. Run "${SETUP["no-repo"]}" first.`);
  }
  const { meDir, keyFile } = paths;
  if (!(await exists(keyFile))) {
    const [owner, ...more] = committedKeys(meDir);
    if (owner !== undefined && more.length === 0) throw new Refused(keyProblem(owner, keyFile));
  }
  const identity = await refusing(loadKeyFile(keyFile));
  const owner = await otherOwner(meDir, identity.publicKey);
  if (owner !== undefined) throw new Refused(keyProblem(owner, keyFile, identity.publicKey));
  return identity;
}

/**
 * Refuses until the user's profile is published: whoever finds what they wrote
 * can then find out who wrote it. As this computer last saw it, with no network.
 */
export function refuseUnpublished(paths: Paths, publicKey: string): void {
  if (isPublished(paths.meDir, `${publicKey}/profile.txt`)) return;
  throw new Refused(
    `publish your profile first, so that people can find out who you are. Run "${SETUP["not-published"]}".`,
  );
}

/** As `readyUser`, for a verb that changes what the user wrote or whom they read. Refuses until setting up is done. */
export async function publishedUser(paths: Paths): Promise<{ identity: Identity; profile: Profile }> {
  const user = await readyUser(paths);
  refuseUnpublished(paths, user.identity.publicKey);
  return user;
}

/** The user's identity and profile. Refuses until there is a profile. */
export async function readyUser(paths: Paths): Promise<{ identity: Identity; profile: Profile }> {
  const identity = await identityOf(paths);
  const profile = await refusing(readOwnProfile(paths.meDir, identity.publicKey), NewerFormat);
  if (profile === undefined) throw new Refused(`you have no profile yet. Run "${SETUP["no-profile"]}" first.`);
  return { identity, profile };
}
