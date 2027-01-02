/**
 * The bucket where the user hosted guests last, as their private memory has it:
 * one preference, whose value is JSON. It never holds a sign-in, only the name
 * of a profile of Amazon's tool. Runs in a browser.
 */
import { REGION } from "../connect/hosts.ts";
import { profileOf } from "../targets/target.ts";
import { BUCKET_NAME, type GuestBucket, isGuestHost } from "./hosts.ts";

/** The name of the preference. */
export const GUEST_BUCKET = "guest-bucket";

export interface Remembered {
  readonly at: GuestBucket;
  /** The profile that signed in, as `aws-profile:<profile>`. */
  readonly signIn?: string;
}

/** The value to keep. Only what is named here goes in it, and no sign-in but a profile at Amazon. */
export function rememberedText({ at: { host, bucket, region }, signIn }: Remembered): string {
  const isProfile = host === "aws" && signIn !== undefined && profileOf(signIn) !== undefined;
  return JSON.stringify({ host, bucket, region, ...(isProfile ? { signIn } : {}) });
}

/** The bucket in `text`, or undefined when there is none that the verbs of `guest` would take. */
export function rememberedIn(text: string | null | undefined): Remembered | undefined {
  let given: Record<string, unknown> | null;
  try {
    given = JSON.parse(text ?? "null") as Record<string, unknown> | null;
  } catch {
    return undefined;
  }
  const { host, bucket, region, signIn } = given ?? {};
  if (typeof host !== "string" || !isGuestHost(host)) return undefined;
  if (typeof bucket !== "string" || !BUCKET_NAME.test(bucket)) return undefined;
  const hasRegion = typeof region === "string" && REGION.test(region);
  if (!hasRegion && (host === "aws" || region !== undefined)) return undefined;
  const isProfile = host === "aws" && typeof signIn === "string" && profileOf(signIn) !== undefined;
  return { at: { host, bucket, ...(hasRegion ? { region } : {}) }, ...(isProfile ? { signIn } : {}) };
}
