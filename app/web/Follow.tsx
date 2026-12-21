/** Reading someone at another address: where they say they moved to, where others read them, or one the user was sent. */
import { useRef, useState } from "react";
import { hasMoved } from "../../src/moving.ts";
import { CONNECTION_PUBLIC } from "../../src/privacy.ts";
import type { ConnectionView } from "../types.ts";
import { content, moveFocus } from "./focus.ts";
import { connectionName } from "./names.ts";
import { useFollow, useMoved } from "./useFollow.ts";
import { PAGES } from "./usePage.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Notice } from "./ui/Notice.tsx";

/** Whether another address is known for `c`. */
export const canFollow = (c: ConnectionView): boolean => c.moved !== undefined || (c.elsewhere ?? []).length > 0;

/** Each other address that is known for a connection, with the button that reads them there. Nothing with none. */
export function Follow({ c }: { c: ConnectionView }) {
  const list = useRef<HTMLUListElement>(null);
  // The button goes with the address, so the row gets the focus.
  const follow = useFollow(c, () =>
    moveFocus(list.current, document.querySelector(`[data-key="${c.connection.publicKey}"]`)),
  );
  const name = connectionName(c);
  return (
    <>
      {canFollow(c) && (
        <ul ref={list} className="follow" data-testid="follow">
          {c.moved !== undefined && (
            <li>
              <p>
                {name} publishes somewhere else now: <code>{c.moved}</code>
              </p>
              <button
                className="small"
                aria-label={`Read them there: ${name}`}
                disabled={follow.busy}
                onClick={() => follow.go()}
              >
                Read them there
              </button>
            </li>
          )}
          {(c.elsewhere ?? []).map((e) => (
            <li key={e.location}>
              <p>
                {e.name} reads {name} at <code>{e.location}</code>
              </p>
              <button
                className="secondary small"
                aria-label={`Try there: ${name} at ${e.location}`}
                disabled={follow.busy}
                onClick={() => follow.go(e.location)}
              >
                Try there
              </button>
            </li>
          ))}
          <li className="muted">Their host then sees that someone at your address reads them. {CONNECTION_PUBLIC}</li>
        </ul>
      )}
      <ErrorText error={follow.error} />
      <Question name={name} follow={follow} />
    </>
  );
}

/** Asks before someone is read at an address that they do not name themselves. */
function Question({ name, follow }: { name: string; follow: ReturnType<typeof useFollow> }) {
  if (follow.question === undefined) return null;
  return (
    <Dialog title={`Read ${name} there?`} onClose={follow.no}>
      <p>{follow.question}</p>
      <div className="row end">
        {/* It has the focus, so a second Enter changes nothing. */}
        <button className="secondary" onClick={follow.no} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </button>
        <button onClick={follow.yes}>Read them there and publish</button>
      </div>
    </Dialog>
  );
}

/** In the details of a connection: the form for an address that they sent the user. */
export function ChangeAddress({ c }: { c: ConnectionView }) {
  const [address, setAddress] = useState("");
  const [done, setDone] = useState(false);
  const follow = useFollow(c, () => {
    setAddress("");
    setDone(true);
  });
  return (
    <details className="more small">
      <summary>Their address changed</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setDone(false);
          follow.go(address.trim());
        }}
      >
        <label>
          Their new address
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="https://github.com/<them>/<handle>-nntp2.git"
            readOnly={follow.running}
            required
          />
        </label>
        <p className="muted">
          Nothing changes unless what is there is signed with the public key above, and is not older than what you have.
          The name you gave them stays. {CONNECTION_PUBLIC}
        </p>
        <ErrorText error={follow.error} />
        <Notice>{done && "You read them at the new address now."}</Notice>
        {follow.question === undefined ? (
          <div className="row end">
            <button type="submit" disabled={follow.busy}>
              {follow.running ? "Working…" : "Read them there and publish"}
            </button>
          </div>
        ) : (
          // In the form and not in a dialog of its own: this is in a dialog already.
          <div role="alert">
            <p className="warning">{follow.question}</p>
            <div className="row end">
              <button type="button" className="secondary" onClick={follow.no}>
                No
              </button>
              <button type="button" onClick={follow.yes}>
                Yes, read them there
              </button>
            </div>
          </div>
        )}
      </form>
    </details>
  );
}

/** Over the feed, the connections who moved, in one line. */
export function Moved() {
  const { moved, notNow } = useMoved();
  const [only, ...others] = moved;
  return (
    <div role="status">
      {only !== undefined && (
        <div className="moved small" data-testid="moved">
          <p>{hasMoved(moved.map(connectionName))}</p>
          {others.length === 0 ? <ReadThere c={only} /> : <a href={PAGES.connections}>See where</a>}
          <button
            className="secondary small"
            onClick={() => {
              notNow();
              moveFocus(null, content());
            }}
          >
            Not now
          </button>
        </div>
      )}
    </div>
  );
}

function ReadThere({ c }: { c: ConnectionView }) {
  const button = useRef<HTMLButtonElement>(null);
  const follow = useFollow(c, () => moveFocus(button.current, content()));
  return (
    <>
      <button ref={button} className="small" disabled={follow.busy} onClick={() => follow.go()}>
        Read them there
      </button>
      <ErrorText error={follow.error} />
      <Question name={connectionName(c)} follow={follow} />
    </>
  );
}
