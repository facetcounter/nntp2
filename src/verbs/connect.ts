/** `repository connect`: a bucket in an account that the user has, made, opened, tested and published to after one sign-in. */
import { randomBytes } from "node:crypto";
import path from "node:path";
import { aws } from "../connect/aws.ts";
import { digitalocean } from "../connect/digitalocean.ts";
import { gcore } from "../connect/gcore.ts";
import { AGAIN, type Connection, ConnectError, type Made, NameTaken, waitFor } from "../connect/host.ts";
import {
  ABOUT_HOST,
  type AboutHost,
  BLOCK_QUESTION,
  CONNECT_HOSTS,
  type ConnectHost,
  isConnectHost,
  REGION,
} from "../connect/hosts.ts";
import { inSteps, keepTries, readTries, type Try } from "../connect/tries.ts";
import { linesFor } from "../destination.ts";
import { CannotChange, changeEnvFile } from "../dotenv.ts";
import { beforeMove, remoteUrl } from "../git.ts";
import { MoveError, moveRepository, STILL_MOVING } from "../own/move.ts";
import { oldPlace } from "../own/place.ts";
import { initRepository } from "../own/repository.ts";
import { checkTarget } from "../own/targettest.ts";
import { HANDLE } from "../profile.ts";
import { keyOf } from "../signins.ts";
import { HostRefusal, type S3Key } from "../targets/s3.ts";
import { BadTarget, profileOf, targetFrom, type TargetSettings } from "../targets/target.ts";
import type { Check, ConnectedRepository } from "../views.ts";
import { flagField, onlyFields, trimmedField } from "./input.ts";
import { refuseUnlessFree } from "./repository.ts";
import { placesOf, refuseOwnKey, valueField } from "./signin.ts";
import { defineVerb, type Paths, publishedUser, Refused, refusing, statusOf } from "./verb.ts";

/** How the user signs in to the host: with one that is kept or found, by its name, or with what they pasted. */
type Given = { readonly signIn: string } | { readonly key: S3Key } | { readonly token: string };

interface ConnectRequest {
  readonly host: ConnectHost;
  readonly region: string;
  readonly given: Given;
  readonly handle: string | undefined;
  readonly confirm: boolean;
}

function givenField(input: unknown, about: AboutHost): Given {
  const signIn = trimmedField(input, "signIn");
  if (about.signsInWith === "token") {
    onlyFields(input, "host", "region", "handle", "confirm", "token");
    return { token: valueField(input, "token", "The token") };
  }
  if (signIn === undefined) {
    onlyFields(input, "host", "region", "handle", "confirm", "keyId", "secret");
    return { key: { id: valueField(input, "keyId", "The key id"), secret: valueField(input, "secret", "The secret") } };
  }
  onlyFields(input, "host", "region", "handle", "confirm", "signIn");
  const isProfile = profileOf(signIn) !== undefined;
  // Not repeated in the message: it can be a secret in the wrong place.
  if (isProfile ? !about.finds : !/^[A-Z][A-Z0-9_]*$/.test(signIn)) {
    throw new Refused(
      `"signIn" must be the name of a key that nntp2 has, such as ${about.signIn}` +
        (about.finds ? ", or aws-profile:<profile>" : ""),
    );
  }
  return { signIn };
}

/**
 * Makes a bucket for the user at a host where they have an account, lets
 * anyone read it, tests it, and publishes there: as their first place, or as a
 * move from the one they have. Deletes nothing at the host. When it stops,
 * running it again goes on with the same bucket.
 *
 * At Amazon it first gives a question. By then it has asked who is signed in,
 * and kept the key that was pasted, and nothing else.
 */
export const repositoryConnect = defineVerb<ConnectRequest, ConnectedRepository>({
  thing: "repository",
  action: "connect",
  changes: true,
  publishes: "profile",
  input(input) {
    const host = trimmedField(input, "host") ?? "";
    if (!isConnectHost(host)) {
      throw new Refused(`nntp2 connects to ${CONNECT_HOSTS.join(", ")}. For another host, see "repository init".`);
    }
    const region = trimmedField(input, "region");
    const { name, regions } = ABOUT_HOST[host];
    if (region === undefined || !REGION.test(region)) {
      throw new Refused(`give the region of ${name} that your posts are kept in, such as ${regions[0]}`);
    }
    const handle = trimmedField(input, "handle");
    if (handle !== undefined && !HANDLE.test(handle)) throw new Refused("that cannot be a handle");
    return {
      host,
      region,
      handle,
      given: givenField(input, ABOUT_HOST[host]),
      confirm: flagField(input, "confirm"),
    };
  },
  async run(paths, request) {
    return stepByStep(paths, STEPS.signIn, (...how) => connect(paths, request, ...how));
  },
});

/**
 * Runs `work`, one at a time for each user, and keeps each step of it for whoever asks how far it is. `work` names the
 * step it begins with `next`, and says what came of it with `done`. Refuses with the `branch` setting on.
 */
export async function stepByStep<T>(
  { meDir, branch }: Paths,
  first: string,
  work: (next: (step: string) => void, done: (detail: string) => void, checks: Check[]) => Promise<T>,
): Promise<T> {
  if (branch !== undefined) {
    throw new Refused(`a static host has no branches, and the branch setting is ${branch}. Connect without it.`);
  }
  return inSteps(meDir, async (done) => {
    let step = first;
    const checks: Check[] = [];
    const next = (name: string) => (step = name);
    const say = (detail: string) => {
      const check: Check = { name: step, result: "ok", detail };
      checks.push(check);
      done(check);
    };
    try {
      return await refusing(work(next, say, checks), ConnectError, HostRefusal, BadTarget);
    } catch (e) {
      done({ name: step, result: "problem", detail: "It stopped here." });
      throw e;
    }
  });
}

/** The steps, each as something that is so once it is done. */
const STEPS = {
  signIn: "The host knows the sign-in",
  region: "The region is chosen",
  bucket: "There is a bucket for your posts",
  open: "The bucket is public",
  test: "Anyone can read it, and you can publish to it",
  publish: "You publish there",
};

async function connect(
  paths: Paths,
  { host, region, given, handle, confirm }: ConnectRequest,
  next: (step: string) => void,
  done: (detail: string) => void,
  checks: Check[],
): Promise<ConnectedRepository> {
  const about = ABOUT_HOST[host];
  const { meDir, keyFile } = paths;
  const isFirst = (await statusOf(paths)).stage === "no-repo";
  if (isFirst) await refuseUnlessFree(paths);
  const user = isFirst ? undefined : await publishedUser(paths);
  const called = user === undefined ? handle : (user.profile.handle ?? handle);
  if (called === undefined) throw new Refused("give the handle that the bucket is named after");
  // One that nntp2 finished with just before it was stopped is the user's place, and not a try any more.
  const all = await readTries(meDir);
  const tries = all.filter((one) => !(user !== undefined && isFinished(meDir, one, user.profile.location)));
  if (tries.length < all.length) await keepTries(meDir, tries);
  const mine = tries.find((one) => one.host === host && one.region === region);
  if (oldPlace(meDir) !== undefined && !(mine !== undefined && isAt(remoteUrl(meDir), mine))) {
    throw new Refused(STILL_MOVING);
  }

  next(STEPS.signIn);
  if ("key" in given) await refuseOwnKey(paths, [given.key.id, given.key.secret], ["The key id", "The secret"]);
  if ("token" in given) await refuseOwnKey(paths, [given.token], ["The token"]);
  const key = "key" in given ? given.key : "signIn" in given ? await keyOf(given.signIn) : undefined;
  const there = connectionTo(host, region, key, given);
  const who = await there.who().catch((e: unknown) => {
    if (!(e instanceof HostRefusal || e instanceof ConnectError)) throw e;
    throw new Refused(`${e.message}. Nothing was kept, and nothing was made there.`.replace("..", "."), { cause: e });
  });
  // Only now, so that a wrong one is never kept.
  let signIn =
    "signIn" in given ? given.signIn : "key" in given ? await keepKey(paths, about.signIn, given.key) : undefined;
  done(`You are signed in as ${who}.`);
  if (host === "aws" && signIn !== undefined && !confirm) {
    return { ...(await statusOf(paths)), signIn, checks, question: BLOCK_QUESTION };
  }

  next(STEPS.region);
  done(`${about.name}, in ${region}.`);

  next(STEPS.bucket);
  let made: Made | undefined;
  let bucket = mine?.bucket ?? nameFor(called);
  // Gcore makes the key, so the one that an earlier try kept is used again. That try names none until it kept one.
  const before = "token" in given ? mine?.signIn : undefined;
  const hasKey = before !== undefined && (await keyOf(before).then(Boolean, () => false));
  if (hasKey) signIn = before;
  const others = tries.filter((one) => one !== mine);
  for (let tried = 0; made === undefined; tried++) {
    // Before it is made, so that no bucket is there that nothing knows of.
    const note = () =>
      keepTries(meDir, [...others, { host, region, bucket, ...(signIn === undefined ? {} : { signIn }) }]);
    await note();
    try {
      made = await there.make(bucket, {
        hasKey,
        async keep(its) {
          signIn = await keepKey(paths, about.signIn, its);
          await note();
        },
      });
    } catch (e) {
      // Someone else has that name, or the earlier try was in another account of the user's.
      if (!(e instanceof NameTaken) || tried > 1) throw e;
      if (bucket === mine?.bucket) others.push(mine);
      bucket = nameFor(called);
    }
  }
  if (signIn === undefined) throw new Error(`${about.name} made a bucket and gave no key for it`);
  const { location } = made;
  const target = targetFrom({ ...made.settings, signIn });
  done(`It is called ${bucket}.`);

  next(STEPS.open);
  await there.open(bucket);
  done(`Anyone can read a file in it. Nobody but you can change one.`);

  next(STEPS.test);
  await testNew(meDir, location, target);
  done("A file was put there, read without a sign-in, and deleted.");

  next(STEPS.publish);
  if (user === undefined) {
    await refuseUnlessFree(paths);
    await refusing(initRepository(meDir, keyFile, { location }, undefined, target));
  } else await refusing(moveRepository(meDir, user.identity, { location, target }), MoveError);
  done(`People read you at ${location}`);

  // None that the user publishes to, as one does that was finished when nntp2 was stopped.
  const used = [remoteUrl(meDir), beforeMove(meDir)];
  const unused = others.filter((one) => !used.some((url) => isAt(url, one))).map((one) => one.bucket);
  await keepTries(meDir, []);
  return { ...(await statusOf(paths)), signIn, checks, ...(unused.length === 0 ? {} : { unused }) };
}

/** Whether `url` is the address of the bucket of `one`. */
const isAt = (url: string | undefined, one: Try): boolean => url?.includes(`/${one.bucket}.`) === true;

/** Whether the user publishes to the bucket of `one` and `says` so in the profile. A move that stopped before that goes on. */
function isFinished(meDir: string, one: Try, says: string | undefined): boolean {
  return isAt(remoteUrl(meDir), one) && (says === undefined ? oldPlace(meDir) === undefined : isAt(says, one));
}

function connectionTo(host: ConnectHost, region: string, key: S3Key | undefined, given: Given): Connection {
  if ("token" in given) return gcore(given.token, region);
  return host === "aws" ? aws(key!, region) : digitalocean(key!, region);
}

/** A new name for a bucket: no two in the world may have the same one. 63 characters at most, with none that an address cannot have. */
function nameFor(handle: string): string {
  const plain = handle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 48)
    .replace(/^-|-$/g, "");
  return `nntp2-${plain}-${randomBytes(4).toString("hex")}`;
}

/**
 * Keeps `key` in `.env`, and gives the name it is kept under. That is the first of `first`, `first` with a 2 after it, and
 * so on, that has this key already or has none, so that a place that signs in with another key goes on working. The file says which
 * have one, and not `process.env`: another program can have kept a key since this one started.
 */
export async function keepKey(paths: Paths, first: string, key: S3Key): Promise<string> {
  const { root, startEnv } = placesOf(paths);
  const linesOf = (name: string) => linesFor({ name }) as [string, string];
  const own = new RegExp(`^NNTP2_(${first}\\d*)_KEY_ID$`);
  for (const line of Object.keys(startEnv)) {
    const name = own.exec(line)?.[1];
    if (name !== undefined && startEnv[line] === key.id && startEnv[linesOf(name)[1]] === key.secret) return name;
  }
  let name = first;
  const change = changeEnvFile(path.join(root, ".env"), (now) => {
    for (let n = 1; ; n++) {
      name = n === 1 ? first : `${first}${n}`;
      const [id, secret] = linesOf(name);
      // The environment that nntp2 was started with wins over `.env`, also when it is empty.
      if (startEnv[id] !== undefined || startEnv[secret] !== undefined) continue;
      if (now[id] === key.id || !(now[id] || now[secret])) return { [id]: key.id, [secret]: key.secret };
    }
  });
  await refusing(change, CannotChange);
  return name;
}

/**
 * Runs what `repository test` runs on a place that is not `origin` yet. A new bucket can take a moment to be public, and a
 * new key to work. `again` says what to do once what is wrong is put right. `env` has the key, when it is not kept yet.
 */
export async function testNew(
  meDir: string,
  location: string,
  target: TargetSettings,
  again = AGAIN,
  env?: NodeJS.ProcessEnv,
): Promise<void> {
  let wrong: Check | undefined;
  const passed = await waitFor(async () => {
    // The third is about what the user published, and nothing of theirs is there.
    const [read, publish] = await checkTarget(meDir, location, undefined, () => target, env);
    wrong = [publish, read].find((check) => check?.result === "problem");
    return wrong === undefined ? true : undefined;
  });
  if (passed === undefined) throw new Refused([wrong!.detail, wrong!.fix, again].filter(Boolean).join("\n"));
}
