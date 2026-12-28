import { useState } from "react";
import type { GroupView } from "../types.ts";
import { useGroupsBusy, useSend } from "./queries.ts";
import { groupPage } from "./usePage.ts";
import { usePeople } from "./usePeople.ts";
import { type Start, withWords } from "./useStart.ts";

/** The group of exactly the people in `keys` and the user. */
export const groupOf = (groups: readonly GroupView[], keys: readonly string[]): GroupView | undefined =>
  groups.find((g) => g.people.length === keys.length && g.people.every((p) => keys.includes(p.publicKey)));

/** The message being written to people who are chosen here, and sending it, which opens their group. */
export function useNewMessage() {
  const { people, groups, to, isOnly, toggle, tick } = usePeople();
  const [text, setText] = useState("");
  const [kept, setKept] = useState(false);
  const send = useSend();
  const busy = useGroupsBusy();
  const known = groupOf(groups, to);
  return {
    people,
    toggle,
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
      const free = text.trim() === "" || isOnly(who);
      setKept(!free);
      if (!free) return;
      tick([who]);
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
            tick([]);
            location.hash = groupPage(group);
          },
        },
      ),
  };
}
