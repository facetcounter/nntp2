import { LONG, minutesOf, SHORT } from "./fetchTimer.ts";
import { useStored } from "./useStored.ts";

/**
 * The minutes between fetches that the app makes by itself: `short` while the
 * user uses it, and `long` once that long has passed with no activity. Each has
 * a function that changes it. With `never` it makes none, and the two say nothing.
 */
export function useFetchIntervals() {
  const [short, keepShort] = useStored("fetch-short");
  const [long, keepLong] = useStored("fetch-long");
  const [never, keepNever] = useStored("fetch-never");
  return {
    short: minutesOf(SHORT, short),
    long: minutesOf(LONG, long),
    never: never === "yes",
    setShort: (minutes: (typeof SHORT)[number]) => keepShort(minutes === SHORT[0] ? null : String(minutes)),
    setNever: (to: boolean) => keepNever(to ? "yes" : null),
    setLong: (minutes: (typeof LONG)[number]) => keepLong(minutes === LONG[0] ? null : String(minutes)),
  };
}
