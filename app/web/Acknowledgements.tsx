import type { AcknowledgementView, ItemView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { shortKey } from "./names.ts";
import { useAcknowledgements } from "./useAcknowledgements.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";

/**
 * At the end of an item's line of controls: who acknowledged it, "Acknowledge"
 * on someone else's, and "Confirm" for each acknowledgement of your own. Not
 * part of the thread.
 */
export function Acknowledgements({
  item,
  acknowledgements,
}: {
  item: ItemView;
  acknowledgements: readonly AcknowledgementView[] | undefined;
}) {
  const { list, ...a } = useAcknowledgements(item, acknowledgements);
  if (a.line === undefined && !a.canAcknowledge && a.unconfirmed.length === 0) return null;
  return (
    <>
      {a.line !== undefined && <Meta>{a.line}</Meta>}
      {a.unconfirmed.length > 0 && (
        <Actions ref={list} tabIndex={-1}>
          {a.unconfirmed.map((u) => (
            <Act key={u.key} disabled={a.busy} onClick={() => a.confirm(u.key)}>
              Confirm {u.name ?? shortKey(u.publicKey)}
            </Act>
          ))}
          {a.unconfirmed.length > 1 && (
            <Act disabled={a.busy} onClick={a.confirmAll}>
              Confirm all
            </Act>
          )}
        </Actions>
      )}
      {a.canAcknowledge && (
        <Actions>
          {a.own !== undefined && <Meta>{a.own}</Meta>}
          {/* One button, so that the focus stays on it when it changes. */}
          <Act
            aria-disabled={a.busy}
            onClick={() => {
              if (a.busy) return;
              if (a.own === undefined) a.acknowledge();
              else a.takeBack();
            }}
          >
            {a.own === undefined ? "Acknowledge" : "Take back"}
          </Act>
        </Actions>
      )}
      <Notice>{a.notice}</Notice>
      <AskFirst title="Acknowledge this?" yes="Acknowledge" asked={a.told}>
        <p>{a.warning}</p>
      </AskFirst>
    </>
  );
}
