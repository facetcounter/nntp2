/**
 * Where the user publishes: whether a move to another address is going on,
 * whether the profile and the clone agree about it, and keeping the old place
 * up to date until the move ends. `move.ts` starts and ends one.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import {
  BEFORE_MOVE,
  beforeMove,
  fileAt,
  isAhead,
  peek,
  pushUrl,
  remoteUrl,
  sentTo,
  unpushed,
  upstreamCommit,
} from "../git.ts";
import { shellHere } from "../files.ts";
import { publicAddress, readingAddress, sameAddress } from "../githubaddress.ts";
import { type Profile, readProfile } from "../profile.ts";
import { addressWord, inTurnLines, shellWord } from "../shell.ts";
import type { PublishState } from "../views.ts";
import { PULL_LOSES, pullCommands } from "./memory.ts";
import { placeOf } from "./places/kind.ts";

/** An address of the user's own, to show. With no sign-in in it, whatever was typed into git's settings. */
const shown = (address: string): string => publicAddress(address) ?? readingAddress(address);

/** The address from before the move that is going on, or undefined when none is. No network. */
export function oldPlace(meDir: string): string | undefined {
  const from = beforeMove(meDir);
  // A move that was stopped before it changed `origin` has not begun.
  return from === undefined || from === remoteUrl(meDir) ? undefined : from;
}

/** The move that is going on, as a publish sees it, or undefined when none is. No network. */
export function movingNow(meDir: string): PublishState["moving"] {
  const from = oldPlace(meDir);
  if (from === undefined) return undefined;
  const there = sentTo(meDir, BEFORE_MOVE);
  const published = upstreamCommit(meDir);
  const behind = published !== undefined && (there === undefined || !isAhead(meDir, published, there));
  return { from: shown(from), to: shown(remoteUrl(meDir) ?? ""), behind };
}

/** Whether the old place has the profile that says where the user publishes now, as of the last push there. No network. */
export async function toldOldPlace(meDir: string, publicKey: string): Promise<boolean> {
  const there = sentTo(meDir, BEFORE_MOVE);
  const raw = there === undefined ? undefined : fileAt(meDir, there, `${publicKey}/profile.txt`);
  if (raw === undefined) return false;
  try {
    const { location } = await readProfile(raw, publicKey);
    return location !== undefined && sameAddress(location, remoteUrl(meDir) ?? "");
  } catch {
    return false;
  }
}

/**
 * What is wrong when the user's profile names another address than the one
 * this computer publishes to, or a move was stopped before it signed the new
 * one. People would be sent to a place that gets nothing. No network.
 */
export function wrongPlace(meDir: string, profile: Profile | undefined): string[] {
  const origin = remoteUrl(meDir);
  if (profile === undefined || origin === undefined) return [];
  const here = shown(origin);
  const move = `nntp2 repository move ${addressWord(here, shellHere())}`;
  if (profile.location === undefined) {
    return oldPlace(meDir) === undefined ? [] : [`Your move to ${here} was cut short. Finish it: "${move}"`];
  }
  if (sameAddress(profile.location, origin)) return [];
  return [
    `Your profile says that you publish at ${profile.location}, and this computer publishes to ${here}. ` +
      `If the first is right, as after a move on another computer, run these. ${PULL_LOSES}\n${pointAt(meDir, profile.publicKey, profile.location)}\n` +
      `If the second is right, run "${move}".`,
  ];
}

/** The commands that make the clone at `meDir` read and publish at `location`, and get what is there. */
function pointAt(meDir: string, publicKey: string, location: string): string {
  const shell = shellHere();
  const push = pushUrl(meDir) === undefined ? [] : ["git remote set-url --push origin <the address you push to there>"];
  return inTurnLines(
    [
      `cd ${shellWord(meDir, shell)}`,
      `git remote set-url origin ${addressWord(location, shell)}`,
      ...push,
      ...pullCommands(meDir, publicKey),
    ],
    shell,
  );
}

/** Whether a push failed with `message` because the host has commits that are not here. */
export const isBehind = (message: string): boolean => /\[rejected\]|fetch first|non-fast-forward/i.test(message);

/**
 * What to do when a push failed because the host has commits that are not
 * here, and the profile there says that the user moved: this is another
 * computer than the one they moved on. Undefined when it is not that. Reads
 * the user's own address.
 */
export async function movedAway(meDir: string, publicKey: string, message: string): Promise<string | undefined> {
  const origin = remoteUrl(meDir);
  if (origin === undefined || !isBehind(message)) return undefined;
  try {
    const found = await peek(origin, (name) => (name === publicKey ? `${publicKey}/profile.txt` : undefined));
    const raw = found.get(publicKey);
    const location = raw && (await readProfile(raw, publicKey)).location;
    if (location === undefined || sameAddress(location, origin)) return undefined;
    return `You moved to ${location} on another computer. Point this one there too, then publish again. ${PULL_LOSES}\n${pointAt(meDir, publicKey, location)}`;
  } catch {
    // What the push said is all that is known.
    return undefined;
  }
}

/**
 * Sends `tip` to the old place too, while a move is going on, once the new
 * place has it. Returns why it could not, or a warning. That is no failure of
 * the publish: the next one tries again.
 */
export async function publishOldPlace(meDir: string, publicKey: string, tip: string): Promise<string | undefined> {
  if (oldPlace(meDir) === undefined || unpushed(meDir, tip) > 0) return undefined;
  try {
    const old = placeOf(meDir, publicKey, BEFORE_MOVE);
    const there = old.sent();
    if (there !== undefined && isAhead(meDir, tip, there)) return await old.finish();
    return await old.send(tip);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
