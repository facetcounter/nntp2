/**
 * The user's own profile: reading it, changing it, and its connections.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isMissing } from "../files.ts";
import type { Identity } from "../keys.ts";
import {
  type Connection,
  connectionsCalled,
  dirName,
  HANDLE,
  type NewProfile,
  type Profile,
  readProfile,
  type Trust,
  writeProfile,
} from "../profile.ts";
import { encryptionOf } from "../seal.ts";
import { NewerFormat, now } from "../signed.ts";
import { keepOwnBytes } from "./bytes.ts";
import { changing } from "./lock.ts";
import { replaceFile } from "./write.ts";

/** Where a user's profile is, inside their content repository. */
export function profilePath(repo: string, publicKey: string): string {
  return path.join(repo, publicKey, "profile.txt");
}

/**
 * Reads and verifies a user's own profile. Returns undefined if there is none.
 * Throws `NewerFormat` if the user upgraded it with a newer nntp2.
 */
export async function readOwnProfile(meDir: string, publicKey: string): Promise<Profile | undefined> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = new Uint8Array(await fs.readFile(profilePath(meDir, publicKey)));
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
  try {
    return await readProfile(raw, publicKey);
  } catch (e) {
    if (!(e instanceof NewerFormat)) throw e;
    throw new NewerFormat(
      "your profile was written by a newer version of nntp2 than this one. Update nntp2, then try again.",
    );
  }
}

/**
 * Signs a profile and writes it into the content repository, always with the
 * user's encryption key, so that others can write to them. Returns its path.
 */
export async function writeOwnProfile(meDir: string, identity: Identity, profile: NewProfile): Promise<string> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const file = profilePath(meDir, identity.publicKey);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const { encryptKey } = await encryptionOf(identity);
    await replaceFile(meDir, file, await writeProfile(identity, { ...profile, encryptKey }));
    return file;
  });
}

/**
 * Signs the user's profile again, with what `change` gives in place of those
 * parts of it and a new `updated` time. Everything else in it stays, so a
 * part added to the format later is kept without a change here. `change` gets
 * undefined when there is no profile, and throws to leave things as they are.
 */
async function changeProfile(
  meDir: string,
  identity: Identity,
  change: (current: Profile | undefined) => NewProfile,
): Promise<string> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const current = await readOwnProfile(meDir, identity.publicKey);
    return writeOwnProfile(meDir, identity, { ...current, updated: now(), ...change(current) });
  });
}

/** The connections in a profile. Throws if there is no profile. */
function connectionsIn(current: Profile | undefined): readonly Connection[] {
  if (current === undefined) throw new Error(`you have no profile yet. Run "nntp2 identity set --handle <h>" first.`);
  return current.connections;
}

export interface ProfileChange {
  readonly handle?: string;
  readonly bio?: string;
}

/**
 * Changes the handle or the bio, keeping everything else in the profile, and
 * signs it with a new `updated` time. Creates the profile if there is none.
 */
export async function updateOwnProfile(meDir: string, identity: Identity, change: ProfileChange): Promise<string> {
  const { handle, bio } = change;
  if (handle !== undefined && !HANDLE.test(handle)) {
    throw new Error("a handle is 1 to 64 letters, digits, '.', '_' or '-', and does not start with a dot");
  }
  return changeProfile(meDir, identity, () => ({
    ...(handle === undefined ? {} : { handle }),
    ...(bio === undefined ? {} : { bio }),
  }));
}

/** Signs the user's profile again with `location` as where they publish now. Everything else in it stays. */
export const moveOwnProfile = (meDir: string, identity: Identity, location: string): Promise<string> =>
  changeProfile(meDir, identity, (current) => {
    connectionsIn(current);
    return { location };
  });

/** A connection that cannot be added to the profile as it is now. The message says why, and what to do. */
export class CannotAdd extends Error {}

/** Why the user whose profile is `own` cannot add `publicKey`, or undefined when they can. */
export function whyNot(own: Profile, publicKey: string): string | undefined {
  if (publicKey === own.publicKey) return "this is your own repository";
  const existing = own.connections.find((c) => c.publicKey === publicKey);
  return existing && `you already have a connection to ${publicKey}, called ${dirName(existing)}`;
}

/**
 * Adds a `connection` line to the user's profile, keeping everything else in
 * it, and signs it with a new `updated` time. Throws if there is no profile,
 * and throws `CannotAdd` if the profile already has a connection to that public
 * key or one whose copy has the same name.
 */
export async function addOwnConnection(meDir: string, identity: Identity, connection: Connection): Promise<Profile> {
  return changing(meDir, async () => {
    await changeProfile(meDir, identity, (current) => {
      const connections = connectionsIn(current);
      const refusal = whyNot(current!, connection.publicKey);
      if (refusal !== undefined) throw new CannotAdd(refusal);
      const name = dirName(connection);
      // Without case, because on some disks `Phil` and `phil` are one folder.
      if (connections.some((c) => dirName(c).toLowerCase() === name.toLowerCase())) {
        throw new CannotAdd(
          `another connection is already called ${name}. Give this one an alias, which is a display name of your own.`,
        );
      }
      return { connections: [...connections, connection] };
    });
    return (await readOwnProfile(meDir, identity.publicKey))!;
  });
}

/** A `connection` line that is not as it was read. The message says what to do. */
export class LineChanged extends Error {}

/**
 * Changes the `location` in the user's `connection` line for `publicKey` to
 * `to`. Everything else in the line and in the profile stays, and the profile
 * gets a new `updated` time. Throws if there is no profile, and throws
 * `LineChanged` unless the line is there and still says `from`. Returns the new profile.
 */
export async function moveOwnConnection(
  meDir: string,
  identity: Identity,
  publicKey: string,
  from: string,
  to: string,
): Promise<Profile> {
  return changing(meDir, async () => {
    await changeProfile(meDir, identity, (current) => {
      const connections = connectionsIn(current);
      if (!connections.some((c) => c.publicKey === publicKey && c.location === from)) {
        throw new LineChanged(
          "this connection was changed or removed meanwhile, so nothing was done. Look at it again.",
        );
      }
      return { connections: connections.map((c) => (c.publicKey === publicKey ? { ...c, location: to } : c)) };
    });
    return (await readOwnProfile(meDir, identity.publicKey))!;
  });
}

/** A connection that cannot be edited as asked. The message says what to do. */
export class CannotEdit extends Error {}

/**
 * Sets the `trust` in the user's `connection` line for `name`, its alias,
 * handle or public key, or takes it out for `null`. The line keeps its place
 * and every other field, and the profile gets a new `updated` time. Writes
 * nothing when the line already says that. Throws `CannotEdit` when there is
 * no profile, no such connection, or more than one. Returns the profile.
 */
export async function editOwnConnection(
  meDir: string,
  identity: Identity,
  name: string,
  trust: Trust | null,
): Promise<Profile> {
  return changing(meDir, async () => {
    await keepOwnBytes(meDir, identity.publicKey);
    const current = await readOwnProfile(meDir, identity.publicKey);
    if (current === undefined)
      throw new CannotEdit(`you have no profile yet. Run "nntp2 identity set --handle <h>" first.`);
    const matches = connectionsCalled(current.connections, name);
    if (matches.length === 0) throw new CannotEdit(`you have no connection called ${name}`);
    if (matches.length > 1) {
      throw new CannotEdit(`${matches.length} connections are called ${name}. Give the public key of the one to edit.`);
    }
    const { publicKey } = matches[0]!;
    const value = trust === null ? undefined : String(trust);
    if (matches[0]!.trust === value) return current;
    await changeProfile(meDir, identity, () => ({
      connections: current.connections.map((c) => {
        if (c.publicKey !== publicKey) return c;
        const line: { -readonly [K in keyof Connection]: Connection[K] } = { ...c };
        if (value === undefined) delete line.trust;
        else line.trust = value;
        return line;
      }),
    }));
    return (await readOwnProfile(meDir, identity.publicKey))!;
  });
}

/**
 * Takes the `connection` line for `publicKey` out of the user's profile,
 * keeping everything else in it, and signs it with a new `updated` time.
 * Throws if there is no profile or no such line. Returns the new profile.
 */
export async function removeOwnConnection(meDir: string, identity: Identity, publicKey: string): Promise<Profile> {
  return changing(meDir, async () => {
    await changeProfile(meDir, identity, (current) => {
      const connections = connectionsIn(current);
      const rest = connections.filter((c) => c.publicKey !== publicKey);
      if (rest.length === connections.length) throw new Error(`you have no connection to ${publicKey}`);
      return { connections: rest };
    });
    return (await readOwnProfile(meDir, identity.publicKey))!;
  });
}
