import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { GroupView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import {
  BRIAN,
  connection,
  connections,
  group,
  groups,
  ME,
  message,
  PHIL,
  person,
  profileOf,
  serve,
  show,
  status as statusOf,
  TUESDAY,
  newest,
} from "./testing.tsx";
import { groupPage, itemPage, tagPage } from "./usePage.ts";

vi.mock("./api.ts");
// The picker is a custom element that keeps its list in IndexedDB, which the stand-in page has not got.
vi.mock("./AllEmoji.tsx", () => ({
  AllEmoji: ({ onPick }: { onPick: (emoji: string) => void }) => (
    <button data-testid="all-emoji" onClick={() => onPick("🦔")}>
      Every emoji
    </button>
  ),
}));

const STRANGER = "d".repeat(64);
const phil = connection(PHIL, "phil", { profile: profileOf(PHIL) });
const brian = connection(BRIAN, "brian", { profile: profileOf(BRIAN) });
const CHAT = group("1", [person(PHIL, "phil")], [message(PHIL, "hello"), message(ME, "answer", { unpublished: true })]);
const followed = { publicKey: PHIL, name: "phil", handle: "brianKantor" };
const THREE = group(
  "2",
  [person(STRANGER, undefined, { followed, location: "https://example.com/brian.git" }), person(PHIL, "phil")],
  [message(STRANGER, "first"), message(PHIL, "second", { edited: true, created: TUESDAY })],
  { warnings: ["Someone could not be read."] },
);
const THREE_NAME = "brianKantor (as phil follows them) and phil";
/** The whole of it: a message has no images, so nothing is said of them. */
const WARNING = /^Only the people you chose can open this\..*They can also copy it\.$/;

const scrolled = vi.fn();
beforeEach(() => {
  Element.prototype.scrollIntoView = scrolled;
});

async function open(list: readonly GroupView[], at = "#/messages", people = [phil, brian]) {
  serve({ connections: connections(people), groups: list });
  location.hash = at;
  const shown = show(<App />);
  await screen.findByRole("navigation", { name: "Groups" });
  return shown;
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
const textbox = (name: string) => screen.getByRole<HTMLTextAreaElement>("textbox", { name });
const link = (name: RegExp) => screen.getByRole("link", { name });
/** What shows. What was open before is in the page too, and hidden. */
const shows = (all: readonly HTMLElement[]) => all.filter((e) => e.closest("[hidden]") === null);
const messages = () => shows(screen.getAllByTestId("message"));
const texts = () => messages().map((m) => m.querySelector(".markdown")?.textContent);
const warned = () => shows(screen.queryAllByText(WARNING)).length;

describe("the list of groups", () => {
  test("what is written there outlives a look at the feed", async () => {
    serve({ connections: connections([phil]), groups: [CHAT] });
    const { user } = show(<App />);
    await user.click(await screen.findByRole("link", { name: "Messages" }));
    await screen.findByRole("navigation", { name: "Groups" });
    expect(link(/^Messages$/).getAttribute("aria-current")).toBe("page");
    await user.type(textbox("New message"), "Half");
    await user.click(link(/^nntp2$/));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "New message" })).toBeNull());
    await user.click(link(/^Messages$/));
    expect((await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "New message" })).value).toBe("Half");
  });

  test("each is a link with its people's names, and those not read are apart", async () => {
    const { user } = await open([THREE, { ...CHAT, reading: false, messages: [] }]);
    const nav = within(screen.getByRole("navigation", { name: "Groups" }));
    expect((await nav.findByRole("link", { name: /^brianKantor/ })).getAttribute("href")).toBe(groupPage(THREE.id));
    expect(nav.getByRole("heading", { name: "Not reading" })).toBeDefined();
    expect(link(/^New message$/).getAttribute("aria-current")).toBe("page");
    await user.click(nav.getByRole("link", { name: "phil" }));
    await screen.findByRole("heading", { name: "phil" });
    expect(nav.getByRole("link", { name: "phil" }).getAttribute("aria-current")).toBe("page");
    expect(document.activeElement, "whoever pressed a link stays on it").toBe(nav.getByRole("link", { name: "phil" }));
  });

  test("a group that is not there says so", async () => {
    await open([CHAT], groupPage("9".repeat(64)));
    expect(await screen.findByText(/^There are no messages in that group here/)).toBeDefined();
  });
});

describe("a group", () => {
  test("has its messages in order, who wrote them, and what is not published", async () => {
    await open([CHAT, THREE], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    expect(texts()).toEqual(["The text of hello", "The text of answer"]);
    const [theirs, mine] = messages();
    expect(theirs!.textContent).toMatch(/^phil/);
    expect(mine!.textContent).toMatch(/^You.*Not published yet/);
    expect(within(theirs!).queryByRole("button")).toBeNull();
    expect(warned(), "the user wrote here before").toBe(0);
    expect(scrolled).toHaveBeenCalled();
  });

  test("a tag of a message is a link to its page, and the same word in code or with no tag is text", async () => {
    const said = [
      message(PHIL, "tagged", { text: "more on #bread, not `#bread`", tags: ["bread"] }),
      message(PHIL, "plain", { text: "also #bread" }),
    ];
    await open([group("1", [person(PHIL, "phil")], said)], groupPage(CHAT.id));
    await screen.findByText(/^also/);
    const [tagged, plain] = messages();
    const links = within(tagged!).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["#bread", tagPage("bread")]]);
    expect(tagged!.querySelector("code")?.textContent).toBe("#bread");
    expect(within(plain!).queryByRole("link")).toBeNull();
  });

  test("a link alone in a message is a card that opens the item, and one that does not open is a placeholder", async () => {
    const ref = (n: number) => `${BRIAN}/${String(n).repeat(32)}`;
    const to = (n: number) => ({ ref: ref(n), author: BRIAN, name: "brian" });
    const links = [
      { ...to(1), private: true, item: { kind: "post", created: TUESDAY, title: "Plans" } },
      { ...to(2), private: true },
    ] as const;
    const text = `[one](nntp2:${ref(1)})\n\n[two](nntp2:${ref(2)})`;
    await open([group("1", [person(PHIL, "phil")], [message(PHIL, "linking", { text, links })])], groupPage(CHAT.id));
    const [plans, hidden] = await screen.findAllByTestId("item-card");
    expect(within(plans!).getByRole("link", { name: "Plans" }).getAttribute("href")).toBe(itemPage(ref(1)));
    expect(hidden!.textContent).toBe("A private item by brian");
  });

  test("who cannot open what a message links to is said once it is saved", async () => {
    const { user } = await open([CHAT], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    const notes = ["phil cannot open what this links to."];
    const sent = { ...groups(CHAT), key: `${ME}/more/1`, group: CHAT.id, started: false, notes };
    vi.mocked(api.send).mockResolvedValue(sent);
    await user.type(textbox("Message"), "see this");
    await user.click(button("Send"));
    const said = await screen.findByText(/phil cannot open what this links to\.$/);
    expect(said.textContent).toBe("Saved your message. It is not published yet. phil cannot open what this links to.");
    expect(said.closest('[role="status"]')).not.toBeNull();
  });

  test("with at once, who cannot open it is still said after the publish and the fetch, as a warning", async () => {
    const connectionsNow = connections([phil]);
    serve({ connections: connectionsNow, groups: [CHAT], status: statusOf({ publishes: "at-once" }) });
    location.hash = groupPage(CHAT.id);
    const { user } = show(<App />);
    await screen.findByRole("heading", { name: "phil" });
    const notes = ["phil cannot open what this links to."];
    const sent = { ...groups(CHAT), key: `${ME}/more/1`, group: CHAT.id, started: false };
    vi.mocked(api.send)
      .mockResolvedValueOnce({ ...sent, notes })
      .mockResolvedValueOnce(sent);
    vi.mocked(api.refresh).mockResolvedValue(connectionsNow);
    await user.type(textbox("Message"), "see this");
    await user.click(button("Send"));
    await waitFor(() => expect(api.pullGroups).toHaveBeenCalled());
    const list = within(screen.getByTestId("operations"));
    await waitFor(() => expect(list.queryByText(/…$/)).toBeNull());
    const said = list.getByText("Saved your message. phil cannot open what this links to.");
    expect(said.closest(".ui-status")!.classList).toContain("ui-waits");

    await user.type(textbox("Message"), "and this");
    await user.click(button("Send"));
    await waitFor(() => expect(list.queryByText(/phil cannot open/)).toBeNull());
  });

  test("one to three emoji with nothing else show big, and not with words, or in a title", async () => {
    const said = [
      message(PHIL, "three", { text: "    👍🏽\n\n    🇳🇱\n\n\t👨‍👩‍👧 " }),
      message(ME, "four", { text: "👍👍👍👍" }),
      message(PHIL, "words", { text: "yes 👍" }),
      message(PHIL, "title", { text: "👍", groupTitle: "👍" }),
    ];
    await open([group("1", [person(PHIL, "phil")], said)], groupPage(CHAT.id));
    await waitFor(() => expect(messages()).toHaveLength(4));
    const big = messages().map((m) => m.querySelector(".only-emoji .markdown") !== null);
    expect(big).toEqual([true, false, false, false]);
    expect(messages()[0]!.querySelector("pre"), "spaces before one do not make it code, on any line").toBeNull();
    expect(messages()[0]!.querySelectorAll(".markdown p"), "each keeps its own line").toHaveLength(3);
  });

  test("says whose name it is for someone you do not follow, and fills in the connection", async () => {
    const { user } = await open([THREE], groupPage(THREE.id));
    await screen.findByRole("heading", { name: THREE_NAME });
    expect(screen.getByText("Someone could not be read.")).toBeDefined();
    expect(warned(), "it is said when the user sends their first message here, and not before").toBe(0);
    expect(messages()[1]!.textContent).toContain("edited");

    await user.click(button("Add connection: brianKantor (as phil follows them)"));
    const dialog = within(screen.getByRole("dialog", { name: "Add connection" }));
    const line = `connection: key=${STRANGER} type=pull location=https://example.com/brian.git`;
    expect(dialog.getByRole<HTMLTextAreaElement>("textbox", { name: "Connection" }).value).toBe(line);

    expect(dialog.getByTestId("key-to-check").textContent).toBe(STRANGER);
    const added = connection(STRANGER, "brianKantor");
    vi.mocked(api.connect).mockResolvedValue(connections([phil, added]));
    vi.mocked(api.groups).mockResolvedValue(
      groups({ ...THREE, people: [person(STRANGER, "brianKantor"), person(PHIL, "phil")] }),
    );
    await user.click(dialog.getByRole("button", { name: "Add and publish" }));
    expect(vi.mocked(api.connect).mock.calls[0]![0]).toMatchObject({
      location: "https://example.com/brian.git",
      key: STRANGER,
    });
    await screen.findByRole("heading", { name: "brianKantor and phil" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add connection:/ })).toBeNull();
  });

  test("the first message in a group asks first, and says who can read it, until it is told not to", async () => {
    const { user } = await open([THREE], groupPage(THREE.id));
    await screen.findByRole("heading", { name: THREE_NAME });
    const after = groups({ ...THREE, messages: [...THREE.messages] });
    vi.mocked(api.send).mockResolvedValue({ ...after, key: `${ME}/hello/1`, group: THREE.id, started: false });
    await user.type(textbox("Message"), "hello");
    await user.click(button("Send"));
    const dialog = within(screen.getByRole("dialog", { name: "Send your first message here?" }));
    expect(dialog.getByText(WARNING)).toBeDefined();
    expect(api.send).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(textbox("Message").value, "what was written stays").toBe("hello");
    await user.click(button("Send"));
    await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button("Send").disabled).toBe(true));
    await user.type(textbox("Message"), "again");
    await user.click(button("Send"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(api.send).toHaveBeenCalledTimes(2));
  });

  test("sending keeps the place, and what is written stays until it is sent, also in another group", async () => {
    const { user } = await open([CHAT, THREE], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    expect(button("Send").disabled).toBe(true);
    await user.type(textbox("Message"), "more");
    await user.click(link(/^brianKantor/));
    await screen.findByRole("heading", { name: THREE_NAME });
    expect(textbox("Message").value).toBe("");
    await user.click(link(/^phil/));
    await screen.findByRole("heading", { name: "phil" });
    expect(textbox("Message").value).toBe("more");

    vi.mocked(api.send).mockRejectedValueOnce(new Error("no key of phil"));
    await user.click(button("Send"));
    expect((await screen.findByRole("alert")).textContent).toBe("no key of phil");
    expect(textbox("Message").value).toBe("more");

    const after = groups({ ...CHAT, messages: [...CHAT.messages, message(ME, "more")] }, THREE);
    vi.mocked(api.send).mockResolvedValue({ ...after, key: `${ME}/more/1`, group: CHAT.id, started: false });
    vi.mocked(api.groups).mockResolvedValue(after);
    await user.click(button("Send"));
    await waitFor(() => expect(texts()).toHaveLength(3));
    expect(api.send).toHaveBeenLastCalledWith([PHIL], "more");
    expect(textbox("Message").value).toBe("");
  });

  test("an emoji from the picker goes in the box, stays while another group is open, and is sent", async () => {
    const { user } = await open([CHAT, THREE], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    await user.type(textbox("Message"), "a hedgehog ");
    await user.click(button("Add an emoji to your message"));
    await user.click(screen.getByTestId("all-emoji"));
    expect(document.activeElement).toBe(textbox("Message"));
    await user.click(link(/^brianKantor/));
    await screen.findByRole("heading", { name: THREE_NAME });
    await user.click(link(/^phil/));
    await screen.findByRole("heading", { name: "phil" });
    expect(textbox("Message").value).toBe("a hedgehog 🦔");

    vi.mocked(api.send).mockResolvedValue({ ...groups(CHAT), key: `${ME}/more/1`, group: CHAT.id, started: false });
    await user.click(button("Send"));
    await waitFor(() => expect(api.send).toHaveBeenCalledExactlyOnceWith([PHIL], "a hedgehog 🦔"));
    await waitFor(() => expect(textbox("Message").value).toBe(""));
  });

  test("no emoji can be added while the message is being saved, or it would be lost", async () => {
    const { user } = await open([CHAT], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    const emoji = () => button("Add an emoji to your message");
    let saved = () => {};
    vi.mocked(api.send).mockImplementation(
      () =>
        new Promise((resolve) => {
          saved = () => resolve({ ...groups(CHAT), key: `${ME}/more/1`, group: CHAT.id, started: false });
        }),
    );
    await user.type(textbox("Message"), "more");
    expect(emoji().disabled).toBe(false);
    await user.click(button("Send"));
    await waitFor(() => expect(emoji().disabled).toBe(true));
    expect(textbox("Message").value, "it is not saved yet").toBe("more");
    saved();
    await waitFor(() => expect(emoji().disabled).toBe(false));
    expect(textbox("Message").value).toBe("");
  });

  test("your own can be edited and removed, and the notice says that copies may remain", async () => {
    const { user } = await open([CHAT], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    await user.click(button("Edit"));
    expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
    await user.clear(textbox("Text"));
    await user.type(textbox("Text"), "better");
    const edited = groups({ ...CHAT, messages: [message(ME, "answer", { key: `${ME}/answer/2`, text: "better" })] });
    vi.mocked(api.edit).mockResolvedValue({
      key: "k",
      feed: { threads: [], photos: [], offers: [], events: [], ghosts: {}, newest: newest() },
      groups: edited.groups,
    });
    vi.mocked(api.groups).mockResolvedValue(edited);
    await user.click(button("Save"));
    await waitFor(() => expect(texts()).toEqual(["better"]));
    expect(vi.mocked(api.edit).mock.calls[0]![0]).toEqual({ ref: `${ME}/answer/1`, text: "better" });

    await user.click(button("Remove"));
    const empty = groups({ ...CHAT, messages: [message(PHIL, "hello")] });
    vi.mocked(api.remove).mockResolvedValue({
      threads: [],
      photos: [],
      offers: [],
      events: [],
      ghosts: {},
      newest: newest(),
      groups: empty.groups,
      sent: "yes",
    });
    vi.mocked(api.groups).mockResolvedValue(empty);
    await user.click(
      within(screen.getByRole("dialog", { name: "Remove this message?" })).getByRole("button", { name: "Remove" }),
    );
    expect(await screen.findByText(/Copies may remain\.$/)).toBeDefined();
    expect(vi.mocked(api.remove).mock.calls[0]![0]).toBe(`${ME}/answer`);
    expect(texts()).toEqual(["The text of hello"]);
  });

  test("stopping asks first, hides the messages and the box, and can be undone", async () => {
    const { user } = await open([CHAT], groupPage(CHAT.id));
    await screen.findByRole("heading", { name: "phil" });
    await user.click(button("Stop reading"));
    const dialog = within(screen.getByRole("dialog", { name: "Stop reading this group?" }));
    expect(dialog.getByText(/The others are not told/)).toBeDefined();
    expect(api.stopGroup).not.toHaveBeenCalled();
    const stopped = groups({ ...CHAT, reading: false, messages: [] });
    vi.mocked(api.stopGroup).mockResolvedValue(stopped);
    vi.mocked(api.groups).mockResolvedValue(stopped);
    await user.click(dialog.getByRole("button", { name: "Stop reading" }));
    await screen.findByText(/^You stopped reading this group/);
    expect(vi.mocked(api.stopGroup).mock.calls[0]![0]).toEqual([PHIL]);
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();

    vi.mocked(api.resumeGroup).mockResolvedValue(groups(CHAT));
    vi.mocked(api.groups).mockResolvedValue(groups(CHAT));
    await user.click(button("Read it again"));
    await waitFor(() => expect(texts()).toHaveLength(2));
    expect(vi.mocked(api.resumeGroup).mock.calls[0]![0]).toEqual([PHIL]);
  });
});

describe("a new message", () => {
  test("does not take the focus when the page opens", async () => {
    await open([THREE], "#/messages", [phil]);
    await screen.findByRole("group", { name: /^Who it is for/ });
    expect(document.activeElement).toBe(document.body);
  });

  test("says why each person who cannot be chosen cannot be", async () => {
    await open([THREE], "#/messages", [
      phil,
      connection(BRIAN, "brian", { profile: profileOf(BRIAN, []) }),
      connection("e".repeat(64), "old", { profile: profileOf("e".repeat(64), [ME], false) }),
    ]);
    const people = within(await screen.findByRole("group", { name: /^Who it is for/ }));
    await waitFor(() => expect(people.getAllByRole("checkbox")).toHaveLength(4));
    const why = (name: string) => {
      const about = box(name).getAttribute("aria-describedby");
      return about === null ? null : document.getElementById(about)!.textContent;
    };
    expect([box("phil").disabled, why("phil")]).toEqual([false, null]);
    expect([box("brian").disabled, why("brian")]).toEqual([
      true,
      "brian has to add you first, and publish that. Then fetch.",
    ]);
    expect([box("old").disabled, why("old")]).toEqual([true, expect.stringMatching(/^old has no encryption key/)]);
    const stranger = "brianKantor (as phil follows them)";
    expect([box(stranger).disabled, why(stranger)]).toEqual([true, "Add them first, as a connection."]);
  });

  test("says that a group is known already, and that one is not read", async () => {
    const { user } = await open([CHAT]);
    await user.click(await screen.findByRole("checkbox", { name: "phil" }));
    expect(link(/^Open the group$/).getAttribute("href")).toBe(groupPage(CHAT.id));
    await user.click(box("brian"));
    expect(screen.queryByRole("link", { name: "Open the group" }), "more people are another group").toBeNull();
    await user.click(box("brian"));
    await user.click(link(/^Open the group$/));
    expect(await screen.findByRole("heading", { name: "phil" })).toBeDefined();
  });

  test("cannot be sent to a group that the user stopped reading", async () => {
    const { user } = await open([{ ...CHAT, reading: false, messages: [] }]);
    await user.click(await screen.findByRole("checkbox", { name: "phil" }));
    await user.type(textbox("New message"), "hi");
    expect(screen.getByText(/^You stopped reading the group with exactly these people/)).toBeDefined();
    expect(button("Send").disabled).toBe(true);
  });

  test("is sent to those who are ticked, and opens their group with the focus on it", async () => {
    const { user } = await open([]);
    expect(warned()).toBe(1);
    await user.type(textbox("New message"), "hi");
    expect(button("Send").disabled, "nobody is chosen").toBe(true);
    await user.click(box("phil"));
    await user.click(box("brian"));
    const started = group("3", [person(BRIAN, "brian"), person(PHIL, "phil")], [message(ME, "hi")]);
    vi.mocked(api.send).mockResolvedValue({ ...groups(started), key: "k", group: started.id, started: true });
    vi.mocked(api.groups).mockResolvedValue(groups(started));
    await user.click(button("Send"));
    await screen.findByRole("heading", { name: "brian and phil" });
    expect(api.send).toHaveBeenCalledExactlyOnceWith([PHIL, BRIAN], "hi");
    expect(location.hash).toBe(groupPage(started.id));
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(
      within(screen.getByTestId("operations")).getByText(/This starts a group with brian and phil\./),
    ).toBeDefined();
    await user.click(link(/^New message$/));
    expect([textbox("New message").value, box("phil").checked]).toEqual(["", false]);
  });
});

test("a fetch reads the groups after the connections, and says how many messages came", async () => {
  const { user } = await open([CHAT], groupPage(CHAT.id));
  await screen.findByRole("heading", { name: "phil" });
  const fetched = Promise.withResolvers<ReturnType<typeof connections>>();
  vi.mocked(api.refresh).mockReturnValue(fetched.promise);
  const after = groups({ ...CHAT, messages: [...CHAT.messages, message(PHIL, "new"), message(ME, "other")] });
  vi.mocked(api.pullGroups).mockResolvedValue(after);
  vi.mocked(api.groups).mockResolvedValue(after);
  textbox("Message").focus();
  await user.keyboard("typing");
  button("Fetch").click();
  expect(api.pullGroups).not.toHaveBeenCalled();
  fetched.resolve(connections([phil, brian]));
  expect(await screen.findByText("New messages: 1.")).toBeDefined();
  expect(texts()).toHaveLength(4);
  expect(textbox("Message").value).toBe("typing");
  expect(document.activeElement, "a new message does not move the focus").toBe(textbox("Message"));
});

test("with no groups and no connections, it says what to do first", async () => {
  serve();
  location.hash = "#/messages";
  show(<App />);
  expect(await screen.findByText("No messages yet.")).toBeDefined();
  expect(screen.getByText(/^You need a connection to write to/)).toBeDefined();
});

test("your messages are at one side and those of the others at the other, with the name over each", async () => {
  await open([CHAT], groupPage(CHAT.id));
  await waitFor(() => expect(messages()).toHaveLength(2));
  expect(messages().map((m) => m.className)).toEqual(["said", "said by-me"]);
  expect(messages().map((m) => m.querySelector(".title-line > strong")!.textContent)).toEqual(["phil", "You"]);
});

test("a message with a part that this version cannot show has its words and a line under them, and no Edit", async () => {
  const note = "Part of this message needs a newer nntp2.";
  const said = [
    message(PHIL, "whole"),
    message(PHIL, "picture", { partly: true }),
    message(ME, "mine", { partly: true }),
    message(PHIL, "title", { partly: true, groupTitle: "Bike trip", text: "Bike trip" }),
  ];
  await open([group("1", [person(PHIL, "phil")], said)], groupPage("1".repeat(64)));
  await waitFor(() => expect(messages()).toHaveLength(4));
  expect(messages().map((m) => within(m).queryByText(note) !== null)).toEqual([false, true, true, true]);
  expect(texts().slice(0, 3)).toEqual(["The text of whole", "The text of picture", "The text of mine"]);
  const mine = within(messages()[2]!);
  expect(mine.queryByRole("button", { name: "Edit" })).toBeNull();
  expect(mine.getByRole("button", { name: "Remove" })).toBeDefined();
});
