/**
 * Moving the user's content repository to another place, of any kind, and
 * ending the move. `place.ts` says what holds in between, and `places/` what
 * each kind of place does.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import {
  BEFORE_MOVE,
  currentBranch,
  dropBeforeMove,
  hasCommit,
  isAhead,
  keepBeforeMove,
  noteOnOrigin,
  publishedBase,
  remoteUrl,
  setOrigin,
  upstreamCommit,
} from "../git.ts";
import { sameAddress } from "../githubaddress.ts";
import type { Identity } from "../keys.ts";
import type { Left } from "../views.ts";
import { getPublished, HostError } from "./host.ts";
import { Busy, changing } from "./lock.ts";
import { oldPlace } from "./place.ts";
import { type Place, placeAt, placeOf, type Where } from "./places/kind.ts";
import { moveOwnProfile, readOwnProfile } from "./profile.ts";
import { keepTarget } from "./target.ts";

/** A move that was refused or failed. The message says what to do. */
export class MoveError extends Error {}

export const STILL_MOVING =
  'you are still moving from the place before this one. End that first, with "nntp2 repository move --finish", ' +
  "so that the people there are led on too.";

const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Moves the user's content repository to `to`: copies what is published
 * there, checks that anyone can read it, keeps the old place beside the new
 * one, and signs the profile with the new address. Publishes nothing that is
 * not published already. The new place must hold nothing, or only what was
 * published from here, and nothing there is overwritten.
 *
 * On any failure before the last part, nothing here has changed. One that was
 * stopped at any point can be run again with the same address.
 */
export async function moveRepository(meDir: string, identity: Identity, to: Where): Promise<void> {
  const { location } = to;
  const { publicKey } = identity;
  const from = remoteUrl(meDir);
  if (from === undefined) throw new MoveError(`${meDir} has no origin, so there is nowhere to move from.`);
  await refuseSecondMove(meDir, identity, location);
  const branch = currentBranch(meDir);
  if (branch === undefined) throw new MoveError(`${meDir} is on no branch. Check one out first.`);
  if (publishedBase(meDir) === undefined) {
    throw new MoveError("you have published nothing yet, so there is nothing to move.");
  }
  const old = placeOf(meDir, publicKey, "origin");
  if (!sameAddress(from, location) && (await isMissing(meDir, old))) {
    await getMissing(meDir, identity);
    if (await isMissing(meDir, old)) throw behind();
  }
  // After that: what was got is published too, and goes to the new place.
  const commit = publishedBase(meDir)!;

  const next = placeAt(meDir, publicKey, to);
  const there = await readNew(next);
  if (there === "other" || (there !== "nothing" && !isAhead(meDir, there.commit, commit))) {
    throw new MoveError(
      `${location} has something else in it. Nothing was changed, there or here. Give an empty place, ` +
        "or one that has only what you published before.",
    );
  }
  if (there === "nothing" || there.commit !== commit) {
    try {
      await next.send(commit);
    } catch (e) {
      throw new MoveError(`could not publish to ${to.push ?? location}, so nothing was changed: ${why(e)}`);
    }
  }
  const problem = await next.check(commit).catch(why);
  if (problem !== undefined) {
    throw new MoveError(
      `people who read ${location} do not get what you published, so nothing was changed here. ${problem}`,
    );
  }

  await changing(meDir, async () => {
    if (remoteUrl(meDir) !== from) {
      throw new MoveError("your content repository got another address meanwhile, so nothing was changed. Look again.");
    }
    await refuseSecondMove(meDir, identity, location);
    if (!sameAddress(from, location)) await keepBeforeMove(meDir, upstreamCommit(meDir) ?? commit);
    // The settings of the new place go with its address: before it when it has some, after it when it has none.
    if (to.target !== undefined) await keepTarget(meDir, to.target);
    await setOrigin(meDir, to);
    if (to.target === undefined) await keepTarget(meDir, undefined);
    await noteOnOrigin(meDir, commit);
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
    throw new MoveError(STILL_MOVING);
  }
}

/**
 * Gets what the user published at the old place on another computer, so that
 * the move does not leave it behind. One that cannot be read stops nothing,
 * because it may be gone.
 */
async function getMissing(meDir: string, identity: Identity): Promise<void> {
  try {
    await getPublished(meDir, identity);
  } catch (e) {
    if (e instanceof HostError) throw new MoveError(e.message, { cause: e });
    if (e instanceof Busy) throw e;
  }
}

/**
 * Whether the old place has something that is not here: the move would leave
 * it behind. One that cannot be read has nothing, because it may be gone.
 */
async function isMissing(meDir: string, old: Place): Promise<boolean> {
  // Only what people read there: another branch can be of another checkout.
  const there = await old.holds(false).catch(() => "nothing" as const);
  if (there === "other") return true;
  return [upstreamCommit(meDir), there === "nothing" ? undefined : there.commit].some(
    (commit) => commit !== undefined && !(hasCommit(meDir, commit) && isAhead(meDir, commit, "HEAD")),
  );
}

const behind = (): MoveError =>
  new MoveError(
    "you published something that is not on this computer, and the move would leave it behind. " +
      'Run "nntp2 repository publish", which gets it or says what to do, then move.',
  );

/** What anyone finds at the new place. */
async function readNew(place: Place): ReturnType<Place["holds"]> {
  try {
    return await place.holds();
  } catch (e) {
    throw new MoveError(
      `nobody could read you at ${place.address()}, so nothing was changed: ${why(e)} Make an empty public place there first.`,
    );
  }
}

/**
 * Ends the move that is going on: from now on only the new place gets what the
 * user publishes. Nothing changes at the old one. Returns what is left there.
 */
export async function finishMove(meDir: string, publicKey: string): Promise<Left> {
  return changing(meDir, async () => {
    if (oldPlace(meDir) === undefined) throw new MoveError("you are not moving, so there is nothing to end");
    const old = placeOf(meDir, publicKey, BEFORE_MOVE).left();
    const now = placeOf(meDir, publicKey, "origin").left();
    await dropBeforeMove(meDir);
    return { costs: old.costs, signIn: old.signIn.filter((name) => !now.signIn.includes(name)) };
  });
}
