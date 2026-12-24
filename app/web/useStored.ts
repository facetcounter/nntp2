import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

/** What could not be written, by key, with null for one that was removed. It is lost when the page closes. */
const unwritten = new Map<string, string | null>();

// Naming `localStorage` throws when the browser blocks site storage, so each use of it is inside a `try`.
function read(key: string): string | null {
  const value = unwritten.get(key);
  if (value !== undefined) return value;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    unwritten.delete(key);
  } catch {
    unwritten.set(key, value);
  }
}

/**
 * What this browser keeps under `key`, or null, and a function that changes
 * it. Every component that uses the same key sees a change at once. When the
 * browser keeps nothing for this page, a change lasts until the page closes.
 */
export function useStored(key: string): readonly [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      // Another tab changed it.
      window.addEventListener("storage", changed);
      return () => {
        listeners.delete(changed);
        window.removeEventListener("storage", changed);
      };
    },
    () => read(key),
  );
  const set = (next: string | null) => {
    write(key, next);
    for (const changed of listeners) changed();
  };
  return [value, set];
}
