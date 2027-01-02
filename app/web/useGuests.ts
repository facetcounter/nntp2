import { useState } from "react";
import type { GuestBucket, GuestHostName } from "../../src/guests/hosts.ts";
import {
  bucketAt,
  bucketKey,
  type GuestChanges,
  guestChanges,
  type RememberedBucket,
} from "../../src/guests/remembered.ts";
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

/** The error of what was tried last, until `clear`. `attempt` gives whether it worked. */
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
  return { error, attempt, clear: () => setError(null) };
}

const without = <T>(all: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> =>
  new Map([...all].filter(([one]) => one !== key));

/** A bucket that someone is signed in to: the sign-in, and what the host listed with it. */
interface Held {
  /** Where the list is from. What is remembered can change in another window, and a press must not go there. */
  readonly at: GuestBucket;
  readonly signIn: GuestSignIn;
  readonly found: Guests;
}

/** The one form that is open, so that one thing at most is filled: for a key, for a guest, or for another bucket. */
type Form =
  | { readonly kind: "key"; readonly key: string }
  | {
      readonly kind: "guest";
      readonly key: string;
      /** One that is there, which gets a new code. */
      readonly folder?: string;
    }
  | { readonly kind: "another" };

/**
 * The buckets that the user hosts guests in, as they are remembered, and the
 * sign-in and the list of guests of each that was tested. Both last as long as
 * the component that uses this is in the page, and no longer. No host is asked
 * before a test. A code that was just made is here too, and goes only when the
 * user says so: it is shown once, and its bucket may be remembered nowhere.
 */
export function useGuests() {
  const { buckets: kept, forget } = useGuestBucket();
  const [held, setHeld] = useState<ReadonlyMap<string, Held>>(new Map());
  const [codes, setCodes] = useState<ReadonlyMap<string, { readonly at: GuestBucket; readonly code: GuestCode }>>(
    new Map(),
  );
  const [changes, setChanges] = useState<ReadonlyMap<string, GuestChanges>>(new Map());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [form, setForm] = useState<Form>();
  const [running, setRunning] = useState(0);

  const drop = (key: string) => setHeld((now) => without(now, key));
  // One that could not be remembered shows while someone is signed in to it, or while its new code shows.
  const shown = new Map([...codes, ...held].map(([key, { at }]) => [key, at]));
  const others = [...shown.values()].filter((at) => bucketAt(kept, at) === undefined);
  const buckets: readonly RememberedBucket[] = [...kept, ...others.map((at) => ({ at, guests: [] }))];
  return {
    buckets,
    held,
    /** What a test found different from what was remembered, by bucket. It stays when the sign-in is forgotten. */
    changes,
    /** Holds what a test gave, and opens the bucket. */
    hold: (at: GuestBucket, signIn: GuestSignIn, found: Guests) => {
      const key = bucketKey(at);
      const before = bucketAt(kept, at);
      const different = before && guestChanges(before, found.guests);
      if (different !== undefined) setChanges((now) => new Map([...now, [key, different]]));
      setHeld((now) => new Map([...now, [key, { at, signIn, found }]]));
      setOpened((now) => new Set([...now, key]));
    },
    /** Changes the list of a bucket that is still held. */
    change: (key: string, to: (found: Guests) => Guests) =>
      setHeld((now) => {
        const one = now.get(key);
        return one === undefined ? now : new Map([...now, [key, { ...one, found: to(one.found) }]]);
      }),
    /** The code that was just made for each bucket. */
    codes,
    showCode: (at: GuestBucket, code: GuestCode) => setCodes((now) => new Map([...now, [bucketKey(at), { at, code }]])),
    /** With `folder`, only when the code is for that one. */
    dropCode: (key: string, folder?: string) =>
      setCodes((now) => (folder === undefined || now.get(key)?.code.folder === folder ? without(now, key) : now)),
    /** Forgets the sign-in of one bucket. A code that shows stays. */
    signOut: drop,
    signOutOfAll: () => setHeld(new Map()),
    /** Takes the bucket out of the private memory, and forgets its sign-in. Nothing is sent to the host. */
    forget: (at: GuestBucket) => {
      drop(bucketKey(at));
      setChanges((now) => without(now, bucketKey(at)));
      forget(at);
    },
    isOpen: (key: string) => opened.has(key),
    toggle: (key: string) =>
      setOpened((now) => new Set(now.has(key) ? [...now].filter((one) => one !== key) : [...now, key])),
    form,
    openForm: setForm,
    /** Closes the form of `key`, or without one that for another bucket, and no other that was opened since. */
    closeForm: (key?: string) =>
      setForm((now) => (now !== undefined && ("key" in now ? now.key : undefined) === key ? undefined : now)),
    /** Whether any host is asked. Forgetting a sign-in waits for it, and leaving the page then loses a code that is being made. */
    isBusy: running > 0,
    /** Counts `work` as running. */
    during: async <T>(work: Promise<T>): Promise<T> => {
      setRunning((now) => now + 1);
      try {
        return await work;
      } finally {
        setRunning((now) => now - 1);
      }
    },
  };
}
export type GuestPanel = ReturnType<typeof useGuests>;

/** What is asked of the host of one bucket, its errors, and a code that was just made. Each function that asks gives whether it worked. */
export function useBucketGuests(panel: GuestPanel, bucket: RememberedBucket) {
  const { at, signIn: profile } = bucket;
  const key = bucketKey(at);
  const held = panel.held.get(key);
  const { create, list, stop, remove } = useGuestVerbs(at.host);
  const tests = useAttempt();
  const acts = useAttempt();
  const code = panel.codes.get(key)?.code;
  const [asking, setAsking] = useState<GuestQuestion & { readonly about: Removal }>();

  // What failed with one sign-in says nothing of the next, or of none.
  const [heldWith, setHeldWith] = useState(held?.signIn);
  if (heldWith !== held?.signIn) {
    setHeldWith(held?.signIn);
    tests.clear();
    acts.clear();
  }

  const act = (work: () => Promise<void>) => panel.during(acts.attempt(work));
  const given = () => ({ ...held!.at, ...held!.signIn });
  const found = (now: Guests) => panel.change(key, () => now);
  const removing = (about: Removal, confirm?: true) =>
    act(async () => {
      const result = await remove.ask({ ...given(), ...about, ...(confirm && { confirm }) });
      if ("question" in result) setAsking({ ...result, about });
      else found(result);
    });
  const signIn = async (given: GuestSignIn) => {
    const works = await panel.during(
      tests.attempt(async () => panel.hold(at, given, await list.ask({ ...at, ...given, sizes: false }))),
    );
    panel.closeForm(key);
    return works;
  };
  return {
    key,
    /** The sign-in and the list, once a test worked. */
    held,
    /** Why the last test failed. */
    failed: tests.error,
    /** Why the last thing that was asked after it failed. */
    error: acts.error,
    /** What the last test that found a difference found. */
    changes: panel.changes.get(key),
    /** The code that was just made. */
    code,
    /** What to ask before anything is removed. */
    asking,
    /** What runs, and about which folder and public key. */
    isTesting: list.pending !== undefined && held === undefined,
    asksSizes: list.pending?.sizes === true,
    creates: create.pending !== undefined,
    stops: stop.pending?.folder,
    removes: remove.pending && { folder: remove.pending.folder, key: remove.pending.key },
    isBusy: [create, list, stop, remove].some(({ pending }) => pending !== undefined),
    /** Signs in with the profile that is remembered, or opens the boxes for a key. */
    test: () => {
      if (profile === undefined) panel.openForm({ kind: "key", key });
      else void signIn({ signIn: profile });
    },
    signIn,
    signOut: () => panel.signOut(key),
    askSizes: () => act(async () => found(await list.ask({ ...given(), sizes: true }))),
    /** With `folder`, a new code for one that is there. */
    create: (label: string, folder?: string) =>
      act(async () => {
        const made = await create.ask({ ...given(), label, ...(folder === undefined ? {} : { folder }) });
        panel.showCode(at, made);
        panel.closeForm(key);
        // The host can take a moment to list a new key, and this is known already.
        panel.change(key, (now) => {
          const before = now.guests.find((one) => one.folder === made.folder);
          const others = now.guests.filter((one) => one !== before);
          const guests = [...others, { publicKeys: [], ...before, folder: made.folder, label }];
          // In the order of the host's list.
          return { ...now, guests: guests.sort((a, b) => (a.folder < b.folder ? -1 : 1)) };
        });
      }),
    stop: (folder: string) =>
      act(async () => {
        found(await stop.ask({ ...given(), folder }));
        // It works no more, so nobody should send it.
        panel.dropCode(key, folder);
      }),
    /** Asks first. */
    remove: (about: Removal) => removing(about),
    yes: () => {
      const about = asking!.about;
      setAsking(undefined);
      return removing(about, true);
    },
    no: () => setAsking(undefined),
    forgetCode: () => panel.dropCode(key),
  };
}
export type BucketGuests = ReturnType<typeof useBucketGuests>;

/** A sign-in at either host, and then the choice of a bucket there. `first` is the host to begin with. */
export function useAnotherBucket(panel: GuestPanel, first: GuestHostName) {
  const [host, setHost] = useState(first);
  const { buckets, list } = useGuestVerbs(host);
  const { error, attempt } = useAttempt();
  const [signedIn, setSignedIn] = useState<{ readonly signIn: GuestSignIn; readonly choices: Buckets }>();
  const ask = (work: () => Promise<void>) => panel.during(attempt(work));
  return {
    error,
    host,
    /** Changes the host. What the other one said goes. */
    setHost: (to: GuestHostName) => void attempt(() => Promise.resolve(setHost(to))),
    /** Who is signed in and the buckets to pick from, once the host took a sign-in. */
    choices: signedIn?.choices,
    /** Whether it asks who the guests of the bucket are. */
    opens: list.pending !== undefined,
    isBusy: buckets.pending !== undefined || list.pending !== undefined,
    signIn: (signIn: GuestSignIn) =>
      ask(async () => setSignedIn({ signIn, choices: await buckets.ask({ host, ...signIn }) })),
    /** Opens the bucket in the list, once its host has listed the guests. */
    pick: (at: GuestBucket) =>
      ask(async () => {
        const { signIn } = signedIn!;
        panel.hold(at, signIn, await list.ask({ ...at, ...signIn, sizes: false }));
        panel.closeForm();
      }),
    signOut: () => setSignedIn(undefined),
  };
}
export type AnotherBucket = ReturnType<typeof useAnotherBucket>;

/** The lines for Amazon's own tool that someone asked for, and the code from the key that those for a new guest make. */
export function useLines() {
  const { lines, code: fromKey } = useGuestLines();
  const { error, attempt } = useAttempt();
  const [shown, setShown] = useState<{
    readonly commands: readonly string[];
    readonly folder?: string;
    readonly memoryProblem?: string;
    readonly at: GuestBucket;
  }>();
  const [wrote, setWrote] = useState(false);
  const [asking, setAsking] = useState<GuestQuestion & { readonly again: LinesRequest }>();
  const [code, setCode] = useState<GuestCode>();

  const write = (request: LinesRequest) =>
    attempt(async () => {
      const { bucket, region } = request.given;
      const at: GuestBucket = { host: "aws", bucket, ...(region === undefined ? {} : { region }) };
      const result = await lines.ask(request);
      if ("commands" in result) {
        setShown({ ...result, at });
        setWrote(true);
      } else if (request.action === "remove") {
        setAsking({ ...result, again: { action: "remove", given: { ...request.given, confirm: true } } });
      }
    });
  return {
    error,
    /** The lines, with the folder when they are for a guest. */
    shown,
    /** Whether any were shown, which has the bucket remembered. */
    wrote,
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
