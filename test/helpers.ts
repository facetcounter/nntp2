/** Throwaway git repositories and users for tests. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Identity, newIdentity } from "../src/keys.ts";
import { writeProfile } from "../src/profile.ts";
import { createKeyFile, updateOwnProfile } from "../src/store.ts";

export function tempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `nntp2-${prefix}-`));
}

export function git(dir: string, ...args: string[]): string {
  const result = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

/** A fresh, empty content repository. */
export function emptyRepo(): string {
  const dir = tempDir("me");
  git(dir, "init", "-q");
  return dir;
}

export interface RemoteUser {
  readonly identity: Identity;
  /** A bare repository standing in for their GitHub repository. */
  readonly url: string;
  /** Their own working copy, from which they push. */
  readonly work: string;
}

/** A user who has published a profile to a bare repository. */
export async function publishedUser(handle: string): Promise<RemoteUser> {
  const identity = await newIdentity();
  const url = tempDir(`${handle}-remote`);
  git(url, "init", "-q", "--bare", "-b", "main");
  const work = tempDir(`${handle}-work`);
  git(work, "init", "-q", "-b", "main");
  git(work, "remote", "add", "origin", url);
  await publishProfile({ identity, url, work }, handle);
  return { identity, url, work };
}

/** Writes, commits and pushes a new profile for the user. */
export async function publishProfile(user: RemoteUser, handle: string, bio = ""): Promise<void> {
  const dir = path.join(user.work, user.identity.publicKey);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "profile.txt"), await writeProfile(user.identity, { handle, bio }));
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", "profile");
  git(user.work, "push", "-q", "origin", "main");
}

export interface NewUser {
  readonly identity: Identity;
  /** A bare repository standing in for their new, empty GitHub repository. */
  readonly url: string;
  /** Their `me/`: a clone of `url`. */
  readonly me: string;
  readonly keyFile: string;
}

/**
 * A user who has just set up: `me/` is a clone of an empty bare repository,
 * with a key and a profile written and nothing committed yet.
 */
export async function newUser(handle: string): Promise<NewUser> {
  const url = tempDir(`${handle}-remote`);
  git(url, "init", "-q", "--bare", "-b", "main");
  const me = path.join(tempDir(`${handle}-ws`), "me");
  const result = spawnSync("git", ["clone", "-q", url, me], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const keyFile = path.join(me, "identity.key");
  const identity = await createKeyFile(me, keyFile);
  await updateOwnProfile(me, identity, { handle });
  return { identity, url, me, keyFile };
}

/** The files committed on the branch `me` is on, as the bare repository at `url` has them. */
export function remoteFiles(url: string, me: string): string[] {
  const branch = git(me, "symbolic-ref", "--short", "HEAD").trim();
  const result = spawnSync("git", ["-C", url, "ls-tree", "-r", "--name-only", branch], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.split("\n").filter((l) => l !== "") : [];
}
