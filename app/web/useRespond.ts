import { useRef, useState } from "react";
import { moveFocus, usePanelFocus } from "./focus.ts";
import type { FeedActions } from "./useFeedActions.ts";

/** Replying to the item `ref` names, and adding a reaction to it from the picker. */
export function useRespond(ref: string, actions: FeedActions) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const { opener, box } = usePanelFocus<HTMLTextAreaElement>(replying);
  const picker = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  return {
    replying,
    text,
    setText,
    /** For the "Reply" button and the box it opens. */
    opener,
    box,
    /** For the emoji to add, and the button that shows them. */
    picker,
    add,
    toggle: () => setReplying(!replying),
    /** Closes the box and keeps what is in it. */
    cancel: () => setReplying(false),
    /** Whether the reply is being saved. Nothing can be typed then, or it would be lost. */
    saving: actions.isReplying(ref),
    canSend: !actions.busy && text.trim() !== "",
    send: () =>
      void actions.reply(ref, text).then((ok) => {
        if (!ok) return;
        setText("");
        setReplying(false);
      }),
    /** Adds a reaction, then closes the picker. */
    react: (emoji: string) =>
      void actions.react(ref, emoji, false).then((ok) => {
        if (!ok) return;
        picker.current?.hidePopover();
        // The button pressed was disabled while this ran, so the browser has no focus to give back.
        moveFocus(picker.current, add.current);
      }),
  };
}
