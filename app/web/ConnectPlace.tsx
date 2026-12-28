/** The answer of each host where nntp2 makes a bucket in the user's account, as the first step of setting up and a move ask for it. */
import { useId, useRef, useState } from "react";
import {
  ABOUT_HOST,
  CONNECT_HOSTS,
  type ConnectHost,
  isConnectHost,
  REGION,
  unusedNote,
} from "../../src/connect/hosts.ts";
import type { ConnectRequest } from "./api.ts";
import { moveFocus } from "./focus.ts";
import { useConnectAccount, useConnectSteps, useFindSignIns, useSignIns, useUnusedBuckets } from "./queries.ts";
import { PageThatMakes, SecretBox } from "./SignIn.tsx";
import { CheckList } from "./Troubleshoot.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";

/** The answers to "Where should your posts be kept?", one for each host. */
export const CONNECT_PLACES = CONNECT_HOSTS.map((host) => [host, ABOUT_HOST[host].name] as const);

/** The host that the answer `kind` is, or undefined for another answer. */
export const connectHost = (kind: string): ConnectHost | undefined => (isConnectHost(kind) ? kind : undefined);

const EMPTY = { first: "", secret: "" };

/** The choice of a sign-in that is pasted. No name of one is empty. */
const PASTE = "";

/** Names the buckets that earlier tries left, wherever the page is once an account is connected. */
export function UnusedBuckets() {
  const buckets = useUnusedBuckets();
  return <Notice kind="waits">{buckets.length > 0 && unusedNote(buckets)}</Notice>;
}

/**
 * Asks for a sign-in and a region, and does the rest. `id` ties the box for the
 * handle to it, where there is one. With `moves` the user has a place already.
 */
export function ConnectPlace(props: {
  readonly id: string;
  readonly hidden: boolean;
  readonly host: ConnectHost;
  readonly handle?: string;
  readonly moves?: boolean;
}) {
  const { id, hidden, host, handle, moves = false } = props;
  const about = ABOUT_HOST[host];
  const { data: kept } = useSignIns();
  const find = useFindSignIns();
  const { connect, isPending } = useConnectAccount(about.name);
  const [chosen, setChosen] = useState<string>();
  const [typed, setTyped] = useState(EMPTY);
  const [region, setRegion] = useState("");
  const [error, setError] = useState<Error | null>(null);
  const [started, setStarted] = useState(false);
  /** The question that came back, with what to send for a yes. */
  const [asking, setAsking] = useState<{ readonly question: string; readonly again: ConnectRequest }>();
  const steps = useConnectSteps(started, isPending);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const regions = useId();

  const isToken = about.signsInWith === "token";
  // A token is kept nowhere, so there is none to choose.
  const own = new RegExp(`^${about.signIn}\\d*$`);
  const names = isToken
    ? []
    : (kept?.signIns ?? []).flatMap((one) => ("name" in one && own.test(one.name) ? one.name : []));
  const found = find.data?.found ?? [];
  const usable = found.filter((one) => one.problem === undefined);
  const signIn = chosen ?? names[0] ?? PASTE;
  const pastes = signIn === PASTE;

  const send = async (request: ConnectRequest) => {
    setError(null);
    setAsking(undefined);
    setStarted(true);
    try {
      const { question, signIn: used } = await connect(request);
      setTyped(EMPTY);
      if (question === undefined) {
        // The button is off, now that there is nothing to send. The form can stay for a moment.
        moveFocus(form.current, box.current);
        return;
      }
      // By its name from now on. What was pasted is not here any more.
      setChosen(used);
      const { host: of, region: where, handle: called } = request;
      const again = { host: of, region: where, signIn: used, ...(called === undefined ? {} : { handle: called }) };
      setAsking({ question, again: { ...again, confirm: true } });
    } catch (e) {
      setTyped(EMPTY);
      setError(e instanceof Error ? e : new Error(String(e)));
      moveFocus(form.current, box.current);
    }
  };
  const request = (): ConnectRequest => ({
    host,
    region: region.trim(),
    ...(handle === undefined ? {} : { handle }),
    ...(isToken ? { token: typed.first } : pastes ? { keyId: typed.first, secret: typed.secret } : { signIn }),
  });
  const boxFor = (name: keyof typeof EMPTY) => ({
    value: typed[name],
    onChange: (value: string) => setTyped({ ...typed, [name]: value }),
    readOnly: isPending,
  });
  const isEmpty = region.trim() === "" || (pastes && (typed.first === "" || (!isToken && typed.secret === "")));
  return (
    <div hidden={hidden}>
      <p>
        Your posts are kept on this computer, and copied as plain files to a bucket in your own account at {about.name}.
        nntp2 makes the bucket, lets anyone read it and tests it. You need an account there first, and may pay for what
        others fetch.
      </p>
      {about.finds && (
        <>
          <Actions>
            <Act onClick={() => find.mutate()} busy={find.isPending}>
              Look on this computer
            </Act>
            <Hint>For a sign-in of Amazon&rsquo;s command-line tool. It lists their names, and keeps no key.</Hint>
          </Actions>
          <Notice>
            {find.data !== undefined &&
              (usable.length === 0
                ? "There is none here that nntp2 can use."
                : `Found ${usable.length} to choose from.`)}
          </Notice>
          <ErrorText error={find.error} />
        </>
      )}
      <form
        id={id}
        ref={form}
        aria-label={`Connect ${about.name}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send(request());
        }}
      >
        {names.length + found.length > 0 && (
          <Choices legend="Sign in with" one>
            {names.map((name) => (
              <Choice key={name} chosen={signIn === name} onChange={() => setChosen(name)} disabled={isPending}>
                The key {name}, which nntp2 has
              </Choice>
            ))}
            {found.map((one) => (
              <Choice
                key={one.signIn}
                chosen={signIn === one.signIn}
                onChange={() => setChosen(one.signIn)}
                disabled={isPending || one.problem !== undefined}
                note={one.problem !== undefined && `nntp2 cannot use it: ${one.problem}.`}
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
              {about.allow} <PageThatMakes href={about.page} />
            </Hint>
            <SecretBox
              label={isToken ? `Token for ${about.name}` : `Key id for ${about.name}`}
              box={box}
              {...boxFor("first")}
            />
            {!isToken && <SecretBox label={`Secret for ${about.name}`} {...boxFor("secret")} />}
            <Hint>
              {isToken ? "The key that it makes" : "It"} is kept in <code>.env</code> on this computer, for every user
              that runs from this checkout. This page does not show it again.
            </Hint>
          </>
        )}
        <Field label="Region">
          {(control) => (
            <input
              {...control}
              list={regions}
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder={about.regions[0]}
              pattern={REGION.source.slice(1, -1)}
              title="The short name of the region, in small letters, digits and hyphens"
              readOnly={isPending}
              required
            />
          )}
        </Field>
        <datalist id={regions}>
          {about.regions.map((one) => (
            <option key={one} value={one} />
          ))}
        </datalist>
        <Hint>
          Where the bucket is. One near you, or near those who read you, is the fastest. It may be one not listed.
        </Hint>
        <ErrorText error={error} />
        <Actions>
          <Button type="submit" busy={isPending} waiting="Connecting…" disabled={isEmpty}>
            {moves ? "Connect, move and publish" : "Connect"}
          </Button>
        </Actions>
      </form>
      <div role="status">{started && steps !== undefined && <CheckList checks={steps.checks} />}</div>
      {asking !== undefined && (
        <Dialog title="Make a public bucket?" onClose={() => setAsking(undefined)}>
          <p>{asking.question}</p>
          <Actions>
            {/* It has the focus, so a second Enter makes nothing. */}
            <Act onClick={() => setAsking(undefined)} ref={(button) => button?.setAttribute("autofocus", "")}>
              Cancel
            </Act>
            <Button onClick={() => void send(asking.again)}>Make it public</Button>
          </Actions>
        </Dialog>
      )}
    </div>
  );
}
