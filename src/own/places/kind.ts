/**
 * A place where the user publishes: a remote of `me/`, or the place that a move
 * goes to before it is one. Each kind has its own file here, and gives the same
 * functions. Nothing outside this folder asks what kind a place is.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { pushUrl, remoteUrl } from "../../git.ts";
import { isStatic } from "../../staticaddress.ts";
import type { TargetSettings } from "../../targets/target.ts";
import type { Left } from "../../views.ts";
import { targetSettings } from "../target.ts";
import { filesPlace } from "./files.ts";
import { gitPlace } from "./git.ts";

/** What a place has now: nothing of the user's, a commit that `me/` has, or something else. */
export type Holds = "nothing" | "other" | { readonly commit: string };

export interface Place {
  /** The address people read, with no sign-in in it. */
  address(): string;
  /**
   * What is there now, read with no sign-in. Throws when it cannot be read.
   * With `all` false, only what people read is looked at, such as the branch
   * of a git repository and not the others there.
   */
  holds(all?: boolean): Promise<Holds>;
  /** Puts `commit` there, with the sign-in of the place. Returns a warning, when people do not get it yet. */
  send(commit: string): Promise<string | undefined>;
  /** Does what the last `send` left undone there, when something was. Returns a warning when it still is. */
  finish(): Promise<string | undefined>;
  /** The commit it last got, or undefined when none is known. No network. */
  sent(): string | undefined;
  /** Reads the place with no sign-in. Returns why people do not get `commit` there, or undefined when they do. */
  check(commit: string): Promise<string | undefined>;
  /** What is left behind when the user stops publishing there. No network. */
  left(): Left;
}

/** A place as it is given: its addresses, and the settings of its target for a place that is not a git repository. */
export interface Where {
  readonly location: string;
  readonly push?: string;
  readonly target?: TargetSettings;
}

/**
 * The place that `remote` of `me/` is, or the one at `where` when that is not a
 * remote yet. `publicKey` is the user's.
 */
export function placeAt(meDir: string, publicKey: string, where: Where, remote?: string): Place {
  if (isStatic(where.location)) {
    return filesPlace(
      meDir,
      publicKey,
      where.location,
      () => {
        if (where.target === undefined) throw new Error("a place that is not a git repository needs a target");
        return where.target;
      },
      remote,
    );
  }
  if (where.target !== undefined) throw new Error("only a place that is not a git repository has a target");
  return gitPlace(meDir, where, remote);
}

/** The place that `remote` of `me/` is. Throws when there is no such remote. */
export function placeOf(meDir: string, publicKey: string, remote: string): Place {
  const location = remoteUrl(meDir, remote);
  if (location === undefined) throw new Error(`${meDir} has no ${remote}`);
  if (isStatic(location)) return filesPlace(meDir, publicKey, location, () => targetSettings(meDir, remote), remote);
  const push = pushUrl(meDir, remote);
  return gitPlace(meDir, { location, ...(push === undefined ? {} : { push }) }, remote);
}
