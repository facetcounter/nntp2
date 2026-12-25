/**
 * A place that is not a git repository, such as a bucket or a folder that a
 * web server gives out: `send` is an upload of the files of one commit. See
 * `kind.ts`.
 */
import { commitsChanging, fileAt, sentTo, upstreamCommit } from "../../git.ts";
import { fetchFile, NotServed } from "../../fetchfile.ts";
import { INDEX } from "../../indexfile.ts";
import type { Bytes } from "../../keys.ts";
import { filesAt } from "../../staticaddress.ts";
import { MOST } from "../../staticcopy.ts";
import type { TargetSettings } from "../../targets/target.ts";
import { signInNames } from "../target.ts";
import { dropLeft, upload } from "../upload.ts";
import type { Holds, Place } from "./kind.ts";

const same = (a: Uint8Array | undefined, b: Uint8Array): boolean => a !== undefined && Buffer.from(a).equals(b);

/**
 * The files at `location`, put there as `settings` say, which is `remote` of
 * `me/` when that is given. `publicKey` is the user's.
 */
export function filesPlace(
  meDir: string,
  publicKey: string,
  location: string,
  settings: () => TargetSettings,
  remote?: string,
): Place {
  const index = `${publicKey}/${INDEX}`;
  const url = `${filesAt(location) ?? ""}${index}`;
  const sent = (): string | undefined => (remote === undefined ? undefined : sentTo(meDir, remote));

  /** The commit of `me/` whose index is `there`: one known to have been sent first, then any that `HEAD` has. */
  function known(there: Bytes): string | undefined {
    const first = [sent(), upstreamCommit(meDir)].filter((c) => c !== undefined);
    return [...first, ...commitsChanging(meDir, "HEAD", index)].find((commit) =>
      same(fileAt(meDir, commit, index), there),
    );
  }

  /** The index that people get there, or undefined when there is none. */
  async function served(): Promise<Bytes | undefined> {
    try {
      return await fetchFile(url, MOST);
    } catch (e) {
      if (e instanceof NotServed) return undefined;
      throw e;
    }
  }

  return {
    address: () => location,
    async holds(): Promise<Holds> {
      const there = await served();
      if (there === undefined) return "nothing";
      const commit = known(there);
      return commit === undefined ? "other" : { commit };
    },
    send: (commit) =>
      remote === "origin"
        ? upload(meDir, publicKey, commit)
        : upload(meDir, publicKey, commit, {
            settings: settings(),
            location,
            known,
            ...(remote === undefined ? {} : { remote }),
          }),
    finish: () => (remote === undefined ? Promise.resolve(undefined) : dropLeft(meDir, remote)),
    sent,
    async check(commit) {
      const there = await served();
      const wanted = fileAt(meDir, commit, index);
      if (there !== undefined && wanted !== undefined && same(wanted, there)) return undefined;
      return (
        `${url} ${there === undefined ? "is not there" : "is an older one"}. Check that address, and that the place is ` +
        "public. If it is new, wait a few minutes and move again: a CDN can keep an old copy for a while."
      );
    },
    left() {
      try {
        return { costs: true, signIn: signInNames(settings()) };
      } catch {
        return { costs: true, signIn: [] };
      }
    },
  };
}
