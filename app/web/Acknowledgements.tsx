import type { AcknowledgementView, ItemView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { Notice } from "./common.tsx";
import { shortKey } from "./names.ts";
import { useAcknowledgements } from "./useAcknowledgements.ts";

/**
 * Under an item: who acknowledged it, "Acknowledge" on someone else's, and
 * "Confirm" for each acknowledgement of your own. Not part of the thread.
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
    <div className="acknowledgements small">
      {a.line !== undefined && <p className="muted">{a.line}</p>}
      {a.unconfirmed.length > 0 && (
        <div ref={list} tabIndex={-1} className="row">
          {a.unconfirmed.map((u) => {
            const name = u.name ?? shortKey(u.publicKey);
            return (
              <button key={u.key} className="link small" disabled={a.busy} onClick={() => a.confirm(u.key)}>
                Confirm {name}
              </button>
            );
          })}
          {a.unconfirmed.length > 1 && (
            <button className="link small" disabled={a.busy} onClick={a.confirmAll}>
              Confirm all
            </button>
          )}
        </div>
      )}
      {a.canAcknowledge && (
        <div className="row">
          {a.own !== undefined && <span>{a.own}</span>}
          {/* One button, so that the focus stays on it when it changes. */}
          <button
            className="link small"
            aria-disabled={a.busy}
            onClick={() => {
              if (a.busy) return;
              if (a.own === undefined) a.acknowledge();
              else a.takeBack();
            }}
          >
            {a.own === undefined ? "Acknowledge" : "Take back"}
          </button>
        </div>
      )}
      <Notice className="muted">{a.notice}</Notice>
      <AskFirst title="Acknowledge this?" yes="Acknowledge" asked={a.told}>
        <p>{a.warning}</p>
      </AskFirst>
    </div>
  );
}
