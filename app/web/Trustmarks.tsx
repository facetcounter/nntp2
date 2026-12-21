import { trustmarkLines } from "../../src/privacy.ts";
import type { ItemView, TrustmarkView } from "../types.ts";
import { SameReaders } from "./Readers.tsx";
import { useTrustmark } from "./useTrustmark.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";

/** Above the reactions: who marked the text shown as trustworthy, and who another text. Nothing when nobody did. */
export function TrustmarkLines({ marks }: { marks: readonly TrustmarkView[] | undefined }) {
  const { shown, other } = trustmarkLines(marks);
  return (
    <>
      {shown !== undefined && <Meta>{shown}</Meta>}
      {other !== undefined && <Meta>{other}</Meta>}
    </>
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
      <Act aria-disabled={busy} onClick={press}>
        {label}
      </Act>
      <Notice>{notice}</Notice>
      {asking && (
        <Dialog title="Mark this as trustworthy?" onClose={cancel}>
          <p>{note}</p>
          <SameReaders of={item.private} what="mark" />
          <Actions>
            <Act onClick={cancel}>Cancel</Act>
            <Button disabled={busy} onClick={mark}>
              Mark as trustworthy
            </Button>
          </Actions>
        </Dialog>
      )}
    </>
  );
}
