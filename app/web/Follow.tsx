/** Reading someone at another address: where they say they moved to, where others read them, or one the user was sent. */
import { useRef, useState } from "react";
import { hasMoved } from "../../src/moving.ts";
import { CONNECTION_PUBLIC } from "../../src/privacy.ts";
import type { ConnectionView } from "../types.ts";
import { content, moveFocus, usePanelFocus } from "./focus.ts";
import { connectionName } from "./names.ts";
import { useFollow, useMoved } from "./useFollow.ts";
import { PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Status } from "./ui/Status.tsx";

/** Whether another address is known for `c`. */
export const canFollow = (c: ConnectionView): boolean => c.moved !== undefined || (c.elsewhere ?? []).length > 0;

/** Each other address that is known for a connection, with the button that reads them there. Nothing with none. */
export function Follow({ c }: { c: ConnectionView }) {
  const list = useRef<HTMLDivElement>(null);
  // The button goes with the address, so the row gets the focus.
  const follow = useFollow(c, () =>
    moveFocus(list.current, document.querySelector(`[data-key="${c.connection.publicKey}"]`)),
  );
  const name = connectionName(c);
  return (
    <>
      {canFollow(c) && (
        <div ref={list} data-testid="follow">
          {c.moved !== undefined && (
            <Status
              kind="waits"
              action={
                <Act aria-label={`Read them there: ${name}`} busy={follow.busy} onClick={() => follow.go()}>
                  Read them there
                </Act>
              }
            >
              <p>
                {name} publishes somewhere else now: <code>{c.moved}</code>
              </p>
            </Status>
          )}
          {(c.elsewhere ?? []).map((e) => (
            <Status
              key={e.location}
              kind="note"
              action={
                <Act
                  aria-label={`Try there: ${name} at ${e.location}`}
                  busy={follow.busy}
                  onClick={() => follow.go(e.location)}
                >
                  Try there
                </Act>
              }
            >
              <p>
                {e.name} reads {name} at <code>{e.location}</code>
              </p>
            </Status>
          ))}
          <Hint>Their host then sees that someone at your address reads them. {CONNECTION_PUBLIC}</Hint>
        </div>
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
      <Actions>
        {/* It has the focus, so a second Enter changes nothing. */}
        <Act onClick={follow.no} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </Act>
        <Button onClick={follow.yes}>Read them there and publish</Button>
      </Actions>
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
  // The question takes the place of the button, and the button that of the question.
  const { opener, box } = usePanelFocus<HTMLDivElement>(follow.question !== undefined);
  return (
    <details>
      <summary>Their address changed</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setDone(false);
          follow.go(address.trim());
        }}
      >
        <Field label="Their new address">
          {(control) => (
            <input
              {...control}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="https://github.com/<them>/<handle>-nntp2.git"
              readOnly={follow.running}
              required
            />
          )}
        </Field>
        <Hint>
          Nothing changes unless what is there is signed with the public key above, and is not older than what you have.
          The name you gave them stays. {CONNECTION_PUBLIC}
        </Hint>
        <ErrorText error={follow.error} />
        <Notice>{done && "You read them at the new address now."}</Notice>
        {follow.question === undefined ? (
          <Actions>
            <Button ref={opener} type="submit" busy={follow.running} waiting="Working…" disabled={follow.busy}>
              Read them there and publish
            </Button>
          </Actions>
        ) : (
          // In the form and not in a dialog of its own: this is in a dialog already.
          <div ref={box} role="alert" tabIndex={-1}>
            <Status kind="waits">{follow.question}</Status>
            <Actions>
              <Act onClick={follow.no}>No</Act>
              <Button onClick={follow.yes}>Yes, read them there</Button>
            </Actions>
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
        <Status
          kind="waits"
          data-testid="moved"
          action={
            <Actions>
              {others.length === 0 ? <ReadThere c={only} /> : <Act href={PAGES.connections}>See where</Act>}
              <Act
                onClick={({ currentTarget: button }) => {
                  notNow();
                  moveFocus(button, content());
                }}
              >
                Not now
              </Act>
            </Actions>
          }
        >
          {hasMoved(moved.map(connectionName))}
        </Status>
      )}
    </div>
  );
}

function ReadThere({ c }: { c: ConnectionView }) {
  const button = useRef<HTMLButtonElement>(null);
  const follow = useFollow(c, () => moveFocus(button.current, content()));
  return (
    <>
      <Act ref={button} busy={follow.busy} onClick={() => follow.go()}>
        Read them there
      </Act>
      <ErrorText error={follow.error} />
      <Question name={connectionName(c)} follow={follow} />
    </>
  );
}
