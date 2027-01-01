import { useState } from "react";
import type { GuestHostName } from "../../src/guests/hosts.ts";
import type { GuestCode, GuestQuestion, Guests } from "../types.ts";
import type { GuestSignIn } from "./api.ts";
import { type LinesRequest, useGuestLines, useGuestVerbs } from "./queries.ts";

/** What to remove: all that is in a folder, or what one public key has there. */
export interface Removal {
  readonly folder: string;
  readonly key?: string;
}

const errorOf = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

/** The error of what was tried last. `attempt` gives whether it worked. */
function useAttempt() {
  const [error, setError] = useState<Error | null>(null);
  const attempt = async (work: () => Promise<void>): Promise<boolean> => {
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(errorOf(e));
      return false;
    }
  };
  return { error, attempt };
}

/**
 * The guests in the user's bucket at `host`. Holds the sign-in, the list and a
 * new code for as long as the component that uses it is in the page, and no
 * longer. Each function that asks the host gives whether it worked.
 */
export function useGuests(host: GuestHostName) {
  const { create, list, stop, remove } = useGuestVerbs(host);
  const { error, attempt } = useAttempt();
  const [held, setHeld] = useState<GuestSignIn>();
  const [found, setFound] = useState<Guests>();
  const [code, setCode] = useState<GuestCode>();
  const [asking, setAsking] = useState<GuestQuestion & { readonly about: Removal }>();

  const look = (signIn: GuestSignIn, sizes: boolean) =>
    attempt(async () => {
      setFound(await list.ask({ host, ...signIn, sizes }));
      // Only one that the host takes is held.
      setHeld(signIn);
    });
  const removing = (about: Removal, confirm?: true) =>
    attempt(async () => {
      const result = await remove.ask({ host, ...held!, ...about, ...(confirm && { confirm }) });
      if ("question" in result) setAsking({ ...result, about });
      else setFound(result);
    });
  return {
    error,
    /** Who is signed in, the bucket and the guests. Undefined until the host took a sign-in. */
    found,
    /** The code that was just made. */
    code,
    /** What to ask before anything is removed. */
    asking,
    /** What runs, and about which folder and public key. `looks` is whether it asks for the sizes. */
    creates: create.pending !== undefined,
    looks: list.pending?.sizes,
    stops: stop.pending?.folder,
    removes: remove.pending && { folder: remove.pending.folder, key: remove.pending.key },
    isBusy: [create, list, stop, remove].some(({ pending }) => pending !== undefined),
    signIn: (signIn: GuestSignIn) => look(signIn, false),
    lookAgain: (sizes: boolean) => look(held!, sizes),
    /** With `folder`, a new code for one that is there. */
    create: (label: string, folder?: string) =>
      attempt(async () => {
        const made = await create.ask({ host, ...held!, label, ...(folder === undefined ? {} : { folder }) });
        setCode(made);
        // The host can take a moment to list a new key, and this is known already.
        setFound((now) => {
          if (now === undefined) return now;
          const before = now.guests.find((one) => one.folder === made.folder);
          const others = now.guests.filter((one) => one !== before);
          const guests = [...others, { publicKeys: [], ...before, folder: made.folder, label }];
          // In the order of the host's list.
          return { ...now, guests: guests.sort((a, b) => (a.folder < b.folder ? -1 : 1)) };
        });
      }),
    stop: (folder: string) =>
      attempt(async () => {
        setFound(await stop.ask({ host, ...held!, folder }));
        // It works no more, so nobody should send it.
        setCode((now) => (now?.folder === folder ? undefined : now));
      }),
    /** Asks first. */
    remove: (about: Removal) => removing(about),
    yes: () => {
      const about = asking!.about;
      setAsking(undefined);
      return removing(about, true);
    },
    no: () => setAsking(undefined),
    forgetCode: () => setCode(undefined),
    signOut: () => {
      setHeld(undefined);
      setFound(undefined);
      setCode(undefined);
    },
  };
}

/** The lines for Amazon's own tool that someone asked for, and the code from the key that those for a new guest make. */
export function useLines() {
  const { lines, code: fromKey } = useGuestLines();
  const { error, attempt } = useAttempt();
  const [shown, setShown] = useState<{ readonly commands: readonly string[]; readonly folder?: string }>();
  const [asking, setAsking] = useState<GuestQuestion & { readonly again: LinesRequest }>();
  const [code, setCode] = useState<GuestCode>();

  const write = (request: LinesRequest) =>
    attempt(async () => {
      const result = await lines.ask(request);
      if ("commands" in result) setShown(result);
      else if (request.action === "remove") {
        setAsking({ ...result, again: { action: "remove", given: { ...request.given, confirm: true } } });
      }
    });
  return {
    error,
    /** The lines, with the folder when they are for a guest. */
    shown,
    asking,
    code,
    isWriting: lines.pending !== undefined,
    isTrying: fromKey.pending !== undefined,
    write,
    yes: () => {
      const { again } = asking!;
      setAsking(undefined);
      return write(again);
    },
    no: () => setAsking(undefined),
    makeCode: (keyId: string, secret: string) =>
      attempt(async () => setCode(await fromKey.ask({ host: "aws", folder: shown!.folder!, keyId, secret }))),
    /** Back to the choice of what to do. */
    startAgain: () => {
      setShown(undefined);
      setCode(undefined);
    },
  };
}
