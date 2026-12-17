/**
 * The `connection` line of a profile as text someone copies, pastes and
 * edits: `connection: key=<public key> type=pull location=<git URL>`. See
 * "Connections" in docs/format.md. Runs in a browser.
 *
 * While someone is typing, a line can be incomplete or wrong, so reading one
 * field never fails. `lineProblem` says what is wrong with the whole line.
 */
import { PUBLIC_KEY } from "./keys.ts";
import { type Connection, FIELD_NAME, FIELDS, formatConnection, HANDLE, TYPE } from "./profile.ts";

const HEADER = "connection:";

/** The whole line, as it occurs in `profile.txt`. */
export function formatConnectionLine(c: Connection): string {
  return `${HEADER} ${formatConnection(c)}`;
}

/** One field of a line, or "" if the line does not have it. */
export function lineField(line: string, name: string): string {
  return parts(line).fields.find(([n]) => n === name)?.[1] ?? "";
}

/**
 * The line with one field changed, or taken out when `value` is empty. Keeps
 * every other field, in the order the format writes them, and adds
 * `type=pull` when there is no type. Returns "" when only a type is left.
 */
export function setLineField(line: string, name: string, value: string): string {
  const fields = new Map<string, string>();
  for (const [n, v] of parts(line).fields) if (!fields.has(n)) fields.set(n, v);
  // A value holds no spaces: they separate the fields.
  const clean = value.replace(/\s+/g, "");
  if (clean === "") fields.delete(name);
  else fields.set(name, clean);
  if (!fields.has("type")) fields.set("type", "pull");
  if (fields.size === 1) return "";
  const names = [...FIELDS.filter((n) => fields.has(n)), ...[...fields.keys()].filter((n) => !FIELDS.includes(n))];
  return `${HEADER} ${names.map((n) => `${n}=${fields.get(n)!}`).join(" ")}`;
}

/**
 * The line with no `trust` field, and otherwise as it was typed. How well
 * someone knows a connection is only ever what they chose, so text that is
 * pasted or typed never sets it: a line that someone sends with `trust=5` in
 * it would otherwise speak for the reader.
 */
export function withoutTrust(line: string): string {
  const field = /(^|\s)trust=\S*/g;
  return field.test(line)
    ? line
        .replace(field, "$1")
        .replace(/[ \t]{2,}/g, " ")
        .trimEnd()
    : line;
}

/**
 * What is wrong with a line, or undefined. A field that is not there yet is
 * not a problem: the key is optional when adding a connection.
 */
export function lineProblem(line: string): string | undefined {
  const { fields, stray } = parts(line);
  if (stray !== undefined)
    return `${JSON.stringify(stray)} is not a field. A connection line is made of name=value fields.`;
  const seen = new Set<string>();
  for (const [name, value] of fields) {
    if (seen.has(name)) return `"${name}" is there twice.`;
    seen.add(name);
    if (value === "") return `"${name}" has no value.`;
    if (name === "key" && !PUBLIC_KEY.test(value)) return "The public key must be 64 lowercase hex characters.";
    if (name === "type" && !TYPE.test(value)) return "The type must be lowercase letters, digits and hyphens.";
    if ((name === "handle" || name === "alias") && !HANDLE.test(value)) {
      return `The ${name === "alias" ? "display name, alias," : name} must be 1 to 64 letters, digits, ".", "_" or "-", and start with a letter or digit.`;
    }
  }
  return undefined;
}

/** Splits a line, with or without `connection:`, into fields and the first thing that is not one. */
function parts(line: string): { fields: [string, string][]; stray: string | undefined } {
  let text = line.trim();
  if (text.startsWith(HEADER)) text = text.slice(HEADER.length);
  const fields: [string, string][] = [];
  let stray: string | undefined;
  for (const part of text.split(/\s+/)) {
    if (part === "") continue;
    const eq = part.indexOf("=");
    if (eq > 0 && FIELD_NAME.test(part.slice(0, eq))) fields.push([part.slice(0, eq), part.slice(eq + 1)]);
    else stray ??= part;
  }
  return { fields, stray };
}
