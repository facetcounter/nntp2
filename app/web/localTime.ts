/** Times as a `datetime-local` box has them: in the page's time zone, and with no zone in the text. */

/** A time from such a box, in UTC to the second. Undefined with none chosen, and for one that no header can hold. */
export const utcOf = (local: string): string | undefined => {
  const at = new Date(local);
  if (local === "" || Number.isNaN(at.getTime())) return undefined;
  const utc = at.toISOString().replace(/\.\d+Z$/, "Z");
  return /^\d{4}-/.test(utc) ? utc : undefined;
};

/** The last time that such a box should take, for its `max`. Without it a browser takes years of six digits. */
export const LATEST = "9999-12-31T23:59";

/** What is wrong with a time that was chosen and that `utcOf` cannot give. It must never pass for none. */
export const unreadable = (local: string): string | undefined =>
  local !== "" && utcOf(local) === undefined ? "Choose a date with a year of four digits." : undefined;

/** A moment as such a box takes it, to the minute. */
export function localOf(iso: string): string {
  const at = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  const day = `${String(at.getFullYear()).padStart(4, "0")}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  return `${day}T${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** What a box for a time says under it, so that nobody has to guess whose time it is. */
export const zoneNote = (): string =>
  `In the time zone of this browser, ${new Intl.DateTimeFormat().resolvedOptions().timeZone}. Each reader sees it in their own.`;
