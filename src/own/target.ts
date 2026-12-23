/**
 * Where the files of a user who publishes on a static host are put. Its
 * settings are in git's own for `me/`, beside the address of `origin` that they
 * belong to, and what signs in is in the environment.
 */
import { localSetting, setLocalSetting } from "../git.ts";
import { directoryTarget } from "../targets/directory.ts";
import { s3Target } from "../targets/s3.ts";
import { sftpTarget } from "../targets/sftp.ts";
import { BadTarget, type Target, targetFrom, type TargetSettings } from "../targets/target.ts";

/** The name in git's settings of one of `origin`'s. */
const named = (name: string) => `remote.origin.nntp2-${name}`;

/** Keeps `settings` with `origin` in the repository at `dir`, in place of any that are there. */
export async function keepTarget(dir: string, settings: TargetSettings): Promise<void> {
  const s3 = settings.kind === "s3" ? settings : undefined;
  const sftp = settings.kind === "sftp" ? settings : undefined;
  const all = {
    target: settings.kind,
    directory: settings.kind === "directory" ? settings.directory : undefined,
    endpoint: s3?.endpoint,
    region: s3?.region,
    bucket: s3?.bucket,
    prefix: s3?.prefix || undefined,
    "sign-in": s3?.signIn,
    "public-read": s3?.publicRead === true ? "acl" : undefined,
    host: sftp?.host,
    port: sftp === undefined || sftp.port === 22 ? undefined : String(sftp.port),
    user: sftp?.user,
    folder: sftp?.folder,
  };
  for (const [name, value] of Object.entries(all)) await setLocalSetting(dir, named(name), value);
}

/** The settings of the target of `origin`. Throws `BadTarget` when they are missing or name none. */
export function targetSettings(dir: string): TargetSettings {
  const get = (name: string) => localSetting(dir, named(name));
  return targetFrom({
    directory: get("directory"),
    endpoint: get("endpoint"),
    region: get("region"),
    bucket: get("bucket"),
    prefix: get("prefix"),
    signIn: get("sign-in"),
    publicRead: get("public-read") === "acl",
    host: get("host"),
    port: get("port"),
    user: get("user"),
    folder: get("folder"),
  });
}

/** The target that `settings` name. `meDir` is never in one. Throws `BadTarget` when it cannot be used. */
export async function openTarget(
  settings: TargetSettings,
  meDir: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Target> {
  if (settings.kind === "directory") return directoryTarget(settings.directory, meDir);
  // It signs in with the SSH key or the agent that `sftp` finds, and nothing from `env`.
  if (settings.kind === "sftp") return sftpTarget(settings);
  const names = [`NNTP2_${settings.signIn}_KEY_ID`, `NNTP2_${settings.signIn}_SECRET`] as const;
  const missing = names.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new BadTarget(
      `the sign-in for the bucket is missing: ${missing.join(" and ")}. ` +
        "Put it in .env, as .env.example says. If the app is running, start it again.",
    );
  }
  return s3Target(settings, { id: env[names[0]]!, secret: env[names[1]]! });
}
