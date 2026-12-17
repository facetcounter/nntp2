/**
 * When what the user writes is published: their own choice, for this computer.
 * It is in git's settings for the content repository, so it is never published,
 * and the app and the commands see the same one.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { localSetting, setLocalSetting } from "../git.ts";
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
