/**
 * The words for each step of `trust`, which says how far the owner of a
 * profile knows and trusts a connection. The file holds only the number, so
 * these words can be improved or translated with no change to the format. A
 * new word must not change what a number means: people have signed them.
 * Each sentence is whole for each step, so that it can be translated. Runs in
 * a browser.
 */
import type { Trust } from "./profile.ts";

export const STEPS: readonly Trust[] = [1, 2, 3, 4, 5];

/** What the user chooses, about someone they follow. */
export const TO_CHOOSE: Readonly<Record<Trust, string>> = {
  1: "I know them slightly",
  2: "I know them casually",
  3: "I know them solidly",
  4: "I know them well",
  5: "I have known and trusted them for a long time",
};

/** The choice of saying nothing, which is no low step. */
export const NOT_SAID = "Not said";

/** The step in one or two words, for a column. */
export const SHORT: Readonly<Record<Trust, string>> = {
  1: "Slightly",
  2: "Casually",
  3: "Solidly",
  4: "Well",
  5: "Long trusted",
};

/** What `who` says about someone else. */
export const knowsThem = (who: string, trust: Trust): string =>
  ({
    1: `${who} knows them slightly.`,
    2: `${who} knows them casually.`,
    3: `${who} knows them solidly.`,
    4: `${who} knows them well.`,
    5: `${who} has known and trusted them for a long time.`,
  })[trust];

/** What `who` says about the user. */
export const knowsYou = (who: string, trust: Trust): string =>
  ({
    1: `${who} knows you slightly.`,
    2: `${who} knows you casually.`,
    3: `${who} knows you solidly.`,
    4: `${who} knows you well.`,
    5: `${who} has known and trusted you for a long time.`,
  })[trust];

/** Since when the user has followed `who`. `since` is a day, as the page writes it. */
export const youFollowedSince = (who: string, since: string): string => `You have followed ${who} since ${since}.`;

/** Since when `who` has followed the user. */
export const followedYouSince = (who: string, since: string): string => `${who} has followed you since ${since}.`;

/** Whether `who` follows the user, when since when is not known. */
export const followsYou = (who: string, follows: boolean): string =>
  follows ? `${who} follows you.` : `${who} does not follow you.`;

/** Since when `who` has followed someone else. */
export const followedThemSince = (who: string, since: string): string => `${who} has followed them since ${since}.`;
