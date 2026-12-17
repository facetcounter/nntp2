/**
 * The groups that the user stopped reading. The list is in git's own directory
 * for the content repository, so it is never published: it would tell the
 * others. Nothing can rebuild it, and without it every group shows again.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import fs from "node:fs/promises";
import { isMissing } from "../files.ts";
import { isRepository, ownGitFile } from "../git.ts";
import { changing } from "./lock.ts";
import { replaceFile } from "./write.ts";

const GROUP_ID = /^[0-9a-f]{64}$/;

const fileOf = (meDir: string): string => ownGitFile(meDir, "nntp2-stopped");

/** The id of each group the user stopped reading. A line that is not an id is ignored. */
export async function stoppedGroups(meDir: string): Promise<ReadonlySet<string>> {
  if (!isRepository(meDir)) return new Set();
  try {
    const lines = (await fs.readFile(fileOf(meDir), "utf8")).split(/\r?\n/);
    return new Set(lines.filter((line) => GROUP_ID.test(line)));
  } catch (e) {
    if (isMissing(e)) return new Set();
    throw e;
  }
}

/** Stops reading the group `id`, or starts again. */
export async function setStopped(meDir: string, id: string, stopped: boolean): Promise<void> {
  if (!GROUP_ID.test(id)) throw new Error(`bad group id ${JSON.stringify(id)}`);
  await changing(meDir, async () => {
    const ids = new Set(await stoppedGroups(meDir));
    if (stopped) ids.add(id);
    else ids.delete(id);
    await replaceFile(meDir, fileOf(meDir), [...ids].map((line) => `${line}\n`).join(""));
  });
}
