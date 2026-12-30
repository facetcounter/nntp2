/**
 * The user's own choices for this computer: when what they write is published,
 * and how large an image in a private post may be. They are in git's settings
 * for the content repository, so they are never published, and the app and the
 * commands see the same ones.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { localSetting, setLocalSetting } from "../git.ts";
import { isPrivateImageLimit, LEAST_PRIVATE_IMAGE_BYTES, MAX_IMAGE_BYTES, PRIVATE_IMAGE_BYTES } from "../image.ts";
import type { Publishes } from "../views.ts";
import { changing } from "./lock.ts";

const SETTING = "nntp2.publish";
const AT_ONCE: Publishes = "at-once";

/**
 * What the user chose. Anything but "at-once" is the choice that publishes
 * nothing by itself, also nothing at all: whoever was set up before
 * `startAtOnce` was there has no setting, and one who chose to press "Publish"
 * then has none either. Publishing cannot be undone, so neither is switched.
 */
export const publishesWhen = (meDir: string): Publishes =>
  localSetting(meDir, SETTING) === AT_ONCE ? AT_ONCE : "on-demand";

/** Keeps the choice. Checks nothing: `repository set` asks first. */
export const setPublishesWhen = (meDir: string, when: Publishes): Promise<void> =>
  changing(meDir, () => setLocalSetting(meDir, SETTING, when));

/** What someone new starts at: publishing at once. Call it as their first profile is made. Leaves a choice that is there. */
export const startAtOnce = (meDir: string): Promise<void> =>
  changing(meDir, async () => {
    if (localSetting(meDir, SETTING) === undefined) await setLocalSetting(meDir, SETTING, AT_ONCE);
  });

const IMAGE_SETTING = "nntp2.privateImageBytes";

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
