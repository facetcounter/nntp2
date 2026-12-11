/**
 * A user's own content repository on disk: the key file, and the profile.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isIgnored, isRepository, isTracked } from "./git.ts";
import { type Identity, loadIdentity, newIdentity } from "./keys.ts";
import { HANDLE, type NewProfile, type Profile, readProfile, writeProfile } from "./profile.ts";
import type { Status } from "./views.ts";

export type { Stage, Status } from "./views.ts";

/** Where a user's profile is, inside their content repository. */
export function profilePath(repo: string, publicKey: string): string {
  return path.join(repo, publicKey, "profile.txt");
}

/** Whether `file` is `dir` or somewhere under it. */
function inside(dir: string, file: string): boolean {
  const rel = path.relative(dir, file);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

/**
 * Throws unless git ignores the key file and does not track it. A key file
 * outside the content repository is safe from it. Call this before any
 * commit or push of the content repository.
 */
export function checkKeyIgnored(meDir: string, keyFile: string): void {
  if (!inside(meDir, keyFile)) return;
  const rel = path.relative(meDir, keyFile);
  if (!isIgnored(meDir, rel)) {
    throw new Error(`git does not ignore ${keyFile}. Add it to ${path.join(meDir, ".gitignore")}.`);
  }
  if (isTracked(meDir, rel)) {
    throw new Error(`git tracks ${keyFile}. Remove it from the repository with "git rm --cached".`);
  }
}

/**
 * Creates a new identity and writes its key file, readable by its owner
 * only. Never overwrites a key file. If the key file is inside the content
 * repository, makes git ignore it first.
 */
export async function createKeyFile(meDir: string, keyFile: string): Promise<Identity> {
  if (await exists(keyFile)) throw new Error(`${keyFile} already exists. Not overwriting it.`);
  if (inside(meDir, keyFile)) {
    if (!isRepository(meDir)) {
      throw new Error(`${meDir} is not a git repository. Clone your content repository there first.`);
    }
    const rel = path.relative(meDir, keyFile);
    if (!isIgnored(meDir, rel)) {
      const pattern = "/" + rel.split(path.sep).join("/");
      const ignore = path.join(meDir, ".gitignore");
      const before = (await exists(ignore)) ? await fs.readFile(ignore, "utf8") : "";
      const gap = before === "" || before.endsWith("\n") ? "" : "\n";
      await fs.writeFile(ignore, `${before}${gap}# Your private key. Never commit it.\n${pattern}\n`);
    }
    checkKeyIgnored(meDir, keyFile);
  }
  const identity = await newIdentity();
  await fs.mkdir(path.dirname(keyFile), { recursive: true });
  // "wx" fails if the file appeared since the check above.
  await fs.writeFile(keyFile, identity.secret + "\n", { flag: "wx", mode: 0o600 });
  return identity;
}

/** Loads the identity in a key file. */
export async function loadKeyFile(keyFile: string): Promise<Identity> {
  let text: string;
  try {
    text = await fs.readFile(keyFile, "utf8");
  } catch (e) {
    if (isMissing(e)) throw new Error(`no key file at ${keyFile}. Run "nntp2 keygen" first.`);
    throw e;
  }
  return loadIdentity(text.trim());
}

/** Reads and verifies a user's own profile. Returns undefined if there is none. */
export async function readOwnProfile(meDir: string, publicKey: string): Promise<Profile | undefined> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = new Uint8Array(await fs.readFile(profilePath(meDir, publicKey)));
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
  return readProfile(raw, publicKey);
}

/** Signs a profile and writes it into the content repository. Returns its path. */
export async function writeOwnProfile(meDir: string, identity: Identity, profile: NewProfile): Promise<string> {
  const file = profilePath(meDir, identity.publicKey);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, await writeProfile(identity, profile));
  return file;
}

/**
 * Works out who the user is, and the first setup step not done yet. Throws
 * if the key file or the profile is there but cannot be used: that needs a
 * person to look at it, not a fresh start.
 */
export async function ownStatus(meDir: string, keyFile: string): Promise<Status> {
  const base = { meDir, keyFile };
  if (!(await exists(meDir)) || !isRepository(meDir)) return { stage: "no-repo", ...base };
  if (!(await exists(keyFile))) return { stage: "no-key", ...base };
  const { publicKey } = await loadKeyFile(keyFile);
  const profile = await readOwnProfile(meDir, publicKey);
  if (profile === undefined) return { stage: "no-profile", ...base, publicKey };
  return { stage: "ready", ...base, publicKey, profile };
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
  if (change.handle !== undefined && !HANDLE.test(change.handle)) {
    throw new Error("a handle is 1 to 64 letters, digits, '.', '_' or '-', and does not start with a dot");
  }
  const current = await readOwnProfile(meDir, identity.publicKey);
  const handle = change.handle ?? current?.handle;
  return writeOwnProfile(meDir, identity, {
    ...(handle === undefined ? {} : { handle }),
    connections: current?.connections ?? [],
    bio: change.bio ?? current?.bio ?? "",
    others: current?.others ?? [],
  });
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.lstat(file);
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}

function isMissing(e: unknown): boolean {
  return e instanceof Error && "code" in e && e.code === "ENOENT";
}
