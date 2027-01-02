/** Sharing the bucket where the user publishes: what they take on, their sign-in, a code for a guest, and the guests they have. */
import { useLayoutEffect, useRef, useState } from "react";
import { ABOUT_HOST } from "../../src/connect/hosts.ts";
import { GUEST_HOST_NAMES, type GuestHostName } from "../../src/guests/hosts.ts";
import type { Shell } from "../../src/shell.ts";
import { moveFocus, useFocusAfter, usePanelFocus } from "./focus.ts";
import { GuestLines } from "./GuestLines.tsx";
import { GuestList } from "./GuestList.tsx";
import { useFindSignIns } from "./queries.ts";
import { LabelBox } from "./LabelBox.tsx";
import { ShownCode } from "./ShownCode.tsx";
import { PageThatMakes, SecretBox } from "./SignIn.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Section } from "./ui/Section.tsx";
import { useGuests } from "./useGuests.ts";

type GuestsHere = ReturnType<typeof useGuests>;

/** Opens when it is pressed. Closing it forgets the sign-in and a code that is shown. */
export function SharePlace({ host, shell }: { host: GuestHostName; shell: Shell }) {
  const [open, setOpen] = useState(false);
  const { opener, box } = usePanelFocus<HTMLDivElement>(open);
  if (!open) {
    return (
      <Actions>
        <Act ref={opener} onClick={() => setOpen(true)}>
          Set up content hosting for guests
        </Act>
      </Actions>
    );
  }
  return (
    <div ref={box} role="group" aria-label="Content hosting for guests" tabIndex={-1}>
      <SharePanel host={host} shell={shell} onClose={() => setOpen(false)} />
    </div>
  );
}

function SharePanel({ host, shell, onClose }: { host: GuestHostName; shell: Shell; onClose: () => void }) {
  const guests = useGuests(host);
  const { found, code } = guests;
  const [byHand, setByHand] = useState(false);
  /** A folder that is there and gets a new code. */
  const [renews, setRenews] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = byHand ? "by hand" : found === undefined ? "sign in" : `guests ${code?.folder} ${renews}`;
  useFocusAfter(stage, () => moveFocus(null, heading.current));
  return (
    <Section label="Content hosting for guests" level={3} heading={heading}>
      <WhatYouTakeOn />
      <Notice>{found !== undefined && !byHand && `You are signed in to ${found.who}.`}</Notice>
      {byHand ? (
        <GuestLines shell={shell} onBack={() => setByHand(false)} />
      ) : found === undefined ? (
        <ShareSignIn host={host} guests={guests} onByHand={() => setByHand(true)} />
      ) : (
        <>
          {code !== undefined ? (
            <ShownCode key={code.code} made={code} onDone={guests.forgetCode} />
          ) : (
            <NewGuest key={renews ?? ""} guests={guests} folder={renews} onEnd={() => setRenews(undefined)} />
          )}
          <ErrorText error={guests.error} />
          <GuestList guests={guests} list={found} onRenew={setRenews} />
        </>
      )}
      <Actions>
        {found !== undefined && !byHand && (
          <Act
            disabled={guests.isBusy}
            onClick={() => {
              setRenews(undefined);
              guests.signOut();
            }}
          >
            Use another sign-in
          </Act>
        )}
        <Act onClick={onClose} disabled={guests.isBusy}>
          Close
        </Act>
        {found !== undefined && !byHand && <Hint>Closing this forgets the sign-in.</Hint>}
      </Actions>
    </Section>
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

const EMPTY = { first: "", secret: "" };

/** The choice of a sign-in that is pasted. No name of one is empty. */
const PASTE = "";

/** Asks who the user is at the host, which a list of the guests then shows to be right. */
function ShareSignIn(props: { host: GuestHostName; guests: GuestsHere; onByHand: () => void }) {
  const { host, guests, onByHand } = props;
  const name = GUEST_HOST_NAMES[host];
  const isAmazon = host === "aws";
  const find = useFindSignIns();
  const [chosen, setChosen] = useState(PASTE);
  const [typed, setTyped] = useState(EMPTY);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const isPending = guests.isBusy;
  // Each is of use here, also one that cannot be used for a place: nothing of it is kept.
  const profiles = find.data?.found ?? [];
  const pastes = chosen === PASTE;
  const send = async () => {
    const works = await guests.signIn(pastes ? { keyId: typed.first, secret: typed.secret } : { signIn: chosen });
    if (works) return;
    setTyped(EMPTY);
    // The button is off, now that there is nothing to send.
    if (pastes) moveFocus(form.current, box.current);
  };
  const boxFor = (of: keyof typeof EMPTY) => ({
    value: typed[of],
    onChange: (value: string) => setTyped({ ...typed, [of]: value }),
    readOnly: isPending,
  });
  return (
    <>
      <p>
        Sign in to your account at {name}, to make codes and to see your guests. nntp2 uses the sign-in only for what
        you press here, and keeps it nowhere.
      </p>
      {isAmazon && (
        <>
          <Actions>
            <Act onClick={() => find.mutate()} busy={find.isPending}>
              Look on this computer
            </Act>
            <Hint>For a sign-in of Amazon&rsquo;s command-line tool. It lists their names, and keeps no key.</Hint>
          </Actions>
          <Notice>
            {find.data !== undefined &&
              (profiles.length === 0 ? "There is none here." : `Found ${profiles.length} to choose from.`)}
          </Notice>
          <ErrorText error={find.error} />
        </>
      )}
      <form
        ref={form}
        aria-label={`Sign in to ${name}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {profiles.length > 0 && (
          <Choices legend="Sign in with" one>
            {profiles.map((one) => (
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
        {pastes && (
          <>
            <Hint>
              {isAmazon ? (
                <>
                  Any sign-in that may make users works, such as the one you look after the account with. You can make a
                  key for it on <PageThatMakes href={ABOUT_HOST.aws.page} />
                </>
              ) : (
                <>
                  Your master key will do, or one with writeKeys, deleteKeys, listKeys, listBuckets, listFiles and
                  deleteFiles. Both are on <PageThatMakes href="https://secure.backblaze.com/app_keys.htm" />
                </>
              )}
            </Hint>
            <SecretBox label={`Key id for ${name}`} box={box} {...boxFor("first")} />
            <SecretBox label={`Secret for ${name}`} {...boxFor("secret")} />
          </>
        )}
        <ErrorText error={guests.error} />
        <Actions>
          <Button
            type="submit"
            busy={isPending}
            waiting="Signing in…"
            disabled={pastes && (typed.first === "" || typed.secret === "")}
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

/** The form for a new guest, or with `folder` for a new code for one that is there. `onEnd` is called when that is made or given up. */
function NewGuest(props: { guests: GuestsHere; folder: string | undefined; onEnd: () => void }) {
  const { guests, folder, onEnd } = props;
  const { creates, isBusy } = guests;
  const [label, setLabel] = useState("");
  const box = useRef<HTMLInputElement>(null);
  const renews = folder !== undefined;
  // The button that asks for it is in the list, and stays.
  useLayoutEffect(() => {
    if (renews) box.current?.focus();
  }, [renews]);
  return (
    <form
      aria-label={renews ? "New code" : "New guest"}
      onSubmit={(e) => {
        e.preventDefault();
        void guests.create(label.trim(), folder).then((works) => works && onEnd());
      }}
    >
      {renews && (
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
        {renews && (
          <Act onClick={onEnd} disabled={creates}>
            Cancel
          </Act>
        )}
      </Actions>
    </form>
  );
}
