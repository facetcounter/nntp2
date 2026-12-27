import { useLayoutEffect, useRef, useState } from "react";
import { groupTitleProblem } from "../../src/message.ts";
import type { GroupView } from "../types.ts";
import { moveFocus } from "./focus.ts";
import { useChangeTitle, useGroupsBusy } from "./queries.ts";
import { useAskFirst } from "./useAskFirst.ts";

/**
 * Changing the title of a group in the place of its heading. Nothing is sent
 * until `submit`, and then only a title that is new. Before the user's first
 * message in the group it asks, with `asked`, as for any other message.
 */
export function useGroupTitle(group: GroupView) {
  /** What is in the box. Undefined while the heading shows. */
  const [text, setText] = useState<string>();
  const opener = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const change = useChangeTitle();
  const busy = useGroupsBusy();
  const title = (text ?? "").trim();
  const isOpen = text !== undefined;

  // Whoever left the box for something else keeps their place there.
  const goesBack = useRef(false);
  const close = (back: boolean) => {
    goesBack.current = back;
    setText(undefined);
  };
  useLayoutEffect(() => {
    if (!isOpen) {
      if (goesBack.current) moveFocus(null, opener.current);
      return;
    }
    box.current?.focus();
    // Typing then replaces the title that is there.
    box.current?.select();
  }, [isOpen]);

  const send = () =>
    change.mutate({ to: group.people.map((p) => p.publicKey), title }, { onSuccess: () => close(true) });
  const asked = useAskFirst("messaging", send);
  const problem = title === "" ? undefined : groupTitleProblem(title);
  return {
    isOpen,
    text: text ?? "",
    setText,
    /** For the heading's button, and for the box in its place. */
    opener,
    box,
    saving: change.isPending,
    /** Why it cannot be the title, or could not be saved. */
    error: !isOpen ? null : problem === undefined ? change.error : new Error(problem),
    asked,
    open: () => {
      change.reset();
      setText(group.title ?? "");
    },
    submit: () => {
      if (busy) return;
      if (title === "" || title === group.title) close(true);
      else if (problem !== undefined) return;
      else if (group.messages.some((m) => m.mine)) send();
      else asked.start();
    },
    cancel: () => {
      if (!change.isPending) close(true);
    },
    /** For when the box loses the focus. The question takes it for a while, and so does another window. */
    leave: () => {
      if (!change.isPending && !asked.asking && document.activeElement !== box.current) close(false);
    },
  };
}
