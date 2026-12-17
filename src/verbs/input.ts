/** The checks that the input of several verbs needs. Each throws `Refused`. */
import type { Trust } from "../profile.ts";
import { ID, parseRef, type Ref, VERSION } from "../ref.ts";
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

/** The `ref` of the user's own content: a reference, or one without its public key. */
export function ownRefField(given: unknown): OwnRef {
  const [id = "", version, ...rest] = (stringField(given, "ref") ?? "").split("/");
  if (ID.test(id) && rest.length === 0) {
    if (version === undefined) return { id };
    if (VERSION.test(version) && Number.isSafeInteger(Number(version))) return { id, version: Number(version) };
  }
  const ref = parseRef(stringField(given, "ref") ?? "");
  if (ref === undefined) throw new Refused('"ref" must be [<public key>/]<contentid>[/<version>]');
  return ref;
}

/** The input of a verb that takes none. */
export const nothing = (): void => undefined;
