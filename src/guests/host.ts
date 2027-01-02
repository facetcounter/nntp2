/**
 * What each host in this directory gives to the verbs of `guest`: the keys of
 * the people who publish in someone's bucket, and the files they have there.
 * The host is the only record of who they are. Node only.
 */
import type { PlaceCode } from "../placecode.ts";
import type { Listed, S3Key } from "../targets/s3.ts";
import type { BucketView } from "../views.ts";

/** Where every guest is in a bucket. */
export const GUESTS = "guests/";
/** What the names of a guest's files start with. `folder` is the random part. */
export const under = (folder: string): string => `${GUESTS}${folder}/`;

/** The sharer's own name for a guest. It is part of the name of the key at the host. */
export const LABEL = /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/;

/** What the key of a guest is called at the host. */
export const nameOf = (folder: string, label: string): string => `nntp2-guest-${folder}-${label}`;
/** The folder and the label in such a name, or undefined for any other. */
export function guestIn(name: string): { folder: string; label: string } | undefined {
  const [, folder, label] = /^nntp2-guest-([0-9a-f]{16})-(.+)$/.exec(name) ?? [];
  return folder === undefined || label === undefined ? undefined : { folder, label };
}

export interface GuestKey {
  readonly folder: string;
  readonly label: string;
  /** When it was made, as an ISO time, if the host says. */
  readonly made?: string;
}

/** A file, or a directory with `/` at the end. */
export interface GuestFile extends Listed {
  /** The one version of the file that this is, at a host that keeps several. */
  readonly version?: string;
  /** Whether it only says that the file is deleted, at a host that keeps the older versions. */
  readonly hidden?: true;
}

/** All of a code but the key, and whose bucket it is. */
export type GuestPlace = Omit<PlaceCode, "keyId" | "secret" | "by">;

/** What a host says of an account before a bucket is chosen. */
export interface GuestAccount {
  /** Asks the host who is signed in. Throws when nobody is. */
  who(): Promise<string>;
  /** The buckets that the sign-in can list, or undefined when it may not list them. */
  buckets(): Promise<readonly BucketView[] | undefined>;
}

export interface GuestHost {
  /** Asks the host who is signed in. Throws when nobody is. */
  who(): Promise<string>;
  /** Where the files of `folder` go, and the address that people read them at. */
  place(folder: string): Promise<GuestPlace>;
  /**
   * What the host says of a key that was made by hand for `folder`: why it reaches further than a guest may, and what
   * else the user should know. Nothing at a host that does not say.
   */
  reach(folder: string): Promise<{ readonly problem?: string; readonly note?: string }>;
  /** Whether the host says that anyone can read the bucket. Not there at a host where a file has to be read to find out. */
  isPublic?(): Promise<boolean>;
  /** The guests of this bucket who have a key, or the one of `folder`. */
  keys(folder?: string): Promise<GuestKey[]>;
  /** Makes a key that may list, read, write and delete in `folder`, and nothing else. Leaves none when it fails. */
  make(folder: string, label: string): Promise<S3Key>;
  /** Deletes every key of `folder`. None is no error. */
  stop(folder: string): Promise<void>;
  /** What is in the bucket under `start`, a page for each request. With `top`, no deeper than the next `/`. */
  files(start: string, top?: boolean): AsyncGenerator<readonly GuestFile[], void>;
  /** Deletes `files`, which `files` gave. */
  remove(files: readonly GuestFile[]): Promise<void>;
}
