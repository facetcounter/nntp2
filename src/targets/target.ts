/**
 * A target: where the files of a user who publishes on a static host are put.
 * It is not where people read them, which is the `files+https` address. What
 * this has are the settings that say which target it is. Runs in a browser.
 */
import type { Bytes } from "../keys.ts";

/** Every path is relative to the target, with `/` between its parts. */
export interface Target {
  /** The names at the top: the files, and the directories with no `/`. */
  top(): Promise<string[]>;
  /** The path of every file under the directory `under`. None when it is not there. */
  list(under: string): Promise<string[]>;
  /** The bytes of a file, or undefined when it is not there. */
  get(file: string): Promise<Bytes | undefined>;
  /** Puts a file in place whole, over one that is there. */
  put(file: string, bytes: Bytes): Promise<void>;
  /** Deletes a file. One that is not there is no error. */
  delete(file: string): Promise<void>;
  /** How many puts or deletes to start at once, for a target that does many in one go. */
  readonly atOnce?: number;
  /** Whether a file that the index does not name is left where it is: one that no tree has, beside a website. */
  keeps?(file: string): boolean;
}

export interface DirectorySettings {
  readonly kind: "directory";
  /** An absolute path. */
  readonly directory: string;
}

export interface S3Settings {
  readonly kind: "s3";
  /** The address of the service, with no bucket in it. */
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  /** What the name of every file in the bucket starts with: empty, or ending with `/`. */
  readonly prefix: string;
  /** The name of the sign-in: part of the names of the two secrets in `.env`, or `aws-profile:<profile>`. */
  readonly signIn: string;
  /** Whether each file is made public as it is put, for a host with no rule for the whole bucket. */
  readonly publicRead: boolean;
  /**
   * There when someone else shares the bucket: their whole `connection` line, or empty when that is not known. Only
   * `repository join` sets it.
   */
  readonly sharedBy?: string;
}

/** A folder on a web server, reached with the `sftp` program and an SSH key. */
export interface SftpSettings {
  readonly kind: "sftp";
  /** A host name or an IP address, as `sftpHost` checks it. */
  readonly host: string;
  readonly port: number;
  /** As `sftpUser` checks it. */
  readonly user: string;
  /** The folder on the server that the public address shows, as `sftpPath` checks it, with no `/` at the end. */
  readonly folder: string;
}

/** A site at a host that takes all of it at once, as `src/deploys/` has them. No `Target` is made of one. */
export interface SiteSettings {
  readonly kind: "firebase";
  /** The host's id of the site. */
  readonly site: string;
  /** The name of the sign-in, which is part of the name of its line. */
  readonly signIn: string;
}

/** Where files are put one by one. */
export type FileSettings = DirectorySettings | S3Settings | SftpSettings;
export type TargetSettings = FileSettings | SiteSettings;

export const isSite = (settings: TargetSettings): settings is SiteSettings => settings.kind === "firebase";

/** The settings as they are typed or kept. */
export interface GivenSettings {
  readonly directory?: string | undefined;
  readonly endpoint?: string | undefined;
  readonly region?: string | undefined;
  readonly bucket?: string | undefined;
  readonly prefix?: string | undefined;
  readonly signIn?: string | undefined;
  readonly publicRead?: boolean | undefined;
  readonly sharedBy?: string | undefined;
  readonly host?: string | undefined;
  readonly port?: string | undefined;
  readonly user?: string | undefined;
  readonly folder?: string | undefined;
}

/** What the name of a sign-in starts with when it is a profile of Amazon's command-line tool, and is not in `.env`. */
export const AWS_PROFILE = "aws-profile:";

/** The profile that the sign-in `name` is, or undefined for one that is in `.env`. */
export function profileOf(name: string): string | undefined {
  const profile = name.startsWith(AWS_PROFILE) ? name.slice(AWS_PROFILE.length) : "";
  return /^[A-Za-z0-9_.@+/-]+$/.test(profile) ? profile : undefined;
}

/** Settings that name no target. The message says what is wrong or missing. */
export class BadTarget extends Error {}

/** Checks the settings of a target. Throws `BadTarget`, and names those that are missing. */
export function targetFrom(given: GivenSettings): FileSettings {
  const { directory, endpoint, region, bucket, prefix = "", signIn = "S3", publicRead = false } = given;
  const sftp = { host: given.host, user: given.user, folder: given.folder };
  if ([...Object.values(sftp), given.port].some((v) => v !== undefined)) {
    if (
      directory !== undefined ||
      [endpoint, region, bucket, given.prefix, given.signIn].some((v) => v !== undefined) ||
      publicRead
    ) {
      throw new BadTarget("give a folder, a bucket or a web server to put the files on, and only one");
    }
    return sftpFrom(sftp, given.port);
  }
  const s3 = { endpoint, region, bucket };
  const forS3 = Object.values({ ...s3, prefix: given.prefix, signIn: given.signIn }).some((v) => v !== undefined);
  if (directory !== undefined) {
    if (forS3 || publicRead) throw new BadTarget("give a directory or a bucket to put the files in, and not both");
    // `C:\` and `\\server\share` too.
    if (!/^(\/|[a-z]:[\\/]|\\\\)/i.test(directory)) {
      throw new BadTarget(`the directory must be a whole path, and ${JSON.stringify(directory)} is not`);
    }
    return { kind: "directory", directory };
  }
  const missing = Object.entries(s3).flatMap(([name, value]) => (value === undefined ? [name] : []));
  if (missing.length === 3) {
    throw new BadTarget(
      "a static host needs to know where to put your files: directory, for a bucket endpoint, region and bucket, or for a web server host, user and folder",
    );
  }
  if (missing.length > 0) throw new BadTarget(`these settings of the bucket are missing: ${missing.join(", ")}`);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(bucket!)) throw new BadTarget("that is not the name of a bucket");
  if (!/^[A-Za-z0-9-]+$/.test(region!)) throw new BadTarget("that is not the name of a region");
  if (!/^[A-Z][A-Z0-9_]*$/.test(signIn) && profileOf(signIn) === undefined) {
    throw new BadTarget(
      'the name of a sign-in is capital letters, digits and "_", such as S3, or aws-profile:<profile>',
    );
  }
  if (/[\p{Cc}\\]/u.test(prefix) || prefix.split("/").some((part) => part === "." || part === "..")) {
    throw new BadTarget("that prefix cannot be part of an address");
  }
  const parts = prefix.split("/").filter((part) => part !== "");
  return {
    kind: "s3",
    endpoint: endpointFrom(endpoint!),
    region: region!,
    bucket: bucket!,
    prefix: parts.map((part) => `${part}/`).join(""),
    signIn,
    publicRead,
    ...(given.sharedBy === undefined ? {} : { sharedBy: given.sharedBy }),
  };
}

/** Checks the settings of a site, as they are kept. */
export function siteFrom(site = "", signIn = ""): SiteSettings {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(site))
    throw new BadTarget("the setting that says which site is yours is missing");
  return { kind: "firebase", site, signIn: siteSignIn(signIn) };
}

/** Checks the name of a sign-in for a site. `FIREBASE` is used when none is given. */
export function siteSignIn(name = ""): string {
  const signIn = name || "FIREBASE";
  if (!/^[A-Z][A-Z0-9_]*$/.test(signIn)) {
    throw new BadTarget('the name of a sign-in is capital letters, digits and "_", such as FIREBASE');
  }
  return signIn;
}

/** The address of the service, with no `/` at the end. */
function endpointFrom(text: string): string {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new BadTarget("the endpoint is an address that starts with https://");
  }
  // One on this computer can do without, such as a server that someone tries things on.
  const here = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(here && url.protocol === "http:")) {
    throw new BadTarget("the endpoint is an address that starts with https://");
  }
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || url.pathname !== "/") {
    throw new BadTarget(`the endpoint is the service's address alone, with no bucket in it: ${url.origin}`);
  }
  return url.origin;
}

function sftpFrom(
  given: { host?: string | undefined; user?: string | undefined; folder?: string | undefined },
  port = "22",
): SftpSettings {
  const missing = Object.entries(given).flatMap(([name, value]) => (value === undefined ? [name] : []));
  if (missing.length > 0) throw new BadTarget(`these settings of the web server are missing: ${missing.join(", ")}`);
  const { host, user, folder } = given as { host: string; user: string; folder: string };
  if (!sftpHost(host)) throw new BadTarget("the host is a name such as example.com, or an IP address");
  if (!sftpUser(user)) {
    throw new BadTarget('the user is letters, digits, ".", "_" or "-", and does not start with "-"');
  }
  if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) throw new BadTarget("the port is a number, such as 22");
  // A folder of "/" or "." would be the whole server, or all of the user's home.
  const trimmed = folder.replace(/\/+$/, "");
  if (!sftpPath(trimmed) || trimmed === "." || trimmed === "") {
    throw new BadTarget(
      'the folder is a path on the server, such as example.com/nntp2, of letters, digits, ".", "_", "-" and "/"',
    );
  }
  return { kind: "sftp", host, port: Number(port), user, folder: trimmed };
}

const LABEL = "[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?";

/** Whether `text` is a host name, an IPv4 address or an IPv6 one. Nothing that `sftp` could read as an option. */
export function sftpHost(text: string): boolean {
  if (text.length > 253) return false;
  return new RegExp(`^${LABEL}(?:\\.${LABEL})*$`).test(text) || (/^[0-9A-Fa-f:.]+$/.test(text) && text.includes(":"));
}

/** Whether `text` can be the user that `sftp` signs in as. */
export function sftpUser(text: string): boolean {
  return /^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$/.test(text);
}

/**
 * Whether `text` is a path that can be sent to `sftp` in quotes, as it is.
 * Refuses a quote, a backslash, a space, a newline, a pattern such as `*`, a
 * part that is `..`, and a start of `-`.
 */
export function sftpPath(text: string): boolean {
  return /^[A-Za-z0-9._/][A-Za-z0-9._/-]*$/.test(text) && !text.split("/").includes("..");
}
