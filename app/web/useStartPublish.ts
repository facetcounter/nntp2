import { useState } from "react";
import { type Section, sectionOf } from "../../src/privacy.ts";
import type { PublishState } from "../types.ts";
import { useAtOnce, useFetchAll, usePublish } from "./queries.ts";
import { useAskBeforePublishing } from "./useAskBeforePublishing.ts";

/** Publishing alone, or fetching and publishing. */
export type Kind = "publish" | "both";

export const SECTIONS: readonly Section[] = ["public", "private"];

/**
 * Starting a publish as "Publish" does, for all that can start one: it asks
 * first, unless the user said not to. Show `PublishQuestion` with what this
 * returns.
 */
export function useStartPublish() {
  const publish = usePublish();
  const fetchAll = useFetchAll();
  const atOnce = useAtOnce();
  const [askPublic, setAskPublic] = useAskBeforePublishing("public");
  const [askPrivate, setAskPrivate] = useAskBeforePublishing("private");
  const asks: Readonly<Record<Section, boolean>> = { public: askPublic, private: askPrivate };
  const [asking, setAsking] = useState<{ readonly kind: Kind; readonly always: boolean }>();
  const [discarding, setDiscarding] = useState(false);

  // `Operations` shows how each is going and how it came out. Both start at
  // once: neither needs the other, and something the user writes during a long
  // fetch would otherwise be published without being in the list they saw.
  // `shown` is what was on the screen when the user pressed, and the server publishes nothing else.
  const go = (kind: Kind, { hash: shown }: PublishState) => {
    publish.mutate(shown);
    if (kind === "both") fetchAll.mutate();
  };
  return {
    /** With `always` it asks whatever the user chose, and shows all of it. Returns whether it asks. */
    start: (kind: Kind, state: PublishState, always = false): boolean => {
      if (always || (!atOnce && SECTIONS.some((s) => asks[s] && !sectionOf(state, s).empty))) {
        setAsking({ kind, always });
        return true;
      }
      go(kind, state);
      return false;
    },
    /** What the open question is about, or undefined with none open. */
    asking,
    asks,
    close: () => setAsking(undefined),
    /** Does what the question asked. `stop` is the sections not to ask about again. Close the question first. */
    yes: (kind: Kind, state: PublishState, stop: readonly Section[]) => {
      if (stop.includes("public")) setAskPublic(false);
      if (stop.includes("private")) setAskPrivate(false);
      go(kind, state);
    },
    /** Whether the question before all of it is discarded is open. */
    discarding,
    setDiscarding,
  };
}
