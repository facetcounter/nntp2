/**
 * Publishing to a static host: putting there the files of one commit of `me/`.
 * That commit then is what `origin` has, in git's own note of it, as after a push.
 */
import { createHash } from "node:crypto";
import { atOnce } from "../atonce.ts";
import { fetchFile } from "../fetchfile.ts";
import {
  blobs,
  committedFiles,
  fileAt,
  isAhead,
  neverSent,
  noteOn,
  noteOnOrigin,
  remoteUrl,
  upstreamCommit,
} from "../git.ts";
import { INDEX, type Index, indexedFiles, readIndex } from "../indexfile.ts";
import type { Bytes } from "../keys.ts";
import { MEMORY_FILE } from "../seal.ts";
import { filesAt } from "../staticaddress.ts";
import { MOST } from "../staticcopy.ts";
import { isSite, type Target, type TargetSettings } from "../targets/target.ts";
import { dropOlder, notAsked, replaceSite, siteReader } from "./site.ts";
import { noteOlderCopies, olderCopies, openSite, openTarget, targetSettings } from "./target.ts";

/** The target has what was never here. Nothing was uploaded. */
export class PublishedElsewhere extends Error {
  constructor(meDir: string, location: string) {
    super(
      "Your content was published from another computer since. Nothing was uploaded.\n" +
        `To get what is there, move ${meDir} to another place, run "nntp2 repository init ${location}" with the same ` +
        `options as before, and copy your key file from the old one. What you did not publish is in the old one, and so is what you chose under "Settings" since.`,
    );
  }
}

/**
 * The private memory on the target is one that no commit here has: another
 * computer published it. Nothing was uploaded. The index says nothing about it,
 * so only this tells of a publish of the memory alone.
 */
export class OtherMemory extends Error {
  readonly raw: Bytes;
  constructor(raw: Bytes) {
    super(
      "Your private memory was published from another computer since. Nothing was uploaded.\n" +
        `"nntp2 repository publish" takes what it has into the one here, and publishes that.`,
    );
    this.raw = raw;
  }
}

/** How many files are sent at once. */
const AT_ONCE = 4;
/** How many files are read from git at once. Each can be 8 MB. */
const BATCH = 20;

const same = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean =>
  a !== undefined && b !== undefined && Buffer.from(a).equals(b);

/**
 * The commit of `me/` whose `file` is `there`: the one that was last published,
 * or one that was never known to arrive, which a publish that was cut short can
 * have sent. Undefined when it is none of these.
 */
function commitWith(meDir: string, file: string, there: Bytes): string | undefined {
  const known = upstreamCommit(meDir);
  if (known !== undefined && same(fileAt(meDir, known, file), there)) return known;
  return neverSent(meDir).find((commit) => same(fileAt(meDir, commit, file), there));
}

/**
 * The private memory on `target`, when no commit that was last published, or
 * that was never known to arrive, has it. Undefined when one does, and when
 * there is none there.
 */
async function otherMemory(target: Pick<Target, "get">, meDir: string, publicKey: string): Promise<Bytes | undefined> {
  const file = `${publicKey}/${MEMORY_FILE}`;
  const there = await target.get(file);
  return there === undefined || commitWith(meDir, file, there) !== undefined ? undefined : there;
}

/** Whether another computer published a private memory to the static host of `me/` that was never here. */
export async function hasOtherMemory(meDir: string, publicKey: string): Promise<boolean> {
  const target = await openReader(targetSettings(meDir), meDir, remoteUrl(meDir) ?? "");
  return (await otherMemory(target, meDir, publicKey)) !== undefined;
}

/** What reads the place that `settings` name: the target itself, or the public address of a site, which has no other. */
export const openReader = async (
  settings: TargetSettings,
  meDir: string,
  location: string,
): Promise<Pick<Target, "top" | "get">> =>
  isSite(settings) ? siteReader(await openSite(settings), location) : openTarget(settings, meDir);

/**
 * The commit whose index is on the target, or undefined when there is none
 * there. All that this one names arrived. Throws `PublishedElsewhere` when it
 * is of no commit that this computer sent.
 */
export async function uploadedCommit(meDir: string, publicKey: string): Promise<string | undefined> {
  const index = `${publicKey}/${INDEX}`;
  const there = await (await openReader(targetSettings(meDir), meDir, remoteUrl(meDir) ?? "")).get(index);
  if (there === undefined) return undefined;
  const commit = commitWith(meDir, index, there);
  if (commit === undefined) throw new PublishedElsewhere(meDir, remoteUrl(meDir) ?? "");
  return commit;
}

/** A place to upload to that is not `origin`, such as the one from before a move, or the one a move goes to. */
export interface UploadTo {
  readonly settings: TargetSettings;
  /** The address people read. */
  readonly location: string;
  /** The remote of `me/` that it is, to note what it got. None for a place that is not one yet. */
  readonly remote?: string;
  /** The commit of `me/` whose index is `there`, or undefined when it is none. */
  readonly known: (there: Bytes) => string | undefined;
}

/**
 * Puts the tree of `publicKey` in `commit` on the target: what is new or has
 * other bytes, with the private memory each time, then the index, and then
 * deletes what the index does not name.
 * In this order the index never names a file that is not there. Nothing is
 * read from disk, and nothing outside `<public key>/` is touched. When it is
 * cut short, the next one does the rest. A site is replaced whole, by
 * `replaceSite`, and nobody gets any of it before all of it is there.
 *
 * On `origin`, throws `OtherMemory` before anything is put when the memory there
 * came from another computer. `taken` is one that the memory in `commit` was
 * made from already, which can go.
 *
 * Returns a warning when people do not get the new index at the public address.
 */
export async function upload(
  meDir: string,
  publicKey: string,
  commit: string,
  to?: UploadTo,
  taken?: Bytes,
): Promise<string | undefined> {
  const location = to?.location ?? remoteUrl(meDir) ?? "";
  const settings = to?.settings ?? targetSettings(meDir);
  const site = isSite(settings) ? await openSite(settings) : undefined;
  const target = isSite(settings) ? undefined : await openTarget(settings, meDir);
  const index = `${publicKey}/${INDEX}`;
  const next = fileAt(meDir, commit, index);
  if (next === undefined) throw new Error("the commit has no index");
  // Before the index is read, so that one that comes after it is noticed.
  const live = await site?.live();
  const elsewhere = () =>
    to === undefined
      ? new PublishedElsewhere(meDir, location)
      : new Error(`${location} has what was never published from here. Nothing was uploaded.`);
  // From the target itself: a CDN can have an old one. A site can be read only at its address.
  const reader = site === undefined ? target! : siteReader(site, location);
  const before = await reader.get(index);
  if (before !== undefined) {
    const from = to === undefined ? commitWith(meDir, index, before) : to.known(before);
    if (from === undefined || !isAhead(meDir, from, commit)) throw elsewhere();
  }
  if (to === undefined) {
    const other = await otherMemory(reader, meDir, publicKey);
    if (other !== undefined && !same(other, taken)) throw new OtherMemory(other);
  }

  const wanted = pathsOf(readIndex(next, publicKey));
  // The index does not name it, because nobody else reads it. It is the user's to get back on another computer.
  const memory = fileAt(meDir, commit, `${publicKey}/${MEMORY_FILE}`);
  if (memory !== undefined) {
    wanted.set(`${publicKey}/${MEMORY_FILE}`, createHash("sha256").update(memory).digest("hex"));
  }
  let warning: string | undefined;
  if (site === undefined) warning = await putEach(target!, meDir, publicKey, commit, { before, next, wanted });
  else {
    const sent = await replaceSite(site, meDir, publicKey, commit, wanted, async () => {
      if ((await site.live()) !== live) throw elsewhere();
    });
    warning = sent.warning;
    // Before the commit is noted as sent: after that, only this says that there is something left to do.
    const remote = to === undefined ? "origin" : to.remote;
    if (remote !== undefined) await noteOlderCopies(meDir, remote, warning === undefined ? undefined : sent.id);
  }
  if (to === undefined) await noteOnOrigin(meDir, commit);
  else if (to.remote !== undefined) await noteOn(meDir, to.remote, commit);
  return [warning, await publicProblem(location, index, next)].filter((w) => w !== undefined).join("\n") || undefined;
}

/**
 * Deletes the older versions that an earlier publish to the site of `remote`
 * left there, when it did. Returns a warning when some are still there.
 */
export async function dropLeft(meDir: string, remote: string): Promise<string | undefined> {
  const id = olderCopies(meDir, remote);
  if (id === undefined) return undefined;
  let warning: string | undefined;
  try {
    const settings = targetSettings(meDir, remote);
    warning = isSite(settings) ? await dropOlder(await openSite(settings), id) : undefined;
  } catch (e) {
    return notAsked(e);
  }
  if (warning === undefined) await noteOlderCopies(meDir, remote, undefined);
  return warning;
}

/** Brings the target from the index `before` to `next`, which names `wanted`. Returns a warning about what it leaves. */
async function putEach(
  target: Target,
  meDir: string,
  publicKey: string,
  commit: string,
  { before, next, wanted }: { before: Bytes | undefined; next: Bytes; wanted: ReadonlyMap<string, string> },
): Promise<string | undefined> {
  const index = `${publicKey}/${INDEX}`;
  const had = before === undefined ? new Map<string, string>() : pathsOf(readIndex(before, publicKey));
  const there = new Set(await target.list(publicKey));
  // An image is there by its name, also after an upload that was cut short.
  const isThere = ([file, hash]: readonly [string, string]) =>
    there.has(file) && (had.get(file) === hash || file.startsWith(`${publicKey}/files/`));
  const send = [...wanted].filter((each) => !isThere(each));
  const committed = committedFiles(meDir, publicKey, commit);
  for (let i = 0; i < send.length; i += BATCH) {
    const batch = send.slice(i, i + BATCH);
    const bytes = blobs(
      meDir,
      batch.flatMap(([file]) => committed.get(file) ?? []),
    );
    await atOnce(target.atOnce ?? AT_ONCE, batch, async ([file, hash]) => {
      const raw = bytes.get(committed.get(file) ?? "");
      if (raw === undefined || createHash("sha256").update(raw).digest("hex") !== hash) {
        throw new Error(`${file} is not what your index says. Publish again, which makes a new index.`);
      }
      await target.put(file, raw);
    });
  }
  if (!same(before, next)) await target.put(index, next);
  const strays = [...there].filter((file) => file !== index && !wanted.has(file));
  const left = strays.filter((file) => target.keeps?.(file) === true);
  await atOnce(
    target.atOnce ?? AT_ONCE,
    strays.filter((file) => !left.includes(file)),
    (file) => target.delete(file),
  );
  if (left.length === 0) return undefined;
  return `These are left where they are, since no tree has such a name: ${left.join(", ")}.`;
}

/** Each file that an index names, by its path from the top, with its SHA-256. */
const pathsOf = (index: Index): Map<string, string> =>
  new Map(indexedFiles(index).map(([file, hash]) => [`${index.author}/${file}`, hash]));

/** What is wrong when people do not get `index` at the public address. */
async function publicProblem(location: string, file: string, index: Bytes): Promise<string | undefined> {
  const url = `${filesAt(location) ?? ""}${file}`;
  const wait = "If this is new, or you just published, wait a few minutes: a CDN can keep an old copy for a while.";
  try {
    if (same(await fetchFile(url, MOST), index)) return undefined;
    return `Your files were uploaded, and people still get older ones at ${url}. ${wait}`;
  } catch (e) {
    return (
      `Your files were uploaded, and nobody can read them at ${url}: ${e instanceof Error ? e.message : String(e)}. ` +
      `Check that address, and that the place is public. ${wait}`
    );
  }
}
