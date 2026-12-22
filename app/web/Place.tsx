/** Where you publish: what the place is, a test of it, moving to another address, and while that goes on, who has not followed and ending it. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MOVE_NOTE, OLD_PLACE_NOTE, OTHERS_NOTE, reminder } from "../../src/moving.ts";
import { isStatic } from "../../src/staticaddress.ts";
import type { MovingView, Status as You } from "../types.ts";
import { Compose } from "./Compose.tsx";
import { moveFocus, usePanelFocus } from "./focus.ts";
import { connectionName } from "./names.ts";
import { useConnections, useFinishMove, useMoveRepository, useTestPlace } from "./queries.ts";
import { Checks, stopped } from "./Troubleshoot.tsx";
import { takeTestPlace, useAskedToTestPlace } from "./usePage.ts";
import { noteOn } from "./useReaders.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** Nothing when the content repository has no `origin`. With one that does not say where people read you, the page says elsewhere what to do. */
export function Place({ status }: { status: You }) {
  const { location, moving, branch, destination } = status;
  const heading = useRef<HTMLHeadingElement>(null);
  const [ended, setEnded] = useState(false);
  const isMoving = moving !== undefined;
  const was = useRef(isMoving);
  // The button that started or ended a move goes with it.
  useLayoutEffect(() => {
    if (was.current !== isMoving) moveFocus(null, heading.current);
    was.current = isMoving;
  }, [isMoving]);
  if (location === undefined && destination === undefined) return null;
  return (
    <Section label="Where you publish" heading={heading} data-testid="place">
      {destination !== undefined && (
        <p>
          <strong>{destination.name}</strong>
        </p>
      )}
      {location !== undefined && (
        <p>
          People read you at <code>{location}</code>
        </p>
      )}
      {destination !== undefined && (
        <p>
          You publish with {destination.publishesWith}.
          {destination.signIn !== "none" && <> It signs in with {destination.signsInWith}.</>}
        </p>
      )}
      <TestPlace />
      <Notice>{ended && moving === undefined && OLD_PLACE_NOTE}</Notice>
      {location === undefined ? null : moving !== undefined ? (
        <Moving status={status} moving={moving} to={location} onEnded={() => setEnded(true)} />
      ) : isStatic(location) ? (
        <Hint>You cannot move away from a bucket or a web server yet.</Hint>
      ) : branch === undefined ? (
        <MoveForm />
      ) : (
        <Hint>You can move only from the default branch.</Hint>
      )}
    </Section>
  );
}

/** A button that tests the place, and shows what it found in its place. */
function TestPlace() {
  const [open, setOpen] = useState(false);
  const { opener, box } = usePanelFocus<HTMLDivElement>(open);
  const test = useTestPlace();
  const { mutate, isPending } = test;
  const start = () => mutate();
  const asked = useAskedToTestPlace();
  // "Test where you publish", beside a publish that failed, is a link to here.
  if (asked && !open) setOpen(true);
  useEffect(() => {
    if (!asked || !takeTestPlace()) return;
    if (!isPending) mutate();
    // One that is open already does not get the focus by opening.
    box.current?.focus();
  }, [asked, isPending, mutate, box]);
  if (!open) {
    return (
      <Act
        ref={opener}
        onClick={() => {
          setOpen(true);
          start();
        }}
      >
        Test
      </Act>
    );
  }
  return (
    <div ref={box} role="group" aria-label="Test of where you publish" tabIndex={-1}>
      <div role="status">
        {test.isPending && <Hint>Testing where you publish. This can take a minute…</Hint>}
        {test.data !== undefined && (
          <p>
            {stopped(test.data)
              ? "Something stops a publish, or stops people reading you. What to do is under the tests that failed."
              : "Nothing stops a publish now."}
          </p>
        )}
      </div>
      <ErrorText error={test.error} />
      {test.data !== undefined && <Checks tested={test.data} note="not yet" />}
      <Actions>
        <Act onClick={() => setOpen(false)}>Close</Act>
        <Act
          aria-disabled={test.isPending}
          onClick={() => {
            if (!test.isPending) start();
          }}
        >
          Test again
        </Act>
      </Actions>
    </div>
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
      <Hint>
        Make the new repository first, on any git host. It has to be public and empty. For a repository that you
        renamed, give its new address.
      </Hint>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const request = { location: location.trim(), ...(push.trim() === "" ? {} : { push: push.trim() }) };
          move.mutate(request);
        }}
      >
        <Field label="New address">
          {(control) => (
            <input
              {...control}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="https://codeberg.org/<account>/<repository>.git"
              readOnly={move.isPending}
              required
            />
          )}
        </Field>
        <Field label="Address to push to, if it is another one (optional)">
          {(control) => (
            <input
              {...control}
              value={push}
              onChange={(e) => setPush(e.target.value)}
              placeholder="git@codeberg.org:<account>/<repository>.git"
              readOnly={move.isPending}
            />
          )}
        </Field>
        <ErrorText error={move.error} />
        <Actions>
          <Button type="submit" disabled={move.isPending}>
            {move.isPending ? "Moving…" : "Move and publish"}
          </Button>
        </Actions>
      </form>
    </details>
  );
}

/** Who a post about the move is for. */
type Audience = "them" | "everyone";

/** Both addresses, who still reads the old one, the two posts about it, and the end of the move. */
function Moving(props: { status: You; moving: MovingView; to: string; onEnded: () => void }) {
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
        <Status kind="waits">
          Your old place does not have your new address yet, so nobody who reads you there is told. The next publish
          tries again.
        </Status>
      )}
      <Section label="Still reading you at the old place" level={3}>
        {stillThere.length === 0 ? (
          <p>None of your connections, as of your last fetch.</p>
        ) : (
          <ul>
            {stillThere.map((c) => (
              <li key={c.publicKey}>{c.name}</li>
            ))}
          </ul>
        )}
        <Hint>{OTHERS_NOTE}</Hint>
      </Section>
      {writing !== undefined ? (
        <div ref={box} role="group" tabIndex={-1} aria-label={writing === "them" ? "Remind them" : "Tell everyone"}>
          {writing === "them" && leftOut.length > 0 && (
            <Status kind="waits">
              Nothing private can be sent to these, whose nntp2 is too old: {new Intl.ListFormat("en").format(leftOut)}
            </Status>
          )}
          <Compose
            draft={{
              text: reminder(status.publicKey!, from, to),
              ...(writing === "them" ? { to: reached } : {}),
            }}
            onPosted={() => setWriting(undefined)}
          />
          <Act onClick={() => setWriting(undefined)}>Close without posting</Act>
        </div>
      ) : (
        <Actions>
          {reached.length > 0 && (
            <Act ref={opened === "them" ? opener : undefined} onClick={() => open("them")}>
              Remind them
            </Act>
          )}
          <Act ref={opened === "everyone" ? opener : undefined} onClick={() => open("everyone")}>
            Tell everyone
          </Act>
        </Actions>
      )}
      <ErrorText error={finish.error} />
      <Actions>
        <Button disabled={finish.isPending} onClick={() => end(false)}>
          Stop publishing to the old place
        </Button>
      </Actions>
      {asking !== undefined && (
        <Dialog title="Stop publishing to the old place?" onClose={() => setAsking(undefined)}>
          <p>{asking}</p>
          <Hint>{OLD_PLACE_NOTE}</Hint>
          <Actions>
            {/* It has the focus, so a second Enter ends nothing. */}
            <Act onClick={() => setAsking(undefined)} ref={(button) => button?.setAttribute("autofocus", "")}>
              Cancel
            </Act>
            <Button onClick={() => end(true)}>Stop publishing there</Button>
          </Actions>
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
