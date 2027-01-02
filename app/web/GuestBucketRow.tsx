/** One bucket where the user hosts guests: what is remembered of it, its test, and what can be done there once that works. */
import { useLayoutEffect, useRef, useState } from "react";
import { ABOUT_HOST } from "../../src/connect/hosts.ts";
import { GUEST_HOST_NAMES, type GuestBucket, type GuestHostName } from "../../src/guests/hosts.ts";
import type { RememberedBucket } from "../../src/guests/remembered.ts";
import { day } from "./common.tsx";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { GuestList, RememberedGuests } from "./GuestList.tsx";
import { aboutBucket, changesText, placeOf } from "./guestText.ts";
import { LabelBox } from "./LabelBox.tsx";
import { ShownCode } from "./ShownCode.tsx";
import { PageThatMakes, SecretBox } from "./SignIn.tsx";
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
import { type BucketGuests, type GuestPanel, useBucketGuests } from "./useGuests.ts";

/** `onLines` shows the commands for the bucket in place of the list. */
export function GuestBucketRow(props: {
  panel: GuestPanel;
  bucket: RememberedBucket;
  onLines: (at: GuestBucket) => void;
}) {
  const { panel, bucket, onLines } = props;
  const { at, asked } = bucket;
  const guests = useBucketGuests(panel, bucket);
  const { key, held, failed, changes, code, isBusy, isTesting } = guests;
  const list = held?.found.guests;
  const form = panel.form !== undefined && "key" in panel.form && panel.form.key === key ? panel.form : undefined;
  const isOpen = panel.isOpen(key);
  const [asksToForget, setAsksToForget] = useState(false);
  const name = placeOf(at);
  const fold = useRef<HTMLButtonElement>(null);
  // What was pressed goes with each of these: "Stop" with the code, and "Remove files" with what it removed.
  const rows = list?.map(({ folder, label, publicKeys }) => [folder, label, ...publicKeys].join(" ")) ?? [];
  useFocusAfter([held !== undefined, form?.kind, code?.folder, failed?.message, ...rows].join("\n"), () =>
    moveFocus(null, fold.current),
  );
  const count = list?.length ?? (asked === undefined && bucket.guests.length === 0 ? undefined : bucket.guests.length);
  // The sign-in that is held can be another than the one that was remembered.
  const signIn = held === undefined ? bucket : { ...("signIn" in held.signIn ? held.signIn : {}) };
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
          under={aboutBucket({ at, ...signIn }, count)}
        />
      }
      end={
        <div className="guest-state">
          {/* One element through every state, so that a change in it is read out. */}
          <Meta role="status">
            {held !== undefined
              ? `works as ${held.found.who}`
              : form?.kind === "key"
                ? "needs a key"
                : failed === null && "not tested"}
          </Meta>
          <Actions>
            {/* With a key each, or "Test" would turn into the other and keep the focus: a second Enter would sign out. */}
            {held !== undefined ? (
              <Act
                key="forget"
                aria-label={`Forget the sign-in for ${name}`}
                disabled={isBusy}
                onClick={guests.signOut}
              >
                Forget the sign-in
              </Act>
            ) : (
              form?.kind !== "key" && (
                <>
                  <Act
                    key="test"
                    aria-label={`Test the sign-in for ${name}`}
                    busy={isTesting}
                    waiting="Testing…"
                    onClick={guests.test}
                  >
                    Test
                  </Act>
                  {failed !== null && (
                    <Act
                      aria-label={`Use another key for ${name}`}
                      disabled={isBusy}
                      onClick={() => panel.openForm({ kind: "key", key })}
                    >
                      Use another key
                    </Act>
                  )}
                </>
              )
            )}
          </Actions>
        </div>
      }
    >
      <ErrorText error={failed} />
      <Notice>{changes !== undefined && changesText(changes)}</Notice>
      <div className="guest-bucket">
        {problem !== undefined && <Status kind="waits">{problem}</Status>}
        {form?.kind === "key" && <KeyForm guests={guests} host={at.host} onCancel={() => panel.closeForm(key)} />}
        {held !== undefined && (
          <Actions>
            <Act
              aria-label={`New guest in ${name}`}
              disabled={isBusy || code !== undefined}
              onClick={() => panel.openForm({ kind: "guest", key })}
            >
              New guest
            </Act>
            <Act
              aria-label={`Ask for sizes in ${name}`}
              busy={guests.asksSizes}
              disabled={isBusy}
              onClick={() => void guests.askSizes()}
            >
              Ask for sizes
            </Act>
            {at.host === "aws" && (
              <Act aria-label={`Show me the commands instead for ${name}`} onClick={() => onLines(at)}>
                Show me the commands instead
              </Act>
            )}
            <Hint>Sizes take a request to the host for each thousand files.</Hint>
          </Actions>
        )}
        {code !== undefined && <ShownCode key={code.code} made={code} onDone={guests.forgetCode} />}
        {held !== undefined && form?.kind === "guest" && code === undefined && (
          <NewGuest key={form.folder ?? ""} guests={guests} folder={form.folder} onEnd={() => panel.closeForm(key)} />
        )}
        <ErrorText error={guests.error} />
        {isOpen && (
          <>
            {list !== undefined ? (
              <GuestList
                name={`Guests in ${name}`}
                list={list}
                guests={guests}
                onRenew={(folder) => panel.openForm({ kind: "guest", key, folder })}
              />
            ) : (
              <>
                <Hint>
                  {asked === undefined
                    ? "nntp2 has not asked the host who your guests are here. Test the sign-in to see them all."
                    : `Guests as remembered on ${day(asked)}. Test the sign-in to stop a code, make a new one or remove files.`}
                </Hint>
                {bucket.guests.length > 0 ? (
                  <RememberedGuests name={`Guests in ${name}`} list={bucket.guests} />
                ) : (
                  asked !== undefined && <p>There are no guests.</p>
                )}
              </>
            )}
            <Actions>
              <Act
                aria-label={`Forget this bucket: ${name}`}
                disabled={isBusy || code !== undefined}
                onClick={() => setAsksToForget(true)}
              >
                Forget this bucket
              </Act>
            </Actions>
          </>
        )}
        {asksToForget && (
          <Dialog title="Forget this bucket?" onClose={() => setAsksToForget(false)}>
            <p>
              nntp2 will no longer remember {name} and its guests, on any of your computers. Nothing changes at the
              host: the codes go on working, and the files stay.
            </p>
            <Actions>
              <Act onClick={() => setAsksToForget(false)} ref={(button) => button?.setAttribute("autofocus", "")}>
                Cancel
              </Act>
              <Button
                onClick={() => {
                  setAsksToForget(false);
                  panel.closeForm(key);
                  panel.forget(at);
                }}
              >
                Forget the bucket
              </Button>
            </Actions>
          </Dialog>
        )}
      </div>
    </Row>
  );
}

const EMPTY = { keyId: "", secret: "" };

/** The two boxes for a key at `host`, and what a key needs there. */
export function KeyBoxes(props: {
  host: GuestHostName;
  typed: typeof EMPTY;
  onChange: (typed: typeof EMPTY) => void;
  readOnly: boolean;
  box: React.Ref<HTMLInputElement>;
}) {
  const { host, typed, onChange, readOnly, box } = props;
  const name = GUEST_HOST_NAMES[host];
  return (
    <>
      <Hint>
        {host === "aws" ? (
          <>
            Any sign-in that may make users works, such as the one you look after the account with. You can make a key
            for it on <PageThatMakes href={ABOUT_HOST.aws.page} />
          </>
        ) : (
          <>
            Your master key will do, which is made on <PageThatMakes href="https://secure.backblaze.com/app_keys.htm" />
            . So will a key with writeKeys, deleteKeys, listKeys, listBuckets, listFiles and deleteFiles, which the
            README says how to make.
          </>
        )}
      </Hint>
      <SecretBox
        label={`Key id for ${name}`}
        box={box}
        value={typed.keyId}
        onChange={(keyId) => onChange({ ...typed, keyId })}
        readOnly={readOnly}
      />
      <SecretBox
        label={`Secret for ${name}`}
        value={typed.secret}
        onChange={(secret) => onChange({ ...typed, secret })}
        readOnly={readOnly}
      />
    </>
  );
}

/** Asks for a key and tests it. It goes when the test ends, whatever that says. */
function KeyForm(props: { guests: BucketGuests; host: GuestHostName; onCancel: () => void }) {
  const { guests, host, onCancel } = props;
  const [typed, setTyped] = useState(EMPTY);
  const box = useRef<HTMLInputElement>(null);
  // The button that opened it goes.
  useLayoutEffect(() => box.current?.focus(), []);
  return (
    <form
      aria-label={`Sign in to ${GUEST_HOST_NAMES[host]}`}
      onSubmit={(e) => {
        e.preventDefault();
        void guests.signIn(typed);
      }}
    >
      <p>The key is used only for what you press here, and is kept nowhere.</p>
      <KeyBoxes host={host} typed={typed} onChange={setTyped} readOnly={guests.isTesting} box={box} />
      <Actions>
        <Button
          type="submit"
          busy={guests.isTesting}
          waiting="Testing…"
          disabled={typed.keyId === "" || typed.secret === ""}
        >
          Test the sign-in
        </Button>
        <Act onClick={onCancel} disabled={guests.isTesting}>
          Cancel
        </Act>
      </Actions>
    </form>
  );
}

/** The form for a new guest, or with `folder` for a new code for one that is there. It goes once the code is made. */
function NewGuest(props: { guests: BucketGuests; folder: string | undefined; onEnd: () => void }) {
  const { guests, folder, onEnd } = props;
  const { creates, isBusy } = guests;
  const [label, setLabel] = useState("");
  const box = useRef<HTMLInputElement>(null);
  // The button that asks for it stays.
  useLayoutEffect(() => box.current?.focus(), []);
  return (
    <form
      aria-label={folder === undefined ? "New guest" : "New code"}
      onSubmit={(e) => {
        e.preventDefault();
        void guests.create(label.trim(), folder);
      }}
    >
      {folder !== undefined && (
        <p>
          A new code for the folder <code>{folder}</code>. What is there stays.
        </p>
      )}
      <LabelBox box={box} value={label} onChange={setLabel} readOnly={creates} />
      <Actions>
        <Button
          type="submit"
          busy={creates}
          waiting="Making a code…"
          disabled={label.trim() === "" || (isBusy && !creates)}
        >
          Make a code
        </Button>
        <Act onClick={onEnd} disabled={creates}>
          Cancel
        </Act>
      </Actions>
    </form>
  );
}
