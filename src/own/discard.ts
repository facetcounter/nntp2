/**
 * Putting the user's content back to what they last published.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { blobs, committedFiles, currentBranch, fileAt, headCommit, moveBranch, unstage } from "../git.ts";
import { ownChanges } from "../tree.ts";
import { keepBytesOf } from "./bytes.ts";
import { afterSent, HostError } from "./host.ts";
import { ignoreKeyFile, keyPathIn, loadKeyFile } from "./keyfile.ts";
import { sending } from "./lock.ts";
import { memoryPath } from "./memory.ts";
import { hashOf, publishPaths, publishState } from "./publish.ts";
import { replaceFile } from "./write.ts";

/** Nothing was discarded. The message says why, and what to do. */
export class DiscardError extends Error {}

/**
 * Discards everything of the user's that is not published: what is saved, and
 * commits that an earlier publish could not push and that the host does not
 * have. Asks the host only when there are such commits, and discards nothing
 * when it cannot tell. There is no undo.
 *
 * `shown` is the `hash` of the `PublishState` that the user saw. When something
 * else would be discarded by now, nothing is.
 *
 * Changes nothing but `.gitignore` and the files in `<public key>/` that
 * differ from what is published. One that `ownChanges` leaves out stays, and so
 * does the key file, and the private memory, which is no work that waits. One that is cut short can be run again, and ends the same.
 */
export async function discard(meDir: string, keyFile: string, shown: string, branch?: string): Promise<void> {
  try {
    const identity = await loadKeyFile(keyFile);
    await sending(meDir, () =>
      afterSent(meDir, identity, (base, got) => discardTo(base, meDir, keyFile, shown, branch, got?.was)),
    );
  } catch (e) {
    if (e instanceof HostError) throw new DiscardError(`nothing was discarded: ${e.message}`, { cause: e });
    throw e;
  }
}

async function discardTo(
  base: string | undefined,
  meDir: string,
  keyFile: string,
  shown: string,
  branch?: string,
  was?: string,
): Promise<void> {
  await keepBytesOf(meDir, keyFile);
  const { publicKey } = await loadKeyFile(keyFile);
  const on = currentBranch(meDir);
  if (branch !== undefined && on !== branch) {
    throw new DiscardError(
      `nothing was discarded: ${meDir} is on ${on ?? "no branch"}, but the branch setting is ${branch}.`,
    );
  }
  // Without this, everything that the user has would go.
  if (base === undefined || fileAt(meDir, base, `${publicKey}/profile.txt`) === undefined) {
    throw new DiscardError("nothing was discarded: you have published nothing yet, so there is nothing to go back to.");
  }
  const state = await publishState(meDir, keyFile, branch);
  // What was taken from another computer moved the newest commit, and nothing that the user was shown.
  const seen = was === undefined ? state.hash : await hashOf(meDir, was, state.changes);
  if (state.hash !== shown && seen !== shown) {
    throw new DiscardError(
      "nothing was discarded: what is not published changed after you were shown it. Look at it again, then discard.",
    );
  }

  const paths = publishPaths(publicKey);
  // First, because the rest then is the same as with nothing committed, also when this is cut short.
  if (headCommit(meDir) !== base) await moveBranch(meDir, base);
  await unstage(meDir, paths);

  // Wherever it is, also with no line in `.gitignore`. When it is a link, both the link and the key stay.
  const key = keyPathIn(meDir, keyFile);
  const isKey = (file: string) => path.normalize(file) === key || path.resolve(meDir, file) === path.resolve(keyFile);
  const differs = ownChanges(meDir, paths).filter((c) => !isKey(c.path) && c.path !== memoryPath(publicKey));
  for (const { path: file } of differs.filter((c) => c.kind === "new")) {
    await fs.rm(path.join(meDir, file), { force: true });
  }
  // Before anything is put back: a directory can be where a file belongs.
  await removeEmpty(path.join(meDir, publicKey));
  const published = new Map([...committedFiles(meDir, publicKey), ...committedFiles(meDir, ".gitignore")]);
  const back = differs.filter((c) => c.kind !== "new");
  const bytes = blobs(
    meDir,
    back.map((c) => published.get(c.path)!),
  );
  for (const { path: file } of back) {
    const at = path.join(meDir, file);
    await fs.mkdir(path.dirname(at), { recursive: true });
    await replaceFile(meDir, at, bytes.get(published.get(file)!)!);
  }
  // What is published may not have the line, such as after the key file was moved.
  await ignoreKeyFile(meDir, keyFile);
}

/** Deletes the directories in `dir` that have nothing in them, such as that of a post that is gone. */
async function removeEmpty(dir: string): Promise<void> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const inner = path.join(dir, entry.name);
    await removeEmpty(inner);
    // Fails, as it should, when something is in it.
    await fs.rmdir(inner).catch(() => undefined);
  }
}
