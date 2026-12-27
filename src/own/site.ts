/**
 * Publishing to a host that takes a whole site at once, as `src/deploys/` has
 * them: a commit of `me/` becomes a version of the site, and every older
 * version that nntp2 made is deleted, because a removed post is still in it.
 */
import { createHash } from "node:crypto";
import { atOnce } from "../atonce.ts";
import { givenUp, type SiteHost } from "../deploys/host.ts";
import { fetchFile, NotServed } from "../fetchfile.ts";
import { blobs, committedFiles } from "../git.ts";
import { filesAt } from "../staticaddress.ts";
import { mostOf } from "../staticcopy.ts";
import type { Target } from "../targets/target.ts";

/** The site has something that is not nntp2's, which a publish would take away. Nothing was changed. */
export class OtherSite extends Error {
  constructor(has: string, page: string) {
    super(
      `the site ${has}. A publish replaces the whole site, so nothing was changed. Use a site that has nothing else on it. ` +
        `If you need nothing of what is there, delete it at ${page} first.`,
    );
  }
}

/**
 * Throws `OtherSite` when a publish would take away what someone else put on
 * the site. `isOurs` tells by its path whether a file that people get is
 * nntp2's. While people get none of nntp2's versions, no other may be there: a
 * site that is turned off, or has only previews, shows nothing. Once they get
 * one, others may come beside it, and no publish deletes those.
 */
export async function refuseOtherSite(host: SiteHost, isOurs: (file: string) => boolean): Promise<void> {
  const files = (await host.shows()).filter((file) => !isOurs(file));
  if (files.length > 0) {
    const some = `${files.slice(0, 5).join(", ")}${files.length > 5 ? ", …" : ""}`;
    throw new OtherSite(`shows files that nntp2 did not put there: ${some}`, host.page);
  }
  const [live, versions] = [await host.live(), await host.versions()];
  if (versions.some(({ id, ours }) => ours && id === live)) return;
  const others = versions.filter(({ ours }) => !ours).length;
  if (others > 0 || live !== undefined) {
    throw new OtherSite(
      `has versions that nntp2 did not make (${Math.max(others, 1)}), also if it shows nothing`,
      host.page,
    );
  }
}

/** How many files are sent, or versions deleted, at once. */
const AT_ONCE = 4;
/** How many files are read from git at once. Each can be 8 MB. */
const BATCH = 20;

/** Reads a site as people do, at `location`: the host's own API gives no file. */
export function siteReader(host: SiteHost, location: string): Pick<Target, "top" | "get"> {
  return {
    top: async () => [...new Set((await host.shows()).map((file) => file.split("/")[0]!))],
    async get(file) {
      const url = `${filesAt(location) ?? ""}${file}`;
      try {
        return await fetchFile(url, mostOf(file));
      } catch (e) {
        if (!(e instanceof NotServed)) throw e;
        // "Not there" is said of a site that asks for a password too, and that one may have newer posts.
        if (!(await host.shows()).includes(file)) return undefined;
        throw new Error(`${host.name} has ${file}, and nobody can read it at ${url}: ${e.message}`, { cause: e });
      }
    },
  };
}

/**
 * Makes the tree of `publicKey` in `commit` the whole of the site. `wanted` is
 * what its index names, with the SHA-256 of each. Reads nothing from disk but
 * the commit. People get the old version until the new one is whole.
 * `stillThere` throws when people get another version by now than when the
 * index was read.
 *
 * Returns the id of the new version, with a warning when older ones are still
 * at the host.
 */
export async function replaceSite(
  host: SiteHost,
  meDir: string,
  publicKey: string,
  commit: string,
  wanted: ReadonlyMap<string, string>,
  stillThere: () => Promise<void>,
): Promise<{ readonly id: string; readonly warning: string | undefined }> {
  await refuseOtherSite(host, (file) => file.startsWith(`${publicKey}/`));

  const committed = committedFiles(meDir, publicKey, commit);
  const wrong = (file: string) =>
    new Error(`${file} is not what your index says. Publish again, which makes a new index.`);
  for (const file of wanted.keys()) if (!committed.has(file)) throw wrong(file);
  /** Reads `files` a few at a time. */
  async function eachOf(files: readonly string[], work: (file: string, raw: Uint8Array) => Promise<void>) {
    for (let i = 0; i < files.length; i += BATCH) {
      const batch = files.slice(i, i + BATCH);
      const bytes = blobs(
        meDir,
        batch.map((file) => committed.get(file)!),
      );
      await atOnce(AT_ONCE, batch, async (file) => {
        const raw = bytes.get(committed.get(file)!);
        if (raw === undefined) throw new Error(`could not read ${file} from your content repository`);
        await work(file, raw);
      });
    }
  }

  const hashes = new Map<string, string>();
  await eachOf([...committed.keys()], (file, raw) => {
    const says = wanted.get(file);
    if (says !== undefined && createHash("sha256").update(raw).digest("hex") !== says) throw wrong(file);
    hashes.set(file, host.pack(raw).hash);
    return Promise.resolve();
  });
  await stillThere();
  const version = await host.start(hashes);
  // Two files with the same bytes are sent once.
  const byHash = new Map([...hashes].map(([file, hash]) => [hash, file]));
  const send = version.needs.map((hash) => {
    const file = byHash.get(hash);
    if (file === undefined) throw new Error(`${host.name} asks for a file that was not in the list`);
    return file;
  });
  await eachOf([...new Set(send)], (file, raw) => host.send(version, file, host.pack(raw)));
  // Again, because sending can take minutes.
  await stillThere().catch(async (e: unknown) => {
    throw await givenUp(host, version.id, e);
  });
  await host.show(version);
  return { id: version.id, warning: await dropOlder(host, version.id) };
}

/** How every warning about them begins. */
export const OLDER_COPIES = "Older copies of your site are still at the host. Removed posts may be read there.";
const stillOlder = (where: string, why: unknown) =>
  `${OLDER_COPIES} Delete them ${where}. The next publish tries again too. (${why instanceof Error ? why.message : String(why)})`;

/**
 * Deletes every version that nntp2 made, but `id`, which was sent from here.
 * Deletes nothing when people get another one by then: that one may be newer,
 * from another computer. Returns a warning when one may be left.
 */
export async function dropOlder(host: SiteHost, id: string): Promise<string | undefined> {
  const problems: unknown[] = [];
  try {
    const ours = (await host.versions()).filter((one) => one.ours);
    const live = await host.live();
    const older = ours.filter((one) => one.id !== live);
    if (older.length === 0) return undefined;
    // One that cannot be deleted does not keep the rest.
    await atOnce(AT_ONCE, older, async (one) => {
      try {
        // Again for each, because another computer can publish in between.
        if ((await host.live()) !== id) throw new Error("the site shows another version than the one sent from here");
        await host.drop(one.id);
      } catch (e) {
        problems.push(e);
      }
    });
  } catch (e) {
    problems.push(e);
  }
  return problems.length === 0 ? undefined : stillOlder(`at ${host.page}`, problems[0]);
}

/** As `dropOlder` warns, when the host could not even be asked. */
export const notAsked = (e: unknown): string => stillOlder("at your host", e);
