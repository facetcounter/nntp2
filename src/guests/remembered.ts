/**
 * The buckets where the user hosts guests, with the guests that each had when
 * its host was asked last, as their private memory has them: one preference,
 * whose value is JSON. It never holds a key id, a secret or a code, and of a
 * sign-in only the name of a profile of Amazon's tool, at Amazon. Runs in a browser.
 */
import { REGION } from "../connect/hosts.ts";
import { profileOf } from "../targets/target.ts";
import type { GuestView } from "../views.ts";
import { BUCKET_NAME, FOLDER, type GuestBucket, isGuestHost } from "./hosts.ts";

/** The name of the preference. */
export const GUEST_BUCKETS = "guest-buckets";
/** The one before it, which held one bucket and no guests. It is read while there is no other, and the first write takes it out. */
export const GUEST_BUCKET = "guest-bucket";

/** A guest as the host listed them. `label` and `made` are missing where it gave none. */
export type RememberedGuest = Pick<GuestView, "folder" | "label" | "made">;

export interface RememberedBucket {
  readonly at: GuestBucket;
  /** The profile that signed in last, as `aws-profile:<profile>`. At Amazon alone. */
  readonly signIn?: string;
  /** When the host last listed the guests, as an ISO time. Absent when it never did. */
  readonly asked?: string;
  readonly guests: readonly RememberedGuest[];
}

/** What tells one bucket from another. */
export const bucketKey = ({ host, bucket }: GuestBucket): string => `${host}/${bucket}`;

/** At Backblaze no profile signs in, so one that is there is passed over, and the next write leaves it out. */
const isProfile = (host: string, signIn: unknown): signIn is string =>
  host === "aws" && typeof signIn === "string" && profileOf(signIn) !== undefined;
const isTime = (given: unknown): given is string =>
  typeof given === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(given) && !Number.isNaN(Date.parse(given));
const isObject = (given: unknown): given is Record<string, unknown> => typeof given === "object" && given !== null;

/** The value to keep. Only what is named here goes in it, and no sign-in but the name of a profile. */
export function bucketsText(buckets: readonly RememberedBucket[]): string {
  return JSON.stringify(
    buckets.map(({ at: { host, bucket, region }, signIn, asked, guests }) => ({
      host,
      bucket,
      region,
      ...(isProfile(host, signIn) ? { signIn } : {}),
      asked,
      guests: guests.map(({ folder, label, made }) => ({ folder, label, made })),
    })),
  );
}

function guestFrom(given: unknown): RememberedGuest | undefined {
  if (!isObject(given)) return undefined;
  const { folder, label, made } = given;
  if (typeof folder !== "string" || !FOLDER.test(folder)) return undefined;
  if (label !== undefined && (typeof label !== "string" || label === "")) return undefined;
  if (made !== undefined && !isTime(made)) return undefined;
  return { folder, ...(label === undefined ? {} : { label }), ...(made === undefined ? {} : { made }) };
}

/** The bucket in `given`, or undefined when it is none that the verbs of `guest` would take. */
function bucketFrom(given: unknown): RememberedBucket | undefined {
  if (!isObject(given)) return undefined;
  const { host, bucket, region, signIn, asked, guests } = given;
  if (typeof host !== "string" || !isGuestHost(host)) return undefined;
  if (typeof bucket !== "string" || !BUCKET_NAME.test(bucket)) return undefined;
  const hasRegion = typeof region === "string" && REGION.test(region);
  if (!hasRegion && (host === "aws" || region !== undefined)) return undefined;
  return {
    at: { host, bucket, ...(hasRegion ? { region } : {}) },
    ...(isProfile(host, signIn) ? { signIn } : {}),
    ...(isTime(asked) ? { asked } : {}),
    guests: firstOfEach(wellFormed(guests, guestFrom), ({ folder }) => folder),
  };
}

const wellFormed = <T>(given: unknown, from: (one: unknown) => T | undefined): T[] =>
  (Array.isArray(given) ? given : []).map(from).filter((one) => one !== undefined);

const firstOfEach = <T>(all: readonly T[], keyOf: (one: T) => string): T[] =>
  [...new Map(all.toReversed().map((one) => [keyOf(one), one])).values()].toReversed();

function parsed(text: string | null | undefined): unknown {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return undefined;
  }
}

/** The buckets in the two preferences, in the order that they were added. Leaves out what is not well formed, and keeps the rest. */
export function bucketsIn(text: string | null | undefined, older?: string | null): readonly RememberedBucket[] {
  const given = text === null || text === undefined ? [parsed(older)] : parsed(text);
  return firstOfEach(wellFormed(given, bucketFrom), ({ at }) => bucketKey(at));
}

export const bucketAt = (buckets: readonly RememberedBucket[], at: GuestBucket): RememberedBucket | undefined =>
  buckets.find((one) => bucketKey(one.at) === bucketKey(at));

/** `buckets` with `next` in the place of the same bucket, or at the end. A region that it lacks stays as it was. */
export function withBucket(buckets: readonly RememberedBucket[], next: RememberedBucket): readonly RememberedBucket[] {
  const before = bucketAt(buckets, next.at);
  if (before === undefined) return [...buckets, next];
  const whole = { ...next, at: { ...before.at, ...next.at } };
  return buckets.map((one) => (one === before ? whole : one));
}

export const withoutBucket = (buckets: readonly RememberedBucket[], at: GuestBucket): readonly RememberedBucket[] =>
  buckets.filter((one) => bucketKey(one.at) !== bucketKey(at));

/** How many guests differ between what was remembered and what the host lists. */
export interface GuestChanges {
  /** When the host was asked before, as an ISO time. */
  readonly since: string;
  readonly added: number;
  readonly gone: number;
  /** Folders that are still there, and have no code any more. */
  readonly ended: number;
  /** Folders that were there, and have another code. */
  readonly renewed: number;
}

/** What is different in `now`, or undefined when nothing is, or when the host was never asked before. */
export function guestChanges(
  { asked, guests }: RememberedBucket,
  now: readonly RememberedGuest[],
): GuestChanges | undefined {
  if (asked === undefined) return undefined;
  const before = new Map(guests.map((guest) => [guest.folder, guest]));
  const folders = new Set(now.map(({ folder }) => folder));
  const counts = { added: 0, gone: guests.filter(({ folder }) => !folders.has(folder)).length, ended: 0, renewed: 0 };
  for (const { folder, label, made } of now) {
    const was = before.get(folder);
    if (was === undefined) counts.added++;
    else if (label === undefined) counts.ended += was.label === undefined ? 0 : 1;
    // A code that was just made is remembered with no time, until the host is asked again.
    else if (was.label !== label || (was.made !== undefined && made !== undefined && was.made !== made))
      counts.renewed++;
  }
  return Object.values(counts).every((count) => count === 0) ? undefined : { since: asked, ...counts };
}
