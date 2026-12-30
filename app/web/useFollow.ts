import { useState } from "react";
import type { ConnectionView } from "../types.ts";
import { useConnections, useConnectionsChanging, useMoveConnection } from "./queries.ts";
import { useNotNow } from "./useNotNow.ts";

/**
 * Reading `c` at another address. One that they do not name themselves comes
 * back with a question, and `yes` is the answer. `onDone` is called once they
 * are read there.
 */
export function useFollow(c: ConnectionView, onDone?: () => void) {
  const move = useMoveConnection();
  const busy = useConnectionsChanging();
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

/** The connections who moved, until the user presses "Not now". Another who moves brings them back, and so does a day. */
export function useMoved() {
  const { data: list } = useConnections();
  const moved = (list?.connections ?? []).filter((c) => c.moved !== undefined);
  const { hidden, notNow } = useNotNow(
    "nntp2-moved-not-now",
    moved.map((c) => c.connection.publicKey),
  );
  return { moved: hidden ? [] : moved, notNow };
}
