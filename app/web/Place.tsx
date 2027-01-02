/** Where you publish: what the place is, a test of it, moving to another address, and while that goes on, who has not followed and ending it. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { githubRepository } from "../../src/githubaddress.ts";
import { sharedPlaceNote } from "../../src/placecode.ts";
import { isStatic } from "../../src/staticaddress.ts";
import { MOVE_NOTE, oldPlaceNote, OTHERS_NOTE, reminder } from "../../src/moving.ts";
import type { Left, MovedRepository, MovingView, Status as You } from "../types.ts";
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
import { PLACES, type PlaceKind, repositoryName } from "./Profile.tsx";
import { CodePlace, NewCode } from "./CodePlace.tsx";
import { FollowSharer } from "./FollowSharer.tsx";
import { connectHost, ConnectPlace, UnusedBuckets } from "./ConnectPlace.tsx";
import { NO_SFTP, SftpFields, sftpRequest } from "./SftpPlace.tsx";
import { SignIn } from "./SignIn.tsx";
import { SITE_KEY, SiteHint } from "./SitePlace.tsx";
import { BUCKET_KEY, NO_STATIC, StaticFields, staticRequest } from "./StaticFields.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** Whether the user can move to another place now: not while a move goes on, on a branch, or with no address people can read. */
export const canMove = ({ location, moving, branch }: You): boolean =>
  location !== undefined && moving === undefined && branch === undefined;

/** With an address that people cannot read the user at, the profile page says what to do. It has no heading: the tab that it is in has the words. */
export function Place({ status }: { status: You }) {
  const { location, moving, destination } = status;
  const top = useRef<HTMLDivElement>(null);
  const [ended, setEnded] = useState<MovedRepository["left"]>();
  const isMoving = moving !== undefined;
  const was = useRef(isMoving);
  // The button that started or ended a move goes with it.
  useLayoutEffect(() => {
    if (was.current !== isMoving) moveFocus(null, top.current);
    was.current = isMoving;
  }, [isMoving]);
  if (location === undefined && destination === undefined) return <Nowhere meDir={status.meDir} />;
  return (
    <div ref={top} role="group" aria-label="Where you publish" tabIndex={-1} data-testid="place">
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
      {destination?.sharedBy !== undefined && (
        <>
          <p>{sharedPlaceNote(destination.sharedBy)}</p>
          <FollowSharer by={destination.sharedBy} top={top} />
          <NewCode status={status} />
        </>
      )}
      {/* A guest has no key of their own to change. */}
      {destination?.signInOf !== undefined && destination.sharedBy === undefined && (
        <SignIn
          of={destination.signInOf}
          change={
            "firebase" in destination.signInOf
              ? "Change the key file"
              : destination.signIn === "token"
                ? "Change the token"
                : "Change the key"
          }
        />
      )}
      <UnusedBuckets />
      <TestPlace />
      <Notice>{ended !== undefined && moving === undefined && oldPlaceNote(ended)}</Notice>
      {location === undefined ? null : moving !== undefined ? (
        <Moving status={status} moving={moving} to={location} onEnded={setEnded} />
      ) : canMove(status) ? (
        <MoveForm status={status} />
      ) : (
        <Hint>You can move only from the default branch.</Hint>
      )}
    </div>
  );
}

/** The content repository has no `origin`. */
function Nowhere({ meDir }: { meDir: string }) {
  const asked = useAskedToTestPlace();
  // There is nothing to test, and while the address asks for it the other tab would not open.
  useEffect(() => {
    if (asked) takeTestPlace();
  }, [asked]);
  return (
    <p>
      You publish nowhere: your content repository has no <code>origin</code>. To give it one, run{" "}
      <code>git remote add origin &lt;address&gt;</code> in <code>{meDir}</code>, with the HTTPS address of a repository
      that anyone can read.
    </p>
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
        <Act busy={test.isPending} onClick={start}>
          Test again
        </Act>
      </Actions>
    </div>
  );
}

/**
 * Asks where the posts should be kept, as the first step of setting up does,
 * with the boxes of each answer. GitHub is left out for someone who is there:
 * its answer is the repository they have. Codeberg is left out: a move makes a
 * repository on GitHub alone, and one made on Codeberg is a git repository of
 * your own. Firebase Hosting is left out for someone who is there.
 */
function MoveForm({ status }: { status: You }) {
  const now = status.destination?.signInOf;
  const answers = PLACES.filter(
    ([of]) =>
      of !== "codeberg" &&
      !(now !== undefined && of in now) &&
      (of !== "github" || githubRepository(status.location ?? "") === undefined),
  );
  const [kind, setKind] = useState<PlaceKind>(answers[0]![0]);
  const [name, setName] = useState(repositoryName(status.profile?.handle ?? ""));
  const [location, setLocation] = useState("");
  const [push, setPush] = useState("");
  const [files, setFiles] = useState(NO_STATIC);
  const [server, setServer] = useState(NO_SFTP);
  const move = useMoveRepository();
  const form = useId();
  const account = connectHost(kind);
  const samePlaceKey = now !== undefined && "name" in now && now.name === BUCKET_KEY.name;
  const typed = (label: string, value: string, set: (v: string) => void, placeholder: string, required = true) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder={placeholder}
          readOnly={move.isPending}
          required={required}
        />
      )}
    </Field>
  );
  return (
    <details>
      <summary>Move to another place</summary>
      <p>{MOVE_NOTE}</p>
      <form
        id={form}
        onSubmit={(e) => {
          e.preventDefault();
          if (kind === "github") move.mutate({ name: name.trim() });
          else if (kind === "static") move.mutate(staticRequest(files));
          else if (kind === "sftp") move.mutate(sftpRequest(server));
          else if (kind === "firebase") move.mutate({ firebase: true });
          else move.mutate({ location: location.trim(), ...(push.trim() === "" ? {} : { push: push.trim() }) });
        }}
      >
        <Choices legend="Where should your posts be kept?" one>
          {answers.map(([of, label]) => (
            <Choice key={of} chosen={kind === of} onChange={() => setKind(of)}>
              {label}
            </Choice>
          ))}
        </Choices>
        {kind === "github" ? (
          <>
            {typed("Name of the repository", name, setName, "<handle>-nntp2")}
            <Hint>
              It is made in the account this computer is signed in to, public and empty. If you have one by that name
              already, it is used.
            </Hint>
          </>
        ) : kind === "static" ? (
          <>
            <Hint>
              Make the place public first, as the README says under &ldquo;Publishing to a static host&rdquo;.
            </Hint>
            <StaticFields value={files} onChange={setFiles} />
          </>
        ) : kind === "sftp" ? (
          <SftpFields value={server} onChange={setServer} />
        ) : kind === "firebase" ? (
          <SiteHint />
        ) : account !== undefined || kind === "code" ? null : (
          <>
            <Hint>
              Make the new repository first, on any git host. It has to be public and empty. For a repository that you
              renamed, give its new address.
            </Hint>
            {typed("New address", location, setLocation, "https://codeberg.org/<account>/<repository>.git")}
            {typed(
              "Address to push to, if it is another one (optional)",
              push,
              setPush,
              "git@codeberg.org:<account>/<repository>.git",
              false,
            )}
          </>
        )}
      </form>
      {kind === "firebase" && <SignIn of={SITE_KEY} />}
      {kind === "static" && files.kind === "bucket" && (
        <>
          <SignIn of={BUCKET_KEY} />
          {samePlaceKey && (
            <Hint>
              The place you publish to now signs in with this key too, and goes on getting what you publish until you
              end the move. Change it only to a key that works for both.
            </Hint>
          )}
        </>
      )}
      {account !== undefined ? (
        // It has a form of its own, which cannot be in the one above. So has the next.
        <ConnectPlace key={account} id={`${form}-${account}`} hidden={false} host={account} moves />
      ) : kind === "code" ? (
        <CodePlace id={`${form}-code`} hidden={false} moves />
      ) : (
        <>
          <ErrorText error={move.error} />
          <Actions>
            <Button type="submit" form={form} busy={move.isPending} waiting="Moving…">
              Move and publish
            </Button>
          </Actions>
        </>
      )}
    </details>
  );
}

/** What is left at an old place, when the server does not say. */
const NOTHING_LEFT: Left = { costs: false, signIn: [] };

/** Who a post about the move is for. */
type Audience = "them" | "everyone";

/** Both addresses, who still reads the old one, the two posts about it, and the end of the move. */
function Moving(props: { status: You; moving: MovingView; to: string; onEnded: (left: Left) => void }) {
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
      ({ question, left }) => (question === undefined ? onEnded(left ?? NOTHING_LEFT) : setAsking(question)),
      () => undefined,
    );
  };
  return (
    <>
      <p>
        What you publish goes to your old place too: <code>{from}</code>
      </p>
      {/* Nothing here says whether someone shares it. Where the new place is a shared one, its field takes both codes. */}
      {isStatic(from) && status.destination?.sharedBy === undefined && <NewCode status={status} ofOldPlace />}
      {!told && (
        <Status kind="waits">
          Your old place does not have your new address yet, so nobody who reads you there is told. The next publish
          tries again.
        </Status>
      )}
      <Section label="Still reading you at the old place">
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
        <Button busy={finish.isPending} onClick={() => end(false)}>
          Stop publishing to the old place
        </Button>
      </Actions>
      {asking !== undefined && (
        <Dialog title="Stop publishing to the old place?" onClose={() => setAsking(undefined)}>
          <p>{asking}</p>
          <Hint>{oldPlaceNote()}</Hint>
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
