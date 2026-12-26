/** How the app's screens write a moment. */
export function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

/**
 * When something is that has a start, and maybe an end, such as "Saturday 9
 * January, 10:00 – 12:00": the day is there twice only when it ends on
 * another. The year is there when it is not this one.
 */
export function during(starts: string, ends?: string, now = new Date()): string {
  const [from, to] = [new Date(starts), new Date(ends ?? starts)];
  const isThisYear = [from, to].every((at) => at.getFullYear() === now.getFullYear());
  const format = new Intl.DateTimeFormat(undefined, {
    ...(isThisYear ? {} : { year: "numeric" }),
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return ends === undefined ? format.format(from) : format.formatRange(from, to);
}

/** The day of a moment, with no time, in the zone and the language of the browser. */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: "long" });
}
