/**
 * A place that is a git repository: `send` is a push. See `kind.ts`.
 */
import { currentBranch, hasCommit, isAhead, pushTo, refsAt, sentTo, signInHint } from "../../git.ts";
import { publicAddress, readingAddress } from "../../githubaddress.ts";
import type { Holds, Place, Where } from "./kind.ts";

const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The git repository at `where`, which is `remote` of `me/` when that is given. */
export function gitPlace(meDir: string, where: Where, remote?: string): Place {
  const { location } = where;
  return {
    address: () => publicAddress(location) ?? readingAddress(location),
    async holds(all = true): Promise<Holds> {
      const branch = `refs/heads/${currentBranch(meDir) ?? ""}`;
      // A host can list more, such as what others offered as changes. Nobody reads those.
      const read = (name: string) => (all ? name === "HEAD" || name.startsWith("refs/heads/") : name === branch);
      const heads = [...(await refsAt(location))].filter(([name]) => read(name)).map(([, commit]) => commit);
      if (heads.length === 0) return "nothing";
      if (heads.some((commit) => !hasCommit(meDir, commit))) return "other";
      // Every branch there has to be on the way to the newest.
      const newest = heads.find((top) => heads.every((commit) => isAhead(meDir, commit, top)));
      return newest === undefined ? "other" : { commit: newest };
    },
    async send(commit) {
      try {
        await pushTo(meDir, remote ?? where.push ?? location, commit);
      } catch (e) {
        throw new Error(`${why(e)}${signInHint(why(e))}`, { cause: e });
      }
      return undefined;
    },
    // A push does all of it or nothing.
    finish: () => Promise.resolve(undefined),
    sent: () => (remote === undefined ? undefined : sentTo(meDir, remote)),
    async check(commit) {
      const refs = await refsAt(location);
      const branch = currentBranch(meDir) ?? "";
      if (refs.get("HEAD") === commit && refs.get(`refs/heads/${branch}`) === commit) return undefined;
      return `Check that it is where you push to, and that its default branch is ${branch}.`;
    },
    left: () => ({ costs: false, signIn: [] }),
  };
}
