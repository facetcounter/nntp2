/**
 * What this browser keeps by itself. The user's choices are in their private
 * memory, which `useStored` reads. Here is a copy of the look, so that the page
 * has its colours before the server has answered, what was chosen before there
 * was a memory to put it in, and what is about this computer alone.
 */
import { useSyncExternalStore } from "react";

/** The preferences that the browser has a copy of. A theme tells nobody anything, and no other may be added. */
export const LOOK = ["look", "light-theme", "dark-theme"] as const;

/** Every other name that a browser can hold from before there was a memory, but for those of one identity below. */
const OTHERS = [
  "on-pull",
  "return-sends",
  "slash-key",
  "told-about-ghosts",
  "links.explainFetch",
  "told-about-acknowledging",
  "told-about-messaging",
];
/** Each of these is followed by a public key and a branch. */
const FOR_IDENTITY = ["publish-without-asking", "publish-private-without-asking"];

const listeners = new Set<() => void>();
const tell = () => {
  for (const changed of listeners) changed();
};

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

/** Keeps `value`, or nothing when it is null. When the browser cannot, it lasts until the page closes. */
export function keep(key: string, value: string | null): void {
  if (read(key) === value) return;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    unwritten.delete(key);
  } catch {
    unwritten.set(key, value);
  }
  tell();
}

function allKeys(): string[] {
  try {
    return Object.keys(localStorage);
  } catch {
    return [];
  }
}

/** The preferences of `publicKey` that the browser holds. Those of another identity are left out: they belong in its memory. */
export function keptPreferences(publicKey: string): Readonly<Record<string, string>> {
  const own = allKeys().filter((key) => FOR_IDENTITY.some((name) => key.startsWith(`${name} ${publicKey} `)));
  return keptUnder([...LOOK, ...OTHERS, ...own]);
}

/**
 * What of it may go into a memory that is as `problem` says. With one that
 * cannot be used nobody knows whether these are what the user chose last, and
 * an old answer could turn off a question that they turned on again. The look
 * is harmless.
 */
export const keptFor = (problem: string | undefined, publicKey: string): Readonly<Record<string, string>> =>
  problem === undefined ? keptPreferences(publicKey) : keptUnder(LOOK);

const keptUnder = (keys: readonly string[]): Readonly<Record<string, string>> =>
  Object.fromEntries(
    keys.flatMap((key) => {
      const value = read(key);
      return value === null ? [] : [[key, value]];
    }),
  );

/** Removes `keys` once the memory has preferences, but for the copy of the look. */
export function forgetKept(keys: readonly string[]): void {
  const look: readonly string[] = LOOK;
  for (const key of keys) if (!look.includes(key)) keep(key, null);
}

/** What this browser keeps under `key`, or null. Every component and every tab sees a change at once. */
export function useKept(key: string): string | null {
  return useSyncExternalStore(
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
}
