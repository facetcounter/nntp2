/**
 * Moving the user's own content repository to another address, and ending the
 * move. `place.ts` says what holds in between.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import {
  currentBranch,
  dropBeforeMove,
  hasCommit,
  isAhead,
  keepBeforeMove,
  noteOnOrigin,
  publishedBase,
  pushTo,
  refsAt,
  remoteUrl,
  setOrigin,
  signInHint,
  upstreamCommit,
} from "../git.ts";
import { shellHere } from "../files.ts";
import { type OwnAddresses, sameAddress } from "../githubaddress.ts";
import type { Identity } from "../keys.ts";
import { shellWord } from "../shell.ts";
import { isStatic } from "../staticaddress.ts";
import { changing } from "./lock.ts";
import { oldPlace } from "./place.ts";
import { moveOwnProfile, readOwnProfile } from "./profile.ts";

/** A move that was refused or failed. The message says what to do. */
export class MoveError extends Error {}

const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Moves the user's content repository to `to`: copies what is published
 * there, checks that anyone can read it, keeps the old address beside the new
 * one, and signs the profile with the new one. Publishes nothing that is not
 * published already. The new place must be empty, or hold only commits that
 * are here and published, and nothing there is overwritten.
 *
 * On any failure before the last part, nothing here has changed. One that was
 * stopped at any point can be run again with the same address.
 */
export async function moveRepository(meDir: string, identity: Identity, to: OwnAddresses): Promise<void> {
  const { location } = to;
  const from = remoteUrl(meDir);
  if (from === undefined) throw new MoveError(`${meDir} has no origin, so there is nowhere to move from.`);
  if (isStatic(from) || isStatic(location)) {
    throw new MoveError("nntp2 cannot move to a static host, or away from one, yet. Nothing was changed.");
  }
  await refuseSecondMove(meDir, identity, location);
  const branch = currentBranch(meDir);
  if (branch === undefined) throw new MoveError(`${meDir} is on no branch. Check one out first.`);
  const commit = publishedBase(meDir);
  if (commit === undefined) throw new MoveError("you have published nothing yet, so there is nothing to move.");
  if (!sameAddress(from, location)) await refuseMissing(meDir, from, branch);

  const there = await readNew(location);
  if (!has(meDir, there, commit, location)) {
    try {
      await pushTo(meDir, to.push ?? location, commit);
    } catch (e) {
      const message = why(e);
      throw new MoveError(
        `could not publish to ${to.push ?? location}, so nothing was changed: ${message}${signInHint(message)}`,
      );
    }
  }
  const now = await readNew(location);
  if (now.get("HEAD") !== now.get(`refs/heads/${branch}`) || !has(meDir, now, commit, location)) {
    throw new MoveError(
      `people who read ${location} do not get what you published, so nothing was changed here. ` +
        `Check that it is where you push to, and that its default branch is ${branch}.`,
    );
  }

  await changing(meDir, async () => {
    if (remoteUrl(meDir) !== from) {
      throw new MoveError("your content repository got another address meanwhile, so nothing was changed. Look again.");
    }
    await refuseSecondMove(meDir, identity, location);
    if (!sameAddress(from, location)) await keepBeforeMove(meDir, upstreamCommit(meDir) ?? commit);
    await setOrigin(meDir, to);
    await noteOnOrigin(meDir, now.get(`refs/heads/${branch}`)!);
    await moveOwnProfile(meDir, identity, location);
  });
}

/** Refuses when the user publishes at `location` already, or has another move going on. One that was stopped can go on. */
async function refuseSecondMove(meDir: string, identity: Identity, location: string): Promise<void> {
  const here = sameAddress(remoteUrl(meDir) ?? "", location);
  const moving = oldPlace(meDir) !== undefined;
  const says = (await readOwnProfile(meDir, identity.publicKey))?.location;
  if (here && (says === undefined ? !moving : sameAddress(says, location))) {
    throw new MoveError("you publish at that address already");
  }
  if (moving && !here) {
    throw new MoveError(
      'you are still moving from the place before this one. End that first, with "nntp2 repository move --finish", ' +
        "so that the people there are led on too.",
    );
  }
}

/**
 * Refuses when the old place has something that is not here, such as what the
 * user published on another computer: the move would leave it behind. One that
 * cannot be read stops nothing, because it may be gone.
 */
async function refuseMissing(meDir: string, from: string, branch: string): Promise<void> {
  const known = upstreamCommit(meDir);
  let newest: string | undefined;
  try {
    newest = (await refsAt(from)).get(`refs/heads/${branch}`);
  } catch {
    newest = undefined;
  }
  for (const commit of [known, newest]) {
    if (commit === undefined || (hasCommit(meDir, commit) && isAhead(meDir, commit, "HEAD"))) continue;
    throw new MoveError(
      "you published something that is not on this computer, and the move would leave it behind. " +
        `Get it first, then move:\ncd ${shellWord(meDir, shellHere())}\ngit pull --rebase`,
    );
  }
}

/** What anyone finds at the new address. */
async function readNew(location: string): Promise<Map<string, string>> {
  try {
    return await refsAt(location);
  } catch (e) {
    throw new MoveError(
      `nobody could read you at ${location}, so nothing was changed: ${why(e)} Make an empty public repository there first.`,
    );
  }
}

/**
 * Whether the place that `refs` is of has `commit` already. Refuses one with
 * anything that is not published from here.
 */
function has(meDir: string, refs: ReadonlyMap<string, string>, commit: string, location: string): boolean {
  let found = false;
  for (const [name, there] of refs) {
    // A host can list more, such as what others offered as changes. Nobody reads those.
    if (name !== "HEAD" && !name.startsWith("refs/heads/")) continue;
    if (there === commit) found = true;
    else if (!hasCommit(meDir, there) || !isAhead(meDir, there, commit)) {
      throw new MoveError(
        `${location} has something else in it. Nothing was changed, there or here. Give an empty repository, ` +
          "or one that has only what you published before.",
      );
    }
  }
  return found;
}

/** Ends the move that is going on: from now on only the new place gets what the user publishes. Nothing changes at the old one. */
export async function finishMove(meDir: string): Promise<void> {
  await changing(meDir, async () => {
    if (oldPlace(meDir) === undefined) throw new MoveError("you are not moving, so there is nothing to end");
    await dropBeforeMove(meDir);
  });
}
