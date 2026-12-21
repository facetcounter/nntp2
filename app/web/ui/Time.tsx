import { when } from "../common.tsx";

/** The time alone for today, and the day before it for any other. The year is there when it is not this one. */
export function shortTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = { hour: "numeric", minute: "2-digit" } as const;
  if (at.toDateString() === now.toDateString()) return at.toLocaleTimeString(undefined, time);
  const year = at.getFullYear() === now.getFullYear() ? {} : ({ year: "numeric" } as const);
  return at.toLocaleString(undefined, { ...year, month: "short", day: "numeric", ...time });
}

/** A moment, shown short, with the whole of it on hover. */
export function Time({ at }: { at: string }) {
  return (
    <time dateTime={at} title={when(at)}>
      {shortTime(at)}
    </time>
  );
}
