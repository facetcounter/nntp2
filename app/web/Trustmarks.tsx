import { trustmarkLines } from "../../src/privacy.ts";
import type { ItemView, TrustmarkView } from "../types.ts";
import { SameReaders } from "./Readers.tsx";
import { useTrustmark } from "./useTrustmark.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { Notice } from "./ui/Notice.tsx";

/** Above the reactions: who marked the text shown as trustworthy, and who another text. Nothing when nobody did. */
export function TrustmarkLines({ marks }: { marks: readonly TrustmarkView[] | undefined }) {
  const { shown, other } = trustmarkLines(marks);
  if (shown === undefined && other === undefined) return null;
  return (
    <div className="trustmarks small">
      {shown !== undefined && <p>{shown}</p>}
      {other !== undefined && <p className="muted">{other}</p>}
    </div>
  );
}

/** Beside "Reply" on someone else's item: marking what is shown as trustworthy, or taking that back. */
export function Trustmark(props: {
  item: ItemView;
  what: "post" | "reply";
  marks: readonly TrustmarkView[] | undefined;
}) {
  const { item, what, marks } = props;
  const { label, note, busy, notice, asking, press, mark, cancel } = useTrustmark(item, what, marks);
  return (
    <>
      {/* One button, so that the focus stays on it when it changes. */}
      <button className="link small" aria-disabled={busy} onClick={press}>
        {label}
      </button>
      <Notice>{notice}</Notice>
      {asking && (
        <Dialog title="Mark this as trustworthy?" onClose={cancel}>
          <p>{note}</p>
          <SameReaders of={item.private} what="mark" />
          <div className="row end">
            <button className="secondary" onClick={cancel}>
              Cancel
            </button>
            <button disabled={busy} onClick={mark}>
              Mark as trustworthy
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
