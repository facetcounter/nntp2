/** `repository join`: publishing in a folder that someone else shares, with the code they gave. */
import { linesFor } from "../destination.ts";
import { BEFORE_MOVE, beforeMove, remoteUrl } from "../git.ts";
import { sameAddress } from "../githubaddress.ts";
import { MoveError, moveRepository, STILL_MOVING } from "../own/move.ts";
import { oldPlace } from "../own/place.ts";
import { initRepository } from "../own/repository.ts";
import { keepSignIn, targetSettings } from "../own/target.ts";
import { BadCode, type PlaceCode, readPlaceCode, sharedPlaceNote } from "../placecode.ts";
import { type S3Settings, targetFrom } from "../targets/target.ts";
import type { Check, JoinedRepository, Status } from "../views.ts";
import { keepKey, stepByStep, testNew } from "./connect.ts";
import { onlyFields, trimmedField } from "./input.ts";
import { refuseUnlessFree } from "./repository.ts";
import { refuseOwnKey } from "./signin.ts";
import { defineVerb, type Paths, publishedUser, Refused, refusing, statusOf } from "./verb.ts";

/** The steps, each as something that is so once it is done. */
const STEPS = {
  test: "Anyone can read it, and you can publish to it",
  key: "nntp2 has the key in the code",
  publish: "You publish there",
};

const AGAIN = "When that is put right, join again with the same code.";

/** What the key in a code is called in `.env`. A second one gets a number after it. */
const SIGN_IN = "SHARED";

/**
 * Publishes in the folder that a code is for: as the user's first place, or as
 * a move from the one they have. With a new code for a place where they
 * publish already, only the sign-in changes. No result or message has a part
 * of the code, but for the `connection` line of the one who shares.
 */
export const repositoryJoin = defineVerb<PlaceCode, JoinedRepository>({
  thing: "repository",
  action: "join",
  changes: true,
  publishes: "profile",
  input(given) {
    onlyFields(given, "code");
    const code = trimmedField(given, "code");
    if (code === undefined) throw new Refused("give the code for the place, which the one who shares it sent you");
    try {
      return readPlaceCode(code);
    } catch (e) {
      throw e instanceof BadCode ? new Refused(e.message, { cause: e }) : e;
    }
  },
  run: (paths, code) => stepByStep(paths, STEPS.test, (...how) => join(paths, code, ...how)),
});

async function join(
  paths: Paths,
  { address: location, keyId, secret, by, ...bucket }: PlaceCode,
  next: (step: string) => void,
  done: (detail: string) => void,
  checks: Check[],
): Promise<JoinedRepository> {
  const { meDir, keyFile } = paths;
  const status = await statusOf(paths);
  const isFirst = status.stage === "no-repo";
  const remote = isFirst ? undefined : remoteAt(meDir, location, status.profile?.location);
  if (isFirst) await refuseUnlessFree(paths);
  const user = isFirst || remote !== undefined ? undefined : await publishedUser(paths);
  // One that was stopped after `origin` changed goes on.
  if (user !== undefined && oldPlace(meDir) !== undefined && !sameAddress(remoteUrl(meDir) ?? "", location)) {
    throw new Refused(STILL_MOVING);
  }
  // What is there now, so that a code for this address cannot send the files anywhere else.
  const now = remote === undefined ? undefined : targetSettings(meDir, remote);
  if (now !== undefined && now.kind !== "s3") {
    throw new Refused("you publish at that address already, and not to a bucket, so a code changes nothing there");
  }

  await refuseOwnKey(paths, [keyId, secret], ["The key id in the code", "The secret in the code"]);
  const shared = targetFrom({ ...bucket, signIn: SIGN_IN, sharedBy: by ?? "" }) as S3Settings;
  const settings = now ?? shared;
  // With the key in the code alone, whatever is kept under that name. One that fails is kept nowhere.
  const [idLine, secretLine] = linesFor({ name: SIGN_IN }) as [string, string];
  await testNew(meDir, location, { ...settings, signIn: SIGN_IN }, AGAIN, { [idLine]: keyId, [secretLine]: secret });
  done("A file was put there, read without a sign-in, and deleted.");

  next(STEPS.key);
  const signIn = await keepKey(paths, SIGN_IN, { id: keyId, secret });
  const target = { ...settings, signIn };
  done(`It is kept as ${signIn}.`);

  next(STEPS.publish);
  if (remote !== undefined) await keepSignIn(meDir, remote, signIn);
  else if (user === undefined) {
    await refuseUnlessFree(paths);
    await refusing(initRepository(meDir, keyFile, { location }, undefined, target));
  } else await refusing(moveRepository(meDir, user.identity, { location, target }), MoveError);
  const note = target.sharedBy !== undefined ? ` ${sharedPlaceNote(target.sharedBy)}` : "";
  done(`People read you at ${location}${note}`);

  return {
    ...(await statusOf(paths)),
    signIn,
    checks,
    ...(by === undefined ? {} : { by }),
    ...(remote === undefined ? {} : { renewed: true as const }),
  };
}

/**
 * The remote of `me/` that is at `location` already, and only needs another
 * key: where the user publishes, or the old place while they move. Undefined
 * for a new place, and for one that a move was stopped on its way to. `says`
 * is the address in the profile.
 */
function remoteAt(meDir: string, location: string, says: Status["location"]): string | undefined {
  const old = oldPlace(meDir);
  if (old !== undefined && sameAddress(beforeMove(meDir)!, location)) return BEFORE_MOVE;
  if (!sameAddress(remoteUrl(meDir) ?? "", location)) return undefined;
  return (says === undefined ? old === undefined : sameAddress(says, location)) ? "origin" : undefined;
}
