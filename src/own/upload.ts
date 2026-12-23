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
import { filesAt } from "../staticaddress.ts";
import { MOST } from "../staticcopy.ts";
import type { TargetSettings } from "../targets/target.ts";
import { openTarget, targetSettings } from "./target.ts";

/** The target has what was never here. Nothing was uploaded. */
export class PublishedElsewhere extends Error {
  constructor(meDir: string, location: string) {
    super(
      "Your content was published from another computer since. Nothing was uploaded.\n" +
        `To get what is there, move ${meDir} to another place, run "nntp2 repository init ${location}" with the same ` +
        `options as before, and copy your key file from the old one. What you did not publish is in the old one.`,
    );
  }
}

/** How many files are sent at once. */
const AT_ONCE = 4;
/** How many files are read from git at once. Each can be 5 MB. */
const BATCH = 20;

const same = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean =>
  a !== undefined && b !== undefined && Buffer.from(a).equals(b);

/**
 * The commit of `me/` whose index is `there`: the one that was last published,
 * or one that was never known to arrive, which a publish that was cut short can
 * have sent. Undefined when it is none of these.
 */
function commitWith(meDir: string, index: string, there: Bytes): string | undefined {
  const known = upstreamCommit(meDir);
  if (known !== undefined && same(fileAt(meDir, known, index), there)) return known;
  return neverSent(meDir).find((commit) => same(fileAt(meDir, commit, index), there));
}

/**
 * The commit whose index is on the target, or undefined when there is none
 * there. All that this one names arrived. Throws `PublishedElsewhere` when it
 * is of no commit that this computer sent.
 */
export async function uploadedCommit(meDir: string, publicKey: string): Promise<string | undefined> {
  const index = `${publicKey}/${INDEX}`;
  const there = await (await openTarget(targetSettings(meDir), meDir)).get(index);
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
 * other bytes, then the index, and then deletes what the index does not name.
 * In this order the index never names a file that is not there. Nothing is
 * read from disk, and nothing outside `<public key>/` is touched. When it is
 * cut short, the next one does the rest.
 *
 * Returns a warning when people do not get the new index at the public address.
 */
export async function upload(
  meDir: string,
  publicKey: string,
  commit: string,
  to?: UploadTo,
): Promise<string | undefined> {
  const location = to?.location ?? remoteUrl(meDir) ?? "";
  const target = await openTarget(to?.settings ?? targetSettings(meDir), meDir);
  const index = `${publicKey}/${INDEX}`;
  const next = fileAt(meDir, commit, index);
  if (next === undefined) throw new Error("the commit has no index");
  // From the target itself: a CDN can have an old one.
  const before = await target.get(index);
  if (before !== undefined) {
    const from = to === undefined ? commitWith(meDir, index, before) : to.known(before);
    if (from === undefined || !isAhead(meDir, from, commit)) {
      if (to !== undefined)
        throw new Error(`${location} has what was never published from here. Nothing was uploaded.`);
      throw new PublishedElsewhere(meDir, location);
    }
  }

  const wanted = pathsOf(readIndex(next, publicKey));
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
  if (to === undefined) await noteOnOrigin(meDir, commit);
  else if (to.remote !== undefined) await noteOn(meDir, to.remote, commit);
  const kept =
    left.length === 0 ? [] : [`These are left where they are, since no tree has such a name: ${left.join(", ")}.`];
  return [...kept, await publicProblem(location, index, next)].filter((w) => w !== undefined).join("\n") || undefined;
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
