import { Status, type Kind } from "./Status.tsx";

/**
 * Something to say that is no error, read out when it appears. It is in the
 * page with nothing in it before then: a screen reader watches for a change
 * inside it, and may say nothing about one that arrives with its words.
 */
export function Notice({ kind = "note", children }: { kind?: Kind; children: React.ReactNode }) {
  return <div role="status">{children ? <Status kind={kind}>{children}</Status> : null}</div>;
}
