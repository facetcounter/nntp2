import { useEffect, useState } from "react";
import { keep, useKept } from "./useKept.ts";

/** How long "Not now" lasts, in milliseconds. */
export const DAY = 24 * 60 * 60_000;
/** How often it looks whether that is over. */
const LOOK = 60_000;

/**
 * "Not now" on a line about `things`, each named by a text with no line break.
 * It hides the line for a day, or until one more thing is there. It goes by
 * the time of day and not by the fetches, which a timer makes. This browser
 * notes it under `name`: the time, and then what was there, each on a line. It is not
 * in the private memory, because it is about what this computer showed.
 */
export function useNotNow(name: string, things: readonly string[]) {
  const [now, setNow] = useState(Date.now);
  const [time, ...noted] = (useKept(name) ?? "").split("\n");
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), LOOK);
    return () => clearInterval(clock);
  }, []);
  // Either way round: after the clock was set back it must not last longer.
  const recent = time !== "" && Math.abs(now - Number(time)) < DAY;
  return {
    hidden: recent && things.every((thing) => noted.includes(thing)),
    notNow: () => {
      setNow(Date.now());
      keep(name, [Date.now(), ...things].join("\n"));
    },
  };
}
