/**
 * `repository test` for a user who publishes on a static host: whether anyone
 * can read the place, whether this computer can publish to it, and whether
 * what is there is what it last published.
 */
import { createHash } from "node:crypto";
import { howToSignIn, signInOfSite } from "../destination.ts";
import { fetchFile, NotServed } from "../fetchfile.ts";
import { INDEX, indexedFiles, readIndex } from "../indexfile.ts";
import { NEW_CODE } from "../placecode.ts";
import { filesAt } from "../staticaddress.ts";
import { MOST, mostOf } from "../staticcopy.ts";
import { SftpProblem } from "../targets/sftp.ts";
import { isSite, profileOf, type SiteSettings, type Target, type TargetSettings } from "../targets/target.ts";
import type { Check } from "../views.ts";
import { OtherSite, refuseOtherSite } from "./site.ts";
import { openSite, openTarget, targetSettings } from "./target.ts";
import { hasOtherMemory, uploadedCommit } from "./upload.ts";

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
 * the test file is read in its place. `of` gives the settings of a place that
 * is not `origin`, and whose settings are not in `me/` yet. `env` has what
 * signs in to it, for a key that is not kept yet.
 */
export async function checkTarget(
  meDir: string,
  location: string,
  publicKey: string | undefined,
  of?: () => TargetSettings,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Check[]> {
  const file = publicKey === undefined ? TEST_FILE : `${publicKey}/${TEST_FILE}`;
  let target: Target;
  let fix = SETTINGS;
  try {
    const settings = (of ?? (() => targetSettings(meDir)))();
    fix = fixOf(settings, of === undefined);
    if (isSite(settings)) return await checkSite(meDir, location, publicKey, settings, fix);
    target = await openTarget(settings, meDir, env);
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

/**
 * The same three for a site that is replaced whole. No file can be put there
 * to try, so one version is started and deleted, which sends nothing and
 * changes nothing that people get. Throws when nothing signs in to it.
 */
async function checkSite(
  meDir: string,
  location: string,
  publicKey: string | undefined,
  settings: SiteSettings,
  fix: string,
): Promise<Check[]> {
  const host = await openSite(settings);
  let publish: Check = {
    name: PUBLISH,
    result: "ok",
    detail: "A new version of the site was started and deleted. Nothing was sent.",
  };
  try {
    // As a publish does.
    await refuseOtherSite(host, (file) => publicKey !== undefined && file.startsWith(`${publicKey}/`));
    const hashes = new Map([[TEST_FILE, host.pack(TEST_TEXT).hash]]);
    const { id } = await host.start(hashes);
    try {
      await host.drop(id);
    } catch (e) {
      const detail = `It could start a new version of the site, and could not delete it: ${message(e)}`;
      publish = { name: PUBLISH, result: "problem", detail, fix: `Delete it at ${host.page}. ${fix}` };
    }
  } catch (e) {
    const how = e instanceof OtherSite ? `See what is there at ${host.page}, or publish somewhere else.` : fix;
    publish = { name: PUBLISH, result: "problem", detail: message(e), fix: how };
  }
  return [await checkSiteRead(location, publicKey), publish, await checkNewer(meDir, publicKey)];
}

/** Whether people get the index, and an image as it was published: a host can make one smaller, and then nobody can check it. */
async function checkSiteRead(location: string, publicKey: string | undefined): Promise<Check> {
  const base = `${filesAt(location) ?? ""}${publicKey ?? ""}/`;
  const fix =
    "Open that address in a browser while signed out. If it asks for a password or a sign-in, turn that off for the site at its host.";
  let url = `${base}${INDEX}`;
  try {
    const raw = publicKey === undefined ? undefined : await fetchFile(url, MOST).catch(notServed);
    if (publicKey === undefined || raw === undefined) {
      return { name: READ, result: "note", detail: "Nothing is published there yet, so there is nothing to read." };
    }
    const image = indexedFiles(readIndex(raw, publicKey)).find(([file]) => file.startsWith("files/"));
    if (image === undefined) return { name: READ, result: "ok", detail: `${url} can be read without a sign-in.` };
    url = `${base}${image[0]}`;
    if (sha256(await fetchFile(url, mostOf(image[0]))) === image[1]) {
      return { name: READ, result: "ok", detail: `${url} can be read without a sign-in, and is as you published it.` };
    }
    return {
      name: READ,
      result: "problem",
      detail: `The host changed the image at ${url}, so nobody can check that it is yours.`,
      fix: "Turn off everything at the host that changes files, such as making images smaller. Then publish again.",
    };
  } catch (e) {
    return { name: READ, result: "problem", detail: `Nobody can read ${url}: ${message(e)}`, fix };
  }
}

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

const READ = "Anyone can read it";
const PUBLISH = "You can publish to it";
const NEWER = "Nothing there is newer";

const SETTINGS =
  'Check where your files are put: the folder, the endpoint, region and bucket, or the host, user and folder of the web server. They are in "git config --get-regexp nntp2" in your content repository.';

/** What to check for a place with these settings, which are in `me/` or not. For a bucket that is its own key too, by name. */
const fixOf = (settings: TargetSettings, isKept: boolean): string =>
  isSite(settings)
    ? `Check that the sign-in is for the account that has the site. ${howToSignIn(signInOfSite(settings))}`
    : settings.kind === "s3" && settings.sharedBy !== undefined
      ? NEW_CODE
      : settings.kind === "s3"
        ? `${isKept ? `${SETTINGS} ` : ""}Check that the key ${settings.signIn} may list, read, write and delete in the bucket. ${anotherKey(settings.signIn)}`
        : SETTINGS;

/** How to sign in with another key than `signIn`. */
const anotherKey = (signIn: string): string => {
  const profile = profileOf(signIn);
  return profile === undefined
    ? `For another key: ${howToSignIn({ name: signIn })}`
    : `It is changed with Amazon's own tool: aws configure --profile ${profile}`;
};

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
    if (await hasOtherMemory(meDir, publicKey)) {
      return { name: NEWER, result: "ok", detail: "Your private memory there is newer. Your next publish takes it." };
    }
    return { name: NEWER, result: "ok", detail: "All that is published there is on this computer." };
  } catch (e) {
    const [detail, ...fix] = message(e).split("\n");
    return { name: NEWER, result: "problem", detail: detail!, ...(fix.length === 0 ? {} : { fix: fix.join(" ") }) };
  }
}

/** Nothing, for a file that is not there. A host that cannot be reached is thrown. */
function notServed(e: unknown): undefined {
  if (!(e instanceof NotServed)) throw e;
  return undefined;
}
