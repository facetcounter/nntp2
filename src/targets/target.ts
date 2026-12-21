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
  /** The name of the sign-in, which is part of the names of the two secrets. */
  readonly signIn: string;
  /** Whether each file is made public as it is put, for a host with no rule for the whole bucket. */
  readonly publicRead: boolean;
}

export type TargetSettings = DirectorySettings | S3Settings;

/** The settings as they are typed or kept. */
export interface GivenSettings {
  readonly directory?: string | undefined;
  readonly endpoint?: string | undefined;
  readonly region?: string | undefined;
  readonly bucket?: string | undefined;
  readonly prefix?: string | undefined;
  readonly signIn?: string | undefined;
  readonly publicRead?: boolean | undefined;
}

/** Settings that name no target. The message says what is wrong or missing. */
export class BadTarget extends Error {}

/** Checks the settings of a target. Throws `BadTarget`, and names those that are missing. */
export function targetFrom(given: GivenSettings): TargetSettings {
  const { directory, endpoint, region, bucket, prefix = "", signIn = "S3", publicRead = false } = given;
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
      "a static host needs to know where to put your files: directory, or for a bucket endpoint, region and bucket",
    );
  }
  if (missing.length > 0) throw new BadTarget(`these settings of the bucket are missing: ${missing.join(", ")}`);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(bucket!)) throw new BadTarget("that is not the name of a bucket");
  if (!/^[A-Za-z0-9-]+$/.test(region!)) throw new BadTarget("that is not the name of a region");
  if (!/^[A-Z][A-Z0-9_]*$/.test(signIn)) {
    throw new BadTarget('the name of a sign-in is capital letters, digits and "_", such as S3');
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
  };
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
    throw new BadTarget(
      'the endpoint is the host alone, such as "https://s3.example.com". The bucket is apart from it',
    );
  }
  return url.origin;
}
