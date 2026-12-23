/**
 * What the command and the app both say about moving to another address. Words
 * only, so that a page can use it.
 */
import type { Left } from "./views.ts";

const listOf = (names: readonly string[]): string => new Intl.ListFormat("en").format(names);

/** What a move does, said before one. */
export const MOVE_NOTE =
  "This copies everything you have published to the new place, and signs your new address into your profile, which is public. " +
  "From then on what you publish goes to both places, so nobody who reads you at the old one misses anything. " +
  "That goes on until you stop publishing to the old place.";

/** Said once a move has ended, with what is left at the old place when that is known. */
export function oldPlaceNote(left?: Left): string {
  const note = "Leave the old place as it is. People who have not fetched since you moved find you through it.";
  if (left?.costs !== true) return note;
  const signIn =
    left.signIn.length === 0
      ? ""
      : ` Its sign-in is still in .env, and nothing uses it now: you may delete the lines ${listOf(left.signIn)}.`;
  return `${note} It may cost money to keep, and taking it away loses only those people.${signIn}`;
}

/** Beside the connections who still read the user at the old place. */
export const OTHERS_NOTE = "Only your connections are listed. Others may read you there too.";

/** Over the feed, about connections who moved. */
export const hasMoved = (names: readonly string[]): string =>
  names.length === 1
    ? `${names[0]} has moved, and will stop publishing where you read them.`
    : `${listOf(names)} have moved, and will stop publishing where you read them.`;

/** Asked before a move ends while someone would lose the user, or undefined when nobody is known to. */
export function finishQuestion(told: boolean, stillThere: readonly string[]): string | undefined {
  const reasons = [
    ...(told ? [] : ["Your old place never got your new address, so the people who read you there are not told."]),
    ...(stillThere.length === 0 ? [] : [`Of your connections, these still read you there: ${listOf(stillThere)}.`]),
  ];
  return reasons.length === 0 ? undefined : `${reasons.join(" ")} Stop publishing there anyway?`;
}

/** The post that asks people to read the user at the new address. */
export const reminder = (publicKey: string, from: string, to: string): string => `I publish somewhere else now:

\`${to}\`

Please read me there. I will stop publishing at the old place, \`${from}\`.

In nntp2, press "Fetch", then "Read them there" beside my name on the page "Connections". Or run:

\`\`\`
nntp2 connection pull
nntp2 connection move ${publicKey}
\`\`\`

If yours does not say that I moved, update nntp2 first.
`;
