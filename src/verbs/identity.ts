/** Who the user is: the key, the handle and the bio, and how far setting them up has got. */
import { startAtOnce } from "../own/choice.ts";
import { createKeyFile } from "../own/keyfile.ts";
import { changing } from "../own/lock.ts";
import { readOwnProfile, updateOwnProfile } from "../own/profile.ts";
import type { Status } from "../views.ts";
import { nothing, stringField } from "./input.ts";
import { defineVerb, identityOf, Refused, refusing, SETUP, statusOf } from "./verb.ts";

export const identityCreate = defineVerb<void, Status>({
  thing: "identity",
  action: "create",
  changes: true,
  publishes: "nothing",
  input: nothing,
  async run(paths) {
    const { stage } = await statusOf(paths);
    if (stage === "no-repo") {
      throw new Refused(`${paths.meDir} is not a git repository. Run "${SETUP[stage]}" first.`);
    }
    if (stage !== "no-key") throw new Refused(`${paths.keyFile} already exists. Not overwriting it.`);
    await refusing(createKeyFile(paths.meDir, paths.keyFile));
    return statusOf(paths);
  },
});

export const identityShow = defineVerb<void, Status>({
  thing: "identity",
  action: "show",
  changes: false,
  input: nothing,
  run: statusOf,
});

export const identitySet = defineVerb<{ handle?: string; bio?: string }, Status>({
  thing: "identity",
  action: "set",
  changes: true,
  publishes: "profile",
  input(given) {
    const handle = stringField(given, "handle");
    const bio = stringField(given, "bio");
    if (handle === undefined && bio === undefined) throw new Refused("give a handle or a bio");
    return { ...(handle === undefined ? {} : { handle }), ...(bio === undefined ? {} : { bio }) };
  },
  async run(paths, change) {
    const identity = await identityOf(paths);
    // In one change, so that nobody has a profile and not what they start at.
    await changing(paths.meDir, async () => {
      const isNew = (await refusing(readOwnProfile(paths.meDir, identity.publicKey))) === undefined;
      await refusing(updateOwnProfile(paths.meDir, identity, change));
      if (isNew) await startAtOnce(paths.meDir, identity);
    });
    return statusOf(paths);
  },
});
