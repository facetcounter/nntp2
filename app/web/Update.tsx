/** Which version of nntp2 runs, and the way to a new one, or to the code that is on disk already. */
import { type ReactNode, useRef, useState } from "react";
import { type Shell, inTurnLines } from "../../src/shell.ts";
import type { AppState } from "../types.ts";
import { useFocusAfter } from "./focus.ts";
import { useAppState, useCheckForUpdate, useRestartApp, useServer, useUpdateApp } from "./queries.ts";
import { useRestart } from "./useRestart.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Status } from "./ui/Status.tsx";

/** What is at the foot of the left column, and under a step of setting up. */
export function Update() {
  const { data: state } = useAppState();
  const { data: server } = useServer();
  const check = useCheckForUpdate();
  const update = useUpdateApp();
  const again = useRestartApp();
  const restart = useRestart(update.data ?? again.data);
  // What a dialog asks about: a restart, or an update to what was known when it opened, and not to a copy that follows.
  // A check on the side can find a newer version meanwhile, and the user gets only what they saw. The server refuses
  // once that is not the newest known.
  const [asked, setAsked] = useState<"restart" | AppState>();
  const open = asked !== undefined;
  const said = useRef<HTMLDivElement>(null);
  // While it restarts there is no button here, and what it says stays.
  useFocusAfter(`${restart} ${open}`, () => said.current?.focus());
  // The page and the server may no longer agree, so this comes before a new version.
  const stale = server?.stale === true;
  if (state === undefined && !stale) return null;
  // Whoever works on nntp2 in this copy gets new code in their own way, so nothing is offered.
  const target = stale || state?.apart ? undefined : state?.target;
  const blocked = stale ? server.blocked?.why : state?.blocked;
  const close = () => setAsked(undefined);
  const shown = asked === "restart" ? undefined : asked;
  return (
    <section className="update" aria-label="Version" data-testid="update">
      <div role="status" ref={said} tabIndex={-1}>
        {restart === "waiting" ? (
          <Meta>Restarting…</Meta>
        ) : restart === "late" ? (
          <Status kind="failed">nntp2 has not come back. Look in the terminal it runs in.</Status>
        ) : stale ? (
          <Status kind="waits">nntp2 has changed since this app started</Status>
        ) : target !== undefined ? (
          <Meta>A new version of nntp2 is available</Meta>
        ) : (
          state !== undefined && (
            <Meta>
              Version {state.version}
              {state.branch !== undefined && <> on {state.branch}</>}
              {state.date !== undefined && <>, {new Date(state.date).toLocaleDateString()}</>}.
              {check.isSuccess && <> {state.target === undefined ? "This is the newest version." : blocked}</>}
            </Meta>
          )
        )}
      </div>
      {restart === "no" &&
        (stale ? (
          <Act onClick={() => setAsked("restart")}>{blocked === undefined ? "Restart" : "How to restart"}</Act>
        ) : target !== undefined ? (
          <Act onClick={() => setAsked(state)}>{blocked === undefined ? "Update" : "How to update"}</Act>
        ) : (
          <Act onClick={() => check.mutate()} busy={check.isPending} waiting="Checking…">
            Check for updates
          </Act>
        ))}
      <ErrorText error={check.error} />
      {/* The dialog shows these while it is open. */}
      {!open && <ErrorText error={update.error ?? again.error} />}
      {asked === "restart" && stale && (
        <Ask
          title={blocked === undefined ? "Restart nntp2" : "How to restart nntp2"}
          blocked={blocked}
          commands={server.blocked?.commands ?? []}
          shell={state?.shell ?? "sh"}
          error={again.error}
          onClose={close}
          button={
            <Button
              onClick={() => again.mutate(undefined, { onSuccess: close })}
              busy={again.isPending}
              waiting="Restarting…"
            >
              Restart now
            </Button>
          }
        >
          <p>The code of nntp2 on this computer is not what the app started with. A restart has the app run it.</p>
        </Ask>
      )}
      {shown?.target !== undefined && (
        <Ask
          title={shown.blocked === undefined ? "Update nntp2" : "How to update nntp2"}
          blocked={shown.blocked}
          commands={shown.commands}
          shell={shown.shell}
          error={update.error}
          onClose={close}
          button={
            <Button
              onClick={() => update.mutate(shown.target!, { onSuccess: close })}
              busy={update.isPending}
              waiting="Updating…"
            >
              Update now
            </Button>
          }
        >
          <WhatIsNew state={shown} />
          <Notice>
            {state?.target !== shown.target &&
              "Something newer has come out since you opened this. Close it and open it again to see what that changes."}
          </Notice>
        </Ask>
      )}
    </section>
  );
}

/** Asks before the app restarts, with the `button` that has it do so. When it is `blocked`, says how to do it instead. */
function Ask({
  title,
  blocked,
  commands,
  shell,
  error,
  onClose,
  button,
  children,
}: {
  title: string;
  blocked: string | undefined;
  commands: readonly string[];
  shell: Shell;
  error: Error | null;
  onClose: () => void;
  button: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      {children}
      {blocked === undefined ? (
        <p>Your content is not touched. The app restarts, and anything that you typed and have not posted is lost.</p>
      ) : (
        <HowTo blocked={blocked} commands={commands} shell={shell} />
      )}
      <ErrorText error={error} />
      <Actions>
        {/* It has the focus, so a second Enter starts nothing. `showModal` looks for the attribute, which React's `autoFocus` does not set. */}
        <Act onClick={onClose} ref={(button) => button?.setAttribute("autofocus", "")}>
          {blocked === undefined ? "Cancel" : "Close"}
        </Act>
        {blocked === undefined && button}
      </Actions>
    </Dialog>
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
