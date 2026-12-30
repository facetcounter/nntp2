import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Publishes } from "../types.ts";
import { api } from "./api.ts";
import { playSound } from "./alertSound.ts";
import { App } from "./App.tsx";
import {
  BRIAN,
  connection,
  connections,
  expectAccessible,
  feed,
  group,
  groups,
  item,
  ME,
  message,
  person,
  PHIL,
  serve,
  settle,
  show,
  status,
  thread,
  tick,
  TUESDAY,
} from "./testing.tsx";
import { keep } from "./useKept.ts";
import { itemPage, PAGES } from "./usePage.ts";

vi.mock("./api.ts");
vi.mock("./alertSound.ts");

/** The browser's alerts: those that were shown, and what it answers when it is asked. */
class Shown {
  static permission: NotificationPermission = "default";
  static answer: NotificationPermission = "granted";
  static asked = 0;
  static all: Shown[] = [];
  static requestPermission(): Promise<NotificationPermission> {
    Shown.asked++;
    Shown.permission = Shown.answer;
    return Promise.resolve(Shown.answer);
  }
  onclick: (() => void) | null = null;
  closed = false;
  readonly text: string;
  readonly options: NotificationOptions | undefined;
  constructor(text: string, options?: NotificationOptions) {
    this.text = text;
    this.options = options;
    Shown.all.push(this);
  }
  close() {
    this.closed = true;
  }
}

/** Whether the page is hidden, and whether its window is in front. */
let hidden = false;
let focused = true;
/** Brings the tab to the front. */
const toFront = vi.fn();

beforeEach(() => {
  Object.assign(Shown, { permission: "default", answer: "granted", asked: 0, all: [] });
  vi.stubGlobal("Notification", Shown);
  vi.mocked(playSound).mockResolvedValue(true);
  hidden = false;
  focused = true;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  vi.spyOn(window, "focus").mockImplementation(toFront);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const WORDS = /Alert me when a message, a reply or an invitation arrives/;
const box = () => screen.findByRole<HTMLInputElement>("checkbox", { name: WORDS });
const people = [person(BRIAN, "brian"), person(PHIL, "phil")];
const brought = { before: "2026-12-06T10:00:00.000Z", last: TUESDAY };
const list = connections([connection(BRIAN, "brian", { brought }), connection(PHIL, "phil", { brought })]);
const texts = () => Shown.all.map(({ text }) => text);

/** Has alerts on, as an earlier visit left them. */
function allow() {
  keep("alerts", "on");
  Shown.permission = "granted";
}

/** Opens the app with nothing from anyone, and leaves it for another window. */
async function open(hash: string = PAGES.photos, publishes: Publishes = "on-demand") {
  history.replaceState(null, "", hash);
  serve({
    status: status({ publishes }),
    connections: list,
    feed: feed(thread(item(ME, "mine"))),
    groups: [group("1", people)],
  });
  const page = show(<App />);
  const fetch = await screen.findByRole("button", { name: "Fetch" });
  await waitFor(() => {
    for (const read of [api.feed, api.groups]) expect(read).toHaveResolved();
  });
  await tick();
  return { ...page, fetch };
}

/** Has the next fetch bring `messages`, and a reply by Phil to the user with `replied`. */
function brings(messages: string[], replied = false) {
  const now = groups(
    group(
      "1",
      people,
      messages.map((id) => message(BRIAN, id)),
    ),
  );
  const replies = replied ? [thread(item(PHIL, "d".repeat(32), { name: "phil" }))] : [];
  vi.mocked(api.refresh).mockResolvedValue(list);
  vi.mocked(api.pullGroups).mockResolvedValue(now);
  vi.mocked(api.groups).mockResolvedValue(now);
  vi.mocked(api.feed).mockResolvedValue(feed(thread(item(ME, "mine"), replies)));
}

/** Starts a fetch, and waits until what it brought is read. */
async function fetchNow(button: HTMLElement) {
  const before = vi.mocked(api.pullGroups).mock.calls.length;
  await settle(() => button.click());
  await waitFor(() => expect(api.pullGroups).toHaveBeenCalledTimes(before + 1));
  await tick();
  await tick();
}

test("a message that a fetch brings in the background shows one alert, which opens the messages", async () => {
  allow();
  const { fetch } = await open();
  hidden = true;
  brings(["secret"]);
  await fetchNow(fetch);
  expect(texts()).toEqual(["Message from brian"]);
  expect(Shown.all[0]!.options).toEqual({ tag: "nntp2", renotify: true, silent: true });
  expect(playSound).toHaveBeenCalledTimes(1);

  await settle(() => Shown.all[0]!.onclick!());
  expect(toFront).toHaveBeenCalledTimes(1);
  expect(location.hash).toBe(PAGES.messages);
  expect(Shown.all[0]!.closed).toBe(true);
});

test("a fetch that the timer starts in the background alerts too, and the open page is not seen by that", async () => {
  allow();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await open(PAGES.messages, "at-once");
    hidden = true;
    brings(["1"]);
    vi.mocked(api.refresh).mockClear();
    vi.mocked(api.setMemory).mockClear();
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(api.refresh).toHaveBeenCalled();
    expect(texts()).toEqual(["Message from brian"]);
    expect(api.setMemory).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test("an alert that the page can play no sound for leaves it to the browser", async () => {
  allow();
  vi.mocked(playSound).mockResolvedValue(false);
  const { fetch } = await open();
  hidden = true;
  brings(["1"]);
  await fetchNow(fetch);
  expect(Shown.all.map(({ options }) => options)).toEqual([{ tag: "nntp2", renotify: true }]);
});

test("with the sound turned off an alert shows and nothing sounds, neither from the page nor from the browser", async () => {
  allow();
  const { user, fetch } = await open(PAGES.preferences);
  const sound = await screen.findByRole<HTMLInputElement>("checkbox", { name: "Play a sound" });
  expect(sound.checked, "on at first").toBe(true);
  await user.click(sound);
  expect(sound.checked).toBe(false);
  expect(localStorage.getItem("alert-sound")).toBe("off");
  hidden = true;
  brings(["1"]);
  await fetchNow(fetch);
  expect(Shown.all.map(({ options }) => options)).toEqual([{ tag: "nntp2", renotify: true, silent: true }]);
  expect(playSound).not.toHaveBeenCalled();

  await user.click(sound);
  brings(["1", "2"]);
  await fetchNow(fetch);
  expect(playSound).toHaveBeenCalledTimes(1);
});

test("an alert counts all since the page was last in front, and comes only with something new", async () => {
  allow();
  const { fetch } = await open();
  focused = false;
  brings(["1"]);
  await fetchNow(fetch);
  await fetchNow(fetch);
  expect(texts(), "the second brought nothing").toEqual(["Message from brian"]);
  brings(["1", "2", "3"], true);
  await fetchNow(fetch);
  expect(texts().slice(1)).toEqual(["3 new messages and 1 reply"]);

  // The user looks, and leaves again.
  focused = true;
  await settle(() => window.dispatchEvent(new Event("focus")));
  focused = false;
  await fetchNow(fetch);
  brings(["1", "2", "3", "4"], true);
  await fetchNow(fetch);
  expect(texts().slice(2)).toEqual(["Message from brian"]);
  expect(playSound).toHaveBeenCalledTimes(3);
});

test("a reply opens where it is in its thread", async () => {
  allow();
  const { fetch } = await open();
  hidden = true;
  brings([], true);
  await fetchNow(fetch);
  expect(texts()).toEqual(["phil replied to you"]);
  await settle(() => Shown.all[0]!.onclick!());
  expect(location.hash).toBe(itemPage(`${PHIL}/${"d".repeat(32)}`));
});

test("it waits until what the fetch brought is read", async () => {
  allow();
  const { fetch } = await open();
  hidden = true;
  brings([], true);
  const now = await api.feed();
  const read = Promise.withResolvers<typeof now>();
  vi.mocked(api.feed).mockReturnValue(read.promise);
  await fetchNow(fetch);
  expect(texts()).toEqual([]);
  await settle(() => read.resolve(now));
  await waitFor(() => expect(texts()).toEqual(["phil replied to you"]));
});

test("only where the page is when the fetch ends counts", async () => {
  allow();
  const { fetch } = await open();
  brings(["1"]);
  const fetched = Promise.withResolvers<typeof list>();
  vi.mocked(api.refresh).mockReturnValue(fetched.promise);
  await settle(() => fetch.click());
  hidden = true;
  await settle(() => fetched.resolve(list));
  await waitFor(() => expect(texts()).toEqual(["Message from brian"]));
});

test("there is no alert while the page is in front, with the choice off, or without the permission", async () => {
  allow();
  const { fetch } = await open();
  brings(["1"]);
  await fetchNow(fetch);
  expect(texts(), "in front").toEqual([]);
  expect(playSound).not.toHaveBeenCalled();

  hidden = true;
  await settle(() => keep("alerts", null));
  brings(["1", "2"]);
  await fetchNow(fetch);
  expect(texts(), "off").toEqual([]);

  await settle(() => keep("alerts", "on"));
  Shown.permission = "denied";
  brings(["1", "2", "3"]);
  await fetchNow(fetch);
  expect(texts(), "refused since").toEqual([]);
});

test("what comes without a fetch of this page gets no alert", async () => {
  allow();
  await open();
  hidden = true;
  brings(["1"]);
  await settle(() => window.dispatchEvent(new Event("focus")));
  await tick();
  expect(api.groups).toHaveBeenCalledTimes(2);
  expect(texts()).toEqual([]);
});

test("choosing alerts asks the browser, and nothing else does", async () => {
  const { user, container } = await open(PAGES.preferences);
  expect((await box()).checked).toBe(false);
  expect(Shown.asked).toBe(0);
  await user.click(await box());
  await waitFor(async () => expect((await box()).checked).toBe(true));
  expect(Shown.asked).toBe(1);
  expect(localStorage.getItem("alerts")).toBe("on");
  expect(api.setMemory).not.toHaveBeenCalled();
  await expectAccessible(container);

  await user.click(await box());
  expect((await box()).checked).toBe(false);
  expect(localStorage.getItem("alerts")).toBeNull();
  expect(Shown.asked).toBe(1);
});

test("a refusal leaves the choice off, says why, and keeps the focus", async () => {
  Shown.answer = "denied";
  const { user } = await open(PAGES.preferences);
  await user.click(await box());
  const line = await screen.findByText(/Your browser blocks alerts for this page/);
  expect(line.closest("[role=status]")).not.toBeNull();
  expect((await box()).checked).toBe(false);
  expect((await box()).getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(await box());
  expect(screen.queryByRole("checkbox", { name: "Play a sound" })).toBeNull();
  await user.click(await box());
  expect(Shown.asked, "it cannot be chosen").toBe(1);

  // The user allows them in the settings of the browser, and comes back.
  Object.assign(Shown, { permission: "granted", answer: "granted" });
  await settle(() => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByText(/Your browser blocks alerts/)).toBeNull();
  await user.click(await box());
  await waitFor(async () => expect((await box()).checked).toBe(true));
});

test("closing the browser's question without an answer leaves the choice off, says so, and it can be chosen again", async () => {
  Shown.answer = "default";
  const { user } = await open(PAGES.preferences);
  await user.click(await box());
  const line = await screen.findByText(/your browser got no answer/);
  expect(line.closest("[role=status]")).not.toBeNull();
  expect((await box()).checked).toBe(false);
  expect(localStorage.getItem("alerts")).toBeNull();

  Shown.answer = "granted";
  await user.click(await box());
  await waitFor(async () => expect((await box()).checked).toBe(true));
  expect(screen.queryByText(/your browser got no answer/)).toBeNull();
});

test("an alert that the browser does not let a page make is no failed fetch", async () => {
  allow();
  const { fetch } = await open();
  hidden = true;
  const made = vi.fn();
  class Illegal extends Shown {
    constructor(text: string) {
      super(text);
      made();
      throw new TypeError("Illegal constructor");
    }
  }
  Illegal.permission = "granted";
  vi.stubGlobal("Notification", Illegal);
  brings(["1"]);
  await fetchNow(fetch);
  expect(made).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Could not fetch/)).toBeNull();
});

test("a choice that the browser has refused since is off", async () => {
  allow();
  Shown.permission = "denied";
  await open(PAGES.preferences);
  expect((await box()).checked).toBe(false);
});

test("a browser with no alerts has no such section, and fetches as before", async () => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "Notification");
  keep("alerts", "on");
  const { fetch } = await open(PAGES.preferences);
  await screen.findByRole("heading", { name: "Questions" });
  expect(screen.queryByRole("heading", { name: "Alerts" })).toBeNull();
  hidden = true;
  brings(["1"]);
  await fetchNow(fetch);
  expect(texts()).toEqual([]);
});
