/**
 * The private memory: what the app remembers about its user, sealed to them
 * alone in one signed file of their tree. See "Private memory" in
 * docs/format.md. `src/seal.ts` has the encryption, and `src/own/memory.ts` is
 * the one place that opens and changes the user's own. No Node code.
 */
import { isPrivateImageLimit, PRIVATE_IMAGE_BYTES } from "./image.ts";
import { type Bytes, type Identity, PUBLIC_KEY } from "./keys.ts";
import { type Encryption, MEMORY_FILE, memoryParts, openMemory, sealMemory } from "./seal.ts";
import {
  checkFormat,
  InvalidFile,
  MEMORY_TYPE,
  one,
  parseContent,
  signedBy,
  time,
  values,
  writeSigned,
} from "./signed.ts";
import type { Publishes } from "./views.ts";

/** Thrown for a memory that its user did not sign. It is never opened. */
export class NotTheirs extends InvalidFile {}

/**
 * What a memory holds: each part by its name, as it is in the JSON. A part that
 * this code does not know stays as it is. A map, because a name can be anything,
 * also `__proto__`.
 */
export type Parts = ReadonlyMap<string, unknown>;

export interface Memory {
  /** The time in the file, as it is written there. */
  readonly saved: string;
  readonly parts: Parts;
}

/** When a connection was fetched. */
export interface Fetched {
  /** The time of the last fetch that brought something. */
  readonly last: string;
  /** The time of the one before it. */
  readonly before?: string;
}

/** A choice, and when the user made it. */
export interface Chosen<Value> {
  readonly value: Value;
  /** A time as in `saved`. Of two computers' choices the later one holds. */
  readonly chosen: string;
}

/** What the user chose about publishing, on whichever computer. What they never chose is missing. */
export interface Publishing {
  readonly when?: Chosen<Publishes>;
  /** The most bytes that an image in a private post may take before it is sealed. */
  readonly privateImageBytes?: Chosen<number>;
}

/** The id of a group. */
export const GROUP_ID = /^[0-9a-f]{64}$/;

/** What each part that this code knows looks like, for a message that must not repeat what was given. */
export const PART_SHAPES = {
  preferences: "an object with a string for each name",
  stopped: "a list of group ids",
  fetched: "an object with, for each public key, the time `last` and perhaps the time `before`",
  opened: "an object with a time for each name",
  publishing: "an object with `when` and `privateImageBytes`, each with a `value` and the time `chosen`",
} as const;

/** The name of a part that this code knows. */
export type PartName = keyof typeof PART_SHAPES;

export const isPartName = (name: string): name is PartName => Object.hasOwn(PART_SHAPES, name);

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isTime(value: unknown): value is string {
  try {
    return typeof value === "string" && time(value, "time") === value;
  } catch {
    return false;
  }
}

function isFetched(value: unknown): value is Fetched {
  if (!isObject(value)) return false;
  const { last, before } = value as Record<string, unknown>;
  return isTime(last) && (before === undefined || isTime(before));
}

/** Whether `value` is a choice of something that `is` takes, or none at all. */
function isChosen(value: unknown, is: (chosen: unknown) => boolean): boolean {
  if (value === undefined) return true;
  if (!isObject(value)) return false;
  const { value: what, chosen } = value as Record<string, unknown>;
  return is(what) && typeof chosen === "string" && isSaved(chosen);
}

/** Whether `value` holds only choices that this code understands. One that it does not makes the whole part unclear. */
function isPublishing(value: object): boolean {
  const { when, privateImageBytes } = value as Record<string, unknown>;
  return (
    isChosen(when, (what) => what === "at-once" || what === "on-demand") &&
    isChosen(privateImageBytes, (bytes) => typeof bytes === "number" && isPrivateImageLimit(bytes))
  );
}

/** Whether `value` is what the part `name` has to be. An entry of `fetched` that is wrong is left out by itself. */
export function isPart(name: PartName, value: unknown): boolean {
  if (name === "stopped")
    return Array.isArray(value) && value.every((id) => typeof id === "string" && GROUP_ID.test(id));
  if (!isObject(value)) return false;
  if (name === "opened") return Object.values(value).every(isTime);
  if (name === "publishing") return isPublishing(value);
  return name === "fetched" || Object.values(value).every((each) => typeof each === "string");
}

/** Whether `value` can be written as the part `name`: as `isPart`, and each entry of `fetched` has to be right too. */
export function isWholePart(name: PartName, value: unknown): boolean {
  if (!isPart(name, value)) return false;
  if (name !== "fetched") return true;
  return Object.entries(value as object).every(
    ([publicKey, times]) =>
      PUBLIC_KEY.test(publicKey) &&
      isFetched(times) &&
      Object.keys(times).every((key) => key === "last" || key === "before"),
  );
}

/** The part `name`, or undefined when there is none, or it has the wrong shape. */
const part = (parts: Parts, name: PartName): unknown => {
  const value = parts.get(name);
  return isPart(name, value) ? value : undefined;
};

/** The id of each group that the user stopped reading. */
export const stoppedIn = (parts: Parts): ReadonlySet<string> => new Set((part(parts, "stopped") ?? []) as string[]);

/** When each connection was fetched, by public key. An entry that is no such thing is left out, and the others stay. */
export function fetchedIn(parts: Parts): ReadonlyMap<string, Fetched> {
  const found = new Map<string, Fetched>();
  for (const [publicKey, times] of Object.entries(part(parts, "fetched") ?? {})) {
    if (!PUBLIC_KEY.test(publicKey) || !isFetched(times)) continue;
    const { last, before } = times;
    found.set(publicKey, { last, ...(before === undefined ? {} : { before }) });
  }
  return found;
}

/** The preference called `name`, or undefined when there is none. */
export function preferenceIn(parts: Parts, name: string): string | undefined {
  const preferences = (part(parts, "preferences") ?? {}) as Readonly<Record<string, string>>;
  return Object.hasOwn(preferences, name) ? preferences[name] : undefined;
}

/** `parts` with `changes` to the preferences. Null takes one out. */
export function withPreferences(parts: Parts, changes: Readonly<Record<string, string | null>>): Parts {
  const entries = Object.entries({ ...(part(parts, "preferences") ?? {}), ...changes });
  return withPart(parts, "preferences", Object.fromEntries(entries.filter(([, value]) => value !== null)));
}

/** `parts` with `value` as the part `name`. */
export const withPart = (parts: Parts, name: PartName, value: unknown): Parts => new Map([...parts, [name, value]]);

/**
 * `parts` with a fetch that brought something at the time `at`, for each of
 * `publicKeys`. Other entries stay as they are, and so does one with a `last`
 * that is not before `at`: a fetch that began earlier can end later.
 */
export function withFetched(parts: Parts, publicKeys: readonly string[], at: string): Parts {
  const known = fetchedIn(parts);
  const entries = new Map<string, unknown>(Object.entries(part(parts, "fetched") ?? {}));
  for (const publicKey of publicKeys) {
    const before = known.get(publicKey)?.last;
    if (before !== undefined && Date.parse(before) >= Date.parse(at)) continue;
    entries.set(publicKey, { last: at, ...(before === undefined ? {} : { before }) });
  }
  return withPart(parts, "fetched", Object.fromEntries(entries));
}

/** `parts` without the times of `publicKey`, or `parts` itself when there are none. */
export function withoutFetched(parts: Parts, publicKey: string): Parts {
  const entries = Object.entries(part(parts, "fetched") ?? {});
  const left = entries.filter(([key]) => key !== publicKey);
  return left.length === entries.length ? parts : withPart(parts, "fetched", Object.fromEntries(left));
}

/** What the user chose about publishing. Nothing when the part has the wrong shape. */
export const publishingIn = (parts: Parts): Publishing => part(parts, "publishing") ?? {};

/** When what the user writes is published. Publishing cannot be undone, so with no clear choice nothing is published by itself. */
export const publishesIn = (parts: Parts): Publishes => publishingIn(parts).when?.value ?? "on-demand";

/** The most bytes of an image in a private post, as the user chose it, or what it is without a choice. */
export const privateImageBytesIn = (parts: Parts): number =>
  publishingIn(parts).privateImageBytes?.value ?? PRIVATE_IMAGE_BYTES;

/** `parts` with those of `choices` that are there. What else the part has stays, unless it has the wrong shape. */
export const withPublishing = (parts: Parts, choices: Publishing): Parts =>
  withPart(parts, "publishing", {
    ...publishingIn(parts),
    ...(choices.when === undefined ? {} : { when: choices.when }),
    ...(choices.privateImageBytes === undefined ? {} : { privateImageBytes: choices.privateImageBytes }),
  });

/**
 * The later of two computers' choices, or the only one. Of two with the same
 * time, as from before choices had one, `safer` says whether the first holds.
 */
function laterOf<Value>(
  one: Chosen<Value> | undefined,
  other: Chosen<Value> | undefined,
  safer: (one: Value, other: Value) => boolean,
): Chosen<Value> | undefined {
  if (one === undefined || other === undefined) return one ?? other;
  const by = Date.parse(one.chosen) - Date.parse(other.chosen);
  return by > 0 || (by === 0 && safer(one.value, other.value)) ? one : other;
}

/**
 * `kept`, one of the memories of two computers, with the later of each choice
 * in `one` and `other`, which are both of them. With equal times "on-demand"
 * holds, and the smaller limit. `kept` itself when neither has a choice.
 */
export function withLaterChoices(kept: Parts, one: Parts, other: Parts): Parts {
  const [a, b] = [publishingIn(one), publishingIn(other)];
  const when = laterOf(a.when, b.when, (value) => value === "on-demand");
  const privateImageBytes = laterOf(a.privateImageBytes, b.privateImageBytes, (x, y) => x <= y);
  if (when === undefined && privateImageBytes === undefined) return kept;
  return withPublishing(kept, {
    ...(when === undefined ? {} : { when }),
    ...(privateImageBytes === undefined ? {} : { privateImageBytes }),
  });
}

/** The parts as one object, but for those that this code knows and that have the wrong shape. */
export const memoryObject = (parts: Parts): Readonly<Record<string, unknown>> =>
  // `fromEntries` gives the object a member of its own for every name, also for `__proto__`.
  Object.fromEntries([...parts].filter(([name, value]) => !isPartName(name) || isPart(name, value)));

/** A time in UTC with at most three digits of a second: `saved` goes into a key, and one of any length cannot. */
const SAVED = /T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** The last time that a header can hold. No memory has a later one, because no save could then be later than it. */
export const LAST_TIME = Date.parse("9999-12-31T23:59:59.999Z");

/** Checks the `saved` header of a memory, and returns it unchanged. */
function savedTime(value: string): string {
  if (!SAVED.test(time(value, "saved"))) {
    throw new InvalidFile('"saved" is not a time in UTC with at most three digits of a second');
  }
  // `24:00:00` on the last day is one.
  if (Date.parse(value) > LAST_TIME) throw new InvalidFile('"saved" is after the last time there is');
  return value;
}

/**
 * Checks the memory in `raw`, stored at `file`, as far as anyone can without
 * the key that opens it. In this order: the signature, under `publicKey` and
 * whatever the file says, the path, the headers, and the sizes in the body.
 * Throws `NotTheirs` for one that they did not sign, `NewerFormat` for one of
 * theirs in a version still to come, and `InvalidFile` for any other.
 */
export async function checkMemory(
  raw: Bytes,
  file: string,
  publicKey: string,
): Promise<{ saved: string; body: Bytes }> {
  const signed = await signedBy(raw, publicKey);
  if (signed === undefined) throw new NotTheirs("it is not signed by you");
  if (file !== `${publicKey}/${MEMORY_FILE}`) throw new InvalidFile("a private memory is not stored there");
  const content = parseContent(signed);
  // Before the other headers: a newer version may have others.
  checkFormat(one(content, "nntp2"));
  if (one(content, "author") !== publicKey) throw new InvalidFile("it names another author than who signed it");
  if (one(content, "type") !== MEMORY_TYPE) throw new InvalidFile("its type is not that of a private memory");
  for (const header of ["id", "version", "updated"]) {
    if (values(content, header).length > 0) throw new InvalidFile(`a private memory has no "${header}" header`);
  }
  const saved = savedTime(one(content, "saved"));
  memoryParts(content.body);
  return { saved, body: content.body };
}

/** Checks and opens the memory of `publicKey`, the holder of `encryption`. Throws as `checkMemory` does. */
export async function readMemory(raw: Bytes, file: string, publicKey: string, encryption: Encryption): Promise<Memory> {
  const { saved, body } = await checkMemory(raw, file, publicKey);
  const text = await openMemory(publicKey, saved, body, encryption);
  if (text === undefined) throw new InvalidFile("it does not open with your key");
  return { saved, parts: parse(text) };
}

/** The parts in the JSON of a memory. What is wrong with it is said without any of it. */
function parse(text: Bytes): Parts {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(text));
  } catch {
    throw new InvalidFile("what it holds is not JSON in UTF-8");
  }
  if (!isObject(value)) throw new InvalidFile("what it holds is not a JSON object");
  return new Map(Object.entries(value));
}

/** Whether `value` is a time that `saved` can have. */
function isSaved(value: string): boolean {
  try {
    return savedTime(value) === value;
  } catch {
    return false;
  }
}

/** Seals and signs `memory`, with a new content key each time. Throws `MemoryFull` when it holds too much. */
export async function writeMemory(identity: Identity, { saved, parts }: Memory): Promise<Bytes> {
  savedTime(saved);
  const text = new TextEncoder().encode(JSON.stringify(Object.fromEntries(parts)));
  const headers = [
    { key: "saved", value: saved },
    { key: "type", value: MEMORY_TYPE },
  ];
  return writeSigned(identity, headers, await sealMemory(identity, saved, text));
}
