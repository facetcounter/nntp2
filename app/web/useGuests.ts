import { useState } from "react";
import type { GuestBucket, GuestHostName } from "../../src/guests/hosts.ts";
import type { Buckets, GuestCode, GuestQuestion, Guests } from "../types.ts";
import type { GuestSignIn } from "./api.ts";
import { type LinesRequest, useGuestLines, useGuestVerbs } from "./queries.ts";
import { useGuestBucket } from "./useGuestBucket.ts";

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
 * The guests in a bucket of the user's: the one that is remembered, or one that
 * they pick after the sign-in. Holds the sign-in, the list and a new code for as
 * long as the component that uses it is in the page, and no longer. What is
 * remembered is the bucket and the name of a profile. Each function that asks
 * the host gives whether it worked. `first` is the host to begin with when no
 * bucket is remembered.
 */
export function useGuests(first: GuestHostName) {
  const { kept, remember } = useGuestBucket();
  const [chosenHost, setHost] = useState(first);
  /** What was picked here, which holds also when it could not be remembered. */
  const [picked, setPicked] = useState<GuestBucket | "another">();
  const at = picked === "another" ? undefined : (picked ?? kept?.at);
  const host = at?.host ?? chosenHost;
  const { buckets, create, list, stop, remove } = useGuestVerbs(host);
  const { error, attempt } = useAttempt();
  const [signedIn, setSignedIn] = useState<GuestSignIn>();
  /** The sign-in with the bucket that `found` is of. What is remembered can change in another window. */
  const [held, setHeld] = useState<GuestBucket & GuestSignIn>();
  const [choices, setChoices] = useState<Buckets>();
  const [found, setFound] = useState<Guests>();
  const [code, setCode] = useState<GuestCode>();
  const [asking, setAsking] = useState<GuestQuestion & { readonly about: Removal }>();

  /** Opens the bucket, and remembers it once the host has listed it. */
  const open = async (bucket: GuestBucket, signIn: GuestSignIn) => {
    const request = { ...bucket, ...signIn };
    setFound(await list.ask({ ...request, sizes: false }));
    // Only one that the host takes is held.
    setHeld(request);
    setSignedIn(signIn);
    setChoices(undefined);
    setPicked(bucket);
    remember(bucket, "signIn" in signIn ? signIn.signIn : undefined);
  };
  const choose = async (signIn: GuestSignIn) => {
    setChoices(await buckets.ask({ host, ...signIn }));
    setSignedIn(signIn);
  };
  const removing = (about: Removal, confirm?: true) =>
    attempt(async () => {
      const result = await remove.ask({ ...held!, ...about, ...(confirm && { confirm }) });
      if ("question" in result) setAsking({ ...result, about });
      else setFound(result);
    });
  return {
    error,
    host,
    /** Changes the host, while there is no bucket. What the other one said goes. */
    setHost: (to: GuestHostName) => void attempt(() => Promise.resolve(setHost(to))),
    /** The bucket that the next sign-in opens, or that is open. Undefined when it has to be picked. */
    at,
    /** The profile that signed in the last time. */
    profile: host === "aws" ? kept?.signIn : undefined,
    /** The buckets to pick from, once the host took a sign-in and none is open. */
    choices,
    /** Who is signed in, the bucket and the guests. Undefined until the host has listed them. */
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
    /** Whether it asks for the buckets. */
    finds: buckets.pending !== undefined,
    isBusy: [buckets, create, list, stop, remove].some(({ pending }) => pending !== undefined),
    /** Opens the bucket, or gives the choice of one. */
    signIn: (signIn: GuestSignIn) => attempt(() => (at === undefined ? choose(signIn) : open(at, signIn))),
    pick: (bucket: GuestBucket) => attempt(() => open(bucket, signedIn!)),
    /** Lets the user pick another bucket. Who is signed in stays so. */
    another: () =>
      attempt(async () => {
        if (signedIn !== undefined) await choose(signedIn);
        setHost(host);
        setPicked("another");
        setHeld(undefined);
        setFound(undefined);
        setCode(undefined);
      }),
    /** Takes a bucket that the lines to copy are for, which nobody signed in to. */
    take: (bucket: GuestBucket) => {
      setPicked(bucket);
      const isSame = kept?.at.host === bucket.host && kept.at.bucket === bucket.bucket;
      remember(bucket, isSame ? kept.signIn : undefined);
    },
    lookAgain: (sizes: boolean) => attempt(async () => setFound(await list.ask({ ...held!, sizes }))),
    /** With `folder`, a new code for one that is there. */
    create: (label: string, folder?: string) =>
      attempt(async () => {
        const made = await create.ask({ ...held!, label, ...(folder === undefined ? {} : { folder }) });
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
        setFound(await stop.ask({ ...held!, folder }));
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
      setSignedIn(undefined);
      setChoices(undefined);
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
  const [shown, setShown] = useState<{
    readonly commands: readonly string[];
    readonly folder?: string;
    readonly at: GuestBucket;
  }>();
  const [asking, setAsking] = useState<GuestQuestion & { readonly again: LinesRequest }>();
  const [code, setCode] = useState<GuestCode>();

  const write = (request: LinesRequest) =>
    attempt(async () => {
      const { bucket, region } = request.given;
      const at: GuestBucket = { host: "aws", bucket, ...(region === undefined ? {} : { region }) };
      const result = await lines.ask(request);
      if ("commands" in result) setShown({ ...result, at });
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
      attempt(async () => setCode(await fromKey.ask({ ...shown!.at, folder: shown!.folder!, keyId, secret }))),
    /** Back to the choice of what to do. */
    startAgain: () => {
      setShown(undefined);
      setCode(undefined);
    },
  };
}
