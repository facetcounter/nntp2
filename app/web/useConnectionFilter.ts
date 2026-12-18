import { useState } from "react";
import type { ConnectionView } from "../types.ts";
import { useConnections, useStatus } from "./queries.ts";

export interface ConnectionFilter {
  /** The connections chosen. With none, and without `you`, the feed shows everything. */
  readonly chosen: readonly ConnectionView[];
  /** Whether the user chose themselves, and a function that chooses them or takes that back. */
  readonly you: boolean;
  readonly toggleYou: () => void;
  /** The public key of everyone chosen, the user's own too. */
  readonly people: ReadonlySet<string>;
  /** Chooses a connection by its public key, or takes the choice back. */
  readonly toggle: (publicKey: string) => void;
  readonly clear: () => void;
}

/** The connections the user has chosen to see. One that is removed is no longer chosen. */
export function useConnectionFilter(): ConnectionFilter {
  const all = useConnections().data?.connections ?? [];
  const mine = useStatus().data?.publicKey;
  const [keys, setKeys] = useState<readonly string[]>([]);
  const [you, setYou] = useState(false);
  const chosen = all.filter((c) => keys.includes(c.connection.publicKey));
  return {
    chosen,
    you,
    toggleYou: () => setYou((now) => !now),
    people: new Set([...chosen.map((c) => c.connection.publicKey), ...(you && mine !== undefined ? [mine] : [])]),
    toggle: (key) => setKeys((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key])),
    clear: () => {
      setKeys([]);
      setYou(false);
    },
  };
}
