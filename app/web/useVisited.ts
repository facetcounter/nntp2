import { useState } from "react";

/**
 * Everything that `now` has been, in the order it came up. What was open once
 * is then hidden and not taken out, so that what the user typed in it stays.
 */
export function useVisited(now: string | undefined): readonly string[] {
  const [visited, setVisited] = useState<readonly string[]>([]);
  if (now === undefined || visited.includes(now)) return visited;
  const next = [...visited, now];
  // React runs this component again at once, before it draws anything.
  setVisited(next);
  return next;
}
