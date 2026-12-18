import { useState } from "react";
import type { ConnectionView } from "../types.ts";
import { connectionName } from "./names.ts";
import { useConnections, useStartVote as useStart, useStatus } from "./queries.ts";

/** The fewest options and voters a vote can have, and the most options. */
export const LEAST = 2;
export const MOST_OPTIONS = 20;

/** A connection whom the vote could be among. */
export interface Voter {
  readonly publicKey: string;
  readonly name: string;
  readonly chosen: boolean;
  readonly required: boolean;
  /** Why they cannot be chosen. */
  readonly why?: string;
}

/** Why someone cannot vote on the vote being written: a voter has to follow you, and for a private one have a key. */
export function whyNot(view: ConnectionView, me: string | undefined, isPrivate: boolean): string | undefined {
  const name = connectionName(view);
  if (!(view.profile?.connections.some((c) => c.publicKey === me) ?? false)) {
    return `${name} has to add you first, and publish that. Then fetch.`;
  }
  if (isPrivate && view.profile?.encryptKey === undefined) {
    return `${name} has no encryption key here. They have to sign their profile with a newer nntp2.`;
  }
  return undefined;
}

/** A time from a `datetime-local` box, which is in the page's time zone, in UTC to the second. */
export const utcOf = (local: string): string | undefined => {
  const at = new Date(local);
  return local === "" || Number.isNaN(at.getTime()) ? undefined : at.toISOString().replace(/\.\d+Z$/, "Z");
};

/** The vote being written: the question, the options, who may vote and when it ends, and starting it. */
export function useStartVote() {
  const { data: status } = useStatus();
  const { data: list } = useConnections();
  const start = useStart();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [options, setOptions] = useState<readonly string[]>(["", ""]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [required, setRequired] = useState<ReadonlySet<string>>(new Set());
  const [closes, setCloses] = useState("");
  const [isPrivate, setPrivate] = useState(false);
  const [notVoting, setNotVoting] = useState(false);
  const [quorum, setQuorum] = useState("");
  const [pass, setPass] = useState("");

  const me = status?.publicKey;
  const voters = (list?.connections ?? []).map((view): Voter => {
    const { publicKey } = view.connection;
    const why = whyNot(view, me, isPrivate);
    // Someone who was ticked and cannot be chosen now, such as after "Only the voters", is not.
    const chosen = ticked.has(publicKey) && why === undefined;
    return {
      publicKey,
      name: connectionName(view),
      chosen,
      required: chosen && required.has(publicKey),
      ...(why === undefined ? {} : { why }),
    };
  });
  const chosen = voters.filter((v) => v.chosen).map((v) => v.publicKey);
  const filled = options.map((o) => o.trim()).filter((o) => o !== "");
  const at = utcOf(closes);
  const flip = (set: (f: (all: ReadonlySet<string>) => ReadonlySet<string>) => void) => (publicKey: string) =>
    set((all) => {
      const next = new Set(all);
      if (!next.delete(publicKey)) next.add(publicKey);
      return next;
    });
  const reset = () => {
    [setTitle, setText, setCloses, setQuorum, setPass].forEach((set) => set(""));
    setOptions(["", ""]);
    setTicked(new Set());
    setRequired(new Set());
    setPrivate(false);
    setNotVoting(false);
  };

  return {
    ...{ title, setTitle, text, setText, closes, setCloses, isPrivate, setPrivate, notVoting, setNotVoting },
    ...{ quorum, setQuorum, pass, setPass },
    options,
    setOption: (i: number, value: string) => setOptions((all) => all.map((o, j) => (j === i ? value : o))),
    addOption: () => setOptions((all) => (all.length < MOST_OPTIONS ? [...all, ""] : all)),
    removeOption: (i: number) => setOptions((all) => (all.length > LEAST ? all.filter((_, j) => j !== i) : all)),
    voters,
    toggle: flip(setTicked),
    toggleRequired: flip(setRequired),
    /** How many may vote, the user included unless they do not vote. */
    count: chosen.length + (notVoting ? 0 : 1),
    saving: start.isPending,
    error: start.error,
    canSend:
      !start.isPending &&
      title.trim() !== "" &&
      filled.length >= LEAST &&
      new Set(filled).size === filled.length &&
      chosen.length + (notVoting ? 0 : 1) >= LEAST &&
      at !== undefined,
    send: (then: () => void) => {
      if (at === undefined) return;
      start.mutate(
        {
          title: title.trim(),
          text,
          options: filled,
          voters: chosen,
          required: voters.filter((v) => v.required).map((v) => v.publicKey),
          closes: at,
          ...(quorum === "" ? {} : { quorum: Number(quorum) }),
          ...(pass === "" ? {} : { pass: Number(pass) }),
          private: isPrivate,
          notVoting,
        },
        {
          onSuccess: () => {
            reset();
            then();
          },
        },
      );
    },
  };
}
