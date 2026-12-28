import { useState } from "react";
import type { ConnectionView } from "../types.ts";
import { useConnections, useConnectionsBusy, useMoveConnection } from "./queries.ts";
import { keep, useKept } from "./useKept.ts";

/**
 * Reading `c` at another address. One that they do not name themselves comes
 * back with a question, and `yes` is the answer. `onDone` is called once they
 * are read there.
 */
export function useFollow(c: ConnectionView, onDone?: () => void) {
  const move = useMoveConnection();
  const busy = useConnectionsBusy();
  const [asked, setAsked] = useState<{ readonly question: string; readonly location: string | undefined }>();
  const go = (location?: string, confirm = false) => {
    setAsked(undefined);
    const request = { name: c.connection.publicKey, ...(location === undefined ? {} : { location }), confirm };
    void move.mutateAsync(request).then(
      ({ question }) => (question === undefined ? onDone?.() : setAsked({ question, location })),
      // `error` has it.
      () => undefined,
    );
  };
  return {
    busy,
    running: move.isPending,
    error: move.error,
    question: asked?.question,
    /** Reads them where they say they are, or at `location`. */
    go: (location?: string) => go(location),
    yes: () => go(asked?.location, true),
    no: () => setAsked(undefined),
  };
}

/**
 * This browser's note of which moves "Not now" was pressed for, and at which
 * fetch. Not in the memory: when a copy was fetched is about this computer.
 */
const NOT_NOW = "nntp2-moved-not-now";

const seen = (c: ConnectionView) => `${c.connection.publicKey} ${c.fetchedAt ?? ""}`;

/** The connections who moved, until the user presses "Not now". The next fetch brings them back. */
export function useMoved() {
  const { data: list } = useConnections();
  const hidden = useKept(NOT_NOW);
  const moved = (list?.connections ?? []).filter((c) => c.moved !== undefined);
  const gone = new Set(hidden?.split("\n"));
  return {
    moved: moved.every((c) => gone.has(seen(c))) ? [] : moved,
    notNow: () => keep(NOT_NOW, moved.map(seen).join("\n")),
  };
}
