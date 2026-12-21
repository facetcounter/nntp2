import { useId, useLayoutEffect, useRef } from "react";

/**
 * A modal dialog, open for as long as it is in the page. `onClose` must take
 * it out. It is called when the user presses Escape.
 */
export function Dialog(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { title, onClose, children } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  // Not `useEffect`, whose cleanup runs once the dialog is out of the page. Closing
  // it before that is what gives the focus back to what opened it.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      // The event comes late: in development React closes and opens it again at once.
      onClose={() => ref.current?.open === false && onClose()}
    >
      <h1 id={heading}>{title}</h1>
      {children}
    </dialog>
  );
}
