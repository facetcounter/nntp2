import { useRef, useState } from "react";
import type { ConnectionView } from "../types.ts";
import { moveFocus } from "./focus.ts";

/**
 * The dialog about one of the connections in `list`: which one it is open for,
 * and what follows when that one is removed. `heading` gets the focus then,
 * because the button that opened the dialog goes with its connection.
 */
export function useConnectionDialog(list: readonly ConnectionView[] = []) {
  const [opened, setOpened] = useState<{ readonly publicKey: string; readonly start: "details" | "remove" }>();
  const [removed, setRemoved] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const c = list.find((one) => one.connection.publicKey === opened?.publicKey);
  return {
    heading,
    /** The name of the copy of the last connection that was removed here. */
    removed,
    /** Opens the dialog, at the details of `c` or at the question before it is removed. */
    open: ({ connection }: ConnectionView, start: "details" | "remove", button: HTMLButtonElement) => {
      opener.current = button;
      setOpened({ publicKey: connection.publicKey, start });
    },
    /** What the dialog needs, while it is open. */
    shown: opened &&
      c && {
        c,
        start: opened.start,
        onClose: () => setOpened(undefined),
        onRemoved: () => {
          setRemoved(c.dir);
          moveFocus(opener.current, heading.current);
        },
      },
  };
}
