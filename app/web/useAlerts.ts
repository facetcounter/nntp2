/**
 * Alerts of the computer's own, for what a fetch brought while the page was
 * in the background. What gets one is in `arrived.ts`, and what it says in
 * `alertText.ts`.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { alertText } from "./alertText.ts";
import { arrived, NOTHING, together } from "./arrived.ts";
import { playSound } from "./alertSound.ts";
import { useWhenFetched } from "./queries.ts";
import { keep, useKept } from "./useKept.ts";

/** Whether the user chose alerts, kept in this browser: the permission is the browser's too. */
const KEY = "alerts";
/** "off" when the user wants alerts without a sound, kept in the same place. */
const SOUND = "alert-sound";
/** One alert replaces the one before it, because they share this. */
const TAG = "nntp2";

/** What the browser says about alerts for this page, or undefined where it has none, as on some phones. */
const permission = (): NotificationPermission | undefined =>
  "Notification" in window ? Notification.permission : undefined;

const listeners = new Set<() => void>();

/** The user can change the permission in the browser's own settings, and then comes back to the page. */
function watch(changed: () => void): () => void {
  listeners.add(changed);
  window.addEventListener("focus", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("focus", changed);
  };
}

/** Asks the browser, which only choosing alerts does. Returns "default" when the user closed the question. */
async function ask(): Promise<NotificationPermission> {
  const answer = await Notification.requestPermission();
  if (answer === "granted") keep(KEY, "on");
  for (const changed of listeners) changed();
  return answer;
}

export interface AlertChoice {
  /** Whether alerts are on: the user chose them, and the browser allows them. */
  readonly on: boolean;
  /** Whether the browser refused, so that they cannot be chosen. */
  readonly blocked: boolean;
  /** Whether the user chose alerts just now, and the browser got no answer to its question. */
  readonly unanswered: boolean;
  readonly choose: (on: boolean) => void;
  /** Whether an alert comes with a sound, which it does until the user says otherwise. */
  readonly sound: boolean;
  readonly chooseSound: (sound: boolean) => void;
}

/** The choice under "Settings". Undefined where the browser has no alerts. */
export function useAlertChoice(): AlertChoice | undefined {
  const kept = useKept(KEY);
  const sound = useKept(SOUND) !== "off";
  const allowed = useSyncExternalStore(watch, permission);
  const [closed, setClosed] = useState(false);
  if (allowed === undefined) return undefined;
  return {
    on: kept === "on" && allowed === "granted",
    blocked: allowed === "denied",
    unanswered: closed && allowed === "default",
    choose: (on) => {
      setClosed(false);
      if (on) void ask().then((answer) => setClosed(answer === "default"));
      else keep(KEY, null);
    },
    sound,
    chooseSound: (to) => keep(SOUND, to ? null : "off"),
  };
}

const isInFront = () => !document.hidden && document.hasFocus();

/** `silent` is for when the page made the sound, or the user wants none, so that no browser adds its own. */
function show(text: string, page: string, silent: boolean): void {
  // Without `renotify` a browser changes the alert that is there and shows nothing. TypeScript does not know it.
  const options: NotificationOptions & { readonly renotify: boolean } = {
    tag: TAG,
    renotify: true,
    ...(silent && { silent }),
  };
  const alert = new Notification(text, options);
  alert.onclick = () => {
    window.focus();
    location.hash = page;
    alert.close();
  };
}

/**
 * Shows an alert, with a sound unless the user turned that off, when a fetch that ends in the background
 * brought something for the user. It counts all that came since the page was
 * last in front. Once for the whole page.
 */
export function useAlerts(): void {
  const choice = useAlertChoice();
  const missed = useRef(NOTHING);
  useEffect(() => {
    const look = () => {
      if (isInFront()) missed.current = NOTHING;
    };
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  useWhenFetched((before, now) => {
    // The permission can be gone since the page last had the focus.
    if (!choice?.on || permission() !== "granted" || isInFront()) return;
    const came = arrived(before, now);
    if (alertText(came) === undefined) return;
    missed.current = together(missed.current, came);
    const { text, page } = alertText(missed.current)!;
    void (choice.sound ? playSound() : Promise.resolve(true)).then((silent) => {
      try {
        show(text, page, silent);
      } catch {
        // Some browsers, such as Chrome on Android, have `Notification` and let no page make one. The fetch went well.
      }
    });
  });
}
