import { useState } from "react";
import type { GuestBucket } from "../../src/guests/hosts.ts";
import {
  bucketAt,
  bucketKey,
  type GuestChanges,
  guestChanges,
  type RememberedBucket,
} from "../../src/guests/remembered.ts";
import type { Buckets, GuestCode, GuestQuestion, Guests, GuestView } from "../types.ts";
import type { AtGuestHost, GuestSignIn } from "./api.ts";
import { type LinesRequest, useGuestLines, useGuestVerbs, useHosting, useHostingVerbs } from "./queries.ts";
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
  /** Not there at Backblaze, where nntp2 signs in by itself. */
  readonly signIn?: GuestSignIn;
  readonly found: Guests;
  /** The rows to show in place of `found`, once something was stopped or removed at Backblaze. */
  readonly shown?: readonly GuestView[];
}

/**
 * The rows that showed before, with what is `now`. What went keeps its row and its line, or the next guest would move up
 * under the pointer, and a press there at Backblaze removes files with no question.
 */
function keepingRows(before: readonly GuestView[], now: readonly GuestView[]): readonly GuestView[] {
  const kept = before.map(({ folder, publicKeys }) => {
    const one = now.find((guest) => guest.folder === folder);
    return { ...one, folder, publicKeys: [...new Set([...publicKeys, ...(one?.publicKeys ?? [])])] };
  });
  const added = now.filter(({ folder }) => !before.some((guest) => guest.folder === folder));
  return [...kept, ...added].sort((a, b) => (a.folder < b.folder ? -1 : 1));
}

/** The one form that is open, so that one thing at most is filled: for a key, for a guest, for another bucket at Amazon, or to set up hosting at Backblaze. */
type Form =
  | { readonly kind: "key"; readonly key: string }
  | {
      readonly kind: "guest";
      readonly key: string;
      /** One that is there, which gets a new code. */
      readonly folder?: string;
    }
  | { readonly kind: "another" }
  | { readonly kind: "backblaze" };

/**
 * The buckets that the user hosts guests in, as they are remembered, and the
 * sign-in and the list of guests of each that was tested. Both last as long as
 * the component that uses this is in the page, and no longer. Amazon is not asked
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
    hold: (at: GuestBucket, signIn: GuestSignIn | undefined, found: Guests) => {
      const key = bucketKey(at);
      const before = bucketAt(kept, at);
      const different = before && guestChanges(before, found.guests);
      if (different !== undefined) setChanges((now) => new Map([...now, [key, different]]));
      setHeld((now) => new Map([...now, [key, { at, found, ...(signIn && { signIn }) }]]));
      setOpened((now) => new Set([...now, key]));
    },
    /** Changes the list of a bucket that is still held. */
    change: (key: string, to: (found: Guests) => Guests) =>
      setHeld((now) => {
        const one = now.get(key);
        if (one === undefined) return now;
        const found = to(one.found);
        const shown = one.at.host === "backblaze" && keepingRows(one.shown ?? one.found.guests, found.guests);
        return new Map([...now, [key, { ...one, found, ...(shown && { shown }) }]]);
      }),
    /** Puts a new list in the place of the one that is held, without the rows of those who went. */
    renew: (key: string, found: Guests) =>
      setHeld((now) => {
        const one = now.get(key);
        if (one === undefined) return now;
        const { shown, ...rest } = one;
        void shown;
        return new Map([...now, [key, { ...rest, found }]]);
      }),
    /** The code that was just made for each bucket. */
    codes,
    showCode: (at: GuestBucket, code: GuestCode) => setCodes((now) => new Map([...now, [bucketKey(at), { at, code }]])),
    /** With `folder`, only when the code is for that one. */
    dropCode: (key: string, folder?: string) =>
      setCodes((now) => (folder === undefined || now.get(key)?.code.folder === folder ? without(now, key) : now)),
    /** Forgets the sign-in of one bucket. A code that shows stays. */
    signOut: drop,
    /** At Backblaze there is none to forget: nntp2 keeps its own. */
    signOutOfAll: () => setHeld((now) => new Map([...now].filter(([, { at }]) => at.host === "backblaze"))),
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
    /** Closes the form of `key`, or without one that for no bucket of the list, and no other that was opened since. */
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
  const given = (): AtGuestHost =>
    at.host === "backblaze" ? { host: "backblaze" } : { ...held!.at, host: "aws", ...held!.signIn! };
  const found = (now: Guests) => panel.change(key, () => now);
  const removing = (about: Removal, confirm?: true) =>
    act(async () => {
      const result = await remove.ask({ ...given(), ...about, ...(confirm && { confirm }) });
      if ("question" in result) setAsking({ ...result, about });
      else found(result);
    });
  const signIn = async (given: GuestSignIn) => {
    const works = await panel.during(
      tests.attempt(async () => panel.hold(at, given, await list.ask({ ...at, host: "aws", ...given, sizes: false }))),
    );
    panel.closeForm(key);
    return works;
  };
  const look = () =>
    panel.during(
      tests.attempt(async () => panel.hold(at, undefined, await list.ask({ host: "backblaze", sizes: false }))),
    );
  return {
    key,
    /** The sign-in and the list, once a test worked. */
    held,
    /** Why the last test failed. */
    failed: tests.error,
    /** Why the last thing that was asked after it failed. */
    error: acts.error,
    /** Whether the host still has the folder, or the public key in it. A row stays for a while after. */
    isThere: (folder: string, publicKey?: string) => {
      const one = held?.found.guests.find((guest) => guest.folder === folder);
      return one !== undefined && (publicKey === undefined || one.publicKeys.includes(publicKey));
    },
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
    /** At Backblaze, asks who the guests are with the key that nntp2 keeps. */
    look,
    signOut: () => panel.signOut(key),
    askSizes: () => act(async () => panel.renew(key, await list.ask({ ...given(), sizes: true }))),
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
    /** Asks first at Amazon. At Backblaze the account is for this alone, and one press removes. */
    remove: (about: Removal) => removing(about, at.host === "backblaze" ? true : undefined),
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

/** Hosting at Backblaze: what is set up, and the way in and out of it. */
export function useBackblaze(panel: GuestPanel) {
  const { data, error, isLoading } = useHosting();
  const { create, remove, isCreating, isRemoving } = useHostingVerbs();
  const setting = useAttempt();
  const ending = useAttempt();
  const [note, setNote] = useState<string>();
  const [question, setQuestion] = useState<string>();
  const setUp = data?.setUp;
  return {
    /** Whether nobody knows yet. */
    isLoading,
    setUp,
    /** Why nobody can tell what is set up, such as a file that is broken. */
    error,
    /** What was done that the user may not expect. It stays until the next thing is tried. */
    note,
    isSettingUp: isCreating,
    /** Why the last try to set it up failed. */
    failed: setting.error,
    /** Gives whether it worked, and closes the form then. */
    setUpWith: (key: { readonly keyId: string; readonly secret: string }) => {
      setNote(undefined);
      return panel.during(
        setting.attempt(async () => {
          setNote((await create(key)).note);
          panel.closeForm();
        }),
      );
    },
    clear: setting.clear,
    isEnding: isRemoving,
    /** Why it could not be taken away. */
    notEnded: ending.error,
    /** What to ask before it is taken away on this computer alone. */
    question,
    no: () => setQuestion(undefined),
    end: (confirm?: true) => {
      setNote(undefined);
      setQuestion(undefined);
      return panel.during(
        ending.attempt(async () => {
          const result = await remove(confirm);
          if ("question" in result) return setQuestion(result.question);
          setNote(result.note);
          if (setUp === undefined) return;
          const key = bucketKey({ host: "backblaze", bucket: setUp.bucket });
          panel.signOut(key);
          panel.closeForm(key);
        }),
      );
    },
  };
}
export type BackblazeHosting = ReturnType<typeof useBackblaze>;

/** A sign-in at Amazon, and then the choice of a bucket there. */
export function useAnotherBucket(panel: GuestPanel) {
  const { buckets, list } = useGuestVerbs("aws");
  const { error, attempt } = useAttempt();
  const [signedIn, setSignedIn] = useState<{ readonly signIn: GuestSignIn; readonly choices: Buckets }>();
  const ask = (work: () => Promise<void>) => panel.during(attempt(work));
  return {
    error,
    /** Who is signed in and the buckets to pick from, once the host took a sign-in. */
    choices: signedIn?.choices,
    /** Whether it asks who the guests of the bucket are. */
    opens: list.pending !== undefined,
    isBusy: buckets.pending !== undefined || list.pending !== undefined,
    signIn: (signIn: GuestSignIn) =>
      ask(async () => setSignedIn({ signIn, choices: await buckets.ask({ host: "aws", ...signIn }) })),
    /** Opens the bucket in the list, once its host has listed the guests. */
    pick: (at: GuestBucket) =>
      ask(async () => {
        const { signIn } = signedIn!;
        panel.hold(at, signIn, await list.ask({ ...at, host: "aws", ...signIn, sizes: false }));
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
