/** Where you publish: moving to another address, and while that goes on, who has not followed and ending it. */
import { useLayoutEffect, useRef, useState } from "react";
import { MOVE_NOTE, OLD_PLACE_NOTE, OTHERS_NOTE, reminder } from "../../src/moving.ts";
import type { MovingView, Status } from "../types.ts";
import { Compose } from "./Compose.tsx";
import { moveFocus, usePanelFocus } from "./focus.ts";
import { connectionName } from "./names.ts";
import { useConnections, useFinishMove, useMoveRepository } from "./queries.ts";
import { noteOn } from "./useReaders.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Notice } from "./ui/Notice.tsx";

/** Nothing when the address that people read you at is not known: the page says elsewhere what to do about that. */
export function Place({ status }: { status: Status }) {
  const { location, moving, branch } = status;
  const heading = useRef<HTMLHeadingElement>(null);
  const [ended, setEnded] = useState(false);
  const isMoving = moving !== undefined;
  const was = useRef(isMoving);
  // The button that started or ended a move goes with it.
  useLayoutEffect(() => {
    if (was.current !== isMoving) moveFocus(null, heading.current);
    was.current = isMoving;
  }, [isMoving]);
  if (location === undefined) return null;
  return (
    <section className="card" data-testid="place">
      <h2 ref={heading} tabIndex={-1}>
        Where you publish
      </h2>
      <p>
        People read you at <code>{location}</code>
      </p>
      <Notice>{ended && moving === undefined && OLD_PLACE_NOTE}</Notice>
      {moving !== undefined ? (
        <Moving status={status} moving={moving} to={location} onEnded={() => setEnded(true)} />
      ) : branch === undefined ? (
        <MoveForm />
      ) : (
        <p className="muted small">You can move only from the default branch.</p>
      )}
    </section>
  );
}

function MoveForm() {
  const [location, setLocation] = useState("");
  const [push, setPush] = useState("");
  const move = useMoveRepository();
  return (
    <details>
      <summary>Move to another place</summary>
      <p>{MOVE_NOTE}</p>
      <p className="muted small">
        Make the new repository first, on any git host. It has to be public and empty. For a repository that you
        renamed, give its new address.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const request = { location: location.trim(), ...(push.trim() === "" ? {} : { push: push.trim() }) };
          move.mutate(request);
        }}
      >
        <label>
          New address
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="https://codeberg.org/<account>/<repository>.git"
            readOnly={move.isPending}
            required
          />
        </label>
        <label>
          Address to push to, if it is another one <span className="muted small">(optional)</span>
          <input
            value={push}
            onChange={(e) => setPush(e.target.value)}
            placeholder="git@codeberg.org:<account>/<repository>.git"
            readOnly={move.isPending}
          />
        </label>
        <ErrorText error={move.error} />
        <div className="row end">
          <button type="submit" disabled={move.isPending}>
            {move.isPending ? "Moving…" : "Move and publish"}
          </button>
        </div>
      </form>
    </details>
  );
}

/** Who a post about the move is for. */
type Audience = "them" | "everyone";

/** Both addresses, who still reads the old one, the two posts about it, and the end of the move. */
function Moving(props: { status: Status; moving: MovingView; to: string; onEnded: () => void }) {
  const { status, moving, to, onEnded } = props;
  const { from, told, stillThere } = moving;
  const finish = useFinishMove();
  const [asking, setAsking] = useState<string>();
  const [writing, setWriting] = useState<Audience>();
  // Which button opened the box last: it gets the focus back.
  const [opened, setOpened] = useState<Audience>();
  const { opener, box } = usePanelFocus<HTMLDivElement>(writing !== undefined);
  const { reached, leftOut } = useReached(stillThere.map((c) => c.publicKey));
  const open = (what: Audience) => {
    setOpened(what);
    setWriting(what);
  };
  // It comes back with a question when someone would lose the user.
  const end = (confirm: boolean) => {
    setAsking(undefined);
    void finish.mutateAsync(confirm).then(
      ({ question }) => (question === undefined ? onEnded() : setAsking(question)),
      () => undefined,
    );
  };
  return (
    <>
      <p>
        What you publish goes to your old place too: <code>{from}</code>
      </p>
      {!told && (
        <p className="warning small">
          Your old place does not have your new address yet, so nobody who reads you there is told. The next publish
          tries again.
        </p>
      )}
      <h3>Still reading you at the old place</h3>
      {stillThere.length === 0 ? (
        <p>None of your connections, as of your last fetch.</p>
      ) : (
        <ul>
          {stillThere.map((c) => (
            <li key={c.publicKey}>{c.name}</li>
          ))}
        </ul>
      )}
      <p className="muted small">{OTHERS_NOTE}</p>
      {writing !== undefined ? (
        <div ref={box} role="group" tabIndex={-1} aria-label={writing === "them" ? "Remind them" : "Tell everyone"}>
          {writing === "them" && leftOut.length > 0 && (
            <p className="warning small">
              Nothing private can be sent to these, whose nntp2 is too old: {new Intl.ListFormat("en").format(leftOut)}
            </p>
          )}
          <Compose
            draft={{
              text: reminder(status.publicKey!, from, to),
              ...(writing === "them" ? { to: reached } : {}),
            }}
            onPosted={() => setWriting(undefined)}
          />
          <button className="secondary small" onClick={() => setWriting(undefined)}>
            Close without posting
          </button>
        </div>
      ) : (
        <div className="row">
          {reached.length > 0 && (
            <button
              className="secondary small"
              ref={opened === "them" ? opener : undefined}
              onClick={() => open("them")}
            >
              Remind them
            </button>
          )}
          <button
            className="secondary small"
            ref={opened === "everyone" ? opener : undefined}
            onClick={() => open("everyone")}
          >
            Tell everyone
          </button>
        </div>
      )}
      <ErrorText error={finish.error} />
      <div className="row end">
        <button disabled={finish.isPending} onClick={() => end(false)}>
          Stop publishing to the old place
        </button>
      </div>
      {asking !== undefined && (
        <Dialog title="Stop publishing to the old place?" onClose={() => setAsking(undefined)}>
          <p>{asking}</p>
          <p className="muted small">{OLD_PLACE_NOTE}</p>
          <div className="row end">
            {/* It has the focus, so a second Enter ends nothing. */}
            <button
              className="secondary"
              onClick={() => setAsking(undefined)}
              ref={(button) => button?.setAttribute("autofocus", "")}
            >
              Cancel
            </button>
            <button onClick={() => end(true)}>Stop publishing there</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Which of `people` a private post can be for, by public key, and the names of those it cannot. */
function useReached(people: readonly string[]) {
  const { data: list } = useConnections();
  const views = (list?.connections ?? []).filter((c) => people.includes(c.connection.publicKey));
  // Whether they read the user is known: they do, at the old place.
  const hasKey = views.filter((c) => noteOn(c, undefined) !== "no-key");
  return {
    reached: hasKey.map((c) => c.connection.publicKey),
    leftOut: views.filter((c) => !hasKey.includes(c)).map(connectionName),
  };
}
