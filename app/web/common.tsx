/** How the app's screens write a moment. */
export function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

/** The day of a moment, with no time, in the zone and the language of the browser. */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: "long" });
}
