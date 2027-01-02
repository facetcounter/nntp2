/**
 * The hosts where someone can share their bucket, and what the verbs and the
 * page both say of them. What is asked of each is in a file of its own beside
 * this one. Runs in a browser.
 */
export const GUEST_HOSTS = ["aws", "backblaze"] as const;
export type GuestHostName = (typeof GUEST_HOSTS)[number];
export const isGuestHost = (host: string): host is GuestHostName => (GUEST_HOSTS as readonly string[]).includes(host);

/** What people call each. */
export const GUEST_HOST_NAMES: Readonly<Record<GuestHostName, string>> = {
  aws: "Amazon S3",
  backblaze: "Backblaze B2",
};

/** A bucket that guests publish in. At Amazon it always has its region. Backblaze says it at a sign-in. */
export interface GuestBucket {
  readonly host: GuestHostName;
  readonly bucket: string;
  readonly region?: string;
}

/** The random name of the folder of a guest. */
export const FOLDER = /^[0-9a-f]{16}$/;

/** What the name of a bucket can be, at both hosts. */
export const BUCKET_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * What nntp2 calls the bucket that it makes at Backblaze. Everyone who reads a guest sees the name, so it says nothing of
 * who hosts.
 */
export const OWN_BUCKET = /^nntp2-guests-[0-9a-f]{12}$/;

/** What goes on at Backblaze when nntp2 no longer has a key there. */
export const LEFT_AT_BACKBLAZE =
  "The bucket, what your guests published and the keys of your guests stay at Backblaze. Their codes should go on " +
  "working, people go on reading what is there, and you go on paying for it. To end all of it, delete the account in " +
  "Backblaze's pages.";

/** What a key id of Amazon looks like. One that is typed in the box for a name would be remembered, and shown. */
export const AWS_KEY_ID = /^A[KS]IA[A-Z0-9]{16}$/;

/** The one that a bucket at `endpoint` is at, or undefined for any other host. */
export function guestHostAt(endpoint: string): GuestHostName | undefined {
  const { hostname } = new URL(endpoint);
  if (hostname.endsWith(".amazonaws.com")) return "aws";
  return hostname.endsWith(".backblazeb2.com") ? "backblaze" : undefined;
}
