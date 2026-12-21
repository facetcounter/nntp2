import { Children } from "react";
import { Status, type Kind } from "./Status.tsx";

/**
 * Something to say that is no error, read out when it appears. It is in the
 * page with nothing in it before then: a screen reader watches for a change
 * inside it, and may say nothing about one that arrives with its words.
 */
export function Notice({ kind = "note", children }: { kind?: Kind; children: React.ReactNode }) {
  // `toArray` leaves out what draws nothing, as in `{failed && …}`.
  const empty = Children.toArray(children).length === 0;
  return <div role="status">{!empty ? <Status kind={kind}>{children}</Status> : null}</div>;
}
