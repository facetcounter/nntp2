/** The checks that the input of several verbs needs. Each throws `Refused`. */
import type { Trust } from "../profile.ts";
import { ID, parseRef, type Ref, VERSION } from "../ref.ts";
import { isTag } from "../tags.ts";
import { Refused } from "./verb.ts";

/** The longest text of a post, a reply or an edit, in characters. */
export const MAX_TEXT = 64 * 1024;

/** One field of a plain object, or undefined if it is absent. */
export function field(given: unknown, name: string): unknown {
  if (typeof given !== "object" || given === null) throw new Refused("the input must be an object");
  return (given as Record<string, unknown>)[name];
}

/** Refuses an input with any field but `names`, so that one with no effect is not taken without a word. */
export function onlyFields(given: unknown, ...names: string[]): void {
  if (typeof given !== "object" || given === null) throw new Refused("the input must be an object");
  const unknown = Object.keys(given).find((name) => !names.includes(name));
  if (unknown !== undefined) throw new Refused(`"${unknown}" is not a field this takes`);
}

/** A field that is a string, or undefined if it is absent. */
export function stringField(given: unknown, name: string): string | undefined {
  const value = field(given, name);
  if (value !== undefined && typeof value !== "string") throw new Refused(`"${name}" must be a string`);
  return value;
}

/** A string field without the spaces around it, or undefined if that leaves nothing. */
export function trimmedField(given: unknown, name: string): string | undefined {
  return stringField(given, name)?.trim() || undefined;
}

/** The `title`, without the spaces around it. It may be empty. */
export function titleField(given: unknown): string | undefined {
  const title = stringField(given, "title")?.trim();
  if (title !== undefined && /[\r\n]/.test(title)) throw new Refused("a title is one line");
  return title;
}

/** The `text`, which must say something unless `mayBeEmpty`. */
export function textField(given: unknown, mayBeEmpty = false): string {
  const text = stringField(given, "text") ?? "";
  if (text.trim() === "" && !mayBeEmpty) throw new Refused("the text is empty. Write something.");
  if (text.length > MAX_TEXT) throw new Refused(`the text is longer than ${MAX_TEXT} characters`);
  return text;
}

/** A field that is `true` or `false`. Absent is `false`. */
export function flagField(given: unknown, name: string): boolean {
  const value = field(given, name) ?? false;
  if (typeof value !== "boolean") throw new Refused(`"${name}" must be true or false`);
  return value;
}

/** A field that is true or false, also as text, which is what a query string has. Absent is false. */
export function yesField(given: unknown, name: string): boolean {
  const value = field(given, name) ?? false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new Refused(`"${name}" must be true or false`);
}

/** The `tag` that a list is narrowed to, without its `#`, or undefined if it is absent. */
export function tagField(given: unknown): string | undefined {
  const tag = stringField(given, "tag");
  if (tag !== undefined && !isTag(tag)) {
    throw new Refused("a tag is 1 to 64 lowercase letters, digits and hyphens, without its #");
  }
  return tag;
}

/** A time with its zone, and its day apart. An hour of 24 would be the next day, so it is none. */
const TYPED_TIME = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * A time that someone gave, as it is written in a header: in UTC, to the
 * second. It has to say its zone: this computer's is not always that of the
 * user, and nothing would show the mistake before it is signed.
 */
export function timeOf(text: string | undefined, name: string): string {
  const day = TYPED_TIME.exec(text ?? "")?.[1];
  const at = day === undefined ? NaN : Date.parse(text!);
  if (Number.isNaN(at)) {
    throw new Refused(`"${name}" must be a time with its zone, such as 2027-01-03T23:59:59Z in UTC`);
  }
  // `Date` takes 30 February for 2 March.
  if (!new Date(`${day}T00:00:00Z`).toISOString().startsWith(day!)) {
    throw new Refused(`"${name}" is on a day that does not exist: ${day}`);
  }
  const utc = new Date(at).toISOString().replace(/\.\d+Z$/, "Z");
  // An offset can lead out of the years that a header can hold.
  if (!/^\d{4}-/.test(utc)) throw new Refused(`"${name}" must be in a year of four digits`);
  return utc;
}

/** As `timeOf`, for a time that has to be later than now. */
export function laterTime(text: string | undefined, name: string): string {
  const time = timeOf(text, name);
  if (!(Date.parse(time) > Date.now())) throw new Refused(`"${name}" has to be later than now`);
  return time;
}

/** The `trust`: a whole number from 1 to 5, or undefined if it is absent. `null` too, when `mayBeNull`. */
export function trustField(given: unknown, mayBeNull: true): Trust | null | undefined;
export function trustField(given: unknown): Trust | undefined;
export function trustField(given: unknown, mayBeNull = false): Trust | null | undefined {
  const value = field(given, "trust");
  if (value === undefined || (value === null && mayBeNull)) return value;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new Refused(`"trust" must be a whole number from 1 to 5${mayBeNull ? ", or null to take it out" : ""}`);
  }
  return value as Trust;
}

/** The `ref`: content, whoever wrote it. */
export function refField(given: unknown): Ref {
  const ref = parseRef(stringField(given, "ref") ?? "");
  if (ref === undefined) throw new Refused('"ref" must be <public key>/<contentid>[/<version>]');
  return ref;
}

/** Content that should be the user's own. `author` is there only if they gave it. */
export interface OwnRef {
  readonly author?: string;
  readonly id: string;
  readonly version?: number;
}

/** The `ref` of the user's own content, or the field `name`: a reference, or one without its public key. */
export function ownRefField(given: unknown, name = "ref"): OwnRef {
  const [id = "", version, ...rest] = (stringField(given, name) ?? "").split("/");
  if (ID.test(id) && rest.length === 0) {
    if (version === undefined) return { id };
    if (VERSION.test(version) && Number.isSafeInteger(Number(version))) return { id, version: Number(version) };
  }
  const ref = parseRef(stringField(given, name) ?? "");
  if (ref === undefined) throw new Refused(`"${name}" must be [<public key>/]<contentid>[/<version>]`);
  return ref;
}

/** The input of a verb that takes none. */
export const nothing = (): void => undefined;
