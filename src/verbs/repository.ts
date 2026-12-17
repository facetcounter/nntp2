/** The user's content repository as a whole: cloning it, checking it and publishing it. */
import { verifyConnections } from "../connections.ts";
import { type OwnAddresses, ownAddresses } from "../githubaddress.ts";
import { createRepository, findRepository, GitHubError, inYourAccount } from "../github.ts";
import { finishQuestion } from "../moving.ts";
import { finishMove, MoveError, moveRepository } from "../own/move.ts";
import { publish, PublishError, publishProfile, publishState } from "../own/publish.ts";
import { claimDir, initRepository } from "../own/repository.ts";
import { UpgradeError, upgradeOwn } from "../own/upgrade.ts";
import { readTree } from "../tree.ts";
import type { CreatedRepository, MovedRepository, PublishState, Status, Upgraded, Verified } from "../views.ts";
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
  statusOf,
} from "./verb.ts";

/** Refuses when there is a content repository already, or something else where it would go. */
async function refuseUnlessFree(paths: Paths): Promise<void> {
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
 * Makes the user's content repository on GitHub, unless their account has it
 * already, and clones it. Makes nothing that it could not then clone, and can
 * be run again if the clone fails.
 */
export const repositoryCreate = defineVerb<{ name: string }, CreatedRepository>({
  thing: "repository",
  action: "create",
  changes: true,
  input(given) {
    const name = trimmedField(given, "name") ?? "";
    if (!REPOSITORY_NAME.test(name)) {
      throw new Refused(
        "give the name for your repository, such as <handle>-nntp2: letters, digits, '.', '_' and '-', and no more than 100",
      );
    }
    return { name };
  },
  async run(paths, { name }) {
    await refuseUnlessFree(paths);
    const fullName = await refusing(inYourAccount(name), GitHubError);
    let hosted = await refusing(findRepository(fullName), GitHubError);
    const created = hosted === undefined;
    if (hosted === undefined) {
      if (paths.branch !== undefined) {
        throw new Refused(`${fullName} is not on GitHub yet. Make it and publish without a branch first.`);
      }
      await refusing(createRepository(fullName), GitHubError);
      hosted = await refusing(findRepository(fullName), GitHubError);
    }
    if (hosted === undefined) throw new Refused(`GitHub made ${fullName} and does not show it yet. Try again.`);
    if (!hosted.isPublic) {
      throw new Refused(
        `${fullName} is on GitHub already and is private, so nobody could read what you publish. ` +
          "Make it public there, or choose another name.",
      );
    }
    const addresses = addressesFrom(hosted.location);
    for (let left = created ? CLONE_TRIES : 1; ; left--) {
      try {
        await initRepository(paths.meDir, paths.keyFile, addresses, paths.branch);
        break;
      } catch (e) {
        if (left <= 1) throw new Refused(e instanceof Error ? e.message : String(e), { cause: e });
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    return { ...(await statusOf(paths)), created };
  },
});

export const repositoryInit = defineVerb<OwnAddresses, Status>({
  thing: "repository",
  action: "init",
  changes: true,
  input(given) {
    const location = trimmedField(given, "location");
    if (location === undefined) throw new Refused("give the git URL of your content repository");
    return addressesFrom(location, trimmedField(given, "push"));
  },
  async run(paths, addresses) {
    await refuseUnlessFree(paths);
    await refusing(initRepository(paths.meDir, paths.keyFile, addresses, paths.branch));
    return statusOf(paths);
  },
});

type MoveRequest = { readonly to: OwnAddresses } | { readonly finish: true; readonly confirm: boolean };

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
    onlyFields(given, "location", "push", "finish", "confirm");
    const location = trimmedField(given, "location");
    const push = trimmedField(given, "push");
    if (flagField(given, "finish")) {
      if (location !== undefined || push !== undefined) throw new Refused("give an address or finish, and not both");
      return { finish: true, confirm: flagField(given, "confirm") };
    }
    if (location === undefined) throw new Refused("give the git URL of the place you move to");
    if (/\s/.test(location) || /\s/.test(push ?? "")) throw new Refused("a git URL has no spaces");
    return { to: addressesFrom(location, push) };
  },
  async run(paths, request) {
    const { identity } = await publishedUser(paths);
    if ("to" in request) {
      if (paths.branch !== undefined) {
        throw new Refused(`only the default branch can move, and the branch setting is ${paths.branch}`);
      }
      await refusing(moveRepository(paths.meDir, identity, request.to), MoveError);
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
    await refusing(finishMove(paths.meDir), MoveError);
    return statusOf(paths);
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
  input: nothing,
  async run(paths) {
    const identity = await identityOf(paths);
    refuseUnpublished(paths, identity.publicKey);
    const upgraded = await refusing(upgradeOwn(paths.meDir, identity), UpgradeError);
    return { ...(await publishState(paths.meDir, paths.keyFile, paths.branch)), upgraded };
  },
});

type PublishRequest = { readonly confirm: true } & ({ readonly shown: string } | { readonly only: "profile" });

/** With `only`, publishes the profile and leaves the rest. It needs no `shown`, because the profile is all it can add. */
export const repositoryPublish = defineVerb<PublishRequest, PublishState>({
  thing: "repository",
  action: "publish",
  changes: true,
  input(given) {
    if (field(given, "confirm") !== true) {
      throw new Refused('publishing is permanent. It needs "confirm": true.');
    }
    const shown = stringField(given, "shown");
    const only = stringField(given, "only");
    if (only !== undefined) {
      if (only !== "profile") throw new Refused('"only" can be "profile" and nothing else');
      if (shown !== undefined) throw new Refused('give "shown" or "only", and not both');
      return { confirm: true, only };
    }
    if (!shown) {
      throw new Refused('say what you were shown: "shown" is the "hash" that "repository changes" gives.');
    }
    return { confirm: true, shown };
  },
  async run(paths, request) {
    await identityOf(paths);
    const { meDir, keyFile, branch } = paths;
    const publishing =
      "only" in request ? publishProfile(meDir, keyFile, branch) : publish(meDir, keyFile, branch, request.shown);
    return (await refusing(publishing, PublishError)).state;
  },
});
