import { useRef, useState } from "react";
import { moveFocus, usePanelFocus } from "./focus.ts";
import type { FeedActions } from "./useFeedActions.ts";

/** Replying to the item `ref` names, and adding a reaction to it from what "React" opens. */
export function useRespond(ref: string, actions: FeedActions) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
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
    /** For the popover with the emoji to add, and the button that shows it. */
    picker,
    add,
    /** Whether every emoji shows, and not only the first few. They are drawn only then. */
    all,
    toggleAll: () => setAll(!all),
    /** For the popover's `toggle` event. It opens with the first few. */
    toggled: (event: { nativeEvent: Event }) => {
      if ((event.nativeEvent as ToggleEvent).newState === "closed") setAll(false);
    },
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
    /** Adds a reaction, then closes the popover. One chosen while another change runs is dropped. */
    pick: (emoji: string) => {
      if (actions.busy) return;
      void actions.react(ref, emoji, false).then((ok) => {
        if (!ok) return;
        picker.current?.hidePopover();
        // The button pressed was disabled while this ran, so the browser has no focus to give back.
        moveFocus(picker.current, add.current);
      });
    },
  };
}
