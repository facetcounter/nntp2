import { useState } from "react";
import type { ConnectionView } from "../types.ts";
import { connectionName } from "./names.ts";
import { useConnections, useStatus } from "./queries.ts";

/** A connection that a private post could be for. */
export interface Choice {
  readonly publicKey: string;
  readonly name: string;
  readonly chosen: boolean;
  /** `no-key`: nothing can be sealed to them yet. `one-way`: they do not read you, so they will not see it yet. */
  readonly note?: "no-key" | "one-way";
}

export function noteOn({ profile }: ConnectionView, me: string | undefined): Choice["note"] {
  if (profile?.encryptKey === undefined) return "no-key";
  return profile.connections.some((c) => c.publicKey === me) ? undefined : "one-way";
}

/**
 * Who the post being written is for: everyone, or the connections that are
 * chosen, or only the user. It starts as private for `first`, if given.
 */
export function useReaders(first?: readonly string[]) {
  const { data: status } = useStatus();
  const { data: list } = useConnections();
  const [isPrivate, setPrivate] = useState(first !== undefined);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set(first));
  const choices = (list?.connections ?? []).map((view): Choice => {
    const { publicKey } = view.connection;
    const note = noteOn(view, status?.publicKey);
    return {
      publicKey,
      name: connectionName(view),
      // Someone who was ticked and cannot be reached now, such as after a fetch, is not.
      chosen: ticked.has(publicKey) && note !== "no-key",
      ...(note === undefined ? {} : { note }),
    };
  });
  return {
    isPrivate,
    setPrivate,
    /** Whether anyone could answer privately: they need the key in the user's own profile. */
    canAnswer: status?.profile?.encryptKey !== undefined,
    choices,
    /** The public keys to send, or undefined for a public post. */
    to: isPrivate ? choices.filter((c) => c.chosen).map((c) => c.publicKey) : undefined,
    toggle: (publicKey: string) =>
      setTicked((all) => {
        const next = new Set(all);
        if (!next.delete(publicKey)) next.add(publicKey);
        return next;
      }),
    reset: () => {
      setPrivate(false);
      setTicked(new Set());
    },
  };
}
