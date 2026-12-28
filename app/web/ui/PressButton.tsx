import { useRef } from "react";

/** What `Button` and `Act` take about the change that they start. */
export interface Waits {
  /**
   * Whether the change that this button starts is running. The button keeps the
   * focus then, and a press does nothing. Say `disabled` only for one that waits
   * for something else: another button's change, or a form to be filled in.
   */
  busy?: boolean | undefined;
  /** The words to show while it is `busy`, such as "Fetching…". */
  waiting?: string;
}

/**
 * The `button` that `Button` and `Act` draw, which sends no form unless it says
 * so. One that is given `busy` starts its change once, however often it is
 * pressed. Start the change in the press itself, and not after an `await`.
 */
export function PressButton(props: Waits & React.ComponentProps<"button">) {
  const { busy, waiting, type = "button", disabled, onClick, children, ...rest } = props;
  // `busy` is as old as the last drawing of the page, and a second press can come before the next one.
  const held = useRef(false);
  const press = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (busy || held.current) {
      // Return in a field of the form is a press of this button too, so this stops both from sending it.
      event.preventDefault();
      return;
    }
    if (busy !== undefined) {
      held.current = true;
      // A form is sent after this, and TanStack Query says in a timer that a change runs. The second timer comes after
      // that one. React draws what a query or a change says before the next timer, so by then the page is drawn with
      // `busy`, or the press changed nothing. It may draw a `useState` that is set in a timer later than that.
      setTimeout(() =>
        setTimeout(() => {
          held.current = false;
        }),
      );
    }
    onClick?.(event);
  };
  return (
    <button
      {...rest}
      type={type}
      // Not while it is `busy`: that would take the focus away from who pressed it.
      disabled={disabled && !busy}
      {...(busy && { "aria-disabled": true })}
      onClick={press}
    >
      {busy && waiting !== undefined ? waiting : children}
    </button>
  );
}
