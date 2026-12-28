import { useEffect } from "react";
import { preferencesIn, useChangePreferences, useMemory, usePreferences, useStatus } from "./queries.ts";
import { forgetKept, keep, keptPreferences, LOOK, useKept } from "./useKept.ts";

/**
 * What the user chose under `key`, or null, and a function that changes it. It
 * is in their private memory, so it is theirs on every computer. A change shows
 * in every component at once, and goes back when it could not be saved.
 *
 * Before the user is set up there is no memory, and the browser keeps what they
 * choose until there is one.
 */
export function useStored(key: string): readonly [string | null, (value: string | null) => void] {
  const { data: status, isPending } = useStatus();
  const { data: memory } = useMemory();
  const preferences = usePreferences();
  const kept = useKept(key);
  const change = useChangePreferences();
  const ready = status?.stage === "ready";
  // Until a memory that can be used is read, only the look is taken from the browser. Something else that is left
  // there could turn off a question that the user has turned on again.
  const usable = memory !== undefined && memory.problem === undefined;
  const fromBrowser = usable || (LOOK as readonly string[]).includes(key) || !(ready || isPending);
  const value = preferences === undefined ? (fromBrowser ? kept : null) : (preferences.get(key) ?? null);
  return [value, (next) => (ready ? change({ changes: { [key]: next } }) : keep(key, next))];
}

/**
 * Keeps the browser and the memory in step, once for the whole page: sends what
 * the browser holds to a memory that has no preferences. From one that has, it
 * copies the look, and removes what else the browser holds: that is older, and
 * would count again if the memory were lost.
 */
export function useKeepInStep(): void {
  const { data: status } = useStatus();
  const { data: memory } = useMemory();
  const change = useChangePreferences();
  const publicKey = status?.stage === "ready" ? status.publicKey : undefined;
  useEffect(() => {
    // With a problem, sending would ask to replace the file, and nobody has chosen anything yet.
    if (publicKey === undefined || memory === undefined || memory.problem !== undefined) return;
    if (preferencesIn(memory) !== undefined || Object.keys(keptPreferences(publicKey)).length === 0) return;
    change({ changes: {} });
  }, [publicKey, memory, change]);
  useEffect(() => {
    // Not one that is being saved: it goes back when that fails, and the copy would not.
    const saved = memory && preferencesIn(memory);
    if (saved === undefined) return;
    for (const key of LOOK) keep(key, saved[key] ?? null);
    if (publicKey !== undefined) forgetKept(Object.keys(keptPreferences(publicKey)));
  }, [publicKey, memory]);
}
