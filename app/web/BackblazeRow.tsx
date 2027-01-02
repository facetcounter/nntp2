/** A bucket at Backblaze where the user hosts guests: the one that nntp2 is set up with, or one from before. */
import { useEffect, useRef, useState } from "react";
import { LEFT_AT_BACKBLAZE, OWN_BUCKET } from "../../src/guests/hosts.ts";
import type { RememberedBucket } from "../../src/guests/remembered.ts";
import type { Hosting } from "../types.ts";
import { day } from "./common.tsx";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { ForgetBucket, NewGuest } from "./GuestBucketRow.tsx";
import { GuestList, RememberedGuests } from "./GuestList.tsx";
import { aboutBucket, changesText, placeOf } from "./guestText.ts";
import { ShownCode } from "./ShownCode.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Fold } from "./ui/Fold.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row } from "./ui/Rows.tsx";
import { Status } from "./ui/Status.tsx";
import { type BackblazeHosting, type GuestPanel, useBucketGuests } from "./useGuests.ts";

/**
 * The bucket that nntp2 made, which it signs in to by itself. Asks Backblaze for the guests the first time that `isOpen`,
 * with no press. Give it the name of the key as its `key`, so that a new sign-in asks again.
 */
export function BackblazeRow(props: {
  panel: GuestPanel;
  bucket: RememberedBucket;
  hosting: BackblazeHosting;
  setUp: NonNullable<Hosting["setUp"]>;
  isOpen: boolean;
  /** Opens the form for a new key. */
  onSetUpAgain: () => void;
}) {
  const { panel, bucket, hosting, setUp, isOpen: isShowing, onSetUpAgain } = props;
  const { at, asked } = bucket;
  const guests = useBucketGuests(panel, bucket);
  const { key, held, failed, changes, code, isBusy, isTesting, look } = guests;
  /** With those who went since the host was asked, whose rows stay. */
  const list = held && (held.shown ?? held.found.guests);
  const form = panel.form?.kind === "guest" && panel.form.key === key ? panel.form : undefined;
  const isOpen = panel.isOpen(key);
  const [asksToEnd, setAsksToEnd] = useState(false);
  const name = placeOf(at);
  const fold = useRef<HTMLButtonElement>(null);
  const rows =
    held?.found.guests.map(({ folder, label, publicKeys }) => [folder, label, ...publicKeys].join(" ")) ?? [];
  useFocusAfter([form?.kind, code?.folder, failed?.message, ...rows].join("\n"), () => moveFocus(null, fold.current));
  const wasAsked = useRef(false);
  useEffect(() => {
    if (!isShowing || wasAsked.current) return;
    wasAsked.current = true;
    void look();
  }, [isShowing, look]);
  const count =
    held?.found.guests.length ?? (asked === undefined && bucket.guests.length === 0 ? undefined : bucket.guests.length);
  const problem = held?.found.memoryProblem ?? code?.memoryProblem;
  return (
    <Row
      data-testid="guest-bucket"
      start={
        <Fold
          ref={fold}
          open={isOpen}
          onToggle={() => panel.toggle(key)}
          label={at.bucket}
          under={aboutBucket(bucket, count, true)}
        />
      }
      end={
        <div className="guest-state">
          {/* One element through every state, so that a change in it is read out. */}
          <Meta role="status">
            {held !== undefined ? `works as ${held.found.who}` : isTesting && "asking Backblaze who your guests are…"}
          </Meta>
          {failed !== null && (
            <Actions>
              <Act aria-label={`Ask again for ${name}`} busy={isTesting} disabled={isBusy} onClick={() => void look()}>
                Ask again
              </Act>
              <Act aria-label={`Set up again for ${name}`} disabled={isBusy} onClick={onSetUpAgain}>
                Set up again
              </Act>
            </Actions>
          )}
        </div>
      }
    >
      <ErrorText error={failed} />
      <Notice>{changes !== undefined && changesText(changes)}</Notice>
      <div className="guest-bucket">
        {problem !== undefined && <Status kind="waits">{problem}</Status>}
        <Actions>
          <Act
            aria-label={`New guest in ${name}`}
            disabled={code !== undefined}
            onClick={() => panel.openForm({ kind: "guest", key })}
          >
            New guest
          </Act>
          {held !== undefined && (
            <>
              <Act
                aria-label={`Ask for sizes in ${name}`}
                busy={guests.asksSizes}
                disabled={isBusy}
                onClick={() => void guests.askSizes()}
              >
                Ask for sizes
              </Act>
              <Hint>Sizes take a request to the host for each thousand files.</Hint>
            </>
          )}
        </Actions>
        {code !== undefined && <ShownCode key={code.code} made={code} onDone={guests.forgetCode} />}
        {form !== undefined && code === undefined && (
          <NewGuest key={form.folder ?? ""} guests={guests} folder={form.folder} onEnd={() => panel.closeForm(key)} />
        )}
        <ErrorText error={guests.error} />
        {list !== undefined
          ? isOpen && (
              <GuestList
                name={`Guests in ${name}`}
                list={list}
                guests={guests}
                onRenew={(folder) => panel.openForm({ kind: "guest", key, folder })}
              />
            )
          : // With an error there is no list of the host's to open.
            (isOpen || failed !== null) && <AsRemembered bucket={bucket} />}
        <ErrorText error={hosting.notEnded} />
        <Actions>
          <Act
            aria-label={`Take the sign-in away for ${name}`}
            busy={hosting.isEnding}
            disabled={panel.isBusy}
            onClick={() => setAsksToEnd(true)}
          >
            Take the sign-in away
          </Act>
        </Actions>
        {asksToEnd && (
          <AsksToEnd
            title="Take the sign-in away?"
            yes="Take it away"
            onNo={() => setAsksToEnd(false)}
            onYes={() => {
              setAsksToEnd(false);
              void hosting.end();
            }}
          >
            nntp2 deletes its key {setUp.keyName} at Backblaze, and the file that it is in on this computer. To look
            after your guests again, you set up hosting again with a master application key. {LEFT_AT_BACKBLAZE}
          </AsksToEnd>
        )}
        {hosting.question !== undefined && (
          <AsksToEnd
            title="Take it away here alone?"
            yes="Take it away here"
            onNo={hosting.no}
            onYes={() => void hosting.end(true)}
          >
            {hosting.question}
          </AsksToEnd>
        )}
      </div>
    </Row>
  );
}

function AsksToEnd(props: {
  title: string;
  yes: string;
  onYes: () => void;
  onNo: () => void;
  children: React.ReactNode;
}) {
  const { title, yes, onYes, onNo, children } = props;
  return (
    <Dialog title={title} onClose={onNo}>
      <p>{children}</p>
      <Actions>
        <Act onClick={onNo} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </Act>
        <Button danger onClick={onYes}>
          {yes}
        </Button>
      </Actions>
    </Dialog>
  );
}

function AsRemembered({ bucket: { at, asked, guests } }: { bucket: RememberedBucket }) {
  return (
    <>
      {asked !== undefined && <Hint>Guests as remembered on {day(asked)}.</Hint>}
      {guests.length > 0 ? (
        <RememberedGuests name={`Guests in ${placeOf(at)}`} list={guests} />
      ) : (
        asked !== undefined && <p>There are no guests.</p>
      )}
    </>
  );
}

/** A bucket at Backblaze that nntp2 is not set up with on this computer. `inUse` is the one that it is set up with. */
export function OtherBackblazeRow(props: { panel: GuestPanel; bucket: RememberedBucket; inUse: string | undefined }) {
  const { panel, bucket, inUse } = props;
  const { at, asked } = bucket;
  const guests = useBucketGuests(panel, bucket);
  const { key, code } = guests;
  const isOpen = panel.isOpen(key);
  const count = asked === undefined && bucket.guests.length === 0 ? undefined : bucket.guests.length;
  return (
    <Row
      data-testid="guest-bucket"
      start={
        <Fold
          open={isOpen}
          onToggle={() => panel.toggle(key)}
          label={at.bucket}
          under={aboutBucket(bucket, count, false)}
        />
      }
    >
      <div className="guest-bucket">
        <Hint>
          {!OWN_BUCKET.test(at.bucket) ? (
            <>
              nntp2 no longer looks after guests in this bucket. Their codes go on working. To end one, delete its key
              in Backblaze&rsquo;s pages: it is called nntp2-guest-, the folder and the name.
            </>
          ) : inUse === undefined ? (
            <>
              To look after these guests here, press &ldquo;Host guests at Backblaze&rdquo;, with a master application
              key of the same account. nntp2 finds this bucket again.
            </>
          ) : (
            <>On this computer nntp2 looks after the guests in {inUse}.</>
          )}
        </Hint>
        {/* The sign-in can go while a code shows, which is shown only once. */}
        {code !== undefined && <ShownCode key={code.code} made={code} onDone={guests.forgetCode} />}
        {isOpen && <AsRemembered bucket={bucket} />}
        <ForgetBucket panel={panel} at={at} disabled={code !== undefined} />
      </div>
    </Row>
  );
}
