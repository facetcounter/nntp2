/**
 * Where the files of a user who publishes on a static host are put. Its
 * settings are in git's own for `me/`, beside the address of `origin` that they
 * belong to, and what signs in is in the environment.
 */
import { howToSignIn, linesFor, SITE_HOSTS, signInOfSite } from "../destination.ts";
import { firebase } from "../deploys/firebase.ts";
import type { SiteHost } from "../deploys/host.ts";
import { localSetting, setLocalSetting } from "../git.ts";
import { keyOf } from "../signins.ts";
import { directoryTarget } from "../targets/directory.ts";
import { s3Target } from "../targets/s3.ts";
import { sharedTarget } from "../targets/shared.ts";
import { sftpTarget } from "../targets/sftp.ts";
import {
  BadTarget,
  type FileSettings,
  isSite,
  profileOf,
  type SiteSettings,
  siteFrom,
  type Target,
  targetFrom,
  type TargetSettings,
} from "../targets/target.ts";

/** The name in git's settings of one of `remote`'s. */
const named = (name: string, remote = "origin") => `remote.${remote}.nntp2-${name}`;

/** Whose bucket it is, when someone shares it: their `connection` line, or empty. */
const SHARED_BY = "shared-by";

/** Makes `remote` sign in with the key called `signIn` from now on, and changes nothing else of it. */
export const keepSignIn = (dir: string, remote: string, signIn: string): Promise<void> =>
  setLocalSetting(dir, named("sign-in", remote), signIn);

const OLDER = "older-copies";
/**
 * The id of the version that was sent to the site of `remote` when older ones
 * could not be deleted, or undefined when none is left. No network.
 */
export const olderCopies = (dir: string, remote?: string): string | undefined =>
  localSetting(dir, named(OLDER, remote));
export const noteOlderCopies = (dir: string, remote: string, id: string | undefined): Promise<void> =>
  setLocalSetting(dir, named(OLDER, remote), id);

/** Keeps `settings` with `origin` in the repository at `dir`, in place of any that are there. Undefined takes them out. */
export async function keepTarget(dir: string, settings: TargetSettings | undefined): Promise<void> {
  const s3 = settings?.kind === "s3" ? settings : undefined;
  const sftp = settings?.kind === "sftp" ? settings : undefined;
  const site = settings !== undefined && isSite(settings) ? settings : undefined;
  const all = {
    target: settings?.kind,
    directory: settings?.kind === "directory" ? settings.directory : undefined,
    endpoint: s3?.endpoint,
    region: s3?.region,
    bucket: s3?.bucket,
    prefix: s3?.prefix || undefined,
    "sign-in": (s3 ?? site)?.signIn,
    "public-read": s3?.publicRead === true ? "acl" : undefined,
    [SHARED_BY]: s3?.sharedBy,
    host: sftp?.host,
    port: sftp === undefined || sftp.port === 22 ? undefined : String(sftp.port),
    user: sftp?.user,
    folder: sftp?.folder,
    site: site?.site,
    // Of the place that was there before.
    [OLDER]: undefined,
  };
  for (const [name, value] of Object.entries(all)) await setLocalSetting(dir, named(name), value);
}

/** The settings of the target of `origin`, or of `remote`. Throws `BadTarget` when they are missing or name none. */
export function targetSettings(dir: string, remote = "origin"): TargetSettings {
  const get = (name: string) => localSetting(dir, named(name, remote));
  const kind = get("target");
  if (kind === "firebase") return siteFrom(get("site"), get("sign-in"));
  return targetFrom({
    directory: get("directory"),
    endpoint: get("endpoint"),
    region: get("region"),
    bucket: get("bucket"),
    prefix: get("prefix"),
    signIn: get("sign-in"),
    publicRead: get("public-read") === "acl",
    sharedBy: get(SHARED_BY),
    host: get("host"),
    port: get("port"),
    user: get("user"),
    folder: get("folder"),
  });
}

/** The names in `.env` of what signs in to the target of `settings`. None for a directory, a web server or a profile of another tool. */
export const signInNames = (settings: TargetSettings): readonly string[] =>
  settings.kind === "s3"
    ? profileOf(settings.signIn) === undefined
      ? linesFor({ name: settings.signIn })
      : []
    : isSite(settings)
      ? linesFor(signInOfSite(settings))
      : [];

/** What `env` has to sign in to a site with: the path of a key file. Throws `BadTarget` when there is none. */
export function siteSecret(
  settings: Pick<SiteSettings, "kind" | "signIn">,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const of = signInOfSite(settings);
  const line = linesFor(of)[0]!;
  const value = env[line];
  if (!value)
    throw new BadTarget(`the sign-in for ${SITE_HOSTS[settings.kind]} is missing: ${line}. ${howToSignIn(of)}`);
  return value;
}

/** The site that `settings` name, at its host. Throws `BadTarget` when nothing signs in to it. */
export async function openSite(settings: SiteSettings): Promise<SiteHost> {
  return firebase(settings.site, siteSecret(settings), settings.signIn);
}

/** The target that `settings` name. `meDir` is never in one. Throws `BadTarget` when it cannot be used. */
export async function openTarget(
  settings: FileSettings,
  meDir: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Target> {
  if (settings.kind === "directory") return directoryTarget(settings.directory, meDir);
  // It signs in with the SSH key or the agent that `sftp` finds, and nothing from `env`.
  if (settings.kind === "sftp") return sftpTarget(settings);
  const target = s3Target(settings, await keyOf(settings.signIn, env));
  return settings.sharedBy === undefined ? target : sharedTarget(target, settings.sharedBy);
}
