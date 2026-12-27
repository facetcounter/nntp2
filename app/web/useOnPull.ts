import { useStored } from "./useStored.ts";

/** What pulling the page down at its top does. */
export type OnPull = "ask" | "fetch" | "nothing";

/** What a pull does, and a function that changes it. Kept in this browser. It asks until the user says otherwise. */
export function useOnPull(): readonly [OnPull, (to: OnPull) => void] {
  const [kept, keep] = useStored("on-pull");
  return [kept === "fetch" || kept === "nothing" ? kept : "ask", (to) => keep(to === "ask" ? null : to)];
}
