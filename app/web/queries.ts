/**
 * Reads and changes what the server has. Every component gets its data from
 * the hooks here, so two that show the same thing share one copy. The server
 * reads the disk for each request, and this is the only cache.
 */
import {
  hashKey,
  type QueryClient,
  type QueryKey,
  skipToken,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import type {
  AppState,
  ChangedMemory,
  ConnectedRepository,
  Connections,
  Feed,
  FoundItem,
  Groups,
  GuestCommands,
  GuestQuestion,
  Hosting,
  HostingQuestion,
  MemoryView,
  PublishState,
  SentMessage,
  Signed,
  Status,
  Troubleshooting,
} from "../types.ts";
import { api, type Choice, type ConnectRequest, type Edit, type NewSignIn, type NewVote } from "./api.ts";
import { sizeText } from "../../src/image.ts";
import {
  CHANGE_IN_SETTINGS,
  CHOICE_NOT_PUBLISHED,
  choicePublished,
  chosenElsewhere,
  startsGroup,
} from "../../src/privacy.ts";
import { hasPassed, LONG, minutesOf } from "./fetchTimer.ts";
import { fetchResult, newMessages, withFetchWarnings } from "./fetches.ts";
import { GUEST_HOST_NAMES, type GuestHostName } from "../../src/guests/hosts.ts";
import { toBase64 } from "./chosenImage.ts";
import type { Crop } from "./photoCrop.ts";
import type { NewEvent, NewOffer } from "./api.ts";
import { type Picture, renderPhoto } from "./photoDraw.ts";
import type { Look } from "./photoEffects.ts";
import { isAfter, openedIn } from "./marks.ts";
import type { Quiet, Words } from "./operations.ts";
import { forgetKept, keptFor } from "./useKept.ts";
import { useLatest } from "./useLatest.ts";
import { TEST_PLACE } from "./usePage.ts";

const STATUS = ["status"];
const CONNECTIONS = ["connections"];
/** The key of a fetch, which is one kind of change to the connections. */
const FETCH = [...CONNECTIONS, "fetch"];
const PULL_GROUPS = [...CONNECTIONS, "groups"];
const FEED = ["feed"];
const PUBLISH = ["publish"];
/** The key of publishing what the user wrote, and of doing it because they chose to publish at once. */
const PUBLISH_CONTENT = [...PUBLISH, "content"];
const PUBLISH_AT_ONCE = [...PUBLISH_CONTENT, "at-once"];
/** The key of publishing the profile alone, which is one way to publish. */
const PUBLISH_PROFILE = [...PUBLISH, "profile"];
/** The key of publishing the private memory alone. */
const PUBLISH_MEMORY = [...PUBLISH, "memory"];
const APP = ["app"];
const SIGN_INS = ["sign-ins"];
const SERVER = ["server"];
const HOSTING = ["hosting"];
const GHOSTS = ["ghosts"];
/** The key of the test of where the user publishes. */
const TEST = ["place", "test"];
/** The key of what is known about one connection, before its public key. */
const CONNECTION = ["connection"];
const GROUPS = ["groups"];
const MEMORY = ["memory"];
/** The key of the question whether to replace a memory that does not open, with what it is asked for. */
const MEMORY_QUESTION = ["memory-question"];

export const useStatus = (enabled = true) => useQuery({ queryKey: STATUS, queryFn: api.status, enabled });
/** With `enabled` false it asks for nothing, and gives what is there already. */
export const useFeed = (enabled = true) => useQuery({ queryKey: FEED, queryFn: api.feed, enabled });
export const useGroups = (enabled = true) => useQuery({ queryKey: GROUPS, queryFn: api.groups, enabled });
export const usePublishState = () => useQuery({ queryKey: PUBLISH, queryFn: api.publishState });
export const useSignIns = () => useQuery({ queryKey: SIGN_INS, queryFn: api.signIns });
export const useAppState = () => useQuery({ queryKey: APP, queryFn: api.app });

/** What the app remembers about the user. There is none to read before they are set up. */
export const useMemory = () =>
  useQuery({ queryKey: MEMORY, queryFn: api.memory, enabled: useStatus().data?.stage === "ready" });

/** The preferences in `memory`, or undefined when it has none. */
export const preferencesIn = ({ memory }: MemoryView) =>
  memory["preferences"] as Readonly<Record<string, string>> | undefined;

/** New values by name. Null takes one out. */
type Preferences = Readonly<Record<string, string | null>>;
/** What changes, or a function that gives it from the preferences as they are just before they are saved. */
type Changes = Preferences | ((now: Readonly<Record<string, string>>) => Preferences);
interface PreferencesChange {
  readonly changes: Changes;
  /** A yes to replacing a memory that does not open. */
  readonly confirm?: true;
}

/** `before` with `changes`. An entry can have any name, so no object is changed by one. */
function withChanges(before: Readonly<Record<string, string>>, changes: Changes): Map<string, string> {
  const after = { ...before, ...(typeof changes === "function" ? changes(before) : changes) };
  return new Map(Object.entries(after).filter((entry): entry is [string, string] => entry[1] !== null));
}

/**
 * The preferences in the memory, with those that are being saved. Undefined
 * while the memory is not read, and while it has none.
 */
export function usePreferences(): ReadonlyMap<string, string> | undefined {
  const { data } = useMemory();
  const saving = useMutationState({
    filters: { mutationKey: MEMORY, status: "pending" },
    select: ({ state }) => (state.variables as PreferencesChange).changes,
  });
  const publicKey = useStatus().data?.publicKey;
  return useMemo(() => {
    if (data === undefined) return undefined;
    const known = preferencesIn(data);
    if (known === undefined && saving.length === 0) return undefined;
    return saving.reduce(
      (now, changes) => withChanges(Object.fromEntries(now), changes),
      new Map(Object.entries(known ?? keptFor(data.problem, publicKey ?? ""))),
    );
  }, [data, saving, publicKey]);
}

/**
 * Changes preferences. `memory set` takes all of them, so they are read again
 * first, for what another window changed, and one change waits for the other.
 * A preference that holds several things takes a function, or what another
 * window or a command added to it is lost.
 * What the browser held from before there was a memory goes with the first.
 */
export function useChangePreferences() {
  const client = useQueryClient();
  const words: Words<ChangedMemory> = {
    doing: "Saving your settings…",
    failed: "Could not save your settings.",
    done: ({ question, problem }) =>
      question !== undefined ? "Your settings are not saved yet." : (problem ?? "Saved your settings."),
    partly: ({ question, problem }) => question !== undefined || problem !== undefined,
  };
  const { mutate } = useMutation({
    mutationKey: MEMORY,
    scope: { id: "memory" },
    meta: { ...words },
    mutationFn: async ({ changes, confirm }: PreferencesChange): Promise<ChangedMemory> => {
      const now = await api.memory();
      const known = preferencesIn(now);
      // Another window sent what the browser held.
      if (known !== undefined && typeof changes !== "function" && Object.keys(changes).length === 0) return now;
      const held =
        known === undefined ? keptFor(now.problem, client.getQueryData<Status>(STATUS)?.publicKey ?? "") : {};
      const value = Object.fromEntries(withChanges({ ...held, ...known }, changes));
      const changed = await api.setMemory({ part: "preferences", value, ...(confirm && { confirm }) });
      if (changed.question === undefined) forgetKept(Object.keys(held));
      return changed;
    },
    onSuccess: async ({ question, memory, problem }, { changes, confirm }) => {
      // After a change, the problem is that of the file that was there.
      await replace(client, MEMORY, { memory, ...(question !== undefined && problem !== undefined && { problem }) });
      if (question !== undefined) {
        client.setQueryData<AskedMemory>(MEMORY_QUESTION, (asked) => ({
          question,
          changes: { ...asked?.changes, ...changes },
        }));
      }
      // The groups and the times of the fetches are in the new file too.
      if (confirm) void client.invalidateQueries();
    },
    onError: () => void client.invalidateQueries({ queryKey: MEMORY }),
  });
  return mutate;
}

/**
 * Keeps that the user opened `page`, up to `last`, the last fetch that brought
 * something by then. That time and not the time of day: what a fetch that runs
 * now brings is still new. Never asks to replace a memory that cannot be used:
 * the user changed nothing.
 */
export function useOpenedPage() {
  const client = useQueryClient();
  const words: Quiet = { quiet: true, failed: "Could not keep that you opened a tab, so its mark comes back." };
  return useMutation({
    // Not under the key of the memory, which is for preferences that are being saved.
    mutationKey: ["opened"],
    // They all change one file, and each takes what the one before it left.
    scope: { id: "memory" },
    meta: { ...words },
    mutationFn: async ({ page, last }: { readonly page: string; readonly last: string }): Promise<MemoryView> => {
      const now = await api.memory();
      const opened = openedIn(now);
      if (now.problem !== undefined || !isAfter(last, opened.get(page))) return now;
      const value = Object.fromEntries([...opened, [page, last]]);
      const { memory, question } = await api.setMemory({ part: "opened", value });
      return question === undefined ? { memory } : api.memory();
    },
    onSuccess: (memory) => replace(client, MEMORY, memory),
  });
}

interface AskedMemory {
  readonly question: string;
  readonly changes: Changes;
}

/** Whether to replace a memory that does not open, once a change was refused for that. */
export function useMemoryQuestion() {
  const client = useQueryClient();
  const change = useChangePreferences();
  const asked = useQuery<AskedMemory | null>({ queryKey: MEMORY_QUESTION, queryFn: skipToken, gcTime: Infinity }).data;
  const close = () => void client.setQueryData(MEMORY_QUESTION, null);
  return {
    question: asked?.question,
    yes: () => {
      close();
      change({ changes: asked?.changes ?? {}, confirm: true });
    },
    no: close,
  };
}

/** The server that answers. With `poll`, it is asked again and again, also while the user looks at something else. */
export const useServer = (poll = false) =>
  useQuery({
    queryKey: SERVER,
    queryFn: api.server,
    refetchInterval: poll ? 500 : false,
    refetchIntervalInBackground: true,
  });

/** Your connections, with what the last fetch warned about. */
export function useConnections() {
  const query = useQuery({ queryKey: CONNECTIONS, queryFn: api.connections });
  const fetched = useMutationState({
    filters: { mutationKey: FETCH, status: "success" },
    select: (mutation) => mutation.state.data as Connections,
  }).at(-1);
  return { error: query.error, data: query.data && withFetchWarnings(query.data, fetched) };
}

/**
 * A change whose route returns the new state of `key`. The state goes into
 * the cache, and everything else is read again, since one change on disk can
 * show in several places. Only the code of nntp2 is not: no change to what the
 * user has can change it. `words` is what `Operations` says about it.
 */
function useChange<Result, Input = void>(
  key: QueryKey,
  call: (input: Input) => Promise<Result>,
  words: Words<Result>,
  more: {
    /** What kind of change it is, when that is not `key`. */
    readonly mutationKey?: QueryKey;
    /** Those with the same one run one after the other. */
    readonly scope?: { readonly id: string };
    /** How long what came of it is kept. */
    readonly gcTime?: number;
    /** Runs when it is refused, which by itself changes nothing here. */
    readonly onError?: () => void;
    /** Runs once the new state is in the cache. */
    readonly then?: (result: Result) => void;
  } = {},
) {
  const client = useQueryClient();
  const { then, ...options } = more;
  return useMutation({
    mutationKey: key,
    ...options,
    meta: { ...words },
    mutationFn: (input: Input) => call(input),
    onSuccess: async (result) => {
      await replace(client, key, result);
      const apart = [key[0], APP[0], SERVER[0]];
      void client.invalidateQueries({ predicate: (query) => !apart.includes(query.queryKey[0]) });
      then?.(result);
    },
  });
}

/** Puts a new state in the cache. */
async function replace(client: QueryClient, key: QueryKey, state: unknown): Promise<void> {
  // A read that started before the change would put the old state back.
  await client.cancelQueries({ queryKey: key });
  client.setQueryData(key, state);
}

export const useCreateRepository = () =>
  useChange(STATUS, api.createRepository, {
    doing: "Setting up your content repository…",
    failed: "Could not set up your content repository.",
    done: ({ question }) => (question === undefined ? "Your content repository is ready." : "Nothing was changed yet."),
  });
export const useInit = () =>
  useChange(STATUS, api.init, {
    doing: "Setting up your content repository…",
    failed: "Could not set up your content repository.",
    done: "Your content repository is ready.",
  });
/**
 * Keeps a token or a key. The query library would hold what it was sent for as
 * long as it holds the change, so the change is forgotten as soon as it ends.
 * The error is therefore in what `keep` throws, and nowhere else.
 */
export function useKeepSignIn(words: Words<unknown>) {
  const { mutateAsync, reset, isPending } = useChange(SIGN_INS, api.keepSignIn, words, { gcTime: 0 });
  const keep = async (request: NewSignIn): Promise<void> => {
    try {
      await mutateAsync(request);
    } finally {
      reset();
    }
  };
  return { keep, isPending };
}
/** Looks for sign-ins that another tool left on this computer. */
export const useFindSignIns = () =>
  useQuestion(api.findSignIns, {
    doing: "Looking for sign-ins on this computer…",
    failed: "Could not look for sign-ins on this computer.",
    done: "Looked for sign-ins on this computer.",
  });
const CONNECT_STEPS = ["connect-steps"];
const UNUSED_BUCKETS = ["unused-buckets"];
/**
 * A change that the server does in steps, with a secret that was pasted. That is
 * forgotten as soon as it ends, as in `useKeepSignIn`. Publishes your profile
 * when `isMove` says of the result that it is one.
 */
function useInSteps<Result extends Status, Input>(
  call: (input: Input) => Promise<Result>,
  words: Words<Result>,
  isMove: (result: Result) => boolean,
) {
  const client = useQueryClient();
  const { mutate: publish } = usePublishProfile();
  const { mutateAsync, reset, isPending } = useChange(STATUS, call, words, {
    gcTime: 0,
    then: (result) => isMove(result) && publish(),
    // The sign-in can be kept by now.
    onError: () => void client.invalidateQueries({ queryKey: SIGN_INS }),
  });
  const run = async (input: Input): Promise<Result> => {
    // Not the steps of the last time.
    client.removeQueries({ queryKey: CONNECT_STEPS });
    try {
      return await mutateAsync(input);
    } finally {
      reset();
      void client.invalidateQueries({ queryKey: CONNECT_STEPS });
    }
  };
  return { run, isPending };
}
/** Connects an account at `name`, and publishes your profile when that is a move. */
export function useConnectAccount(name: string) {
  const client = useQueryClient();
  const { run, isPending } = useInSteps(
    api.connectAccount,
    {
      doing: `Connecting ${name}…`,
      failed: `Could not connect ${name}.`,
      done: ({ question }) => (question === undefined ? `You publish at ${name} now.` : "Nothing was made there yet."),
    },
    ({ question, moving }) => question === undefined && moving !== undefined,
  );
  const connect = async (request: ConnectRequest): Promise<ConnectedRepository> => {
    const connected = await run(request);
    if (connected.question === undefined) client.setQueryData(UNUSED_BUCKETS, connected.unused ?? []);
    return connected;
  };
  return { connect, isPending };
}
/**
 * Publishes in a place that someone shares, with their code, and publishes your
 * profile when that is a move. A new code for a place that you have signs
 * nothing, so nothing is published after it.
 */
export function useJoinPlace() {
  const { run: join, isPending } = useInSteps(
    api.joinPlace,
    {
      doing: "Trying the code…",
      failed: "Could not use the code.",
      done: ({ renewed }) =>
        renewed === true
          ? "nntp2 signs in with the new code now."
          : "You publish in the place that is shared with you now.",
    },
    ({ renewed, moving }) => renewed !== true && moving !== undefined,
  );
  return { join, isPending };
}
/** The buckets of earlier tries that the last connection named. The form is gone by then, and no route gives them again. */
export const useUnusedBuckets = () =>
  useQuery<readonly string[]>({ queryKey: UNUSED_BUCKETS, queryFn: skipToken, gcTime: Infinity }).data ?? [];
/**
 * Asks with a sign-in that may do anything in the user's account, or for a
 * code. Both are forgotten as soon as it ends, as in `useKeepSignIn`. Nothing on
 * this computer changes but the private memory, which a verb that `remembers`
 * keeps the bucket and its guests in, and only that is read again. `pending` is
 * what was sent, while it runs.
 */
function useOnce<Result, Input>(call: (input: Input) => Promise<Result>, words: Words<Result>, remembers = false) {
  const client = useQueryClient();
  const { mutateAsync, reset, isPending, variables } = useQuestion(call, words, { gcTime: 0 });
  const ask = async (input: Input): Promise<Result> => {
    try {
      return await mutateAsync(input);
    } finally {
      reset();
      if (remembers) void client.invalidateQueries({ queryKey: MEMORY });
    }
  };
  return { ask, pending: isPending ? variables : undefined };
}
/** What is set up at Backblaze to host guests. It asks no host. */
export const useHosting = () => useQuery({ queryKey: HOSTING, queryFn: api.hosting });

/** Sets up hosting at Backblaze, and takes it away. Each puts what is set up then in the place of what was known. */
export function useHostingVerbs() {
  const client = useQueryClient();
  const create = useOnce(api.setUpHosting, {
    doing: "Setting up hosting at Backblaze…",
    failed: "Could not set up hosting at Backblaze.",
    done: "Hosting at Backblaze is set up.",
  });
  const remove = useOnce(api.endHosting, {
    doing: "Taking the sign-in away…",
    failed: "Could not take the sign-in away.",
    done: (result) => ("question" in result ? "Nothing was changed yet." : "The sign-in is gone."),
  });
  /** The note is about what was done, so it is not kept. */
  const keep = async <Result extends Hosting | HostingQuestion>(result: Result): Promise<Result> => {
    if ("question" in result) return result;
    const { setUp } = result;
    await replace(client, HOSTING, setUp === undefined ? {} : { setUp });
    return result;
  };
  return {
    create: async (key: { readonly keyId: string; readonly secret: string }) =>
      keep(await create.ask({ host: "backblaze", ...key })),
    remove: async (confirm?: true) => keep(await remove.ask({ host: "backblaze", ...(confirm && { confirm }) })),
    isCreating: create.pending !== undefined,
    isRemoving: remove.pending !== undefined,
  };
}

/** What someone who hosts guests at `host` asks there. */
export function useGuestVerbs(host: GuestHostName) {
  const name = GUEST_HOST_NAMES[host];
  return {
    buckets: useOnce(api.buckets, {
      doing: `Asking ${name} for your buckets…`,
      failed: `Could not ask ${name} for your buckets.`,
      done: "Looked for your buckets.",
    }),
    create: useOnce(
      api.createGuest,
      {
        doing: `Making a code at ${name}…`,
        failed: "Could not make a code.",
        done: "Made a code for your guest.",
      },
      true,
    ),
    list: useOnce(
      api.guests,
      {
        doing: `Asking ${name} who your guests are…`,
        failed: `Could not ask ${name} who your guests are.`,
        done: "Looked who your guests are.",
      },
      true,
    ),
    stop: useOnce(
      api.stopGuest,
      {
        doing: `Ending the code at ${name}…`,
        failed: "Could not end the code.",
        done: "The code has ended.",
      },
      true,
    ),
    remove: useOnce(
      api.removeGuest,
      {
        doing: `Asking ${name} about the files…`,
        failed: "Could not remove the files.",
        done: (result) => ("question" in result ? "Nothing was removed yet." : "Removed the files."),
      },
      true,
    ),
  };
}
/** What to write as lines for Amazon's own tool: the action of the verb, and what it takes. Without `shell` they are for the shell of this computer. */
export type LinesRequest =
  | { readonly action: "create"; readonly given: LinesFor<typeof api.createGuestLines> }
  | { readonly action: "list"; readonly given: LinesFor<typeof api.guestLines> }
  | { readonly action: "stop"; readonly given: LinesFor<typeof api.stopGuestLines> }
  | { readonly action: "remove"; readonly given: LinesFor<typeof api.removeGuestLines> };
type LinesFor<Call extends (request: never) => unknown> = Omit<Parameters<Call>[0], "host" | "commands">;
function writeLines({ action, given }: LinesRequest): Promise<GuestCommands | GuestQuestion> {
  const at = { host: "aws", commands: true } as const;
  switch (action) {
    case "create":
      return api.createGuestLines({ ...at, ...given });
    case "list":
      return api.guestLines({ ...at, ...given });
    case "stop":
      return api.stopGuestLines({ ...at, ...given });
    case "remove":
      return api.removeGuestLines({ ...at, ...given });
  }
}
/** The same for someone who runs the commands of Amazon's tool themselves. */
export const useGuestLines = () => ({
  lines: useOnce(
    writeLines,
    {
      doing: "Writing the commands…",
      failed: "Could not write the commands.",
      done: (result) => ("question" in result ? "There are no commands yet." : "The commands are ready to copy."),
    },
    true,
  ),
  code: useOnce(api.guestCode, {
    doing: "Trying the key…",
    failed: "Could not make a code from that key.",
    done: "Made a code for your guest.",
  }),
});
/** How far connecting has got. Asked again and again while it is `running`, and only once it was `started`. */
export const useConnectSteps = (started: boolean, running: boolean) =>
  useQuery({
    queryKey: CONNECT_STEPS,
    queryFn: api.connectSteps,
    enabled: started,
    refetchInterval: running ? 500 : false,
  }).data;
/**
 * Tests the place the user publishes to, and says how the last test went. That
 * is read from the cache, because a link can start one as the page opens, and
 * React's strict mode then takes the hook that started it away from it.
 */
export function useTestPlace() {
  const { mutate } = useQuestion(
    api.testPlace,
    {
      doing: "Testing where you publish…",
      failed: "Could not test where you publish.",
      done: "Tested where you publish.",
    },
    { mutationKey: TEST, gcTime: Infinity },
  );
  const last = useMutationState({
    filters: { mutationKey: TEST },
    select: ({ state }) => ({
      isPending: state.status === "pending",
      data: state.data as Troubleshooting | undefined,
      error: state.error,
    }),
  }).at(-1);
  return { mutate, ...(last ?? { isPending: false, data: undefined, error: null }) };
}
export const useKeygen = () =>
  useChange(STATUS, api.keygen, {
    doing: "Creating your key…",
    failed: "Could not create a key.",
    done: "Created your key.",
  });
export const useSetProfile = () =>
  useProfileChange(STATUS, api.profile, {
    doing: "Saving your profile…",
    failed: "Could not save your profile.",
    done: "Saved your profile.",
  });

/**
 * A change that signs your profile. Once it is saved your profile is published,
 * which can fail by itself. One that came back with a question changed nothing.
 */
function useProfileChange<Result, Input>(
  key: QueryKey,
  call: (input: Input) => Promise<Result>,
  words: Words<Result>,
  more: { readonly scope?: { readonly id: string } } = {},
) {
  const { mutate } = usePublishProfile();
  return useChange(key, call, words, { ...more, then: (result) => asksOf(result) === undefined && mutate() });
}

/** The question that a change came back with in place of doing anything. */
const asksOf = (result: unknown): string | undefined => (result as { readonly question?: string }).question;

/** What to say of a choice that a publish or a discard brought from another computer. */
const alsoChosen = ({ chosenElsewhere: when }: PublishState): string =>
  when === undefined ? "" : ` ${chosenElsewhere(when, CHANGE_IN_SETTINGS)}`;

/**
 * Says what a publish that worked could not do: reach the old place of someone who is moving, or delete older copies.
 * Says also when it brought a choice from another computer.
 */
export const publishedWords = (
  done: string | ((state: PublishState) => string),
): Pick<Words<PublishState>, "done" | "partly"> => ({
  done: (state) =>
    (typeof done === "string" ? done : done(state)) +
    (state.moving?.behind ? " Your old place could not be reached." : "") +
    (state.olderCopies ? " Older copies of your site could not be deleted." : "") +
    alsoChosen(state),
  partly: ({ moving, olderCopies, chosenElsewhere: when }) =>
    moving?.behind === true || olderCopies === true || when !== undefined,
});

/** Beside every publish that failed. */
const TEST_LINK = { help: { href: TEST_PLACE, text: "Test where you publish" } };

/** Moves your repository to another address. */
export const useMoveRepository = () =>
  useProfileChange(STATUS, api.moveRepository, {
    doing: "Moving your repository…",
    failed: "Could not move your repository.",
    done: "You publish at the new address now.",
  });
/** Ends the move, or comes back with a question. Signs nothing. */
export const useFinishMove = () =>
  useChange(STATUS, api.finishMove, {
    doing: "Ending your move…",
    failed: "Could not end your move.",
    done: ({ question }) =>
      question === undefined ? "You publish only at the new address now." : "Nothing was changed yet.",
  });
/**
 * A change to what you wrote. Once it is saved, and you chose to publish at
 * once, it is published, and then what others wrote is fetched. One that came
 * back with a question changed nothing.
 */
function useContentChange<Result, Input>(
  key: QueryKey,
  call: (input: Input) => Promise<Result>,
  words: Words<Result>,
  more: { readonly onError?: () => void } = {},
) {
  const client = useQueryClient();
  const publish = usePublishAtOnce();
  return useChange(key, call, words, {
    ...more,
    then: (result) => asksOf(result) === undefined && isAtOnce(client) && publish(),
  });
}

/** Whether everything is published as you do it. */
export const useAtOnce = () => useStatus().data?.publishes === "at-once";
/** The same, for what runs when a change has ended and the component that started it may be gone. */
const isAtOnce = (client: QueryClient) => client.getQueryData<Status>(STATUS)?.publishes === "at-once";

/** Two pushes at the same moment would get in each other's way. */
const ONE_PUBLISH = { id: "publish" };
/**
 * A fetch, and then the groups that it made known, one after the other. A change
 * that takes away or moves a copy waits for them, and they for it.
 */
const ONE_FETCH = { id: "fetch" };

/**
 * Whether a change of the kind `mutationKey` waits for another to end. It then
 * takes along everything that is saved until it starts, so there is no need
 * for a second.
 */
const oneWaits = (client: QueryClient, mutationKey: QueryKey) =>
  client.isMutating({ mutationKey, exact: true, predicate: ({ state }) => state.isPaused }) > 0;

/**
 * Reads again what a publish or a discard can have changed before it failed:
 * what waits, and when the user publishes, which another computer can have
 * chosen and the error then says.
 */
function readAfterFailure(client: QueryClient): void {
  for (const queryKey of [PUBLISH, STATUS]) void client.invalidateQueries({ queryKey });
}

/** The minutes that the user chose for the slower fetches, as `useFetchIntervals` has them. */
function longInterval(client: QueryClient): number {
  const memory = client.getQueryData<MemoryView>(MEMORY);
  return minutesOf(LONG, (memory && preferencesIn(memory)?.["fetch-long"]) ?? null);
}

/**
 * Publishes everything that is saved, and then fetches, also when publishing
 * failed. While one publish runs, at most one more waits, and it is the same
 * with fetches.
 */
function usePublishAtOnce() {
  const client = useQueryClient();
  const { mutate: fetchAll } = useFetchAll();
  const fetchNext = () => {
    if (!oneWaits(client, FETCH)) fetchAll({ looksEvery: longInterval(client) });
  };
  const { mutate } = useChange(
    PUBLISH,
    () => api.publishAtOnce(),
    { doing: "Publishing…", failed: "Saved, and not published yet.", ...TEST_LINK, ...publishedWords("Published.") },
    {
      mutationKey: PUBLISH_AT_ONCE,
      scope: ONE_PUBLISH,
      // Why it failed shows for as long as something waits.
      gcTime: Infinity,
      then: fetchNext,
      onError: () => {
        readAfterFailure(client);
        fetchNext();
      },
    },
  );
  return () => {
    if (!oneWaits(client, PUBLISH_AT_ONCE)) mutate();
  };
}

/** Why the last publish of what you wrote failed, or null when it did not. */
export const usePublishError = (): Error | null =>
  useMutationState({
    filters: { mutationKey: PUBLISH_CONTENT, predicate: ({ state }) => state.status !== "pending" },
    select: ({ state }) => state.error,
  }).at(-1) ?? null;

/** Publishes your private memory and nothing else, so that your other computers get a choice in it. */
function usePublishMemory() {
  const client = useQueryClient();
  return useChange(
    PUBLISH,
    () => api.publishMemory(),
    {
      doing: "Publishing your choice…",
      failed: CHOICE_NOT_PUBLISHED,
      ...TEST_LINK,
      ...publishedWords((state) => choicePublished(state.chosenElsewhere)),
    },
    {
      mutationKey: PUBLISH_MEMORY,
      scope: ONE_PUBLISH,
      onError: () => readAfterFailure(client),
    },
  );
}

/**
 * Chooses when what you write is published. "At once" starts with what waits
 * now. Going back publishes that choice alone, so that your other computers stop too.
 */
export function useChoosePublish() {
  const client = useQueryClient();
  const publish = usePublishAtOnce();
  const { mutate: publishMemory } = usePublishMemory();
  return useChange(
    STATUS,
    (choice: Choice) => api.choosePublish(choice),
    {
      doing: "Saving your choice…",
      failed: "Could not change when you publish.",
      done: ({ publishes }) =>
        publishes === "at-once"
          ? "What you write is published at once from now on."
          : 'What you write waits until you press "Publish".',
    },
    {
      then: ({ publishes }) => (publishes === "at-once" ? publish() : publishMemory()),
      // It is refused when there is something else to publish than was shown.
      onError: () => void client.invalidateQueries({ queryKey: PUBLISH }),
    },
  );
}

/** Chooses how large an image in a private post may be. It changes nothing that you wrote, so nothing is published after it. */
export const useLimitPrivateImages = () =>
  useChange(
    STATUS,
    api.limitPrivateImages,
    {
      doing: "Saving your choice…",
      failed: "Could not change the size of private images.",
      done: ({ privateImageBytes }) => `An image in a private post can be up to ${sizeText(privateImageBytes)} now.`,
    },
    // The last one chosen has to be the one that is kept.
    { scope: { id: "private-images" } },
  );

/** Publishes your profile and nothing else that waits. */
export function usePublishProfile() {
  const client = useQueryClient();
  return useChange(
    PUBLISH,
    () => api.publishProfile(),
    {
      doing: "Publishing your profile…",
      failed: "Your profile is saved, and not published yet.",
      ...TEST_LINK,
      ...publishedWords("Published your profile."),
    },
    {
      mutationKey: PUBLISH_PROFILE,
      scope: ONE_PUBLISH,
      // What went wrong the last time shows for as long as the profile waits.
      gcTime: Infinity,
      onError: () => readAfterFailure(client),
    },
  );
}

/** How the last publish of your profile since the page was loaded is going, or went. */
export function useProfilePublish(): { readonly running: boolean; readonly error: Error | null } {
  const last = useMutationState({
    filters: { mutationKey: PUBLISH_PROFILE },
    select: ({ state }) => ({ running: state.status === "pending", error: state.error }),
  }).at(-1);
  return last ?? { running: false, error: null };
}

/**
 * A question that uses the network, so it is asked only when the user wants
 * to know. It changes nothing, and nothing is read again after it.
 */
function useQuestion<Result, Input>(
  call: (input: Input) => Promise<Result>,
  words: Words<Result>,
  kept: { readonly mutationKey?: QueryKey; readonly gcTime?: number } = {},
) {
  return useMutation({ ...kept, meta: { ...words }, mutationFn: (input: Input) => call(input) });
}

export const useFind = () =>
  useQuestion(api.find, {
    doing: "Looking for them…",
    failed: "Could not look for them.",
    done: "Looked for them.",
  });
const TROUBLESHOOT = ["troubleshoot"];
export const useTroubleshoot = () =>
  useQuestion(
    api.troubleshoot,
    {
      doing: "Testing what fetching needs…",
      failed: "Could not test what fetching needs.",
      done: "Tested what fetching needs.",
    },
    // The page of connections shows the result of each test, however long ago it was.
    { mutationKey: TROUBLESHOOT, gcTime: Infinity },
  );

/** One test of what fetching needs. With neither a result nor an error, it is still running. */
export interface ConnectionTest {
  /** What was tested: a public key or an address. */
  readonly who: string;
  readonly result: Troubleshooting | undefined;
  readonly error: Error | null;
}

/** Every test since the page was loaded, the latest last. */
export const useConnectionTests = (): readonly ConnectionTest[] =>
  useMutationState({
    filters: { mutationKey: TROUBLESHOOT },
    select: ({ state }) => ({
      who: state.variables as string,
      result: state.data as Troubleshooting | undefined,
      error: state.error,
    }),
  });

export const useConnect = () =>
  useProfileChange(CONNECTIONS, api.connect, {
    doing: "Adding the connection…",
    failed: "Could not add the connection.",
    done: "Added the connection.",
  });
export const useDisconnect = () =>
  useProfileChange(
    CONNECTIONS,
    api.disconnect,
    {
      doing: "Removing the connection…",
      failed: "Could not remove the connection.",
      done: "Removed the connection.",
    },
    { scope: ONE_FETCH },
  );
/** Says how well you know a connection, and publishes your profile. */
export const useEditConnection = () =>
  useProfileChange(CONNECTIONS, api.editConnection, {
    doing: "Saving how well you know them…",
    failed: "Could not save how well you know them.",
    done: "Saved how well you know them.",
  });
/** What is known about one connection, by its public key. */
export const useConnection = (publicKey: string) =>
  useQuery({ queryKey: [...CONNECTION, publicKey], queryFn: () => api.connection(publicKey) });
/** Reads a connection at another address, or comes back with a question. */
export const useMoveConnection = () =>
  useProfileChange(
    CONNECTIONS,
    api.moveConnection,
    {
      doing: "Reading the new address…",
      failed: "Could not read them there.",
      done: ({ changed }) =>
        changed === undefined ? "Nothing was changed yet." : `You read ${changed.name} at the new address now.`,
    },
    { scope: ONE_FETCH },
  );
/**
 * Fetches from your connections, and then from the other people in your
 * groups, whom only the first makes known. On the side it looks for a new
 * version of nntp2, so that people hear of one without asking. A fetch that the
 * user did not ask for says how often it does, so that the host of the code is
 * not asked each minute.
 */
export function useFetchAll() {
  const client = useQueryClient();
  const groups = usePullGroups();
  return useChange(
    CONNECTIONS,
    async (byItself: { readonly looksEvery: number } | void) => {
      if (!byItself || hasPassed(byItself.looksEvery, looked.get(client), Date.now())) void checkQuietly(client);
      const before = client.getQueryData<Groups>(GROUPS);
      const fetched = await api.refresh();
      // One that waits has the groups from before both fetches, so it counts the messages of both.
      if (!oneWaits(client, PULL_GROUPS)) groups.mutate(before);
      return fetched;
    },
    {
      doing: "Fetching from your connections…",
      failed: "Could not fetch.",
      done: fetchResult,
      one: "fetch",
      partly: (fetched) => fetched.connections.some((c) => c.unreachable),
    },
    { mutationKey: FETCH, scope: ONE_FETCH },
  );
}

/**
 * Calls `started` each time a fetch of this page starts, whatever started it.
 * The cache forgets a fetch after a few minutes, so whoever needs the last one
 * for longer has to keep it.
 */
export function useFetchStarts(started: () => void): void {
  const client = useQueryClient();
  const latest = useLatest(started);
  useEffect(
    () =>
      client.getMutationCache().subscribe(({ type, mutation }) => {
        // Also when one that waited for another goes on.
        if (type === "updated" && mutation.state.status === "pending" && matchesFetch(mutation.options.mutationKey)) {
          latest.current();
        }
      }),
    [client, latest],
  );
}

const matchesFetch = (key: QueryKey | undefined) => key !== undefined && hashKey(key) === hashKey(FETCH);

/**
 * Reads the others in your groups, and the voters you do not follow of each
 * vote you are in, given the groups from before the fetch that this is the end of. It counts as a change to the connections, so that no
 * second fetch starts meanwhile, and changes nothing but the groups.
 */
function usePullGroups() {
  const client = useQueryClient();
  const words: Words<{ readonly said: string }> = {
    doing: "Fetching your messages…",
    failed: "Could not fetch your messages.",
    done: ({ said }) => said,
    one: "groups",
  };
  return useMutation({
    mutationKey: PULL_GROUPS,
    scope: ONE_FETCH,
    meta: { ...words },
    mutationFn: async (before: Groups | undefined) => {
      const groups = await api.pullGroups();
      return { groups, said: newMessages(before, groups) };
    },
    onSuccess: async ({ groups }) => {
      await replace(client, GROUPS, groups);
      // It reads the voters whom you do not follow too, and their votes change the feed.
      void client.invalidateQueries({ queryKey: FEED });
    },
  });
}

/** When each page last looked for a new version, whatever came of it. */
const looked = new WeakMap<QueryClient, number>();
function checkApp(client: QueryClient): Promise<AppState> {
  looked.set(client, Date.now());
  return api.checkApp();
}

/**
 * Looks for a new version when the user did not ask: as the app opens, and with
 * a fetch. One that fails is no error, and changes nothing.
 */
export async function checkQuietly(client: QueryClient): Promise<void> {
  try {
    await replace(client, APP, await checkApp(client));
  } catch {
    // "Check for updates" says what is wrong.
  }
}

/** Looks for a new version because the user asked. */
export function useCheckForUpdate() {
  const client = useQueryClient();
  const words: Words<AppState> = {
    doing: "Looking for a new version of nntp2…",
    failed: "Could not look for a new version of nntp2.",
    done: (state) =>
      state.target === undefined ? "This is the newest version of nntp2." : "A new version of nntp2 is available.",
  };
  return useMutation({
    meta: { ...words },
    mutationFn: () => checkApp(client),
    onSuccess: (state) => replace(client, APP, state),
  });
}

/**
 * Gets the new version. Its result is when the server that is about to go
 * away started, by which `useRestart` knows the next one. Nothing is read
 * again after it, because there is no server to read from.
 */
export function useUpdateApp() {
  const client = useQueryClient();
  const words: Words<string> = {
    doing: "Getting the new version of nntp2…",
    failed: "Could not update nntp2.",
    done: "Got the new version of nntp2. Restarting…",
  };
  return useMutation({
    meta: { ...words },
    mutationFn: async (commit: string) => {
      const { startedAt } = await api.server();
      await api.updateApp(commit);
      return startedAt;
    },
    // It can be refused because something newer is known by now.
    onError: () => client.invalidateQueries({ queryKey: APP }),
  });
}

/** Starts the app again when its code changed under it. Its result is as for `useUpdateApp`. */
export function useRestartApp() {
  const client = useQueryClient();
  const words: Words<string> = {
    doing: "Getting ready to restart nntp2…",
    failed: "Could not restart nntp2.",
    done: "Restarting nntp2…",
  };
  return useMutation({
    meta: { ...words },
    mutationFn: async () => (await api.restart()).startedAt,
    onError: () => client.invalidateQueries({ queryKey: SERVER }),
  });
}

/** Whether a change to the connections is running. */
export const useConnectionsBusy = () => useIsMutating({ mutationKey: CONNECTIONS }) > 0;

/** Whether one of them is being added, changed or removed. A fetch is no such change: what is started then waits for it. */
export const useConnectionsChanging = () => useIsMutating({ mutationKey: CONNECTIONS, exact: true }) > 0;

/** Whether your connections are being fetched, or the groups they made known, whatever started it. */
export function useFetching(): boolean {
  const connections = useIsMutating({ mutationKey: FETCH, exact: true });
  const groups = useIsMutating({ mutationKey: PULL_GROUPS });
  return connections + groups > 0;
}

/** What the page has of what other people wrote, and when they were fetched. Each is undefined until it was read. */
export interface Had {
  readonly connections: Connections | undefined;
  readonly feed: Feed | undefined;
  readonly groups: Groups | undefined;
}

/**
 * Calls `then` once a fetch is over, whatever started it, and what it brought
 * was read, with what the page had before it and has now. It listens to the
 * caches and does not wait for React to draw: a browser holds the timers of a
 * hidden tab back, and the state from before the fetch could be gone by then.
 */
export function useWhenFetched(then: (before: Had, now: Had) => void): void {
  const client = useQueryClient();
  const latest = useLatest(then);
  useEffect(() => {
    const has = (): Had => ({
      connections: client.getQueryData<Connections>(CONNECTIONS),
      feed: client.getQueryData<Feed>(FEED),
      groups: client.getQueryData<Groups>(GROUPS),
    });
    let before: Had | undefined;
    const look = () => {
      const fetching =
        client.isMutating({ mutationKey: FETCH, exact: true }) + client.isMutating({ mutationKey: PULL_GROUPS });
      if (fetching > 0) {
        before ??= has();
        return;
      }
      if (before === undefined) return;
      if (client.isFetching({ queryKey: FEED }) + client.isFetching({ queryKey: GROUPS }) > 0) return;
      const had = before;
      before = undefined;
      latest.current(had, has());
    };
    const stops = [client.getMutationCache().subscribe(look), client.getQueryCache().subscribe(look)];
    return () => {
      for (const stop of stops) stop();
    };
  }, [client, latest]);
}

interface NewPost {
  readonly title?: string;
  readonly text: string;
  readonly images: readonly { readonly file: Blob; readonly alt: string }[];
  /** The public keys that a private post is for. Absent: it is public. */
  readonly to?: readonly string[];
}

/** Makes `call`, which signs an item, give only the new feed: the page has no use for the item's key. */
const feedFrom =
  <Input>(call: (input: Input) => Promise<{ readonly feed: Feed }>) =>
  async (input: Input) =>
    (await call(input)).feed;

/** What a verb says of who can read what it signed, and of who can open what that links to. */
type Noted = Pick<Signed, "notes">;
/**
 * What to say of a change that signs a text: `said`, and then the notes. One
 * with a note is a warning, which what runs after it, such as the publish and
 * the fetch of "at once", does not push off the list.
 */
const withNotes = <Result extends Noted>(
  said: string | ((result: Result) => string),
): Pick<Words<Result>, "done" | "partly" | "stays"> => ({
  done: (result) => [typeof said === "string" ? said : said(result), ...(result.notes ?? [])].join(" "),
  partly: ({ notes = [] }) => notes.length > 0,
  stays: true,
});

/** As `feedFrom`, with the notes, for a call that signs a text. */
const feedAndNotes =
  <Input>(call: (input: Input) => Promise<Pick<Signed, "feed" | "notes">>) =>
  async (input: Input): Promise<Feed & Noted> => {
    const { feed, notes } = await call(input);
    return notes === undefined ? feed : { ...feed, notes };
  };

/** The images of a post or an offer, as the API takes them. */
const imagesOf = (images: NewPost["images"]) =>
  Promise.all(images.map(async (i) => ({ data: await toBase64(i.file), alt: i.alt })));

export const usePost = () =>
  useContentChange(
    FEED,
    feedAndNotes(async ({ images, to, ...post }: NewPost) =>
      api.post({
        ...post,
        ...(to === undefined ? {} : { private: true, to }),
        images: await imagesOf(images),
      }),
    ),
    { doing: "Saving your post…", failed: "Could not save your post.", ...withNotes("Saved your post.") },
  );
/** A photo as the page has it: the picture as it was chosen, and what to make of it. */
interface NewPhoto {
  readonly picture: Picture;
  readonly crop: Crop;
  readonly look: Look;
  readonly alt: string;
  readonly caption: string;
}

/** Cuts the square, puts the look on it, and posts that. The file that was chosen never leaves the page. */
export const usePostPhoto = () =>
  useContentChange(
    FEED,
    feedFrom(async ({ picture, crop, look, alt, caption }: NewPhoto) =>
      api.photo({ image: { data: await toBase64(await renderPhoto(picture, crop, look)), alt }, caption }),
    ),
    { doing: "Saving your photo…", failed: "Could not save your photo.", done: "Saved your photo." },
  );
/** Signs an offer. Its images are made ready as those of a post are. */
export const usePostOffer = () =>
  useContentChange(
    FEED,
    feedFrom(async ({ images, ...offer }: Omit<NewOffer, "images"> & Pick<NewPost, "images">) =>
      api.offer({ ...offer, images: await imagesOf(images) }),
    ),
    { doing: "Saving your offer…", failed: "Could not save your offer.", done: "Saved your offer." },
  );
export const useSwitchOffer = () =>
  useContentChange(FEED, feedFrom(api.switchOffer), {
    doing: "Changing your offer…",
    failed: "Could not change your offer.",
    done: "Changed your offer.",
  });
export const useInterest = () =>
  useContentChange(FEED, feedFrom(api.interest), {
    doing: "Saving that you are interested…",
    failed: "Could not save that you are interested.",
    done: "Saved that you are interested.",
  });
export const useUninterest = () =>
  useContentChange(FEED, api.unanswer, {
    doing: "Taking back that you are interested…",
    failed: "Could not take back that you are interested.",
    done: "Took back that you are interested.",
  });
/** Signs an event. Its images are made ready as those of a post are. */
export const usePostEvent = () =>
  useContentChange(
    FEED,
    feedAndNotes(async ({ images, ...event }: Omit<NewEvent, "images"> & Pick<NewPost, "images">) =>
      api.event({ ...event, images: await imagesOf(images) }),
    ),
    { doing: "Saving your event…", failed: "Could not save your event.", ...withNotes("Saved your event.") },
  );
export const useCancelEvent = () =>
  useContentChange(FEED, feedFrom(api.cancelEvent), {
    doing: "Cancelling your event…",
    failed: "Could not cancel your event.",
    done: "Cancelled your event.",
  });
export const useAnswer = () =>
  useContentChange(FEED, feedFrom(api.answer), {
    doing: "Saving your answer…",
    failed: "Could not save your answer.",
    done: "Saved your answer.",
  });
export const useUnanswer = () =>
  useContentChange(FEED, api.unanswer, {
    doing: "Taking back your answer…",
    failed: "Could not take back your answer.",
    done: "Took back your answer.",
  });
export const useReply = () =>
  useContentChange(FEED, feedAndNotes(api.reply), {
    doing: "Saving your reply…",
    failed: "Could not save your reply.",
    ...withNotes("Saved your reply."),
  });
export const useReact = () =>
  useContentChange(FEED, feedFrom(api.react), {
    doing: "Saving your reaction…",
    failed: "Could not save your reaction.",
    done: "Saved your reaction.",
  });
export const useUnreact = () =>
  useContentChange(FEED, api.unreact, {
    doing: "Taking back your reaction…",
    failed: "Could not take back your reaction.",
    done: "Took back your reaction.",
  });
export const useAcknowledge = () =>
  useContentChange(FEED, feedFrom(api.acknowledge), {
    doing: "Saving your acknowledgement…",
    failed: "Could not save your acknowledgement.",
    done: "Saved your acknowledgement.",
  });
export const useConfirm = () =>
  useContentChange(FEED, feedFrom(api.acknowledge), {
    doing: "Saving your confirmation…",
    failed: "Could not save your confirmation.",
    done: "Saved your confirmation.",
  });
export const useUnacknowledge = () =>
  useContentChange(FEED, api.unacknowledge, {
    doing: "Taking back your acknowledgement…",
    failed: "Could not take back your acknowledgement.",
    done: "Took back your acknowledgement.",
  });
export const useTrust = () =>
  useContentChange(FEED, feedFrom(api.trust), {
    doing: "Saving your mark…",
    failed: "Could not save your mark.",
    done: "Saved your mark.",
  });
export const useUntrust = () =>
  useContentChange(FEED, api.untrust, {
    doing: "Taking back your mark…",
    failed: "Could not take back your mark.",
    done: "Took back your mark.",
  });
/** Signs the next version of something, where `key` has it. */
function useEditOf<Result extends Noted>(key: QueryKey, call: (input: Edit) => Promise<Result>) {
  const client = useQueryClient();
  return useContentChange(
    key,
    call,
    { doing: "Saving your edit…", failed: "Could not save your edit.", ...withNotes("Saved your edit.") },
    // It is refused when there is a newer version than the page has.
    { onError: () => void client.invalidateQueries({ queryKey: key }) },
  );
}
export const useEdit = () => useEditOf(FEED, feedAndNotes(api.edit));
/** An item to remove, by someone who saw what the verb would otherwise ask first. */
interface Confirmed {
  readonly ref: string;
  readonly confirm: true;
}
export const useRemove = () =>
  useContentChange(
    FEED,
    (asked: string | Confirmed) => (typeof asked === "string" ? api.remove(asked) : api.remove(asked.ref, true)),
    {
      doing: "Removing it…",
      failed: "Could not remove it.",
      done: ({ question }) =>
        question === undefined ? "Removed it from your repository." : "Nothing was removed yet.",
    },
  );
/** Removes an image that no post uses. */
export const useRemoveFile = () =>
  useContentChange(PUBLISH, api.removeFile, {
    doing: "Removing it…",
    failed: "Could not remove it.",
    done: "Removed it from your repository.",
  });
export const useStartVote = () =>
  useContentChange(
    FEED,
    feedFrom((vote: NewVote) => api.startVote(vote)),
    {
      doing: "Starting the vote…",
      failed: "Could not start the vote.",
      done: "Started the vote.",
    },
  );
export const useVote = () =>
  useContentChange(FEED, feedFrom(api.vote), {
    doing: "Saving your vote…",
    failed: "Could not save your vote.",
    done: "Saved your vote.",
  });
/** Signs the result that was shown, which `useResultToSign` gave. */
export const useSignResult = () =>
  useContentChange(
    FEED,
    async (input: { ref: string; shown: string }) => (await api.signResult(input)).feed ?? api.feed(),
    { doing: "Signing the result…", failed: "Could not sign the result.", done: "Signed the result." },
  );
/** The result as it would be signed now. It signs nothing. */
export const useResultToSign = () =>
  useQuestion((ref: string) => api.signResult({ ref }), {
    doing: "Counting the votes…",
    failed: "Could not count the votes.",
    done: "Counted the votes.",
  });
const VOTERS = ["voters"];
/** Reads the voters of one motion whom you do not follow. It changes the copies, and with them the count. */
export const usePullVoters = () =>
  useChange(VOTERS, api.pullVoters, {
    doing: "Fetching the votes…",
    failed: "Could not fetch the votes.",
    done: ({ question }) => (question !== undefined ? "Asked before fetching the votes." : "Fetched the votes."),
    partly: ({ people }) => people.some((p) => p.problem !== undefined),
  });
/** The ghosts of one connection, by its public key. */
export const useGhosts = (connection: string) =>
  useQuery({ queryKey: [...GHOSTS, connection], queryFn: () => api.ghosts(connection) });

/** How many ghosts this person answered in the last fetch that brought something from them, or undefined when they answer none. */
export const useGhostMark = (publicKey: string): number | undefined =>
  useQuery({ queryKey: FEED, queryFn: api.feed, select: (feed: Feed) => feed.ghosts[publicKey]?.latest }).data;

/** Reads a ghost's repository. It can change what is known about them, and nothing else. */
export function usePreviewGhost() {
  const client = useQueryClient();
  const words: Words<unknown> = {
    doing: "Reading their posts…",
    failed: "Could not read their posts.",
    done: "Read their posts.",
  };
  return useMutation({
    meta: { ...words },
    mutationFn: api.previewGhost,
    onSettled: () => client.invalidateQueries({ queryKey: GHOSTS }),
  });
}
/** Its own kind of change, because it can take long and changes nothing of yours: you can write meanwhile. */
export const useCheckGhosts = () =>
  useChange(
    FEED,
    api.checkGhosts,
    { doing: "Checking for ghosts…", failed: "Could not check for ghosts.", done: "Checked for ghosts." },
    { mutationKey: GHOSTS },
  );
/**
 * Reads what is missing of a ghost's, and what is missing above it. As a check, it
 * changes nothing of yours. `then` runs also once the stand-in is out of the page.
 */
export const useFindGhost = (then: (feed: Feed) => void) =>
  useChange(
    FEED,
    api.findGhost,
    {
      doing: "Looking for what is missing…",
      failed: "Could not look for what is missing.",
      done: "Looked for what is missing.",
    },
    { mutationKey: GHOSTS, then },
  );
/** Reads an item that a link names. As a lookup of a reply, it changes nothing of yours. */
export function useFindItem() {
  const client = useQueryClient();
  const words: Words<FoundItem> = {
    doing: "Fetching the item…",
    failed: "Could not fetch the item.",
    done: ({ link }) => (link.missing === undefined ? "Fetched the item." : "The item was not found."),
  };
  return useMutation({
    mutationKey: GHOSTS,
    meta: { ...words },
    mutationFn: (ref: string) => api.findItem(ref),
    onSuccess: async ({ feed }) => {
      await replace(client, FEED, feed);
      void client.invalidateQueries({ queryKey: GHOSTS });
    },
  });
}
export const useHideGhosts = () =>
  useChange(
    FEED,
    api.hideGhosts,
    { doing: "Hiding the ghosts…", failed: "Could not hide the ghosts.", done: "Hid the ghosts." },
    { mutationKey: GHOSTS },
  );
/** How far the check of `ref` has got, which `run` tells from an earlier one. Asked only while it is `running`. */
export const useGhostProgress = (ref: string, run: number, running: boolean) =>
  useQuery({
    queryKey: ["ghost-progress", ref, run],
    queryFn: () => api.ghostProgress(ref),
    enabled: running,
    refetchInterval: 500,
  }).data;

const TO_GROUP = {
  stop: { doing: "Putting the group away…", failed: "Could not stop reading it.", done: "Stopped reading the group." },
  resume: {
    doing: "Getting the group back…",
    failed: "Could not read it again.",
    done: "Reading the group again. The next fetch brings what you missed.",
  },
};
/** Each is given the public key of everyone in the group but you. */
export const useStopGroup = () => useChange(GROUPS, api.stopGroup, TO_GROUP.stop);
export const useResumeGroup = () => useChange(GROUPS, api.resumeGroup, TO_GROUP.resume);

export function useSend() {
  const client = useQueryClient();
  return useContentChange(GROUPS, ({ to, text }: { to: readonly string[]; text: string }) => api.send(to, text), {
    doing: "Saving your message…",
    failed: "Could not save your message.",
    ...withNotes((sent: SentMessage) => sentResult(sent, isAtOnce(client))),
  });
}
/** Each call has the public key of everyone in the group but you, and the new title. */
export function useChangeTitle() {
  const client = useQueryClient();
  return useContentChange(
    GROUPS,
    ({ to, title }: { to: readonly string[]; title: string }) => api.setTitle(to, title),
    {
      doing: "Saving the title…",
      failed: "Could not save the title.",
      done: () =>
        isAtOnce(client) ? "Changed the group's title." : "Changed the group's title. It is not published yet.",
    },
  );
}
function sentResult({ started, group, groups }: SentMessage, atOnce: boolean): string {
  const saved = atOnce ? "Saved your message." : "Saved your message. It is not published yet.";
  const its = started ? groups.find((g) => g.id === group) : undefined;
  return its === undefined ? saved : `${saved} ${startsGroup(its)}`;
}

/** Makes `call`, which changes a message, give the groups, with any notes, and not the feed, which has no messages. */
const groupsFrom =
  <Input>(call: (input: Input) => Promise<Partial<Groups> & Noted>) =>
  async (input: Input): Promise<Groups & Noted> => {
    const { groups = [], notes } = await call(input);
    return { groups, ...(notes === undefined ? {} : { notes }) };
  };

export const useEditMessage = () => useEditOf(GROUPS, groupsFrom(api.edit));
export const useRemoveMessage = () =>
  useContentChange(
    GROUPS,
    async (ref: string) => {
      const { groups = [], sent } = await api.remove(ref);
      return { groups, sent };
    },
    { doing: "Removing it…", failed: "Could not remove it.", done: "Removed it from your repository." },
  );
/** Whether a change to a group or to a message of yours is running. A fetch is not one: you can write meanwhile. */
export const useGroupsBusy = () => useIsMutating({ mutationKey: GROUPS }) > 0;

/** Whether a change to your own content is running. */
export const useFeedBusy = () => useIsMutating({ mutationKey: FEED }) > 0;

export function useUpgrade() {
  const client = useQueryClient();
  return useContentChange(PUBLISH, api.upgrade, {
    doing: "Upgrading your content…",
    failed: "Could not upgrade your content.",
    done: () => (isAtOnce(client) ? "Upgraded your content." : "Upgraded your content. It is not published yet."),
  });
}
/**
 * Publishes what has the `hash` it is given, which is that of the state on
 * the screen. One that fails can mean that the state is out of date, so it is
 * read again.
 */
export function usePublish() {
  const client = useQueryClient();
  return useChange(
    PUBLISH,
    (shown: string) => api.publish(shown),
    { doing: "Publishing…", failed: "Could not publish.", ...TEST_LINK, ...publishedWords("Published.") },
    {
      mutationKey: PUBLISH_CONTENT,
      scope: ONE_PUBLISH,
      gcTime: Infinity,
      onError: () => readAfterFailure(client),
    },
  );
}

/** Discards what is not published, when that has the `hash` it is given. It waits for a publish, and is read again as one. */
export function useDiscard() {
  const client = useQueryClient();
  return useChange(
    PUBLISH,
    (shown: string) => api.discard(shown),
    {
      doing: "Discarding your changes…",
      failed: "Could not discard your changes.",
      done: (state) => `Discarded what you had not published.${alsoChosen(state)}`,
      partly: ({ chosenElsewhere: when }) => when !== undefined,
    },
    { scope: ONE_PUBLISH, onError: () => readAfterFailure(client) },
  );
}

/** Whether anything is being published or discarded. */
export const usePublishing = () => useIsMutating({ mutationKey: PUBLISH }) > 0;
/** Whether what you wrote is being published, whatever started it. */
export const usePublishingContent = () => useIsMutating({ mutationKey: PUBLISH_CONTENT }) > 0;

/**
 * Reads what is not published, once no publish and no change to a group runs:
 * until then it would have something that is on its way, or lack a message
 * that is being saved. Undefined when it could not be read, which `usePublishState` says.
 */
export function useSettledPublishState(): () => Promise<PublishState | undefined> {
  const client = useQueryClient();
  const runs = () => [PUBLISH, GROUPS].some((mutationKey) => client.isMutating({ mutationKey }) > 0);
  const ended = () =>
    new Promise<void>((resolve) => {
      const cache = client.getMutationCache();
      const stop = cache.subscribe(() => {
        if (runs()) return;
        stop();
        resolve();
      });
    });
  return async () => {
    for (;;) {
      if (runs()) await ended();
      const state = await client
        .fetchQuery({ queryKey: PUBLISH, queryFn: api.publishState, staleTime: 0 })
        .catch(() => undefined);
      if (!runs()) return state;
    }
  };
}
