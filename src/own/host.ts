/**
 * What of the user's own content the host has. A push can arrive and still
 * report a failure, so before a commit that was not pushed is replaced or
 * discarded, the host is asked.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import {
  everSent,
  fetchOwnBranch,
  headCommit,
  inUnsent,
  isAhead,
  isRepository,
  remoteUrl,
  sentBase,
  unsentCommits,
  wasHere,
} from "../git.ts";
import { isStatic } from "../staticaddress.ts";
import type { Sent } from "../views.ts";
import { changing } from "./lock.ts";
import { uploadedCommit } from "./upload.ts";

/** The host could not be asked, or has commits that this computer does not. Nothing was changed. */
export class HostError extends Error {}

/** What to do when the host has a commit that was never here. */
export const BEHIND =
  "your repository has commits that this computer does not have, so you published from another computer. " +
  "Bring this one up to date with git first.";

/**
 * Runs `work` in `changing`, given the newest commit that the host has, which
 * is what anything new goes after. It is undefined when the host has none.
 * Every commit of `HEAD` after it can be replaced, because it never arrived.
 * Uses no network when `HEAD` is known to be on the host. Otherwise it asks
 * first, outside `changing`. Call it inside `sending`.
 */
export async function afterSent<T>(
  meDir: string,
  publicKey: string,
  work: (base: string | undefined) => Promise<T>,
): Promise<T> {
  for (;;) {
    const asked = unsentCommits(meDir).length > 0 ? headCommit(meDir) : undefined;
    const moved = asked === undefined ? undefined : await ask(meDir, publicKey, asked);
    const done = await changing(meDir, async () => {
      // Committed since, by hand: the host was not asked about that.
      if (headCommit(meDir) !== asked && unsentCommits(meDir).length > 0) return undefined;
      return { result: await work(moved ?? sentBase(meDir)) };
    });
    if (done !== undefined) return done.result;
  }
}

/**
 * Asks the host what it has of the branch that `head` is on. Returns a commit
 * only when it is none of `head`'s, and was here before: one that was replaced
 * or discarded after a push that seemed to fail, and arrived later.
 */
async function ask(meDir: string, publicKey: string, head: string): Promise<string | undefined> {
  if (isStatic(remoteUrl(meDir) ?? "")) return askTarget(meDir, publicKey);
  let found: string | undefined;
  try {
    found = await fetchOwnBranch(meDir);
  } catch (e) {
    throw new HostError(
      "an earlier publish may have arrived. This needs the network to find out, and your repository could not be " +
        `read: ${e instanceof Error ? e.message : String(e)}`,
      { cause: e },
    );
  }
  if (found === undefined || isAhead(meDir, found, head)) return undefined;
  if (wasHere(meDir, found)) return found;
  throw new HostError(BEHIND);
}

/**
 * Asks a static host. Returns the commit whose index is there, also when it is
 * one of `HEAD`'s. The upload of it may have ended before old files were
 * deleted, so it is not noted as published, and the next one does the rest.
 */
async function askTarget(meDir: string, publicKey: string): Promise<string | undefined> {
  try {
    return await uploadedCommit(meDir, publicKey);
  } catch (e) {
    throw new HostError(e instanceof Error ? e.message : String(e), { cause: e });
  }
}

/**
 * Tells whether one of the user's own files was ever published, as this
 * computer last saw it, or with a directory, which ends with "/", whether
 * anything in it was. Reads only from disk. Undefined without a content repository.
 */
export function sentOf(meDir: string, publicKey: string): ((file: string) => Sent) | undefined {
  if (!isRepository(meDir)) return undefined;
  const [sent, unsure] = [everSent(meDir, publicKey), inUnsent(meDir, publicKey)].map(withDirectories);
  return (file) => (sent!.has(file) ? "yes" : unsure!.has(file) ? "maybe" : "no");
}

/** The files, and the directory that each is in, which ends with "/". */
const withDirectories = (files: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...files].flatMap((file) => [file, file.slice(0, file.lastIndexOf("/") + 1)]));
