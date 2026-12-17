import { useState } from "react";
import { trustOf } from "../../src/profile.ts";
import type { ConnectionView, Trust } from "../types.ts";
import { useEditConnection } from "./queries.ts";

/**
 * The step that the user chooses for how well they know `c`. It starts at what
 * is saved, and `save` does something only once the choice differs from that.
 */
export function useTrustChoice(c: ConnectionView) {
  const saved = trustOf(c.connection) ?? null;
  const [choice, choose] = useState<Trust | null>(saved);
  const edit = useEditConnection();
  const changed = choice !== saved;
  return {
    choice,
    choose,
    /** Whether the choice differs from what is saved, so that there is something to save. */
    changed,
    saving: edit.isPending,
    error: edit.error,
    save: () => {
      if (changed && !edit.isPending) edit.mutate({ name: c.connection.publicKey, trust: choice });
    },
  };
}
