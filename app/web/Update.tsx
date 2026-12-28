/** Which version of nntp2 runs, and the way to a new one. */
import { useRef, useState } from "react";
import { type Shell, inTurnLines } from "../../src/shell.ts";
import type { AppState } from "../types.ts";
import { useFocusAfter } from "./focus.ts";
import { useAppState, useCheckForUpdate, useUpdateApp } from "./queries.ts";
import { useRestart } from "./useRestart.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Status } from "./ui/Status.tsx";

/** What is at the foot of the left column, and under a step of setting up. */
export function Update() {
  const { data: state } = useAppState();
  const check = useCheckForUpdate();
  const update = useUpdateApp();
  const restart = useRestart(update.data);
  const [open, setOpen] = useState(false);
  const said = useRef<HTMLDivElement>(null);
  // While it restarts there is no button here, and what it says stays.
  useFocusAfter(`${restart} ${open}`, () => said.current?.focus());
  if (state === undefined) return null;
  const { version, branch, date, blocked, apart } = state;
  // Whoever works on nntp2 in this copy gets new code in their own way, so nothing is offered.
  const target = apart ? undefined : state.target;
  return (
    <section className="update" aria-label="Version" data-testid="update">
      <div role="status" ref={said} tabIndex={-1}>
        {restart === "waiting" ? (
          <Meta>Restarting…</Meta>
        ) : restart === "late" ? (
          <Status kind="failed">nntp2 has not come back. Look in the terminal it runs in.</Status>
        ) : target !== undefined ? (
          <Meta>A new version of nntp2 is available</Meta>
        ) : (
          <Meta>
            Version {version}
            {branch !== undefined && <> on {branch}</>}
            {date !== undefined && <>, {new Date(date).toLocaleDateString()}</>}.
            {check.isSuccess && <> {state.target === undefined ? "This is the newest version." : blocked}</>}
          </Meta>
        )}
      </div>
      {restart === "no" &&
        (target !== undefined ? (
          <Act onClick={() => setOpen(true)}>{blocked === undefined ? "Update" : "How to update"}</Act>
        ) : (
          <Act onClick={() => check.mutate()} busy={check.isPending} waiting="Checking…">
            Check for updates
          </Act>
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
          <Actions>
            {/* It has the focus, so a second Enter starts nothing. `showModal` looks for the attribute, which React's `autoFocus` does not set. */}
            <Act onClick={() => setOpen(false)} ref={(button) => button?.setAttribute("autofocus", "")}>
              {blocked === undefined ? "Cancel" : "Close"}
            </Act>
            {blocked === undefined && (
              <Button
                onClick={() => update.mutate(target, { onSuccess: () => setOpen(false) })}
                busy={update.isPending}
                waiting="Updating…"
              >
                Update now
              </Button>
            )}
          </Actions>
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
          <ul className="updates">
            {updates.map((u) => (
              <li key={u.commit}>{u.subject}</li>
            ))}
          </ul>
        </>
      )}
      <Meta>
        From <code>{origin}</code>
      </Meta>
    </>
  );
}

/** Why the app cannot do it, and what to run instead if that helps. */
function HowTo({ blocked, commands, shell }: { blocked: string; commands: readonly string[]; shell: Shell }) {
  return (
    <>
      <Status kind="waits">{blocked}</Status>
      {commands.length > 0 && (
        <>
          <p>Then run this in a terminal:</p>
          <pre>{inTurnLines(commands, shell)}</pre>
        </>
      )}
    </>
  );
}
