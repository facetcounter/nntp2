/** What the page says of a bucket where the user hosts guests, in words. */
import { GUEST_HOST_NAMES, type GuestBucket } from "../../src/guests/hosts.ts";
import type { GuestChanges, RememberedBucket } from "../../src/guests/remembered.ts";
import { profileOf } from "../../src/targets/target.ts";
import { day } from "./common.tsx";

/** The host, the region, which sign-in it takes, and how many guests it has: `count`, or undefined when no host was asked. */
export function aboutBucket(
  { at, signIn }: Pick<RememberedBucket, "at" | "signIn">,
  count: number | undefined,
): string {
  const profile = signIn === undefined ? undefined : profileOf(signIn);
  return [
    GUEST_HOST_NAMES[at.host],
    at.region,
    profile === undefined ? "a pasted key" : `profile ${profile}`,
    count === undefined ? "guests not known yet" : count === 1 ? "1 guest" : `${count} guests`,
  ]
    .filter((one) => one !== undefined)
    .join(", ");
}

/** Names a bucket apart from one of the same name at the other host. */
export const placeOf = ({ host, bucket }: GuestBucket): string => `${bucket} at ${GUEST_HOST_NAMES[host]}`;

/** Who is new and who is gone, in one sentence that is whole. */
function comeAndGone(added: number, gone: number, date: string): string | false {
  if (added === 0 && gone === 0) return false;
  if (gone === 0) return added === 1 ? `1 guest is new since ${date}.` : `${added} guests are new since ${date}.`;
  if (added === 0) return gone === 1 ? `1 guest is gone since ${date}.` : `${gone} guests are gone since ${date}.`;
  if (added === 1) {
    return gone === 1
      ? `1 guest is new since ${date}, and 1 is gone.`
      : `1 guest is new since ${date}, and ${gone} are gone.`;
  }
  return gone === 1
    ? `${added} guests are new since ${date}, and 1 is gone.`
    : `${added} guests are new since ${date}, and ${gone} are gone.`;
}

/** What is different from what was remembered, in whole sentences. */
export function changesText({ since, added, gone, ended, renewed }: GuestChanges): string {
  const date = day(since);
  return [
    comeAndGone(added, gone, date),
    ended > 0 &&
      (ended === 1 ? `The code of 1 guest has ended since ${date}.` : `The codes of ${ended} guests have ended since ${date}.`), // prettier-ignore
    renewed > 0 &&
      (renewed === 1 ? `1 guest has a new code since ${date}.` : `${renewed} guests have new codes since ${date}.`),
  ]
    .filter((sentence) => sentence !== false)
    .join(" ");
}
