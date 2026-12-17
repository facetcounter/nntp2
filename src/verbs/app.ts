/**
 * This copy of nntp2: what it runs, what is new, and getting it. None is made
 * with `defineVerb`, which first looks after the user's own files. An update
 * has nothing to do with those, and has to work when they cannot be read.
 */
import { appState, checkForUpdate, prepareUpdate, applyUpdate, UpdateError } from "../update.ts";
import type { AppState } from "../views.ts";
import { nothing, stringField } from "./input.ts";
import { type Paths, Refused, refusing, type Verb } from "./verb.ts";

function rootOf({ root }: Paths): string {
  if (root === undefined) throw new Error("the verbs of app need the root of the code");
  return root;
}

export const appShow: Verb<void, AppState> = {
  thing: "app",
  action: "show",
  changes: false,
  input: nothing,
  run: (paths) => appState(rootOf(paths)),
};

/** The only one that uses the network. */
export const appCheck: Verb<void, AppState> = {
  thing: "app",
  action: "check",
  changes: true,
  publishes: "nothing",
  input: nothing,
  run: (paths) => refusing(checkForUpdate(rootOf(paths)), UpdateError),
};

/** The whole name of a commit. A short one could come to mean another. */
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export const appUpdate: Verb<{ commit: string }, AppState> = {
  thing: "app",
  action: "update",
  changes: true,
  publishes: "nothing",
  input(given) {
    const commit = stringField(given, "commit") ?? "";
    if (!COMMIT.test(commit)) throw new Refused('"commit" must be the whole hash that "target" gives in app show');
    return { commit };
  },
  async run(paths, { commit }) {
    await prepareAppUpdate(paths, { commit });
    await refusing(applyUpdate(rootOf(paths), commit), UpdateError);
    return appState(rootOf(paths));
  },
};

/**
 * The first half of `app update`, for the app's server. It cannot change the
 * code it runs from before it has answered, so it does the other half as it
 * starts again.
 */
export const prepareAppUpdate = (paths: Paths, { commit }: { commit: string }): Promise<void> =>
  refusing(prepareUpdate(rootOf(paths), commit, process.env), UpdateError);
