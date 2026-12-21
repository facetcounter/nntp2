/** Which version of nntp2 runs, and the way to a new one. */
import { useState } from "react";
import { type Shell, updateByHand } from "../../src/shell.ts";
import type { AppState } from "../types.ts";
import { useAppState, useCheckForUpdate, useUpdateApp } from "./queries.ts";
import { useRestart } from "./useRestart.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";

/** The box at the foot of the left column, and under a step of setting up. */
export function Update() {
  const { data: state } = useAppState();
  const check = useCheckForUpdate();
  const update = useUpdateApp();
  const restart = useRestart(update.data);
  const [open, setOpen] = useState(false);
  if (state === undefined) return null;
  const { date, blocked, apart } = state;
  // Whoever works on nntp2 in this copy gets new code in their own way, so nothing is offered.
  const target = apart ? undefined : state.target;
  return (
    <section className="update small" aria-label="Version" data-testid="update">
      <div role="status">
        {restart === "waiting" ? (
          <p>Restarting…</p>
        ) : restart === "late" ? (
          <p className="warning">nntp2 has not come back. Look in the terminal it runs in.</p>
        ) : target !== undefined ? (
          <p>A new version of nntp2 is available</p>
        ) : (
          <p className="muted">
            {date !== undefined && <>Version of {new Date(date).toLocaleDateString()}</>}
            {check.isSuccess && <> {state.target === undefined ? "This is the newest version." : blocked}</>}
          </p>
        )}
      </div>
      {restart === "no" &&
        (target !== undefined ? (
          <button onClick={() => setOpen(true)}>{blocked === undefined ? "Update" : "How to update"}</button>
        ) : (
          <button className="secondary" onClick={() => check.mutate()} disabled={check.isPending}>
            {check.isPending ? "Checking…" : "Check for updates"}
          </button>
        ))}
      <ErrorText error={check.error} />
      {/* The dialog shows this one while it is open. */}
      {!open && <ErrorText error={update.error} />}
      {open && target !== undefined && (
        <Dialog title={blocked === undefined ? "Update nntp2" : "How to update nntp2"} onClose={() => setOpen(false)}>
          <WhatIsNew state={state} />
          {blocked === undefined ? (
            <p>
              Your content is not touched. The app restarts, and anything that you typed and have not posted is lost.
            </p>
          ) : (
            <HowTo blocked={blocked} commands={state.commands} shell={state.shell} />
          )}
          <ErrorText error={update.error} />
          <div className="row end">
            {/* It has the focus, so a second Enter starts nothing. `showModal` looks for the attribute, which React's `autoFocus` does not set. */}
            <button
              className="secondary"
              onClick={() => setOpen(false)}
              ref={(button) => button?.setAttribute("autofocus", "")}
            >
              {blocked === undefined ? "Cancel" : "Close"}
            </button>
            {blocked === undefined && (
              <button
                onClick={() => update.mutate(target, { onSuccess: () => setOpen(false) })}
                disabled={update.isPending}
              >
                {update.isPending ? "Updating…" : "Update now"}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** Each change, in the words of whoever made it, and where they come from. */
function WhatIsNew({ state: { updates, origin } }: { state: AppState }) {
  const n = updates.length;
  return (
    <>
      {n > 0 && (
        <>
          <p>{n === 1 ? "There is 1 change:" : `There are ${n.toLocaleString()} changes:`}</p>
          <ul className="updates small">
            {updates.map((u) => (
              <li key={u.commit}>{u.subject}</li>
            ))}
          </ul>
        </>
      )}
      <p className="small">
        From <code>{origin}</code>
      </p>
    </>
  );
}

/** Why the app cannot do it, and what to run instead if that helps. */
function HowTo({ blocked, commands, shell }: { blocked: string; commands: readonly string[]; shell: Shell }) {
  return (
    <>
      <p className="warning">{blocked}</p>
      {commands.length > 0 && (
        <>
          <p>Then run this in a terminal:</p>
          <pre>{updateByHand(commands, shell)}</pre>
        </>
      )}
    </>
  );
}
