/** The button in the line of controls under a box to write in that puts an emoji in the text, and the picker it opens. */
import { useId, useRef, useState } from "react";
import { AllEmoji } from "./AllEmoji.tsx";
import { moveFocus } from "./focus.ts";
import { typeInto } from "./typeInto.ts";
import { Act } from "./ui/Act.tsx";

/**
 * `box` gets the emoji where its cursor is, as if it were typed there, so its
 * `onChange` has to keep what it says. `label` names the button. `disabled`
 * is for while what is in the box is being saved.
 */
export function EmojiToBox(props: {
  box: React.RefObject<HTMLTextAreaElement | null>;
  label: string;
  disabled: boolean;
}) {
  const { box, label, disabled } = props;
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const pick = (emoji: string) => {
    const area = box.current;
    // What is being saved would go without it, and then be emptied.
    if (area === null || disabled) return;
    // This gives the focus to the button, so the box gets it after.
    popover.current?.hidePopover();
    typeInto(area, emoji);
  };

  return (
    <>
      <Act ref={opener} bare popoverTarget={id} aria-label={label} title={label} disabled={disabled}>
        🙂
      </Act>
      <div
        ref={popover}
        id={id}
        popover="auto"
        className="picker"
        onToggle={(e) => {
          const opens = e.nativeEvent.newState === "open";
          // What had the focus goes with the picker, and the browser may have had nothing to give it back to.
          if (!opens) moveFocus(popover.current, opener.current);
          setOpen(opens);
        }}
      >
        {open && <AllEmoji onPick={pick} />}
      </div>
    </>
  );
}
