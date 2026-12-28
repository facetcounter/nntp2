/** The form for a token for a git host, for the key of a bucket, or for the path of a key file. The page sends it once, keeps none of it, and never gets it back. */
import { useLayoutEffect, useRef, useState } from "react";
import { linesFor } from "../../src/destination.ts";
import type { SignInOf } from "../types.ts";
import type { NewSignIn } from "./api.ts";
import { moveFocus } from "./focus.ts";
import { useKeepSignIn, useSignIns } from "./queries.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";

/** What the page says about one sign-in, each a whole sentence. */
interface Said {
  readonly doing: string;
  readonly done: string;
  readonly failed: string;
  readonly there: string;
  /** Before the names of its lines. */
  readonly fixed: string;
  /** The same, when the environment has the line and nothing for this one. */
  readonly shut: string;
  readonly keep: string;
}

const saidOf = (of: SignInOf): Said => {
  if ("firebase" in of) {
    return {
      doing: "Looking at the key file…",
      done: "That is a key file. nntp2 knows where it is now.",
      failed: "Could not use that key file.",
      there: "There is a key file for Firebase Hosting already.",
      fixed:
        "The key file for Firebase Hosting is set in the environment that nntp2 was started with, and can be changed only there:",
      shut: "There is no key file for Firebase Hosting. The environment that nntp2 was started with has the line for it, so it can be set only there:",
      keep: "Use this key file",
    };
  }
  return "host" in of
    ? {
        doing: `Keeping the token for ${of.host}…`,
        done: `Kept the token for ${of.host}.`,
        failed: `Could not keep the token for ${of.host}.`,
        there: `There is a token for ${of.host} already.`,
        fixed: `The token for ${of.host} is set in the environment that nntp2 was started with, and can be changed only there:`,
        shut: `There is no token for ${of.host}. The environment that nntp2 was started with has the line for it, so it can be set only there:`,
        keep: "Keep the token",
      }
    : {
        doing: `Keeping the key ${of.name}…`,
        done: `Kept the key ${of.name}.`,
        failed: `Could not keep the key ${of.name}.`,
        there: `There is a key called ${of.name} already.`,
        fixed: `The key ${of.name} is set in the environment that nntp2 was started with, and can be changed only there:`,
        shut: `There is no key called ${of.name}. The environment that nntp2 was started with has a line for it, so it can be set only there:`,
        keep: "Keep the key",
      };
};

/** What tells one sign-in from another. */
const idOf = (of: SignInOf): string =>
  "host" in of ? `host ${of.host}` : "firebase" in of ? `firebase ${of.firebase}` : `key ${of.name}`;

/** What to send for `of`, from what was typed. */
function requestOf(of: SignInOf, { first, secret }: typeof EMPTY): NewSignIn {
  if ("host" in of) return { host: of.host, token: first };
  if ("firebase" in of) return { firebase: of.firebase, keyFile: first };
  return { name: of.name, keyId: first, secret };
}

const EMPTY = { first: "", secret: "" };

/** Asks for the sign-in `of`, or says that there is one, with `change` as the button that asks for another. */
export function SignIn(props: { of: SignInOf; change?: string }) {
  // Another host or key is another form: what was typed or said for one is never for the next.
  return <OneSignIn key={idOf(props.of)} {...props} />;
}

function OneSignIn({ of, change = "Change it" }: { of: SignInOf; change?: string }) {
  const { data, error: unread } = useSignIns();
  const said = saidOf(of);
  const { keep, isPending } = useKeepSignIn(said);
  const [typed, setTyped] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [kept, setKept] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const there = data?.signIns.find((one) => idOf(one) === idOf(of));
  // The server refuses these two, so there is no box to fill in for nothing.
  const fixed =
    there?.from === "environment" ? there.lines : linesFor(of).filter((line) => data?.fixed?.includes(line));
  const unreadable =
    fixed.length === 0 && data?.problem !== undefined && linesFor(of).includes("NNTP2_HOST_TOKENS")
      ? new Error(`${data.problem} Mend that line by hand, then start nntp2 again.`)
      : null;
  const asks = data !== undefined && fixed.length === 0 && unreadable === null && (there === undefined || open);

  // The form goes when it is done, and the button that opens it goes while it is open.
  const was = useRef(asks);
  useLayoutEffect(() => {
    if (was.current === asks) return;
    was.current = asks;
    if (!asks) moveFocus(null, opener.current);
    else if (open) box.current?.focus();
  }, [asks, open]);

  const close = () => {
    setTyped(EMPTY);
    setError(null);
    setOpen(false);
  };
  const send = async () => {
    const request = requestOf(of, typed);
    setError(null);
    setKept(false);
    try {
      await keep(request);
      close();
      setKept(true);
    } catch (e) {
      setTyped(EMPTY);
      setError(e instanceof Error ? e : new Error(String(e)));
      // The button is off again, now that there is nothing to send.
      moveFocus(form.current, box.current);
    }
  };
  const boxFor = (name: keyof typeof EMPTY) => ({
    value: typed[name],
    onChange: (value: string) => setTyped({ ...typed, [name]: value }),
    readOnly: isPending,
  });
  const isEmpty = typed.first === "" || ("name" in of && typed.secret === "");
  return (
    <div>
      <ErrorText error={unread ?? unreadable} />
      {fixed.length > 0 ? (
        <p>
          {there === undefined ? said.shut : said.fixed} <code>{new Intl.ListFormat("en").format(fixed)}</code>
        </p>
      ) : (
        there !== undefined &&
        !open && (
          <>
            <p>{said.there}</p>
            <Actions>
              <Act
                ref={opener}
                onClick={() => {
                  setKept(false);
                  setOpen(true);
                }}
              >
                {change}
              </Act>
            </Actions>
          </>
        )
      )}
      {asks && (
        <form
          ref={form}
          aria-label={said.keep}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Hint>
            <WhatToAllow of={of} />
          </Hint>
          {"host" in of ? (
            <SecretBox label={`Token for ${of.host}`} box={box} {...boxFor("first")} />
          ) : "firebase" in of ? (
            <SecretBox label="Path of the key file" isPath box={box} {...boxFor("first")} />
          ) : (
            <>
              <SecretBox label="Key id" box={box} {...boxFor("first")} />
              <SecretBox label="Secret" {...boxFor("secret")} />
            </>
          )}
          <Hint>
            {"firebase" in of ? (
              <>
                The path is kept in <code>.env</code> on this computer, for every user that runs from this checkout. The
                file stays where it is, so do not move or delete it.
              </>
            ) : (
              <>
                It is kept in <code>.env</code> on this computer, for every user that runs from this checkout. This page
                does not show it again.
              </>
            )}
          </Hint>
          <ErrorText error={error} />
          <Actions>
            <Act type="submit" busy={isPending} disabled={isEmpty}>
              {said.keep}
            </Act>
            {there !== undefined && (
              <Act onClick={close} disabled={isPending}>
                Cancel
              </Act>
            )}
          </Actions>
        </form>
      )}
      <Notice>{kept && said.done}</Notice>
    </div>
  );
}

/** A box that does not show what is typed, unless it is a path, and asks the browser not to remember it. */
export function SecretBox(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
  box?: React.Ref<HTMLInputElement>;
  isPath?: boolean;
}) {
  const { label, value, onChange, readOnly, box, isPath = false } = props;
  return (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          ref={box}
          type={isPath ? "text" : "password"}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          readOnly={readOnly}
          required
        />
      )}
    </Field>
  );
}

/** What the token or the key must be allowed to do, with the page that makes one where it is known. As `.env.example` says. */
function WhatToAllow({ of }: { of: SignInOf }) {
  if ("firebase" in of) {
    return (
      <>
        Make a service account for your project on{" "}
        <PageThatMakes href="https://console.cloud.google.com/iam-admin/serviceaccounts" />, with the role
        &ldquo;Firebase Hosting Admin&rdquo; and no other. Add a key to it, as JSON. Your browser downloads a file: put
        it where only you can read it, and give its whole path here.
      </>
    );
  }
  if (!("host" in of)) {
    return (
      <>
        Make a key at the service of the bucket. It may list, read, write and delete in that one bucket, and in no
        other.
      </>
    );
  }
  switch (of.host) {
    case "codeberg.org":
      return (
        <>
          Make a token on <PageThatMakes href="https://codeberg.org/user/settings/applications" />, with these
          permissions: repository, read and write; user, read.
        </>
      );
    case "github.com":
      return (
        <>
          Make a fine-grained token on <PageThatMakes href="https://github.com/settings/personal-access-tokens/new" />,
          for this one repository, with this permission: Contents, read and write.
        </>
      );
    default:
      return <>Make a token in your account at {of.host}. It must be allowed to read and write your repository.</>;
  }
}

/** A link to a page of the host. It opens beside this one, so that what was typed here stays. */
export const PageThatMakes = ({ href }: { href: string }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {href.replace("https://", "")}
  </a>
);
