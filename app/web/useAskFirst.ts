import { useState } from "react";
import { useStored } from "./useStored.ts";

/**
 * Each thing the app asks about before it does it, until the user says not to
 * ask again: what this browser keeps the answer under, and the words of the
 * box under "Preferences" that turns the question back on.
 */
export const QUESTIONS = {
  ghosts: { key: "told-about-ghosts", label: "Ask before reading people you do not follow." },
  fetching: { key: "links.explainFetch", label: "Explain what fetching a linked item tells its host." },
  acknowledging: { key: "told-about-acknowledging", label: "Ask before acknowledging something public." },
  messaging: {
    key: "told-about-messaging",
    label: "Ask before your first message in a group, and say who can read it.",
  },
} as const;

export type Question = keyof typeof QUESTIONS;

/** Whether the app asks about this first, and a function that changes it. Kept in this browser. */
export function useAsks(about: Question): readonly [boolean, (ask: boolean) => void] {
  const [kept, keep] = useStored(QUESTIONS[about].key);
  return [kept === null, (ask) => keep(ask ? null : "told")];
}

/**
 * Asks before `run` runs, every time, until the user says not to ask again.
 * `asking` is whether to ask now. `go` is the answer yes, with whether to stop
 * asking.
 */
export function useAskFirst(about: Question, run: () => void) {
  const [asks, setAsks] = useAsks(about);
  const [asking, setAsking] = useState(false);
  return {
    asking,
    start: () => (asks ? setAsking(true) : run()),
    go: (stop: boolean) => {
      if (stop) setAsks(false);
      setAsking(false);
      run();
    },
    cancel: () => setAsking(false),
  };
}
