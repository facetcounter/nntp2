/**
 * The user's own content repository: cloning it, and how far its setup has come.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { exists, isMissing, moveDirectory, shellHere } from "../files.ts";
import { destinationOf } from "../destination.ts";
import {
  checkoutBranch,
  clone,
  commit,
  committedBytes,
  committedTopLevel,
  hasCommits,
  headCommit,
  isPublished,
  isRepository,
  makeRepository,
  noteOnOrigin,
  pushUrl,
  remoteUrl,
  setPushUrl,
  tokenHosts,
} from "../git.ts";
import { type OwnAddresses, publicAddress } from "../githubaddress.ts";
import { NotServed } from "../fetchfile.ts";
import { PRIVATE_IMAGE_BYTES } from "../image.ts";
import { INDEX } from "../indexfile.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { readProfile } from "../profile.ts";
import { NewerFormat, now } from "../signed.ts";
import { MEMORY_FILE } from "../seal.ts";
import { filesAt, isStatic } from "../staticaddress.ts";
import { fillFrom, isBehind } from "../staticcopy.ts";
import { isSite, type TargetSettings } from "../targets/target.ts";
import { ownChanges } from "../tree.ts";
import type { Status } from "../views.ts";
import { keepBytesOf } from "./bytes.ts";
import { privateImageBytes, publishesWhen } from "./choice.ts";
import { committedKeys, ignoreKeyFile, loadKeyFile } from "./keyfile.ts";
import { profilePath, readOwnProfile } from "./profile.ts";
import { refuseOtherSite } from "./site.ts";
import { keepTarget, openSite, targetSettings } from "./target.ts";
import { openReader } from "./upload.ts";

/** The repository holds an identity whose key file is not here, and nobody said to continue as it. Nothing was changed. */
export class HoldsIdentity extends Error {
  readonly publicKey: string;
  /** The public key of the key file that is here, if there is one. */
  readonly keyHere: string | undefined;
  constructor(url: string, publicKey: string, keyHere: string | undefined) {
    super(`${url} already holds the identity ${publicKey}`);
    this.publicKey = publicKey;
    this.keyHere = keyHere;
  }
}

/**
 * Clones the user's content repository into `meDir` from the address people
 * read it at, with no sign-in, so one that nobody could read is found now. The
 * clone pushes to the other address, if there is one. Then makes git ignore the
 * key file. Running it again with the same address only does that last part.
 * Refuses when `meDir` holds anything else, and never deletes or overwrites it.
 * Refuses a repository that is not a content repository, such as this code
 * repository pasted by mistake. It clones beside `meDir` and moves the whole
 * clone into place at the end, so a failed clone leaves nothing behind, and a
 * key made in `meDir` meanwhile is safe.
 *
 * With `branch`, a new clone is put on that branch, made from the default
 * branch if the repository does not have it. Refuses a repository with nothing
 * published: the first branch pushed to an empty GitHub repository becomes
 * its default branch, which everyone reads and GitHub will not delete.
 *
 * A static host needs `target`, which says where the files are put. There is
 * nothing to clone: `makeFrom` says what it does.
 *
 * With `asks`, throws `HoldsIdentity` for a new clone that holds an identity
 * whose key is not in the key file, unless that is the one in `agreed`.
 */
export async function initRepository(
  meDir: string,
  keyFile: string,
  addresses: OwnAddresses,
  branch?: string,
  target?: TargetSettings,
  asks?: { readonly agreed: string | undefined },
): Promise<Status> {
  const { location } = addresses;
  if (isStatic(location) !== (target !== undefined)) throw new Error("a static host, and nothing else, has a target");
  if (target !== undefined && branch !== undefined) {
    throw new Error(`a static host has no branches, and the branch setting is ${branch}. Set up without it.`);
  }
  if ((await claimDir(meDir, location)) === "cloned already") checkContentRepository(meDir, location);
  else {
    await cloneInto(meDir, addresses, branch, target, async (copy) => {
      const [owner] = committedKeys(copy);
      if (asks === undefined || owner === undefined || owner === asks.agreed) return;
      const keyHere = (await exists(keyFile)) ? (await loadKeyFile(keyFile)).publicKey : undefined;
      if (keyHere !== owner) throw new HoldsIdentity(location, owner, keyHere);
    });
  }
  await keepBytesOf(meDir, keyFile);
  await ignoreKeyFile(meDir, keyFile);
  return ownStatus(meDir, keyFile);
}

/** Does the cloning for `initRepository`, and never deletes anything in `meDir`. `look` can throw to stop it before the clone is in place. */
async function cloneInto(
  meDir: string,
  { location: url, push }: OwnAddresses,
  branch: string | undefined,
  target: TargetSettings | undefined,
  look: (copy: string) => Promise<void>,
): Promise<void> {
  const parent = path.dirname(path.resolve(meDir));
  await fs.mkdir(parent, { recursive: true });
  // Beside `meDir`, because a rename works only within one disk.
  const incoming = await fs.mkdtemp(path.join(parent, ".incoming-"));
  try {
    // `mkdtemp` makes a directory that only its owner can read. Git makes this one as it would make `meDir`.
    const copy = path.join(incoming, "me");
    if (target === undefined) await clone(url, copy);
    else await makeFrom(meDir, url, target, copy);
    if (push !== undefined) await setPushUrl(copy, push);
    if (branch !== undefined) {
      if (!hasCommits(copy)) {
        throw new Error(`${url} has nothing published yet. Publish it without a branch first, then start ${branch}.`);
      }
      await checkoutBranch(copy, branch);
    }
    checkContentRepository(copy, url);
    await look(copy);
    await moveInto(meDir, copy, url);
  } finally {
    await fs.rm(incoming, { recursive: true, force: true, maxRetries: 5 });
  }
}

/**
 * Makes a repository at `copy` for someone who publishes at `location`, a
 * static host, and puts their files on `settings`. It is empty when nothing is
 * there. When one user's tree is there, it has that tree, committed as what is
 * published: this is another computer of theirs. Reads the target itself, and
 * not the public address, which can give an older copy.
 */
async function makeFrom(meDir: string, location: string, settings: TargetSettings, copy: string): Promise<void> {
  if (isSite(settings)) await refuseOtherSite(await openSite(settings), (file) => PUBLIC_KEY.test(file.split("/")[0]!));
  const target = await openReader(settings, meDir, location);
  const top = await target.top();
  const trees = top.filter((name) => PUBLIC_KEY.test(name));
  if (trees.length > 1) {
    throw new Error(
      `${location} is not for one user: it holds ${trees.length} users' trees. Give a place of your own.`,
    );
  }
  await makeRepository(copy, location);
  await keepTarget(copy, settings);
  const [publicKey] = trees;
  // Without an index nothing was ever published: the first upload was cut short.
  if (publicKey === undefined || (await target.get(`${publicKey}/${INDEX}`)) === undefined) return;

  const base = filesAt(location)!;
  await fillFrom(location, publicKey, copy, undefined, async (url) => {
    const bytes = await target.get(url.slice(base.length));
    if (bytes === undefined) throw new NotServed("it is not there");
    return bytes;
  });
  if (await isBehind(copy, publicKey)) {
    throw new Error(
      "some of your files there are missing, or are not what your index says. Publish again from the computer that has them.",
    );
  }
  // The index does not name it. Without it here, the next publish would delete it there.
  const memory = await target.get(`${publicKey}/${MEMORY_FILE}`);
  if (memory !== undefined) await fs.writeFile(path.join(copy, publicKey, MEMORY_FILE), memory);
  const profile = await readOwnProfile(copy, publicKey);
  commit(
    copy,
    ownChanges(copy, [publicKey]).map((c) => c.path),
    `Get what is published ${now()}`,
    { name: profile?.handle ?? publicKey.slice(0, 16), email: `${publicKey}@nntp2.invalid` },
  );
  await noteOnOrigin(copy, headCommit(copy)!);
}

/**
 * Moves the clone of `url` at `copy` to `meDir`, which was free before the
 * clone began. Something may have been made there since, and that stays:
 * throws for it as `claimDir` does, unless it is a clone of `url` too.
 */
async function moveInto(meDir: string, copy: string, url: string): Promise<void> {
  try {
    // Both fail, and change nothing, when `meDir` holds anything.
    if (await exists(meDir)) await fs.rmdir(meDir);
    await moveDirectory(copy, meDir);
  } catch (e) {
    if ((await claimDir(meDir, url)) !== "cloned already") throw e;
    checkContentRepository(meDir, url);
  }
}

/**
 * Throws unless what is committed in the clone at `meDir` could be a content
 * repository: nothing yet, or at most one `<public key>/` directory and a
 * `.gitignore`. See "Content repositories" in docs/format.md.
 */
function checkContentRepository(meDir: string, url: string): void {
  const names = committedTopLevel(meDir);
  const others = names.filter((n) => n !== ".gitignore" && !PUBLIC_KEY.test(n));
  const trees = names.filter((n) => PUBLIC_KEY.test(n));
  if (others.length === 0 && trees.length <= 1) return;
  const what =
    others.length > 0
      ? `it holds ${others.slice(0, 5).join(", ")}${others.length > 5 ? ", …" : ""}`
      : `it holds ${trees.length} users' trees`;
  throw new Error(
    `${url} is not a content repository: ${what}. Give the URL of your own <handle>-nntp2 repository, ` +
      "created empty on your git host with no README, license or .gitignore.",
  );
}

/**
 * Checks that `meDir` can take a clone of `url`. Says whether it is missing
 * ("created", as the clone will make it), an empty directory ("empty"), or
 * already a clone of `url`. Throws for anything else.
 */
export async function claimDir(meDir: string, url: string): Promise<"created" | "empty" | "cloned already"> {
  let stat;
  try {
    stat = await fs.lstat(meDir);
  } catch (e) {
    if (isMissing(e)) return "created";
    throw e;
  }
  if (!stat.isDirectory()) throw new Error(`${meDir} is a file, not a directory. Move it out of the way first.`);
  if (isRepository(meDir)) {
    const origin = remoteUrl(meDir);
    if (origin === url) return "cloned already";
    const has = origin === undefined ? "with no origin" : `whose origin is ${origin}`;
    throw new Error(`${meDir} is already a git repository ${has}. Not touching it.`);
  }
  const entries = await fs.readdir(meDir);
  if (entries.length > 0) {
    throw new Error(
      `${meDir} is not empty and is not a git repository. It holds: ${entries.slice(0, 5).join(", ")}${entries.length > 5 ? ", …" : ""}. Not touching it.`,
    );
  }
  return "empty";
}

/**
 * Works out who the user is, and the first setup step not done yet. Throws
 * if the key file or the profile is there but cannot be used: that needs a
 * person to look at it, not a fresh start.
 */
export async function ownStatus(meDir: string, keyFile: string): Promise<Status> {
  if (!(await exists(meDir)) || !isRepository(meDir)) {
    return {
      stage: "no-repo",
      publishes: "on-demand",
      privateImageBytes: PRIVATE_IMAGE_BYTES,
      meDir,
      keyFile,
      shell: shellHere(),
    };
  }
  const origin = remoteUrl(meDir);
  const location = origin === undefined ? undefined : publicAddress(origin);
  const push = pushUrl(meDir);
  const target = origin !== undefined && isStatic(origin) ? settingsOf(meDir) : undefined;
  const base = {
    publishes: publishesWhen(meDir),
    privateImageBytes: privateImageBytes(meDir),
    meDir,
    keyFile,
    shell: shellHere(),
    ...(location === undefined ? {} : { location }),
    ...(origin === undefined
      ? {}
      : {
          destination: destinationOf(
            { location: origin, ...(push === undefined ? {} : { push }) },
            tokenHosts(),
            target,
          ),
        }),
    ...(origin === undefined || location !== undefined ? {} : { unreadableOrigin: origin }),
  };
  if (!(await exists(keyFile))) {
    const [owner, ...more] = committedKeys(meDir);
    return { stage: "no-key", ...base, ...(owner === undefined || more.length > 0 ? {} : { committedKey: owner }) };
  }
  const { publicKey } = await loadKeyFile(keyFile);
  const profile = await readOwnProfile(meDir, publicKey);
  if (profile === undefined) {
    const owner = await otherOwner(meDir, publicKey);
    if (owner !== undefined) return { stage: "wrong-key", ...base, publicKey, committedKey: owner };
    return { stage: "no-profile", ...base, publicKey };
  }
  const otherProfiles = await otherCommittedProfiles(meDir, publicKey);
  const stage = isPublished(meDir, `${publicKey}/profile.txt`) ? "ready" : "not-published";
  return { stage, ...base, publicKey, profile, ...(otherProfiles.length === 0 ? {} : { otherProfiles }) };
}

/**
 * The public key that the content repository belongs to, when `publicKey` has
 * no profile and one other user's tree is committed. The key file is then not
 * the one of this repository.
 */
export async function otherOwner(meDir: string, publicKey: string): Promise<string | undefined> {
  if (await exists(profilePath(meDir, publicKey))) return undefined;
  const [owner, ...more] = committedKeys(meDir);
  return more.length > 0 || owner === publicKey ? undefined : owner;
}

/** The settings of the target, or undefined when they are not right. A publish says why. */
function settingsOf(meDir: string): TargetSettings | undefined {
  try {
    return targetSettings(meDir);
  } catch {
    return undefined;
  }
}

/**
 * The public keys other than `publicKey` with a valid profile committed at
 * `HEAD`, in this format or a newer one. `connect` refuses a repository that has any. It reads what is
 * committed, not the disk: a publish leaves other users' trees alone, so one
 * deleted only from the disk is still there for everyone else.
 */
async function otherCommittedProfiles(meDir: string, publicKey: string): Promise<string[]> {
  const found: string[] = [];
  for (const name of committedTopLevel(meDir)) {
    if (name === publicKey || !PUBLIC_KEY.test(name)) continue;
    try {
      await readProfile(committedBytes(meDir, `${name}/profile.txt`), name);
      found.push(name);
    } catch (e) {
      // Missing or invalid: `connect` ignores it too.
      if (e instanceof NewerFormat) found.push(name);
    }
  }
  return found;
}
