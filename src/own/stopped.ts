/**
 * The groups that the user stopped reading. The list is in their private
 * memory: only they can open it, so the others are not told.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import type { Identity } from "../keys.ts";
import { GROUP_ID, stoppedIn, withPart } from "../memory.ts";
import type { Encryption } from "../seal.ts";
import { changeOwnMemory, readOwnMemory } from "./memory.ts";

/** A choice that could not be kept. Nothing was changed. The message says why, and what to do. */
export class NotKept extends Error {}

/** The id of each group that `publicKey`, the holder of `encryption`, stopped reading. */
export async function stoppedGroups(
  meDir: string,
  publicKey: string,
  encryption: Encryption,
): Promise<ReadonlySet<string>> {
  return stoppedIn((await readOwnMemory(meDir, publicKey, encryption)).parts);
}

/** Stops reading the group `id`, or starts again. Returns what to tell the user about the memory, if anything. */
export async function setStopped(
  meDir: string,
  identity: Identity,
  id: string,
  stopped: boolean,
): Promise<string | undefined> {
  if (!GROUP_ID.test(id)) throw new Error(`bad group id ${JSON.stringify(id)}`);
  const { written, problem } = await changeOwnMemory(meDir, identity, (parts) => {
    const ids = new Set(stoppedIn(parts));
    if (stopped) ids.add(id);
    else ids.delete(id);
    return withPart(parts, "stopped", [...ids]);
  });
  if (!written) throw new NotKept(problem?.text);
  return problem?.text;
}
