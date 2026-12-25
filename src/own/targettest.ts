/**
 * `repository test` for a user who publishes on a static host: whether anyone
 * can read the place, whether this computer can publish to it, and whether
 * what is there is what it last published.
 */
import { howToSignIn } from "../destination.ts";
import { fetchFile } from "../fetchfile.ts";
import { INDEX } from "../indexfile.ts";
import { filesAt } from "../staticaddress.ts";
import { MOST } from "../staticcopy.ts";
import { SftpProblem } from "../targets/sftp.ts";
import type { Target, TargetSettings } from "../targets/target.ts";
import type { Check } from "../views.ts";
import { openTarget, targetSettings } from "./target.ts";
import { uploadedCommit } from "./upload.ts";

/** The file that the test puts on the target, and deletes. A publish deletes one that is left in the user's tree. */
export const TEST_FILE = "nntp2-test.txt";

const TEST_TEXT = new TextEncoder().encode(
  "nntp2 put this here to test that it can publish, and then deletes it. If it is left, delete it.\n",
);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** What to do about `e`: for a web server, what `sftp` needs, and otherwise `settings`. */
const fixFor = (e: unknown, settings: string) => (e instanceof SftpProblem ? e.fix : settings);

/**
 * The three checks, in that order. Before a key there is no tree, and the test
 * file goes at the top. Before the first publish there is no index to read, and
 * the test file is read in its place.
 */
export async function checkTarget(meDir: string, location: string, publicKey: string | undefined): Promise<Check[]> {
  const file = publicKey === undefined ? TEST_FILE : `${publicKey}/${TEST_FILE}`;
  let target: Target;
  let fix = SETTINGS;
  try {
    const settings = targetSettings(meDir);
    fix = fixOf(settings);
    target = await openTarget(settings, meDir);
  } catch (e) {
    const publish: Check = { name: PUBLISH, result: "problem", detail: message(e), fix };
    // What was published can still be read.
    const index = publicKey === undefined ? undefined : `${publicKey}/${INDEX}`;
    return [await checkRead(location, index === undefined ? undefined : { file: index }, fix), publish];
  }
  const newer = await checkNewer(meDir, publicKey);
  const index = publicKey === undefined ? undefined : await target.get(`${publicKey}/${INDEX}`).catch(() => undefined);
  let put: unknown;
  try {
    await target.put(file, TEST_TEXT);
  } catch (e) {
    put = e ?? "it failed";
  }
  try {
    const read =
      index !== undefined
        ? await checkRead(location, { file: `${publicKey}/${INDEX}` }, fix)
        : await checkRead(location, put === undefined ? { file } : undefined, fix);
    return [read, await checkPublish(target, file, put, publicKey !== undefined, fix), newer];
  } finally {
    // Also when a check failed: checkPublish deleted it already when it could.
    await target.delete(file).catch(() => undefined);
  }
}

const READ = "Anyone can read it";
const PUBLISH = "You can publish to it";
const NEWER = "Nothing there is newer";

const SETTINGS =
  'Check where your files are put: the folder, the endpoint, region and bucket, or the host, user and folder of the web server. They are in "git config --get-regexp nntp2" in your content repository.';

/** What to check for a place with these settings. For a bucket that is its own key too, by name. */
const fixOf = (settings: TargetSettings | undefined): string =>
  settings?.kind === "s3"
    ? `${SETTINGS} Check that the key ${settings.signIn} may list, read, write and delete in the bucket. For another key: ${howToSignIn({ name: settings.signIn })}`
    : SETTINGS;

/** Reads `there` at the public address. Undefined when there is nothing to read. */
async function checkRead(location: string, there: { file: string } | undefined, fix: string): Promise<Check> {
  if (there === undefined) {
    return {
      name: READ,
      result: "problem",
      detail: "Nothing is there to read yet, and no file could be put there to try.",
      fix,
    };
  }
  const url = `${filesAt(location) ?? ""}${there.file}`;
  try {
    await fetchFile(url, MOST);
    return { name: READ, result: "ok", detail: `${url} can be read without a sign-in.` };
  } catch (e) {
    return {
      name: READ,
      result: "problem",
      detail: `Nobody can read ${url}: ${message(e)}`,
      fix: 'Open that address in a browser while signed out. Make the bucket or the folder public, as the README says under "Publishing to a static host", and check that the address is the one it is served at.',
    };
  }
}

/** Whether the test file was put, and deleted. */
async function checkPublish(target: Target, file: string, put: unknown, inTree: boolean, fix: string): Promise<Check> {
  if (put !== undefined) return { name: PUBLISH, result: "problem", detail: message(put), fix: fixFor(put, fix) };
  try {
    await target.delete(file);
  } catch (e) {
    return {
      name: PUBLISH,
      result: "problem",
      detail: `It could write ${file}, and could not delete it: ${message(e)}`,
      fix: inTree
        ? "A publish deletes it too, and needs to be allowed to delete. " + fix
        : `Delete ${file} there yourself. ${fix}`,
    };
  }
  return { name: PUBLISH, result: "ok", detail: "A file was put there and deleted." };
}

async function checkNewer(meDir: string, publicKey: string | undefined): Promise<Check> {
  if (publicKey === undefined)
    return { name: NEWER, result: "ok", detail: "You have no key yet, so nothing of yours is there." };
  try {
    const commit = await uploadedCommit(meDir, publicKey);
    if (commit === undefined) return { name: NEWER, result: "ok", detail: "Nothing is published there yet." };
    return { name: NEWER, result: "ok", detail: "All that is published there is on this computer." };
  } catch (e) {
    const [detail, ...fix] = message(e).split("\n");
    return { name: NEWER, result: "problem", detail: detail!, ...(fix.length === 0 ? {} : { fix: fix.join(" ") }) };
  }
}
