import { useRef, useState } from "react";
import type { ReactionView } from "../types.ts";
import { moveFocus, usePanelFocus } from "./focus.ts";
import type { FeedActions } from "./useFeedActions.ts";

/** Replying to the item `ref` names, and adding a reaction to it from what "React" opens. */
export function useRespond(ref: string, actions: FeedActions) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  // The last one pressed, also after it is saved: `busy` can end a moment later.
  const [pressed, setPressed] = useState<string>();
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
    /** Does nothing while the reply is being saved: its button keeps the focus, and can be pressed. */
    send: () => {
      if (actions.isReplying(ref)) return;
      void actions.reply(ref, text).then((ok) => {
        if (!ok) return;
        setText("");
        setReplying(false);
      });
    },
    /**
     * How the button of `emoji` waits while a change runs. The one that was
     * pressed is not `disabled`, which would take the focus away.
     */
    waits: (emoji: string) => ({
      disabled: actions.busy && emoji !== pressed,
      "aria-disabled": actions.busy && emoji === pressed,
    }),
    /** Adds the user's own to a reaction that is there, or takes it back. `button` goes with the last one. */
    press: ({ emoji, mine, count }: ReactionView, button: Element) => {
      if (actions.busy) return;
      setPressed(emoji);
      void actions.react(ref, emoji, mine).then((ok) => {
        if (ok && mine && count === 1) moveFocus(button, add.current);
      });
    },
    /** Adds a reaction, then closes the popover. One chosen while another change runs is dropped. */
    pick: (emoji: string) => {
      if (actions.busy) return;
      setPressed(emoji);
      void actions.react(ref, emoji, false).then((ok) => {
        if (!ok) return;
        picker.current?.hidePopover();
        // The emoji pressed is not offered any more, so the browser may have no focus to give back.
        moveFocus(picker.current, add.current);
      });
    },
  };
}
