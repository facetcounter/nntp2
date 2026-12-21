import { useRef, useState } from "react";
import { moveFocus, usePanelFocus } from "./focus.ts";
import type { FeedActions } from "./useFeedActions.ts";

/** Replying to the item `ref` names, and adding a reaction to it from the row or from the picker. */
export function useRespond(ref: string, actions: FeedActions) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const [more, setMore] = useState(false);
  const { opener, box } = usePanelFocus<HTMLTextAreaElement>(replying);
  const picker = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const react = (emoji: string, from: Element | null) =>
    void actions.react(ref, emoji, false).then((ok) => {
      if (!ok) return;
      // Closing one that is not open does nothing.
      picker.current?.hidePopover();
      // The button pressed was disabled while this ran, so the browser has no focus to give back.
      moveFocus(from, add.current);
    });
  return {
    replying,
    text,
    setText,
    /** For the "Reply" button and the box it opens. */
    opener,
    box,
    /** For the picker with every emoji, and the button that shows it. */
    picker,
    add,
    /** Whether the picker shows. It is drawn only then. */
    more,
    /** For the picker's `toggle` event, which says that it opened or closed. */
    toggled: (event: { nativeEvent: Event }) => setMore((event.nativeEvent as ToggleEvent).newState === "open"),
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
    /** Adds a reaction from the row. `pressed` is its button, which goes once the reaction is there. */
    react,
    /** Adds one from the picker, then closes it. One chosen while another change runs is dropped. */
    pick: (emoji: string) => {
      if (!actions.busy) react(emoji, picker.current);
    },
  };
}
