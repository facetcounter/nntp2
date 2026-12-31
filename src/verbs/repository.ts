/** The user's content repository as a whole: cloning it, checking it and publishing it. */
import { verifyConnections } from "../connections.ts";
import { type OwnAddresses, ownAddresses, readingAddress } from "../githubaddress.ts";
import { BadTokens } from "../git.ts";
import { github } from "../hosts/github.ts";
import { HostError } from "../hosts/host.ts";
import { isMaker, type Maker, makerNamed, MAKERS } from "../hosts/hosts.ts";
import { isPrivateImageLimit } from "../image.ts";
import { discard, DiscardError } from "../own/discard.ts";
import { ChoiceNotKept, choicesOf, PRIVATE_IMAGE_LIMITS, setChoices } from "../own/choice.ts";
import { changing } from "../own/lock.ts";
import { choiceArrived } from "../own/memory.ts";
import { finishQuestion } from "../moving.ts";
import { isStatic } from "../staticaddress.ts";
import { BadTarget, siteSignIn, targetFrom, type TargetSettings } from "../targets/target.ts";
import { finishMove, MoveError, moveRepository } from "../own/move.ts";
import { publish, PublishError, publishMemory, publishProfile, publishState } from "../own/publish.ts";
import { connectSite, type SiteRequest } from "../own/newsite.ts";
import { claimDir, HoldsIdentity, initRepository } from "../own/repository.ts";
import { loadKeyFile } from "../own/keyfile.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { MemoryFull } from "../seal.ts";
import { checkTarget } from "../own/targettest.ts";
import { UpgradeError, upgradeOwn } from "../own/upgrade.ts";
import { readTree } from "../tree.ts";
import { testDestination, withWaiting } from "../troubleshoot.ts";
import type {
  CreatedRepository,
  MovedRepository,
  Publishes,
  PublishState,
  Status,
  Troubleshooting,
  Upgraded,
  Verified,
} from "../views.ts";
import { field, flagField, nothing, onlyFields, stringField, trimmedField } from "./input.ts";
import {
  defineVerb,
  identityOf,
  type Paths,
  publishedUser,
  readyUser,
  Refused,
  refuseUnpublished,
  refusing,
  SETUP,
  statusOf,
} from "./verb.ts";

/** Refuses when there is a content repository already, or something else where it would go. */
export async function refuseUnlessFree(paths: Paths): Promise<void> {
  const status = await statusOf(paths);
  if (status.stage !== "no-repo") {
    const address = status.location ?? status.unreadableOrigin;
    const origin = address === undefined ? "with no origin" : `whose origin is ${address}`;
    throw new Refused(`${paths.meDir} is already a git repository ${origin}. Not touching it.`);
  }
  await refusing(claimDir(paths.meDir, ""));
}

/** The address people read and the one to push to, from what was given. */
function addressesFrom(location: string, push?: string): OwnAddresses {
  try {
    return ownAddresses(location, push);
  } catch (e) {
    throw new Refused(e instanceof Error ? e.message : String(e), { cause: e });
  }
}

/** What GitHub allows in the name of a repository. A name cannot hold the account: that is the user's own. */
const REPOSITORY_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;

/** How often to try to clone a repository made a moment ago, which GitHub may not serve at once. */
const CLONE_TRIES = 4;

/**
 * Makes the user's content repository on GitHub or on Codeberg, as `host`
 * says, unless their account has it already, and clones it. Makes nothing that it could not then clone, and can
 * be run again if the clone fails.
 *
 * Changes nothing and gives a question when the repository holds an identity
 * whose key file is not here. `agreed` is the public key that the user was
 * shown and said yes to.
 */
export const repositoryCreate = defineVerb<{ name: string; host: Maker; agreed?: string }, CreatedRepository>({
  thing: "repository",
  action: "create",
  changes: true,
  publishes: "nothing",
  input(given) {
    const name = trimmedField(given, "name") ?? "";
    if (!REPOSITORY_NAME.test(name)) {
      throw new Refused(
        "give the name for your repository, such as <handle>-nntp2: letters, digits, '.', '_' and '-', and no more than 100",
      );
    }
    const host = trimmedField(given, "host")?.toLowerCase() ?? MAKERS[0];
    if (!isMaker(host)) {
      throw new Refused(
        `nntp2 makes a repository on ${MAKERS.join(" or ")}. Make the repository there yourself, then give its URL.`,
      );
    }
    if (!flagField(given, "confirm")) return { name, host };
    const agreed = stringField(given, "shown") ?? "";
    if (!PUBLIC_KEY.test(agreed)) {
      throw new Refused('say which identity you were shown: "shown" is the public key that came with the question.');
    }
    return { name, host, agreed };
  },
  async run(paths, { name, host: hostName, agreed }) {
    await refuseUnlessFree(paths);
    const host = await refusing(
      Promise.resolve().then(() => makerNamed(hostName)),
      BadTokens,
    );
    const fullName = `${await refusing(host.account(), HostError)}/${name}`;
    let hosted = await refusing(host.find(fullName), HostError);
    const created = hosted === undefined;
    if (hosted === undefined) {
      if (paths.branch !== undefined) {
        throw new Refused(`${fullName} is not on ${host.name} yet. Make it and publish without a branch first.`);
      }
      await refusing(host.create(fullName), HostError);
      hosted = await refusing(host.find(fullName), HostError);
    }
    if (hosted === undefined) throw new Refused(`${host.name} made ${fullName} and does not show it yet. Try again.`);
    if (!hosted.isPublic) {
      throw new Refused(
        `${fullName} is on ${host.name} already and is private, so nobody could read what you publish. ` +
          "Make it public there, or choose another name.",
      );
    }
    const addresses = addressesFrom(hosted.location, hosted.push);
    for (let left = created ? CLONE_TRIES : 1; ; left--) {
      try {
        await initRepository(paths.meDir, paths.keyFile, addresses, paths.branch, undefined, { agreed });
        break;
      } catch (e) {
        if (e instanceof HoldsIdentity) {
          const { publicKey, keyHere } = e;
          return {
            ...(await statusOf(paths)),
            created,
            host: host.name,
            question:
              `There is already an identity at ${fullName}, with the public key ${publicKey}. You need its key file, ` +
              "which is on the computer you made it on, or in your backup. Continue as this identity?",
            existing: { repository: fullName, publicKey, ...(keyHere === undefined ? {} : { keyHere }) },
          };
        }
        if (left <= 1) throw new Refused(e instanceof Error ? e.message : String(e), { cause: e });
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    return { ...(await statusOf(paths)), created, host: host.name };
  },
});

/** What `repository init` takes. A static host needs a target, and no other place has one. */
type InitRequest = OwnAddresses & { readonly target?: TargetSettings };

/** What a static host's target takes, as `repository init` and `repository move` take it. */
const TARGET_FIELDS = [
  "directory",
  "endpoint",
  "region",
  "bucket",
  "prefix",
  "signIn",
  "publicRead",
  "host",
  "port",
  "user",
  "folder",
] as const;

/** Where the files go, from what was given. Undefined for a git URL. */
function targetField(given: unknown, location: string): TargetSettings | undefined {
  const named = {
    directory: trimmedField(given, "directory"),
    endpoint: trimmedField(given, "endpoint"),
    region: trimmedField(given, "region"),
    bucket: trimmedField(given, "bucket"),
    prefix: trimmedField(given, "prefix"),
    signIn: trimmedField(given, "signIn"),
    publicRead: flagField(given, "publicRead") || undefined,
    host: trimmedField(given, "host"),
    port: trimmedField(given, "port"),
    user: trimmedField(given, "user"),
    folder: trimmedField(given, "folder"),
  };
  if (!isStatic(location)) {
    const [extra] = Object.entries(named).find(([, value]) => value !== undefined) ?? [];
    if (extra === undefined) return undefined;
    throw new Refused(`${extra} is for a static host, whose address starts with files+https://`);
  }
  try {
    return targetFrom(named);
  } catch (e) {
    throw e instanceof BadTarget ? new Refused(e.message, { cause: e }) : e;
  }
}

/** The site at Firebase Hosting, when one was asked for. The project of the key file says which, so an address is only compared. */
function siteField(given: unknown): SiteRequest | undefined {
  if (!flagField(given, "firebase")) return undefined;
  const others = ["push", "name", ...TARGET_FIELDS.filter((one) => one !== "signIn")] as const;
  const extra = others.find((one) => field(given, one) !== undefined);
  if (extra !== undefined) throw new Refused(`firebase needs nothing but a sign-in, so leave out ${extra}`);
  const location = trimmedField(given, "location");
  if (location !== undefined && !isStatic(location)) {
    throw new Refused("the address of a site at Firebase Hosting starts with files+https://. You can leave it out.");
  }
  try {
    const signIn = siteSignIn(trimmedField(given, "signIn"));
    return { signIn, ...(location === undefined ? {} : { location: addressesFrom(location).location }) };
  } catch (e) {
    throw e instanceof BadTarget ? new Refused(e.message, { cause: e }) : e;
  }
}

export const repositoryInit = defineVerb<InitRequest | { readonly site: SiteRequest }, Status>({
  thing: "repository",
  action: "init",
  changes: true,
  publishes: "nothing",
  input(given) {
    const site = siteField(given);
    if (site !== undefined) return { site };
    const location = trimmedField(given, "location");
    if (location === undefined) throw new Refused("give the git URL of your content repository");
    const addresses = addressesFrom(location, trimmedField(given, "push"));
    const target = targetField(given, location);
    return { ...addresses, ...(target === undefined ? {} : { target }) };
  },
  async run(paths, request) {
    await refuseUnlessFree(paths);
    const { target, ...addresses } = "site" in request ? await refusing(connectSite(request.site)) : request;
    await refusing(initRepository(paths.meDir, paths.keyFile, addresses, paths.branch, target));
    return statusOf(paths);
  },
});

type MoveRequest =
  | { readonly to: InitRequest }
  | { readonly site: SiteRequest }
  | { readonly name: string }
  | { readonly finish: true; readonly confirm: boolean };

/**
 * The address of the repository `name` in the user's account on GitHub, made
 * public and empty when the account does not have it, as `repository create`
 * makes one, for a move there.
 */
async function onGitHub(name: string): Promise<OwnAddresses> {
  const fullName = `${await refusing(github.account(), HostError)}/${name}`;
  let hosted = await refusing(github.find(fullName), HostError);
  if (hosted === undefined) {
    await refusing(github.create(fullName), HostError);
    hosted = await refusing(github.find(fullName), HostError);
  }
  if (hosted === undefined) throw new Refused(`GitHub made ${fullName} and does not show it yet. Try again.`);
  if (!hosted.isPublic) {
    throw new Refused(`${fullName} is on GitHub already and is private, so nobody could read what you publish.`);
  }
  return addressesFrom(hosted.location, hosted.push);
}

/**
 * Moves the user's repository to another address, or with `finish` ends that
 * move. Until then every publish goes to both. Uses the network, but for
 * `finish`.
 */
export const repositoryMove = defineVerb<MoveRequest, MovedRepository>({
  thing: "repository",
  action: "move",
  changes: true,
  publishes: "profile",
  input(given) {
    onlyFields(given, "location", "push", "name", "finish", "confirm", "firebase", ...TARGET_FIELDS);
    const location = trimmedField(given, "location");
    const push = trimmedField(given, "push");
    const name = trimmedField(given, "name");
    const site = siteField(given);
    if (flagField(given, "finish")) {
      if (site !== undefined || location !== undefined || push !== undefined || name !== undefined) {
        throw new Refused("give an address or finish, and not both");
      }
      return { finish: true, confirm: flagField(given, "confirm") };
    }
    if (site !== undefined) return { site };
    if (name !== undefined) {
      if (location !== undefined || push !== undefined) throw new Refused("give an address or a name, and not both");
      if (!REPOSITORY_NAME.test(name)) throw new Refused(`${JSON.stringify(name)} cannot be the name of a repository`);
      return { name };
    }
    if (location === undefined) throw new Refused("give the address of the place you move to");
    if (/\s/.test(location) || /\s/.test(push ?? "")) throw new Refused("an address has no spaces");
    const target = targetField(given, location);
    return { to: { ...addressesFrom(location, push), ...(target === undefined ? {} : { target }) } };
  },
  async run(paths, request) {
    const { identity } = await publishedUser(paths);
    if (!("finish" in request)) {
      if (paths.branch !== undefined) {
        throw new Refused(`only the default branch can move, and the branch setting is ${paths.branch}`);
      }
      const to =
        "to" in request
          ? request.to
          : "site" in request
            ? await refusing(connectSite(request.site))
            : await onGitHub(request.name);
      await refusing(moveRepository(paths.meDir, identity, to), MoveError);
      return statusOf(paths);
    }
    const status = await statusOf(paths);
    if (status.moving !== undefined && !request.confirm) {
      const { told, stillThere } = status.moving;
      const question = finishQuestion(
        told,
        stillThere.map((c) => c.name),
      );
      if (question !== undefined) return { ...status, question };
    }
    const left = await refusing(finishMove(paths.meDir, identity.publicKey), MoveError);
    return { ...(await statusOf(paths)), left };
  },
});

export const repositoryVerify = defineVerb<void, Verified>({
  thing: "repository",
  action: "verify",
  changes: false,
  input: nothing,
  async run(paths) {
    const { profile } = await readyUser(paths);
    const { problems } = await publishState(paths.meDir, paths.keyFile, paths.branch);
    const { items, sealed } = await readTree(paths.meDir, profile.publicKey);
    const copies = await verifyConnections(paths.connectionsDir, profile.connections);
    return { own: { items: items.length + sealed.length, problems }, ...copies };
  },
});

/**
 * Tests the place the user publishes to, and leaves nothing there. Works from
 * the first step of setting up, with no key and nothing written.
 */
export const repositoryTest = defineVerb<void, Troubleshooting>({
  thing: "repository",
  action: "test",
  changes: false,
  network: true,
  input: nothing,
  async run(paths) {
    const { stage, destination, location, unreadableOrigin } = await statusOf(paths);
    if (stage === "no-repo") {
      throw new Refused(`there is no content repository at ${paths.meDir}. Run "${SETUP["no-repo"]}" first.`);
    }
    const origin = location ?? (unreadableOrigin === undefined ? undefined : readingAddress(unreadableOrigin));
    if (destination === undefined || origin === undefined) {
      throw new Refused(`${paths.meDir} has no origin, so there is nowhere to publish. Give it one with git.`);
    }
    // A key file for another repository says nothing about this one.
    const noKey = stage === "no-key" || stage === "wrong-key";
    const { changes, unpushed } = noKey
      ? { changes: [], unpushed: 0 }
      : await publishState(paths.meDir, paths.keyFile, paths.branch);
    const publicKey = noKey ? undefined : (await loadKeyFile(paths.keyFile)).publicKey;
    if (isStatic(origin)) {
      const checks = await checkTarget(paths.meDir, origin, publicKey);
      return { location: origin, checks: withWaiting(checks, { changes: changes.length, unpushed }) };
    }
    return testDestination(paths.meDir, origin, destination, { changes: changes.length, unpushed });
  },
});

export const repositoryChanges = defineVerb<void, PublishState>({
  thing: "repository",
  action: "changes",
  changes: false,
  input: nothing,
  async run(paths) {
    // Not `readyUser`: a profile that is missing or fails its check is a problem to list.
    await identityOf(paths);
    return publishState(paths.meDir, paths.keyFile, paths.branch);
  },
});

export const repositoryUpgrade = defineVerb<void, Upgraded>({
  thing: "repository",
  action: "upgrade",
  changes: true,
  publishes: "content",
  input: nothing,
  async run(paths) {
    const identity = await identityOf(paths);
    refuseUnpublished(paths, identity.publicKey);
    const upgraded = await refusing(upgradeOwn(paths.meDir, identity), UpgradeError);
    return { ...(await publishState(paths.meDir, paths.keyFile, paths.branch)), upgraded };
  },
});

/** At least one of the two. */
interface Choice {
  readonly when?:
    { readonly publish: "on-demand" } | { readonly publish: "at-once"; readonly confirm: true; readonly shown: string };
  /** The most bytes of an image in a private post. */
  readonly privateImageBytes?: number;
}

const WHEN: readonly Publishes[] = ["on-demand", "at-once"];

/** The `privateImageBytes`, or undefined if it is absent. */
function imageLimitField(given: unknown): number | undefined {
  const bytes = field(given, "privateImageBytes");
  if (bytes === undefined) return undefined;
  if (typeof bytes !== "number" || !isPrivateImageLimit(bytes)) {
    throw new Refused(`"privateImageBytes" must be ${PRIVATE_IMAGE_LIMITS}`);
  }
  return bytes;
}

/**
 * Chooses when what the user writes is published, or how large an image in a
 * private post may be, or both, for every computer of theirs. "At once" is a yes to every
 * publish after it, so it needs what a publish needs. It publishes nothing
 * itself. Whoever calls it does: after "at once" as after every verb that
 * `publishes` content, and after "on-demand" the memory alone, with
 * `only: "memory"`, so that the other computers stop too.
 */
export const repositorySet = defineVerb<Choice, Status>({
  thing: "repository",
  action: "set",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "publish", "confirm", "shown", "privateImageBytes");
    const privateImageBytes = imageLimitField(given);
    const limit = privateImageBytes === undefined ? {} : { privateImageBytes };
    const publish = stringField(given, "publish");
    if (publish === undefined && privateImageBytes !== undefined) return limit;
    const when = WHEN.find((one) => one === publish);
    if (when === undefined) throw new Refused('"publish" must be "at-once" or "on-demand"');
    if (when === "on-demand") return { when: { publish: when }, ...limit };
    if (field(given, "confirm") !== true) {
      throw new Refused('from then on everything is published without asking. It needs "confirm": true.');
    }
    return { when: { publish: when, confirm: true, shown: shownField(given) }, ...limit };
  },
  async run(paths, { when, privateImageBytes }) {
    const { identity } = await publishedUser(paths);
    const { meDir, keyFile, branch } = paths;
    // In one change, so that nothing is written between the check and the choice.
    await changing(meDir, async () => {
      if (when?.publish === "at-once") {
        const { problems, hash } = await publishState(meDir, keyFile, branch);
        if (problems.length > 0) {
          throw new Refused(`nothing was changed, because this stops a publish:\n  ${problems.join("\n  ")}`);
        }
        if (hash !== when.shown) {
          throw new Refused(
            "nothing was changed: what there is to publish changed after you were shown it. Look at it again, then choose.",
          );
        }
      }
      const choices = {
        ...(when === undefined ? {} : { publishes: when.publish }),
        ...(privateImageBytes === undefined ? {} : { privateImageBytes }),
      };
      await refusing(setChoices(meDir, identity, choices), ChoiceNotKept, MemoryFull);
    });
    return statusOf(paths);
  },
});

type PublishRequest =
  | { readonly confirm: true; readonly shown: string }
  | { readonly confirm: true; readonly only: "profile" | "memory" }
  | { readonly atOnce: true };

/** The `hash` of the state that the user saw. */
function shownField(given: unknown): string {
  const shown = stringField(given, "shown");
  if (shown) return shown;
  throw new Refused('say what you were shown: "shown" is the "hash" that "repository changes" gives.');
}

/**
 * With `only`, publishes the profile, or the private memory, and leaves the
 * rest. It needs no `shown`, because that is all it can add. With `atOnce`, publishes everything
 * that is saved, for a user who chose that: the choice was their yes.
 */
export const repositoryPublish = defineVerb<PublishRequest, PublishState>({
  thing: "repository",
  action: "publish",
  changes: true,
  publishes: "nothing",
  input(given) {
    if (field(given, "atOnce") !== undefined) {
      onlyFields(given, "atOnce");
      if (field(given, "atOnce") !== true) throw new Refused('"atOnce" can be true and nothing else');
      return { atOnce: true };
    }
    if (field(given, "confirm") !== true) {
      throw new Refused('publishing is permanent. It needs "confirm": true.');
    }
    const only = stringField(given, "only");
    if (only !== undefined) {
      if (only !== "profile" && only !== "memory") {
        throw new Refused('"only" can be "profile" or "memory" and nothing else');
      }
      if (stringField(given, "shown") !== undefined) throw new Refused('give "shown" or "only", and not both');
      return { confirm: true, only };
    }
    return { confirm: true, shown: shownField(given) };
  },
  async run(paths, request) {
    const identity = await identityOf(paths);
    const { meDir, keyFile, branch } = paths;
    if ("atOnce" in request && (await choicesOf(meDir, identity)).publishes !== "at-once") {
      throw new Refused(
        'nothing was published: you did not choose to publish at once. Run "nntp2 repository publish".',
      );
    }
    const only = "only" in request ? request.only : undefined;
    if (only === "memory") refuseUnpublished(paths, identity.publicKey);
    const shown = "shown" in request ? request.shown : undefined;
    const publishing =
      only === "memory"
        ? publishMemory(meDir, keyFile, branch)
        : only === "profile"
          ? publishProfile(meDir, keyFile, branch)
          : publish(meDir, keyFile, branch, shown);
    return (await refusing(publishing, PublishError)).state;
  },
});

/** Works with a profile or a post that cannot be read, because that may be what the user wants to be rid of. */
export const repositoryDiscard = defineVerb<{ confirm: true; shown: string }, PublishState>({
  thing: "repository",
  action: "discard",
  changes: true,
  publishes: "nothing",
  input(given) {
    onlyFields(given, "confirm", "shown");
    if (field(given, "confirm") !== true) {
      throw new Refused('what is discarded cannot be brought back. It needs "confirm": true.');
    }
    const shown = stringField(given, "shown");
    if (!shown) {
      throw new Refused('say what you were shown: "shown" is the "hash" that "repository changes" gives.');
    }
    return { confirm: true, shown };
  },
  async run(paths, { shown }) {
    const { publicKey } = await identityOf(paths);
    refuseUnpublished(paths, publicKey);
    await refusing(discard(paths.meDir, paths.keyFile, shown, paths.branch), DiscardError);
    const state = await publishState(paths.meDir, paths.keyFile, paths.branch);
    // It asked the host too, and can have taken what another computer published.
    const chosenElsewhere = choiceArrived(paths.meDir, publicKey);
    return { ...state, ...(chosenElsewhere === undefined ? {} : { chosenElsewhere }) };
  },
});
