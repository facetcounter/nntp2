/**
 * The user's own choices for this computer: when what they write is published,
 * and how large an image in a private post may be. They are in git's settings
 * for the content repository, so they are never published, and the app and the
 * commands see the same ones.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { localSetting, setLocalSetting } from "../git.ts";
import { MAX_IMAGE_BYTES } from "../image.ts";
import type { Publishes } from "../views.ts";
import { changing } from "./lock.ts";

const SETTING = "nntp2.publish";
const AT_ONCE: Publishes = "at-once";

/** What the user chose. Anything but "at-once" is the choice that publishes nothing by itself. */
export const publishesWhen = (meDir: string): Publishes =>
  localSetting(meDir, SETTING) === AT_ONCE ? AT_ONCE : "on-demand";

/** Keeps the choice. Checks nothing: `repository set` asks first. */
export const setPublishesWhen = (meDir: string, when: Publishes): Promise<void> =>
  changing(meDir, () => setLocalSetting(meDir, SETTING, when === AT_ONCE ? when : undefined));

const IMAGE_SETTING = "nntp2.privateImageBytes";
/** The most bytes of an image in a private post, when the user chose nothing. */
export const PRIVATE_IMAGE_BYTES = 500_000;
/** The least that they can choose. A smaller image makes no smaller sealed file. */
const LEAST_PRIVATE_IMAGE_BYTES = 262_144;

/** Whether `bytes` can be the limit for an image in a private post. */
export const isPrivateImageLimit = (bytes: number): boolean =>
  Number.isInteger(bytes) && bytes >= LEAST_PRIVATE_IMAGE_BYTES && bytes <= MAX_IMAGE_BYTES;

/** What the limits of that limit are, for a message. */
export const PRIVATE_IMAGE_LIMITS = `a whole number from ${LEAST_PRIVATE_IMAGE_BYTES} to ${MAX_IMAGE_BYTES}`;

/** The most bytes that an image in a private post may take before it is sealed. A larger one is scaled down. */
export function privateImageBytes(meDir: string): number {
  const text = localSetting(meDir, IMAGE_SETTING) ?? "";
  // Only digits: `Number` also takes 1e6 and an empty text.
  const bytes = /^\d+$/.test(text) ? Number(text) : NaN;
  return isPrivateImageLimit(bytes) ? bytes : PRIVATE_IMAGE_BYTES;
}

/** Keeps that limit. Checks nothing: `repository set` does first. */
export const setPrivateImageBytes = (meDir: string, bytes: number): Promise<void> =>
  changing(meDir, () =>
    setLocalSetting(meDir, IMAGE_SETTING, bytes === PRIVATE_IMAGE_BYTES ? undefined : String(bytes)),
  );
