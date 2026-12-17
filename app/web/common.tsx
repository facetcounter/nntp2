/** Small pieces shared by the app's screens. */
import { useId, useLayoutEffect, useRef } from "react";
import { shortKey } from "./names.ts";

/** The start and end of a public key, with the whole key on hover. */
export function PublicKey({ id }: { id: string }) {
  return (
    <code className="public-key" title={id}>
      {shortKey(id)}
    </code>
  );
}

export function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

/** The day of a moment, with no time, in the zone and the language of the browser. */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: "long" });
}

/** What went wrong, read out when it appears. */
export function ErrorText({ error }: { error: Error | null }) {
  return error === null ? null : (
    <p role="alert" className="error">
      {error.message}
    </p>
  );
}

/**
 * Something to say that is no error, read out when it appears. It is in the
 * page with nothing in it before then: a screen reader watches for a change
 * inside it, and may say nothing about one that arrives with its words.
 */
export function Notice({ className = "notice", children }: { className?: string; children: React.ReactNode }) {
  return <div role="status">{children ? <p className={`${className} small`}>{children}</p> : null}</div>;
}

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
