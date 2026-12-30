import { useEffect, useRef } from "react";
import { onActivity } from "./activity.ts";
import { fetchDue, isIdle, TICK } from "./fetchTimer.ts";
import {
  useAtOnce,
  useConnectionsBusy,
  useFetchAll,
  useFetchStarts,
  useMemory,
  usePublishing,
  useStatus,
} from "./queries.ts";
import { useFetchIntervals } from "./useFetchIntervals.ts";
import { useLatest } from "./useLatest.ts";

/**
 * Fetches every so often while the user publishes at once, unless they chose
 * that it never does, for the whole page: more often while they use it than once they have left it alone.
 */
export function useFetchTimer(): void {
  const ready = useStatus().data?.stage === "ready";
  const { short, long, never } = useFetchIntervals();
  const on = useAtOnce() && ready && !never;
  // Until the memory is read, nobody knows whether they chose never.
  const known = useMemory().data !== undefined;
  const { mutate: fetchAll } = useFetchAll();
  const connectionsBusy = useConnectionsBusy();
  const publishing = usePublishing();
  const latest = useLatest({ fetchAll, busy: !known || connectionsBusy || publishing, short, long });
  const fetched = useRef<number>(undefined);
  useFetchStarts(() => (fetched.current = Date.now()));

  useEffect(() => {
    if (!on) return;
    let active = Date.now();
    const look = () => {
      const { fetchAll, busy, short, long } = latest.current;
      const now = Date.now();
      // A clock that was set back: the wait for the slower pace starts again.
      active = Math.min(active, now);
      if (!busy && fetchDue({ now, active, fetched: fetched.current, short, long })) fetchAll({ looksEvery: long });
    };
    const touched = () => {
      const now = Date.now();
      const wasIdle = isIdle({ now, active, long: latest.current.long });
      active = now;
      // Back after a while: what is due by the short interval does not wait for the clock.
      if (wasIdle) look();
    };

    const clock = setInterval(look, TICK);
    const stop = onActivity(touched);
    return () => {
      clearInterval(clock);
      stop();
    };
  }, [on, latest]);
}
