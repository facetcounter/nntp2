/**
 * What the user chose about publishing: when what they write is published, and
 * how large an image in a private post may be. Both are in their private
 * memory, so they are the same on each of their computers, and the app and the
 * commands see the same ones. Nothing else reads or changes them.
 * Takes every path as an argument. See `src/config.ts` for where they are.
 */
import { exists } from "../files.ts";
import { isRepository } from "../git.ts";
import { LEAST_PRIVATE_IMAGE_BYTES, MAX_IMAGE_BYTES } from "../image.ts";
import type { Identity } from "../keys.ts";
import { type Parts, privateImageBytesIn, publishesIn, publishingIn, withPublishing } from "../memory.ts";
import { encryptionOf } from "../seal.ts";
import type { Publishes } from "../views.ts";
import { loadKeyFile } from "./keyfile.ts";
import {
  changeOwnMemory,
  choiceArrived,
  type MemoryProblem,
  type OwnMemory,
  readOwnMemory,
  savedAfter,
  withOldChoices,
} from "./memory.ts";

/** What holds for the user: what they chose, or what it is without a choice. */
export interface Choices {
  readonly publishes: Publishes;
  /** The most bytes that an image in a private post may take before it is sealed. A larger one is scaled down. */
  readonly privateImageBytes: number;
}

/** What holds when there is nothing to go by. */
export const NO_CHOICES: Choices = {
  publishes: publishesIn(new Map()),
  privateImageBytes: privateImageBytesIn(new Map()),
};

/**
 * What `identity` chose. Publishing cannot be undone, so whatever is unclear
 * counts as no choice, which publishes nothing by itself: no memory, one that
 * cannot be used, also when this process read a good one before, since another
 * process has not, or one that cannot be read at all. `memory show` says what
 * is wrong. Only of an `earlier` one is the later kept.
 *
 * Whoever was set up before `startAtOnce` was there, and never chose, has no
 * choice either, and is not switched.
 */
export async function choicesOf(meDir: string, identity: Identity): Promise<Choices> {
  if (!isRepository(meDir)) return NO_CHOICES;
  let memory: OwnMemory;
  try {
    memory = await readOwnMemory(meDir, identity.publicKey, await encryptionOf(identity));
  } catch {
    return NO_CHOICES;
  }
  const { parts, problem, missing } = memory;
  if (missing || (problem !== undefined && problem.kind !== "earlier")) return NO_CHOICES;
  const known = withOldChoices(meDir, parts);
  return { publishes: publishesIn(known), privateImageBytes: privateImageBytesIn(known) };
}

/** As `choicesOf`, for the holder of the key file, or without one. */
export const ownChoices = async (meDir: string, keyFile: string): Promise<Choices> =>
  (await exists(keyFile)) ? choicesOf(meDir, await loadKeyFile(keyFile)) : NO_CHOICES;

/** A choice was not kept, because the memory cannot be used. Nothing was changed. */
export class ChoiceNotKept extends Error {}

/** Why it was not, and what to do. */
const notKept = (problem: MemoryProblem | undefined): string =>
  problem?.why === undefined
    ? `nothing was changed. ${problem?.text ?? "Your private memory cannot be used."}`
    : `nothing was changed, because your private memory cannot be used: ${problem.why}. Replace it first: ` +
      '"nntp2 memory set" asks to, and so does another choice under "Settings", such as the theme.';

/**
 * Keeps what is given of the two, for each computer of the user. Asks nothing:
 * `repository set` does first. Throws `ChoiceNotKept` when the memory cannot be
 * used, and never replaces it.
 */
export async function setChoices(meDir: string, identity: Identity, choices: Partial<Choices>): Promise<void> {
  const { written, problem } = await changeOwnMemory(meDir, identity, (parts) => withChoices(parts, choices));
  if (!written) throw new ChoiceNotKept(notKept(problem));
  // The user knows what they chose last.
  if (choices.publishes !== undefined) choiceArrived(meDir, identity.publicKey);
}

function withChoices(parts: Parts, { publishes, privateImageBytes }: Partial<Choices>): Parts {
  const known = publishingIn(parts);
  return withPublishing(parts, {
    ...(publishes === undefined ? {} : { when: { value: publishes, chosen: savedAfter(known.when?.chosen) } }),
    ...(privateImageBytes === undefined
      ? {}
      : { privateImageBytes: { value: privateImageBytes, chosen: savedAfter(known.privateImageBytes?.chosen) } }),
  });
}

/**
 * What someone new starts at: publishing at once. Call it as their first
 * profile is made. Leaves a choice that is there, and a memory that cannot be used.
 */
export async function startAtOnce(meDir: string, identity: Identity): Promise<void> {
  await changeOwnMemory(meDir, identity, (parts) =>
    publishingIn(parts).when === undefined ? withChoices(parts, { publishes: "at-once" }) : parts,
  );
}

/** What the limits of that limit are, for a message. */
export const PRIVATE_IMAGE_LIMITS = `a whole number from ${LEAST_PRIVATE_IMAGE_BYTES} to ${MAX_IMAGE_BYTES}`;
