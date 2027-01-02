/** Content hosting for guests, in a bucket of the user's: every one that is remembered, and the way to another. */
import { useLayoutEffect, useRef, useState } from "react";
import { GUEST_HOST_NAMES, GUEST_HOSTS, type GuestBucket } from "../../src/guests/hosts.ts";
import { bucketKey } from "../../src/guests/remembered.ts";
import type { Shell } from "../../src/shell.ts";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { GuestLines } from "./GuestLines.tsx";
import { GuestBucketRow, KeyBoxes } from "./GuestBucketRow.tsx";
import { useFindSignIns } from "./queries.ts";
import { PickBucket } from "./PickBucket.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Rows } from "./ui/Rows.tsx";
import { useGuestBucket } from "./useGuestBucket.ts";
import { type AnotherBucket, type GuestPanel, useAnotherBucket, useGuests } from "./useGuests.ts";

/**
 * `own` is the bucket where the user publishes, if they do, and `canMove` whether the other tab has the way to another
 * place. With no bucket remembered it says who this is for, and a
 * button opens the form. Leaving the page forgets every sign-in and a code that is shown.
 */
export function SharePlace(props: { own: GuestBucket | undefined; shell: Shell; canMove: boolean }) {
  // Waits for the private memory: asking for a bucket that is remembered would be asking twice.
  return useGuestBucket().isLoading ? null : <SharePanel {...props} />;
}

function SharePanel(props: { own: GuestBucket | undefined; shell: Shell; canMove: boolean }) {
  const { own, shell, canMove } = props;
  const panel = useGuests();
  const { buckets, held, form, isBusy } = panel;
  /** The commands to copy take the place of the list, which stays as it was. `fromForm` is whether the form for another bucket opened them. */
  const [lines, setLines] = useState<{ readonly at: GuestBucket | undefined; readonly fromForm: boolean }>();
  const top = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  const hasNone = buckets.length === 0;
  const isAnother = form?.kind === "another";
  const showsLines = lines !== undefined;
  const openAnother = () => {
    cancelled.current = false;
    panel.openForm({ kind: "another" });
  };
  useFocusAfter([buckets.length, held.size, isAnother].join(" "), () => {
    // "Cancel" gives it back to the button that opened the form.
    moveFocus(null, cancelled.current ? opener.current : top.current);
    cancelled.current = false;
  });
  const showed = useRef(showsLines);
  useLayoutEffect(() => {
    if (showed.current !== showsLines) moveFocus(list.current, top.current);
    showed.current = showsLines;
  }, [showsLines]);
  return (
    <div ref={top} role="group" aria-label="Content hosting for guests" tabIndex={-1}>
      {lines !== undefined && (
        <GuestLines
          shell={shell}
          at={lines.at}
          onBack={(wrote) => {
            // The commands have their bucket remembered, which is what the form was open for. The memory is read
            // again in its own time, so the list may not have it yet.
            if (wrote && lines.fromForm) panel.closeForm();
            setLines(undefined);
          }}
        />
      )}
      <div ref={list} hidden={showsLines}>
        {!hasNone ? (
          <>
            <p>
              Every bucket you have hosted guests in, as nntp2 remembers it. No host is asked until you test a bucket,
              which signs in there so that you can look after its guests.
            </p>
            <Rows aria-label="Buckets with guests">
              {buckets.map((bucket) => (
                <GuestBucketRow
                  key={bucketKey(bucket.at)}
                  panel={panel}
                  bucket={bucket}
                  onLines={(at) => setLines({ at, fromForm: false })}
                />
              ))}
            </Rows>
          </>
        ) : isAnother ? (
          <WhatYouTakeOn />
        ) : (
          <WhoThisIsFor canMove={canMove} />
        )}
        {isAnother && (
          <AnotherBucketForm
            panel={panel}
            own={own}
            top={top}
            onByHand={() => setLines({ at: own?.host === "aws" ? own : undefined, fromForm: true })}
            onCancel={() => {
              cancelled.current = true;
              panel.closeForm();
            }}
          />
        )}
        <Actions>
          {!isAnother && (
            <Act ref={opener} onClick={openAnother}>
              {hasNone ? "Set up content hosting for guests" : "Host guests in another bucket"}
            </Act>
          )}
          {held.size > 0 && (
            <>
              <Act onClick={panel.signOutOfAll} disabled={isBusy}>
                Forget every sign-in
              </Act>
              <Hint>
                Leaving this page forgets them too. What a test shows is what the host has now, which can differ from
                what was remembered.
              </Hint>
            </>
          )}
        </Actions>
      </div>
    </div>
  );
}

/** For the many who open this and never host a guest. */
function WhoThisIsFor({ canMove }: { canMove: boolean }) {
  return (
    <>
      <p>
        This is for when you need to help your friends host their content. Publishing, reading people and being read all
        work without it, and most people will never need it.
      </p>
      <p>
        If you are comfortable with Amazon Web Services (or Backblaze, which works the same way for this) and are
        willing to do a little setup and carry a cloud storage subscription, you can use this area to easily create and
        manage codes with limited function you can hand to people to publish their content.
      </p>
      <Hint>
        {canMove ? (
          <>
            Has someone given you a code for a place of theirs? Then you are the guest, and there is nothing to set up
            here. Under &ldquo;Where you publish&rdquo;, open &ldquo;Move to another place&rdquo; and choose &ldquo;I
            have a code from someone&rdquo;.
          </>
        ) : (
          <>
            Has someone given you a code for a place of theirs? Then you are the guest, and there is nothing to set up
            here. To use the code you move to another place, which you cannot do right now.
          </>
        )}
      </Hint>
    </>
  );
}

/** Signs in at either host, and then asks which bucket there. */
function AnotherBucketForm(props: {
  panel: GuestPanel;
  own: GuestBucket | undefined;
  top: React.RefObject<HTMLElement | null>;
  onByHand: () => void;
  onCancel: () => void;
}) {
  const { panel, own, top, onByHand, onCancel } = props;
  const another = useAnotherBucket(panel, own?.host ?? "aws");
  const { choices, host, isBusy } = another;
  useFocusAfter(choices === undefined, () => moveFocus(null, top.current));
  return (
    <div role="group" aria-label="Another bucket">
      <Notice>{choices !== undefined && `You are signed in to ${choices.who}.`}</Notice>
      {choices === undefined ? (
        <>
          <Choices legend="Where is the bucket for your guests?" one>
            {GUEST_HOSTS.map((one) => (
              <Choice key={one} chosen={host === one} onChange={() => another.setHost(one)} disabled={isBusy}>
                {GUEST_HOST_NAMES[one]}
              </Choice>
            ))}
          </Choices>
          <ShareSignIn key={host} another={another} onByHand={onByHand} />
        </>
      ) : (
        <PickBucket guests={another} list={choices} own={own} />
      )}
      <Actions>
        {choices !== undefined && (
          <Act disabled={isBusy} onClick={another.signOut}>
            Use another sign-in
          </Act>
        )}
        <Act disabled={isBusy} onClick={onCancel}>
          Cancel
        </Act>
      </Actions>
    </div>
  );
}

function WhatYouTakeOn() {
  return (
    <>
      <p>
        People you know can publish in a folder of your bucket, with a code and no account of their own. This is what
        you take on:
      </p>
      <ol>
        <li>
          You pay for what your guests keep and for what others fetch of it. A bucket cannot hold one folder to a size,
          so a guest can fill it.
        </li>
        <li>You are their host. You can see who fetches what, and can remove it.</li>
        <li>What they publish is public in your account, under your name with the host.</li>
        <li>
          A code can be passed on. Whoever has it can publish in that folder with a key of their own, and can delete or
          replace your guest&rsquo;s files. They cannot sign as your guest.
        </li>
      </ol>
    </>
  );
}

const EMPTY = { keyId: "", secret: "" };

/** The choice of a sign-in that is pasted. No name of one is empty. */
const PASTE = "";

/** Asks who the user is at the host, which the list that comes back then shows to be right. */
function ShareSignIn(props: { another: AnotherBucket; onByHand: () => void }) {
  const { another, onByHand } = props;
  const { host, isBusy: isPending } = another;
  const name = GUEST_HOST_NAMES[host];
  const isAmazon = host === "aws";
  const find = useFindSignIns();
  const [chosen, setChosen] = useState(PASTE);
  const [typed, setTyped] = useState(EMPTY);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  // Each is of use here, also one that cannot be used for a place: nothing of it is kept.
  const found = find.data?.found ?? [];
  const pastes = chosen === PASTE;
  const send = async () => {
    const works = await another.signIn(pastes ? typed : { signIn: chosen });
    if (works) return;
    setTyped(EMPTY);
    // The button is off, now that there is nothing to send.
    if (pastes) moveFocus(form.current, box.current);
  };
  return (
    <>
      <p>
        Sign in to your account at {name}, to make codes and to see your guests. nntp2 uses the sign-in only for what
        you press here, and keeps it nowhere.
      </p>
      <Actions>
        <Act onClick={() => find.mutate()} busy={find.isPending}>
          Look on this computer
        </Act>
        <Hint>
          {isAmazon ? (
            <>For a sign-in of Amazon&rsquo;s command-line tool. It lists their names, and keeps no key.</>
          ) : (
            <>
              For a Backblaze key in a profile of Amazon&rsquo;s command-line tool, which the README says how to make.
              It lists the names of all profiles, and keeps no key. A profile does not say which host its key is for.
            </>
          )}
        </Hint>
      </Actions>
      <Notice>
        {find.data !== undefined &&
          (found.length === 0 ? "There is none here." : `Found ${found.length} to choose from.`)}
      </Notice>
      <ErrorText error={find.error} />
      <form
        ref={form}
        aria-label={`Sign in to ${name}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {found.length > 0 && (
          <Choices legend="Sign in with" one>
            {found.map((one) => (
              <Choice
                key={one.signIn}
                chosen={chosen === one.signIn}
                onChange={() => setChosen(one.signIn)}
                disabled={isPending}
              >
                The profile {one.name}
              </Choice>
            ))}
            <Choice chosen={pastes} onChange={() => setChosen(PASTE)} disabled={isPending}>
              A key that you paste
            </Choice>
          </Choices>
        )}
        {pastes && <KeyBoxes host={host} typed={typed} onChange={setTyped} readOnly={isPending} box={box} />}
        <ErrorText error={another.error} />
        <Actions>
          <Button
            type="submit"
            busy={isPending}
            waiting="Signing in…"
            disabled={pastes && (typed.keyId === "" || typed.secret === "")}
          >
            Sign in
          </Button>
          {isAmazon && (
            <Act onClick={onByHand} disabled={isPending}>
              Show me the commands instead
            </Act>
          )}
        </Actions>
      </form>
    </>
  );
}
