import { useState } from "react";
import { personName } from "../../src/privacy.ts";
import type { ConnectionView, GroupView } from "../types.ts";
import { connectionName } from "./names.ts";
import { useConnections, useGroups, useGroupsBusy, useSend, useStatus } from "./queries.ts";
import { groupPage } from "./usePage.ts";
import { noteOn } from "./useReaders.ts";
import { type Start, withWords } from "./useStart.ts";

/** Someone whom a new message could be for. */
export interface Person {
  readonly publicKey: string;
  readonly name: string;
  readonly chosen: boolean;
  /** Why they cannot be chosen: a group starts with people who follow each other and have an encryption key. */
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

/** The group of exactly the people in `keys` and the user. */
export const groupOf = (groups: readonly GroupView[], keys: readonly string[]): GroupView | undefined =>
  groups.find((g) => g.people.length === keys.length && g.people.every((p) => keys.includes(p.publicKey)));

/** The message being written to people who are chosen here, and sending it, which opens their group. */
export function useNewMessage() {
  const { data: status } = useStatus();
  const { data: list } = useConnections();
  const { data } = useGroups();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [text, setText] = useState("");
  const [kept, setKept] = useState(false);
  const send = useSend();
  const busy = useGroupsBusy();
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
  const to = connections.filter((c) => c.chosen).map((c) => c.publicKey);
  const known = groupOf(groups, to);
  return {
    people: [...connections, ...strangers],
    toggle: (publicKey: string) =>
      setTicked((all) => {
        const next = new Set(all);
        if (!next.delete(publicKey)) next.add(publicKey);
        return next;
      }),
    text,
    setText: (next: string) => {
      setText(next);
      setKept(false);
    },
    /**
     * Starts a message to one person with some words. One that is being
     * written to anyone else stays as it is, or it would go to the wrong
     * person: `kept` then says so.
     */
    begin: ({ to: who, words }: Start) => {
      const mine = ticked.size === 1 && ticked.has(who);
      const free = text.trim() === "" || mine;
      setKept(!free);
      if (!free) return;
      setTicked(new Set([who]));
      setText(withWords(text, words));
    },
    kept,
    /** The group that those who are chosen already are, if they are one. */
    known,
    error: send.error,
    saving: send.isPending,
    canSend: !busy && to.length > 0 && text.trim() !== "" && known?.reading !== false,
    send: () =>
      send.mutate(
        { to, text },
        {
          onSuccess: ({ group }) => {
            setText("");
            setTicked(new Set());
            location.hash = groupPage(group);
          },
        },
      ),
  };
}
