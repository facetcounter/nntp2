import { useEffect, useState } from "react";
import type { PublishState } from "../types.ts";
import { api } from "./api.ts";
import { useAction } from "./useAction.ts";

/**
 * Says whether everything is published, and publishes after the user has
 * seen the list of files and the warning. `revision` changes whenever
 * something is saved, so the bar reads the state from disk again.
 */
export function PublishBar({ revision }: { revision: string }) {
  const [state, setState] = useState<PublishState>();
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => {
    void run(api.publishState).then((s) => s && setState(s));
  }, [run, revision]);

  if (state === undefined) return error ? <p className="error">{error}</p> : null;
  const pending = state.changes.length + state.unpushed;
  const doPublish = () =>
    run(api.publish).then((s) => {
      if (s) {
        setState(s);
        setOpen(false);
      }
    });

  return (
    <section className={`card publish ${pending > 0 ? "pending" : ""}`}>
      <div className="row spread">
        <strong>{summary(state)}</strong>
        {pending > 0 && !open && (
          <button onClick={() => setOpen(true)} disabled={busy || state.problems.length > 0}>
            Publish
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
      {state.problems.length > 0 && (
        <>
          <p className="warning small">These stop a publish:</p>
          <ul className="small">
            {state.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
      {open && (
        <div className="panel">
          {state.changes.length > 0 && (
            <>
              <p className="small">These files will be published:</p>
              <ul className="small">
                {state.changes.map((c) => (
                  <li key={c}>
                    <code>{c}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
          {state.unpushed > 0 && (
            <p className="small">
              {state.unpushed} commit{state.unpushed === 1 ? "" : "s"} not pushed yet.
            </p>
          )}
          <p className="warning">
            Publishing is permanent. Anyone can copy what you publish, and you cannot take those copies back. Removing
            something later only changes what your own repository serves from then on.
          </p>
          <div className="row">
            <button onClick={doPublish} disabled={busy}>
              {busy ? "Publishing…" : "Publish now"}
            </button>
            <button className="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function summary(state: PublishState): string {
  const n = state.changes.length;
  if (n > 0) return `${n} change${n === 1 ? "" : "s"} not published`;
  if (state.unpushed > 0) return `${state.unpushed} commit${state.unpushed === 1 ? "" : "s"} not pushed`;
  return "Everything is published";
}
