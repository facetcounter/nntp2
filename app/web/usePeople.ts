import { useState } from "react";
import { personName } from "../../src/privacy.ts";
import type { ConnectionView } from "../types.ts";
import { connectionName } from "./names.ts";
import { useConnections, useGroups, useStatus } from "./queries.ts";
import { noteOn } from "./useReaders.ts";

/** Someone whom a new message or a private event could be for. */
export interface Person {
  readonly publicKey: string;
  readonly name: string;
  readonly chosen: boolean;
  /** Why they cannot be chosen: a group and a private event need people who follow each other and have an encryption key. */
  readonly why?: string;
}

function whyNot(view: ConnectionView, me: string | undefined): string | undefined {
  const note = noteOn(view, me);
  const name = connectionName(view);
  if (note === "no-key")
    return `${name} has no encryption key here. They have to sign their profile with a newer nntp2.`;
  if (note === "one-way") return `${name} has to add you first, and publish that. Then fetch.`;
  return undefined;
}

/**
 * The people whom something new could be for, and which of them are ticked: the
 * connections, and whoever is in a group and is no connection, who cannot be
 * chosen. With `enabled` false it does not ask for the groups.
 */
export function usePeople(enabled = true) {
  const { data: status } = useStatus();
  const { data: list } = useConnections();
  const { data } = useGroups(enabled);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const groups = data?.groups ?? [];

  const connections = (list?.connections ?? []).map((view): Person => {
    const { publicKey } = view.connection;
    const why = whyNot(view, status?.publicKey);
    return {
      publicKey,
      name: connectionName(view),
      // Someone who was ticked and cannot be chosen now, such as after a fetch, is not.
      chosen: ticked.has(publicKey) && why === undefined,
      ...(why === undefined ? {} : { why }),
    };
  });
  const others = new Map(groups.flatMap((g) => g.people.filter((p) => !p.connection).map((p) => [p.publicKey, p])));
  const strangers = [...others.values()].map((person): Person => ({
    publicKey: person.publicKey,
    name: personName(person),
    chosen: false,
    why: "Add them first, as a connection.",
  }));
  return {
    people: [...connections, ...strangers],
    groups,
    /** Whether everything that says who can be chosen is here. */
    ready: status !== undefined && list !== undefined && data !== undefined,
    /** The public key of each of those who are chosen. */
    to: connections.filter((c) => c.chosen).map((c) => c.publicKey),
    /** Whether `publicKey` and nobody else is ticked. */
    isOnly: (publicKey: string) => ticked.size === 1 && ticked.has(publicKey),
    toggle: (publicKey: string) =>
      setTicked((all) => {
        const next = new Set(all);
        if (!next.delete(publicKey)) next.add(publicKey);
        return next;
      }),
    /** Ticks exactly these. */
    tick: (keys: readonly string[]) => setTicked(new Set(keys)),
  };
}
