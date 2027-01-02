/**
 * What the tests of the front end share: a page with a cache of its own, the
 * server's answers, and the people and content in them.
 *
 * A test file that imports this also has `vi.mock("./api.ts")`, so that no
 * test reaches a real server.
 */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { StrictMode } from "react";
import { afterEach, expect, vi } from "vitest";
import type {
  AnsweredView,
  AppState,
  ConnectionDetails,
  Connections,
  ConnectionView,
  EventView,
  Feed,
  Ghosts,
  GhostView,
  Groups,
  GroupView,
  ItemView,
  Hosting as HostingView,
  MemoryView,
  MessageView,
  MotionView,
  Newest,
  OfferView,
  PersonView,
  PublishState,
  ReactionView,
  ServerState,
  SignIns,
  Signed,
  Status,
  PhotoView,
  ThreadView,
  VoterView,
} from "../types.ts";
import { api } from "./api.ts";
import { createClient } from "./client.ts";
import { mutationCache } from "./operations.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import type { FeedActions } from "./useFeedActions.ts";

if (!vi.isMockFunction(api.status)) throw new Error('a test of the front end needs vi.mock("./api.ts")');

/** What had the focus before each dialog and popover opened, which gets it back when that closes, as in a browser. */
const hadFocus = new WeakMap<HTMLElement, Element | null>();

// jsdom has no modal dialogs. These open and close one, and move the focus as a browser does: to what says
// `autofocus`, or to the first thing that can have it.
HTMLDialogElement.prototype.showModal = function () {
  hadFocus.set(this, document.activeElement);
  // It closes what floats over the page, and leaves the focus alone then.
  for (const popover of document.querySelectorAll<HTMLElement>("[popover]")) shut(popover);
  this.open = true;
  const first = this.querySelector<HTMLElement>("[autofocus]") ?? this.querySelector<HTMLElement>(FOCUSABLE);
  first?.focus();
};
HTMLDialogElement.prototype.close = function () {
  if (!this.open) return;
  this.open = false;
  const back = hadFocus.get(this) as HTMLElement | null | undefined;
  // What does not show any more, as in a list that floats, cannot get it.
  if (back && !isHidden(back)) back.focus();
  setTimeout(() => this.dispatchEvent(new Event("close")));
};
const FOCUSABLE = "a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, summary";

// Nor can it open a popover, which it hides. A button opens and closes its own here, and Escape closes any that is open.
HTMLElement.prototype.showPopover = function () {
  hadFocus.set(this, document.activeElement);
  this.style.display = "block";
  this.dispatchEvent(Object.assign(new Event("toggle"), { newState: "open" }));
};
HTMLElement.prototype.hidePopover = function () {
  if (this.contains(document.activeElement)) (hadFocus.get(this) as HTMLElement | null | undefined)?.focus();
  shut(this);
};
const shut = (popover: HTMLElement) => {
  if (popover.style.display !== "block") return;
  popover.style.display = "";
  popover.dispatchEvent(Object.assign(new Event("toggle"), { newState: "closed" }));
};
document.addEventListener("keydown", ({ key }) => {
  if (key !== "Escape") return;
  for (const popover of document.querySelectorAll<HTMLElement>("[popover]")) {
    if (popover.style.display === "block") popover.hidePopover();
  }
});
document.addEventListener("click", ({ target }) => {
  const button = (target as Element).closest("button[popovertarget]");
  const popover = button && document.getElementById(button.getAttribute("popovertarget")!);
  if (!popover) return;
  if (popover.style.display === "") popover.showPopover();
  else popover.hidePopover();
});

// It draws nothing, so nothing changes its size.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Nor does it scroll.
Element.prototype.scrollIntoView = () => undefined;

// jsdom does not say which look the system has. Here it is dark until a test says otherwise.
let systemIsDark = true;
const systemWatchers = new Set<() => void>();
window.matchMedia = ((query: string) => ({
  media: query,
  matches: systemIsDark,
  addEventListener: (_: "change", changed: () => void) => systemWatchers.add(changed),
  removeEventListener: (_: "change", changed: () => void) => systemWatchers.delete(changed),
})) as unknown as typeof matchMedia;

/** Changes the look the system has, and tells the page. */
export function setSystem(scheme: "light" | "dark"): void {
  systemIsDark = scheme === "dark";
  for (const changed of systemWatchers) changed();
}

// Vitest's own cannot read the blobs of this version of jsdom. Nothing loads the address.
let lastUrl = 0;
URL.createObjectURL = () => `blob:test/${++lastUrl}`;
URL.revokeObjectURL = () => undefined;

// Nor does it load the page again when a form is sent, as a browser does unless the form prevents it. What was typed
// would be lost, so a test in which that would happen fails.
let reloads = 0;
window.addEventListener("submit", (event) => {
  if (!event.defaultPrevented) reloads++;
});
afterEach(() => {
  const count = reloads;
  reloads = 0;
  expect(count, "forms sent that would load the page again").toBe(0);
});

// Nor does it take the focus from a button that is disabled, or say that the focus is nowhere once what had it is gone.
// Both leave someone who uses the keyboard at the top of the page, so a test in which a press does either fails.
interface Press {
  readonly button: HTMLButtonElement;
  /** What the test drew. One that takes it away itself says nothing about the app. */
  readonly drawn: Element | null;
}
let pressed: Press | undefined;
let faults: string[] = [];
let looking: Promise<void> | undefined;
// Not one that a test has replaced.
const later = globalThis.setTimeout;
document.addEventListener(
  "click",
  ({ target }) => {
    const button = (target as Element).closest("button");
    // Return in a field presses the button of the form, and leaves the focus in the field.
    const had = button !== null && document.activeElement === button;
    pressed = had ? { button, drawn: document.body.firstElementChild } : undefined;
  },
  true,
);
const isHidden = (element: Element) => {
  const popover = element.closest<HTMLElement>("[popover]");
  return element.closest("[hidden]") !== null || (popover !== null && popover.style.display === "");
};
const isGone = (element: Element | null) =>
  element === null || element === document.body || !element.isConnected || isHidden(element);
/** Counts it against the last press, which is then done with. */
const fault = (what: string) => {
  faults.push(`"${pressed?.button.textContent}" ${what}`);
  pressed = undefined;
};
new MutationObserver(() => {
  const press = pressed;
  if (press === undefined) return;
  if (press.button.matches(":disabled") && document.activeElement === press.button) {
    fault("was pressed, and became disabled with the focus on it");
  } else if (isGone(press.button)) {
    // The page may give the focus to something else a moment later.
    looking ??= new Promise((resolve) => {
      later(() => {
        looking = undefined;
        if (pressed === press && press.drawn?.isConnected && isGone(document.activeElement)) {
          fault("was pressed and went away, and nothing got the focus");
        }
        resolve();
      }, 5);
    });
  }
}).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
afterEach(async () => {
  await looking;
  const found = faults.join("\n");
  faults = [];
  pressed = undefined;
  // A hook that fails stops the others, and the next test would find this page.
  cleanup();
  expect(found, "presses that lost the focus").toBe("");
});

afterEach(() => {
  localStorage.clear();
  systemIsDark = true;
  history.replaceState(null, "", "/");
});

/** The public keys of `facetcounter-test`, who is the user, `brianKantor` and `philLapsley`. */
export const ME = "f".repeat(64);
export const BRIAN = "b".repeat(64);
export const PHIL = "c".repeat(64);

/** An encryption key, as far as the page can tell. */
const KEY = "e".repeat(2432);

export const MONDAY = "2026-12-07T10:00:00.000Z";
export const TUESDAY = "2026-12-08T10:00:00.000Z";

export const status = (change: Partial<Status> = {}): Status => ({
  stage: "ready",
  publishes: "on-demand",
  privateImageBytes: 500_000,
  meDir: "/home/facet/nntp2/me",
  keyFile: "/home/facet/keys/nntp2.key",
  shell: "sh",
  publicKey: ME,
  profile: {
    publicKey: ME,
    handle: "facetcounter-test",
    updated: MONDAY,
    connections: [],
    bio: "",
    encryptKey: KEY,
    others: [],
    format: 1,
  },
  location: "https://github.com/facetcounter-test/facetcounter-test-nntp2.git",
  ...change,
});

/** A status before the profile is published. Before it is made, there is none to show. */
export const unready = (stage: Exclude<Status["stage"], "ready">): Status => {
  if (stage === "not-published") return status({ stage });
  const { publishes, privateImageBytes, meDir, keyFile, shell } = status();
  const keys = stage === "wrong-key" ? { publicKey: ME, committedKey: BRIAN } : {};
  return { stage, publishes, privateImageBytes, meDir, keyFile, shell, ...keys };
};

export const connection = (
  publicKey: string,
  alias?: string,
  change: Partial<Omit<ConnectionView, "connection">> = {},
): ConnectionView => ({
  dir: alias ?? publicKey.slice(0, 16),
  connection: {
    publicKey,
    type: "pull",
    location: `https://github.com/${alias ?? "someone"}/nntp2.git`,
    ...(alias === undefined ? {} : { alias }),
    others: [],
  },
  cloned: true,
  fetchedAt: MONDAY,
  warnings: [],
  ...change,
});

/** The profile in someone's copy, whose owner has `to` as connections. Without `hasKey`, nothing can be sealed to them. */
export const profileOf = (publicKey: string, to: readonly string[] = [ME], hasKey = true) => ({
  publicKey,
  updated: MONDAY,
  connections: to.map((key) => connection(key).connection),
  bio: "",
  ...(hasKey ? { encryptKey: KEY } : {}),
  others: [],
  format: 1,
});

export const connections = (list: readonly ConnectionView[] = [], strays: readonly string[] = []): Connections => ({
  connections: list,
  strays,
});

/** The first version of something `author` wrote. `id` is its contentid. */
export const item = (author: string, id: string, change: Partial<ItemView> = {}): ItemView => ({
  key: `${author}/${id}/1`,
  author,
  mine: author === ME,
  created: MONDAY,
  edited: false,
  type: "text/markdown",
  text: `The text of ${id}`,
  tags: [],
  files: [],
  ...(author === ME ? { sent: "yes" } : {}),
  ...change,
});

export const thread = (
  shown: ItemView,
  replies: readonly ThreadView[] = [],
  reactions: readonly ReactionView[] = [],
): ThreadView => ({ item: shown, replies, reactions });

/** When the newest thing of each connection on each page was made: nothing, unless `change` says. */
export const newest = (change: Partial<Newest> = {}): Newest => ({
  posts: {},
  votes: {},
  photos: {},
  offers: {},
  events: {},
  ...change,
});

export const feed = (...threads: ThreadView[]): Feed => ({
  threads,
  photos: [],
  offers: [],
  events: [],
  ghosts: {},
  newest: newest(),
});

/** A `lend` by `author`, who reads you, with nothing under it. `id` is its contentid. */
export const offer = (author: string, id: string, change: Partial<OfferView> = {}): OfferView => ({
  item: item(author, id, { title: `The title of ${id}` }),
  kind: "lend",
  state: "available",
  replies: [],
  readsYou: true,
  ...change,
});

/** Who gave one answer, by name. Each needs a public key too. */
export const answered = (...who: { name?: string; publicKey: string }[]): AnsweredView => ({
  count: who.length,
  mine: who.some((p) => p.publicKey === ME),
  names: who.flatMap((p) => p.name ?? []),
  people: who.map((p) => p.publicKey),
});

/** An event by `author`, who reads you, that nobody answered. `id` is its contentid. */
export const event = (author: string, id: string, change: Partial<EventView> = {}): EventView => ({
  item: item(author, id, { title: `The title of ${id}` }),
  when: "2999-01-09T10:00:00Z",
  state: "coming",
  replies: [],
  readsYou: true,
  yes: answered(),
  maybe: answered(),
  no: answered(),
  ...change,
});

/** A photo by `author`, with a caption that says which, and no heart. `id` is its contentid. */
export const photo = (author: string, id: string, change: Partial<PhotoView> = {}): PhotoView => ({
  item: item(author, id, { files: [`${"ab".repeat(32)}.jpg`] }),
  file: `${"ab".repeat(32)}.jpg`,
  alt: "",
  caption: `The caption of ${id}`,
  hearts: { emoji: "❤️", count: 0, mine: false, names: [], people: [] },
  ...change,
});

/** A voter, as a vote names them. */
export const voter = (publicKey: string, name?: string): VoterView => ({
  publicKey,
  ...(name === undefined || publicKey === ME ? {} : { name }),
  me: publicKey === ME,
});

/**
 * Phil's vote among you, Brian and Phil on tea or coffee, which closes on
 * Tuesday, with Brian's vote for coffee and nothing for you to do but vote.
 * A field that `change` sets to undefined is left out.
 */
export const motion = (change: MotionChange = {}): MotionView =>
  Object.fromEntries(
    Object.entries({ ...MOTION, ...change }).filter(([, v]) => v !== undefined),
  ) as unknown as MotionView;

/** A change to a vote. Undefined leaves a field out. */
export type MotionChange = { readonly [K in keyof MotionView]?: MotionView[K] | undefined };

const MOTION: MotionView = {
  key: `${PHIL}/vote/1`,
  title: "Tea or coffee?",
  text: "For the meeting.",
  options: [
    { text: "Tea", count: 0, voters: [] },
    { text: "Coffee", count: 1, voters: [voter(BRIAN, "brian")] },
  ],
  abstain: [],
  notVoted: [voter(ME), voter(PHIL, "phil")],
  voters: 3,
  required: [],
  closes: TUESDAY,
  quorum: 2,
  pass: 50,
  over: false,
  outcome: "No decision yet: fewer than 2 voted. 1 of 3 voted.",
  signed: [],
  finalAt: 2,
  final: false,
  notes: [],
  voter: true,
  todo: "vote",
  private: false,
};

/** A ghost whom nobody answers and nobody else follows, unless `change` says. */
export const ghost = (publicKey: string, change: Partial<GhostView> = {}): GhostView => ({
  publicKey,
  others: [],
  located: true,
  answered: { count: 0 },
  answers: { count: 0 },
  threads: [],
  ...change,
});

/** The ghosts of `phil`. */
export const ghosts = (...list: GhostView[]): Ghosts => ({
  connection: { publicKey: PHIL, name: "phil" },
  ghosts: list,
});

/** Someone in a group: a connection called `name`, unless `change` says. */
export const person = (publicKey: string, name?: string, change: Partial<PersonView> = {}): PersonView => ({
  publicKey,
  ...(name === undefined ? {} : { name }),
  connection: name !== undefined,
  ...change,
});

/** The first version of a message by `author`. `id` is its contentid. */
export const message = (author: string, id: string, change: Partial<MessageView> = {}): MessageView => ({
  key: `${author}/${id}/1`,
  author,
  mine: author === ME,
  created: MONDAY,
  edited: false,
  text: `The text of ${id}`,
  tags: [],
  ...(author === ME ? { sent: "yes" } : {}),
  ...change,
});

/** A group that the user reads. `id` is one character of its id. */
export const group = (
  id: string,
  people: readonly PersonView[],
  messages: readonly MessageView[] = [],
  change: Partial<GroupView> = {},
): GroupView => ({ id: id.repeat(64), people, reading: true, messages, warnings: [], ...change });

export const groups = (...list: GroupView[]): Groups => ({ groups: list });

/** What signing an item returns: its key, and the feed it is now in. */
export const signed = (...threads: ThreadView[]): Signed => ({ key: `${ME}/new/1`, feed: feed(...threads) });

/** What a thread can do, each of which works unless a test says otherwise. */
export const feedActions = (busy = false) => ({
  busy,
  isReplying: vi.fn<FeedActions["isReplying"]>().mockReturnValue(false),
  isEditing: vi.fn<FeedActions["isEditing"]>().mockReturnValue(false),
  reply: vi.fn<FeedActions["reply"]>().mockResolvedValue(true),
  react: vi.fn<FeedActions["react"]>().mockResolvedValue(true),
  edit: vi.fn<FeedActions["edit"]>().mockResolvedValue(true),
  remove: vi.fn<FeedActions["remove"]>().mockResolvedValue(true),
});

/** What is not published: nothing, unless `change` says. */
export const unpublished = (change: Partial<PublishState> = {}): PublishState => ({
  hash: "shown",
  changes: [],
  unpushed: 0,
  unpushedPrivate: 0,
  unpushedPublic: 0,
  unpushedProfile: false,
  discards: [],
  problems: [],
  removable: [],
  warnings: [],
  older: 0,
  upgrades: [],
  ...change,
});

/** The copy of nntp2 that runs, with nothing new unless `change` says. */
export const appState = (change: Partial<AppState> = {}): AppState => ({
  root: "/home/facet/nntp2",
  shell: "sh",
  version: "1.2.3",
  origin: "https://github.com/facetcounter/nntp2.git",
  commit: "1".repeat(40),
  date: MONDAY,
  updates: [],
  commands: [],
  ...change,
});

/** The same, with a new version of two changes. */
export const outdated = (change: Partial<AppState> = {}): AppState =>
  appState({
    target: "3".repeat(40),
    updates: [
      { commit: "3".repeat(40), subject: "Show <b>polls</b>", date: TUESDAY },
      { commit: "2".repeat(40), subject: "Fix the feed", date: TUESDAY },
    ],
    ...change,
  });

export const server = (change: Partial<ServerState> = {}): ServerState => ({
  startedAt: MONDAY,
  stale: false,
  ...change,
});

/** A file that starts as a JPEG does, and is `size` bytes long. */
export const jpeg = (size = 10) => {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff]);
  return new File([bytes], "photo.jpg", { type: "image/jpeg" });
};

/** Whether a button waits for the change that it started, and so keeps the focus and drops a press. */
export const isBusy = (button: HTMLElement): boolean =>
  button.getAttribute("aria-disabled") === "true" && !button.matches(":disabled");

/** What the server has on disk, and returns to each `GET`. */
export interface Disk {
  readonly status: Status;
  readonly connections: Connections;
  readonly feed: Feed;
  readonly publish: PublishState;
}

/** What the server returns about the code it runs. */
interface Code {
  readonly app: AppState;
  readonly server: ServerState;
  readonly signIns: SignIns;
}

/** The memory of the server, from one page of a test to the next. `memory set` changes it. */
let memory: MemoryView = { memory: {} };
afterEach(() => {
  memory = { memory: {} };
});
/** The preferences that the server has, by name. */
export const saved = () => (memory.memory["preferences"] ?? {}) as Readonly<Record<string, string>>;
/** Has the server keep `value` as the preference `name`, or nothing with null, before the page opens. */
export const prefer = (name: string, value: string | null): void => {
  const others = Object.fromEntries(Object.entries(saved()).filter(([key]) => key !== name));
  memory = { memory: { ...memory.memory, preferences: value === null ? others : { ...others, [name]: value } } };
};

/** Makes the server answer each `GET` with what is in `disk`: by default someone set up, with nothing else. */
export function serve(
  disk: Partial<
    Disk &
      Code & {
        readonly memory: MemoryView;
        readonly hosting: HostingView;
        readonly ghosts: Ghosts;
        readonly known: Partial<ConnectionDetails>;
      } & Groups
  > = {},
): void {
  vi.mocked(api.status).mockResolvedValue(disk.status ?? status());
  memory = disk.memory ?? memory;
  // `remembered` waits for this page to read it, and not for one before it.
  vi.mocked(api.memory).mockClear();
  vi.mocked(api.memory).mockImplementation(() => Promise.resolve(memory));
  vi.mocked(api.setMemory).mockImplementation(({ part, value }) => {
    memory = { memory: { ...memory.memory, [part]: value } };
    return Promise.resolve(memory);
  });
  vi.mocked(api.hosting).mockResolvedValue(disk.hosting ?? {});
  vi.mocked(api.signIns).mockResolvedValue(disk.signIns ?? { signIns: [] });
  vi.mocked(api.connections).mockResolvedValue(disk.connections ?? connections());
  // What is known about each connection: by default, nothing but its line.
  vi.mocked(api.connection).mockImplementation((name) => {
    const c = (disk.connections ?? connections()).connections.find((one) => one.connection.publicKey === name);
    return Promise.resolve({
      connection: c ?? connection(name),
      answered: { count: 0 },
      answers: { count: 0 },
      ...disk.known,
    });
  });
  vi.mocked(api.feed).mockResolvedValue(disk.feed ?? feed());
  vi.mocked(api.ghosts).mockResolvedValue(disk.ghosts ?? ghosts());
  vi.mocked(api.groups).mockResolvedValue(groups(...(disk.groups ?? [])));
  vi.mocked(api.pullGroups).mockResolvedValue(groups(...(disk.groups ?? [])));
  vi.mocked(api.publishState).mockResolvedValue(disk.publish ?? unpublished());
  vi.mocked(api.publishProfile).mockResolvedValue(disk.publish ?? unpublished());
  vi.mocked(api.publishAtOnce).mockResolvedValue(unpublished());
  vi.mocked(api.app).mockResolvedValue(disk.app ?? appState());
  vi.mocked(api.server).mockResolvedValue(disk.server ?? server());
}

/** A page with an empty cache, in the same strict mode as the app. */
function page() {
  // Every client reports to the one mutation cache that `Operations` reads.
  mutationCache.clear();
  const client = createClient();
  return function Page({ children }: { children: React.ReactNode }) {
    return (
      <StrictMode>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </StrictMode>
    );
  };
}

/** Draws `ui` in a page of its own, with a user to press and type in it. */
export function show(ui: React.ReactNode) {
  const user = userEvent.setup();
  const drawn = render(ui, { wrapper: page() });
  const unmount = () => {
    // It is the test that takes away what was pressed.
    pressed = undefined;
    drawn.unmount();
  };
  return { user, ...drawn, unmount };
}

/** Runs a hook in a page of its own. */
export function run<Result>(useIt: () => Result) {
  return renderHook(useIt, { wrapper: page() });
}

/** Does `change`, which starts something whose answer is there already, and waits for what follows from it. */
export const settle = (change: () => void) =>
  act(async () => {
    change();
    await Promise.resolve();
  });

/** Waits until the page has read the memory, and shows what follows from it. */
export async function remembered(): Promise<void> {
  await waitFor(() => expect(api.memory).toHaveResolved());
  await tick();
}

/** Lets what was started end, when its answers are there already. */
export const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

/**
 * Fails with each rule of WCAG 2.2, level AA, that `container` breaks, and the
 * element that breaks it. It finds only what a machine can: a `placeholder`
 * passes for a name here, so test a box's label with `getByRole`.
 */
export async function expectAccessible(container: Element): Promise<void> {
  const { violations } = await axe.run(container, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
    // jsdom draws nothing, so there is no colour to measure. test/contrast.test.ts measures them.
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${v.help}\n  ${n.html}`))).toEqual([]);
}

/** A filter with `chosen` chosen, and `you` when it says so, which does nothing when it is changed unless `change` says. */
export const filterOf = (
  chosen: readonly ConnectionView[] = [],
  change: Partial<ConnectionFilter> = {},
): ConnectionFilter => {
  const you = change.you ?? false;
  return {
    chosen,
    you,
    toggleYou: vi.fn(),
    people: new Set([...chosen.map((c) => c.connection.publicKey), ...(you ? [ME] : [])]),
    toggle: vi.fn(),
    clear: vi.fn(),
    ...change,
  };
};
