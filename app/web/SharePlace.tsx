/** Content hosting for guests, in a bucket of the user's: every one that is remembered, and the way to another. */
import { useLayoutEffect, useRef, useState } from "react";
import { GUEST_HOST_NAMES, type GuestBucket } from "../../src/guests/hosts.ts";
import { bucketAt, bucketKey, type RememberedBucket } from "../../src/guests/remembered.ts";
import type { Shell } from "../../src/shell.ts";
import { BackblazeForm } from "./BackblazeForm.tsx";
import { BackblazeRow, OtherBackblazeRow } from "./BackblazeRow.tsx";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { GuestLines } from "./GuestLines.tsx";
import { GuestBucketRow, KeyBoxes } from "./GuestBucketRow.tsx";
import { useFindSignIns, useHosting } from "./queries.ts";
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
import { type AnotherBucket, type GuestPanel, useAnotherBucket, useBackblaze, useGuests } from "./useGuests.ts";

interface Props {
  /** The bucket where the user publishes, if they do. */
  own: GuestBucket | undefined;
  shell: Shell;
  /** Whether the other tab has the way to another place. */
  canMove: boolean;
  /** Whether this is what the user looks at. It is in the page before that, and Backblaze is asked only then. */
  isOpen: boolean;
}

/**
 * With no bucket remembered it says who this is for, and a button for each host opens the form there. Leaving the page
 * forgets every sign-in that was given here and a code that is shown.
 */
export function SharePlace(props: Props) {
  const { isLoading } = useGuestBucket();
  const hosting = useHosting();
  // Waits for the private memory: asking for a bucket that is remembered would be asking twice.
  return isLoading || hosting.isLoading ? null : <SharePanel {...props} />;
}

function SharePanel({ own, shell, canMove, isOpen }: Props) {
  const panel = useGuests();
  const { held, form, isBusy } = panel;
  const hosting = useBackblaze(panel);
  const { setUp } = hosting;
  /** The commands to copy take the place of the list, which stays as it was. `fromForm` is whether the form for another bucket opened them. */
  const [lines, setLines] = useState<{ readonly at: GuestBucket | undefined; readonly fromForm: boolean }>();
  const top = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const atAmazon = useRef<HTMLButtonElement>(null);
  const atBackblaze = useRef<HTMLButtonElement>(null);
  const cancelled = useRef<"another" | "backblaze">(undefined);
  const kept: RememberedBucket | undefined = setUp && { at: { host: "backblaze", bucket: setUp.bucket }, guests: [] };
  // One that was just made has no guest yet, and is remembered nowhere.
  const isNew = kept !== undefined && bucketAt(panel.buckets, kept.at) === undefined;
  const buckets = isNew ? [...panel.buckets, kept] : panel.buckets;
  const hasNone = buckets.length === 0;
  const opened = form?.kind === "another" || form?.kind === "backblaze" ? form.kind : undefined;
  const showsLines = lines !== undefined;
  const open = (kind: "another" | "backblaze") => {
    cancelled.current = undefined;
    hosting.clear();
    panel.openForm({ kind });
  };
  const cancel = () => {
    cancelled.current = opened;
    panel.closeForm();
  };
  useFocusAfter([buckets.length, held.size, opened, setUp?.keyName].join(" "), () => {
    // "Cancel" gives it back to the button that opened the form, unless that one was in a row.
    const opener =
      cancelled.current === undefined ? null : (cancelled.current === "another" ? atAmazon : atBackblaze).current;
    moveFocus(null, opener ?? top.current);
    cancelled.current = undefined;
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
              Every bucket you have hosted guests in, as nntp2 remembers it.{" "}
              {setUp !== undefined && "Backblaze is asked who your guests are when you open this. "}
              {buckets.some(({ at }) => at.host === "aws") &&
                "Amazon is not asked until you test a bucket, which signs in there so that you can look after its guests."}
            </p>
            <Rows aria-label="Buckets with guests">
              {buckets.map((bucket) =>
                bucket.at.host === "aws" ? (
                  <GuestBucketRow
                    key={bucketKey(bucket.at)}
                    panel={panel}
                    bucket={bucket}
                    onLines={(at) => setLines({ at, fromForm: false })}
                  />
                ) : bucket.at.bucket === setUp?.bucket ? (
                  <BackblazeRow
                    key={setUp.keyName}
                    panel={panel}
                    bucket={bucket}
                    hosting={hosting}
                    setUp={setUp}
                    isOpen={isOpen}
                    onSetUpAgain={() => open("backblaze")}
                  />
                ) : (
                  <OtherBackblazeRow key={bucketKey(bucket.at)} panel={panel} bucket={bucket} inUse={setUp?.bucket} />
                ),
              )}
            </Rows>
          </>
        ) : opened !== undefined ? (
          <WhatYouTakeOn />
        ) : (
          <WhoThisIsFor canMove={canMove} />
        )}
        <ErrorText error={hosting.error} />
        <Notice>{hosting.note}</Notice>
        {/* With no bucket it is there already, above. */}
        {opened === "backblaze" && setUp === undefined && !hasNone && <WhatYouTakeOn />}
        {opened === "backblaze" && <BackblazeForm hosting={hosting} onCancel={cancel} />}
        {opened === "another" && (
          <AnotherBucketForm
            panel={panel}
            own={own}
            top={top}
            onByHand={() => setLines({ at: own?.host === "aws" ? own : undefined, fromForm: true })}
            onCancel={cancel}
          />
        )}
        <Actions>
          {opened === undefined && (
            <>
              {setUp === undefined && (
                <Act ref={atBackblaze} onClick={() => open("backblaze")}>
                  Host guests at Backblaze
                </Act>
              )}
              <Act ref={atAmazon} onClick={() => open("another")}>
                Host guests at Amazon S3
              </Act>
            </>
          )}
          {[...held.values()].some(({ at }) => at.host === "aws") && (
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
        If you are willing to do a little setup and carry a cloud storage subscription, you can use this area to easily
        create and manage codes with limited function you can hand to people to publish their content. At Backblaze you
        paste one key, and nntp2 does the rest. Amazon S3 is for those who are comfortable with Amazon Web Services.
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

/** Signs in at Amazon, and then asks which bucket there. */
function AnotherBucketForm(props: {
  panel: GuestPanel;
  own: GuestBucket | undefined;
  top: React.RefObject<HTMLElement | null>;
  onByHand: () => void;
  onCancel: () => void;
}) {
  const { panel, own, top, onByHand, onCancel } = props;
  const another = useAnotherBucket(panel);
  const { choices, isBusy } = another;
  useFocusAfter(choices === undefined, () => moveFocus(null, top.current));
  return (
    <div role="group" aria-label="Another bucket">
      <Notice>{choices !== undefined && `You are signed in to ${choices.who}.`}</Notice>
      {choices === undefined ? (
        <ShareSignIn another={another} onByHand={onByHand} />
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
  const { isBusy: isPending } = another;
  const name = GUEST_HOST_NAMES.aws;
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
        <Hint>For a sign-in of Amazon&rsquo;s command-line tool. It lists their names, and keeps no key.</Hint>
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
        {pastes && <KeyBoxes typed={typed} onChange={setTyped} readOnly={isPending} box={box} />}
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
          <Act onClick={onByHand} disabled={isPending}>
            Show me the commands instead
          </Act>
        </Actions>
      </form>
    </>
  );
}
