/** "Return sends", under the box for a message: Return publishes the message too. */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { Change } from "../../src/views.ts";
import type { PublishState } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import {
  connection,
  connections,
  expectAccessible,
  group,
  groups,
  ME,
  message,
  person,
  PHIL,
  profileOf,
  serve,
  show,
  status,
  unpublished,
} from "./testing.tsx";
import { groupPage } from "./usePage.ts";

vi.mock("./api.ts");

const CHAT = group("1", [person(PHIL, "phil")], [message(PHIL, "hello"), message(ME, "answer")]);
const POST: Change = { path: `${ME}/post/1.txt`, kind: "new", what: "your post", private: false };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("return-sends", "on");
  Element.prototype.scrollIntoView = vi.fn();
});

/** Opens the chat with an app that keeps what is sent. `waits` is what waits before anything is. */
async function open({
  waits = {},
  atOnce = false,
  chat = CHAT,
}: Partial<{ waits: Partial<PublishState>; atOnce: boolean; chat: typeof CHAT }> = {}) {
  let state = unpublished({ hash: "0", ...waits });
  let count = 0;
  serve({
    connections: connections([connection(PHIL, "phil", { profile: profileOf(PHIL) })]),
    groups: [chat],
    status: status(atOnce ? { publishes: "at-once" } : {}),
  });
  vi.mocked(api.publishState).mockImplementation(() => Promise.resolve(state));
  vi.mocked(api.send).mockImplementation(() => {
    const id = `sent${++count}`;
    const change: Change = { path: `${ME}/${id}/1.txt`, kind: "new", what: `message ${count}`, private: true };
    state = { ...state, hash: String(count), changes: [...state.changes, change] };
    return Promise.resolve({ ...groups(chat), key: `${ME}/${id}/1`, group: chat.id, started: false });
  });
  const sendsAll = () => {
    state = unpublished({ hash: "out" });
    return Promise.resolve(state);
  };
  vi.mocked(api.publish).mockImplementation(sendsAll);
  vi.mocked(api.publishAtOnce).mockImplementation(sendsAll);
  vi.mocked(api.refresh).mockResolvedValue(connections());
  vi.mocked(api.pullGroups).mockResolvedValue(groups(chat));
  location.hash = groupPage(chat.id);
  const shown = show(<App />);
  await screen.findByRole("heading", { name: "phil" });
  await screen.findByTestId("publish-summary");
  return shown;
}
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
const question = () => screen.findByRole("dialog", { name: "Publish" });
const press = async (user: Awaited<ReturnType<typeof open>>["user"], name: string, scope: HTMLElement) =>
  user.click(within(scope).getByRole("button", { name }));
const sent = (times: number) =>
  waitFor(() => {
    expect(api.send).toHaveBeenCalledTimes(times);
    expect(box().value).toBe("");
    expect(box().readOnly).toBe(false);
  });
/** Long enough for a publish or a question that should not come. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const stopAsking = (about: "publish" | "publish-private") =>
  localStorage.setItem(`${about}-without-asking ${ME} `, "yes");

test("Return asks as a press on Publish does, with the message in the question, and publishes it on yes", async () => {
  const { user, baseElement } = await open();
  await user.type(box(), "one{Shift>}{Enter}{/Shift}two{Enter}");
  const dialog = await question();
  expect(api.send).toHaveBeenCalledExactlyOnceWith([PHIL], "one\ntwo");
  expect(within(dialog).getByText("message 1")).toBeDefined();
  expect(within(dialog).queryByText(/^More than the message/)).toBeNull();
  expect(api.publish).not.toHaveBeenCalled();
  await expectAccessible(baseElement);
  await user.click(within(dialog).getByRole("checkbox", { name: "Don't show this again" }));
  await press(user, "Publish now", dialog);
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(api.publish).toHaveBeenCalledExactlyOnceWith("1"));
  expect(document.activeElement).toBe(box());

  await screen.findByText("Everything is published");
  await user.type(box(), "three{Enter}");
  await waitFor(() => expect(api.publish).toHaveBeenLastCalledWith("2"));
  expect(screen.queryByRole("dialog"), "it was told not to ask").toBeNull();
});

test("with something else waiting it asks each time and shows both, whatever the user chose", async () => {
  stopAsking("publish-private");
  const { user } = await open({ waits: { changes: [POST] } });
  await user.type(box(), "one{Enter}");
  let dialog = await question();
  expect(within(dialog).getByText(/^More than the message/)).toBeDefined();
  expect(within(dialog).getByText("your post")).toBeDefined();
  expect(within(dialog).getByText("message 1")).toBeDefined();
  // One box: what is private was not asked about already.
  await user.click(within(dialog).getByRole("checkbox", { name: "Don't show this again" }));
  await press(user, "Publish now", dialog);
  await waitFor(() => expect(api.publish).toHaveBeenCalledExactlyOnceWith("1"));
  await screen.findByText("Everything is published");

  vi.mocked(api.publishState).mockResolvedValue(
    unpublished({
      hash: "again",
      changes: [POST, { path: `${ME}/sent2/1.txt`, kind: "new", what: "message 2", private: true }],
    }),
  );
  await user.type(box(), "two{Enter}");
  dialog = await question();
  expect(within(dialog).getByText("your post")).toBeDefined();
  expect(within(dialog).queryByRole("checkbox"), "there is nothing left to turn off").toBeNull();
  await press(user, "Cancel", dialog);
  expect(api.publish).toHaveBeenCalledTimes(1);
});

test.each<[string, Partial<PublishState>]>([
  ["a commit that did not arrive", { unpushed: 1, unpushedPublic: 1 }],
  ["an old place that is behind", { moving: { from: "a", to: "b", behind: true } }],
  ["older copies of a site", { olderCopies: true }],
])("it asks too when what else waits is %s", async (_, waits) => {
  stopAsking("publish");
  stopAsking("publish-private");
  const { user } = await open({ waits });
  await user.type(box(), "one{Enter}");
  expect(within(await question()).getByText(/^More than the message/)).toBeDefined();
  expect(api.publish).not.toHaveBeenCalled();
});

test("Send publishes nothing, and neither does Return with the choice off", async () => {
  stopAsking("publish-private");
  const { user } = await open();
  await user.type(box(), "one");
  await user.click(screen.getByRole("button", { name: "Send" }));
  await sent(1);
  await settle();
  await user.click(screen.getByRole("checkbox", { name: "Return sends" }));
  await user.type(box(), "two{Enter}");
  expect(box().value).toBe("two\n");
  await settle();
  expect(api.send).toHaveBeenCalledTimes(1);
  expect(api.publish).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("published at once, Return publishes it one time", async () => {
  const { user } = await open({ atOnce: true });
  await user.type(box(), "one{Enter}");
  await sent(1);
  await waitFor(() => expect(api.publishAtOnce).toHaveBeenCalledTimes(1));
  await settle();
  expect(api.publishAtOnce).toHaveBeenCalledTimes(1);
  expect(api.publish).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("published at once, a publish that fails is said over the tabs, and nothing asks", async () => {
  const { user } = await open({ atOnce: true });
  vi.mocked(api.publishAtOnce).mockRejectedValue(new Error("no network"));
  await user.type(box(), "one{Enter}");
  expect((await screen.findAllByText("Saved, and not published yet.")).length).toBeGreaterThan(0);
  await settle();
  expect(api.publish).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a publish that fails says so where Publish does, and the message stays saved", async () => {
  stopAsking("publish-private");
  const { user } = await open();
  vi.mocked(api.publish).mockRejectedValue(new Error("no network"));
  await user.type(box(), "one{Enter}");
  const said = within(screen.getByTestId("operations"));
  expect(await said.findByText("Could not publish.")).toBeDefined();
  expect(said.getByText("no network")).toBeDefined();
  expect(screen.getByText("1 change not published")).toBeDefined();
  expect(box().value).toBe("");
});

test("something that stops a publish leaves the message waiting, with no question", async () => {
  const { user } = await open({ waits: { problems: ["A secret is in the folder."] } });
  await user.type(box(), "one{Enter}");
  await sent(1);
  await settle();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.publish).not.toHaveBeenCalled();
  expect(screen.getByText("Something stops a publish")).toBeDefined();
});

test("messages that are sent while one is published wait for it, and then go together with no question", async () => {
  stopAsking("publish-private");
  const { user } = await open();
  const first = Promise.withResolvers<PublishState>();
  vi.mocked(api.publish).mockReturnValueOnce(first.promise);
  await user.type(box(), "one{Enter}");
  await waitFor(() => expect(api.publish).toHaveBeenCalledExactlyOnceWith("1"));
  await user.type(box(), "two{Enter}");
  await sent(2);
  await user.type(box(), "three{Enter}");
  await sent(3);
  await settle();
  expect(api.publish).toHaveBeenCalledTimes(1);
  // The first is out by now, and the other two are what is left.
  const left = unpublished({
    hash: "left",
    changes: [2, 3].map((n) => ({ path: `${ME}/sent${n}/1.txt`, kind: "new", what: `message ${n}`, private: true })),
  });
  vi.mocked(api.publishState).mockResolvedValue(left);
  first.resolve(left);
  await waitFor(() => expect(api.publish).toHaveBeenCalledTimes(2));
  expect(api.publish).toHaveBeenLastCalledWith("left");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("the first message in a group asks before it is sent, and is published after that when Return sent it", async () => {
  stopAsking("publish-private");
  const { user } = await open({ chat: { ...CHAT, messages: [message(PHIL, "hello")] } });
  const first = () => screen.getByRole("dialog", { name: "Send your first message here?" });
  await user.type(box(), "one{Enter}");
  expect(api.send).not.toHaveBeenCalled();
  await press(user, "Send", first());
  await waitFor(() => expect(api.publish).toHaveBeenCalledExactlyOnceWith("1"));

  await user.type(box(), "two{Enter}");
  await press(user, "Cancel", first());
  await user.click(screen.getByRole("button", { name: "Send" }));
  await press(user, "Send", first());
  await sent(2);
  await settle();
  expect(api.publish, "Send sent this one").toHaveBeenCalledTimes(1);
});

test("the question shows also when the user has opened another page by then, and can discard instead", async () => {
  const { user } = await open({ waits: { changes: [POST] } });
  const state = Promise.withResolvers<PublishState>();
  vi.mocked(api.publishState).mockReturnValue(state.promise);
  await user.type(box(), "one{Enter}");
  await sent(1);
  await user.click(screen.getByRole("link", { name: "Posts" }));
  state.resolve(
    unpublished({
      hash: "both",
      changes: [POST, { path: `${ME}/sent1/1.txt`, kind: "new", what: "message 1", private: true }],
      discards: [{ path: POST.path, what: "your post", private: false, becomes: "deleted" }],
    }),
  );
  const dialog = await question();
  expect(dialog.closest("[hidden]")).toBeNull();
  await press(user, "Discard all", dialog);
  vi.mocked(api.discard).mockResolvedValue(unpublished());
  await press(user, "Discard all", screen.getByRole("dialog", { name: "Discard all changes?" }));
  await waitFor(() => expect(api.discard).toHaveBeenCalledExactlyOnceWith("both"));
  expect(api.publish).not.toHaveBeenCalled();
});
