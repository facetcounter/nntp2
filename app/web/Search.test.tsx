import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { withTagAdded } from "./useSearch.ts";
import {
  BRIAN,
  connection,
  connections,
  feed,
  group,
  item,
  ME,
  message,
  MONDAY,
  motion,
  person,
  PHIL,
  photo,
  serve,
  show,
  thread,
  TUESDAY,
} from "./testing.tsx";
import { groupPage, itemPage, PAGES, searchPage } from "./usePage.ts";

vi.mock("./api.ts");

/** A contentid of one digit. */
const id = (n: number) => String(n).repeat(32);
const phil = { name: "phil" };
const brian = { name: "brian" };

const POST = item(PHIL, id(1), { ...phil, title: "Proving overnight", text: "In the cold.", tags: ["bread"] });
const REPLY = item(BRIAN, id(2), { ...brian, created: TUESDAY, text: "I am proving mine for a day." });
const SECRET = item(BRIAN, id(3), {
  ...brian,
  text: "Proven in private.",
  private: { to: [{ publicKey: ME, me: true }], leftOut: [] },
});
const VOTE = { ...thread(item(PHIL, id(4), { ...phil, title: "Tea?" })), motion: motion({ title: "Tea?" }) };
const SOUP = message(BRIAN, id(5), { text: "Soup, and proven bread" });
const GROUP = group("7", [person(BRIAN, "brian")], [SOUP]);
const FEED = feed(thread(POST, [thread(REPLY)]), thread(SECRET), VOTE, thread(item(PHIL, id(6), phil)));

async function open(hash = "", change: Parameters<typeof serve>[0] = {}) {
  history.replaceState(null, "", `/${hash}`);
  serve({
    connections: connections([connection(BRIAN, "brian"), connection(PHIL, "phil")]),
    feed: FEED,
    groups: [GROUP],
    ...change,
  });
  const { user } = show(<App />);
  const box = await screen.findByRole<HTMLInputElement>("searchbox", { name: "Search" });
  return { user, box };
}
const results = async () =>
  within(await screen.findByRole("list", { name: "Results" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent);
const opened = () => document.querySelector('main:not([hidden]) [aria-current="true"]');

describe("the box", () => {
  test("typing shows what matches, latest first, and asks the server for nothing more", async () => {
    const { user, box } = await open();
    await screen.findAllByText("Proving overnight");
    await user.type(box, "prov");
    // The messages come last.
    await screen.findByText("4 found");
    const found = await results();
    expect(found).toHaveLength(4);
    expect(found[0]).toMatch(/^Reply · brian · .*I am proving mine for a day\.$/);
    expect(found.find((r) => r.startsWith("Post · phil"))).toContain("Proving overnight");
    expect(found.find((r) => r.startsWith("Message"))).toContain("Private");
    expect(screen.getByText("4 found").closest("[role=status]")).not.toBeNull();
    expect(location.hash).toBe("#/search/prov");
    expect(document.activeElement).toBe(box);
    const asked = () => [api.feed, api.groups].map((get) => vi.mocked(get).mock.calls.length);
    const before = asked();
    await user.type(box, " cold");
    await screen.findByText("1 found");
    expect(asked()).toEqual(before);
    expect(location.hash).toBe(searchPage("prov cold"));
  });

  test("clearing it goes back to the page the user was on", async () => {
    const { user, box } = await open(PAGES.votes);
    await user.type(box, "tea");
    await results();
    await user.clear(box);
    await waitFor(() => expect(location.hash).toBe(PAGES.votes));
    expect(screen.queryByRole("list", { name: "Results" })).toBeNull();
    expect(document.activeElement).toBe(box);
  });

  test("spaces alone search for nothing, and neither does punctuation", async () => {
    const { user, box } = await open();
    await user.type(box, "  ");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(location.hash).toBe("");
    await user.type(box, "?!");
    await screen.findByRole("heading", { name: "Search" });
    expect(screen.queryByText("Nothing found.")).toBeNull();
    expect(screen.queryByRole("list", { name: "Results" })).toBeNull();
  });

  test("it follows the address, and Enter searches at once and goes to the results", async () => {
    const { user, box } = await open(searchPage("soup"));
    expect(box.value).toBe("soup");
    await user.click(screen.getByRole("link", { name: "Posts" }));
    await waitFor(() => expect(box.value).toBe(""));
    await user.type(box, "cold{Enter}");
    expect(location.hash).toBe(searchPage("cold"));
    await results();
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  test("a link pressed before the pause ends is where the user stays", async () => {
    const { user, box } = await open();
    await user.type(box, "soup");
    await user.click(screen.getByRole("link", { name: "Votes" }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(location.hash).toBe(PAGES.votes);
    expect(box.value).toBe("");
  });
});

describe("the slash key", () => {
  test("puts the cursor in the box, and types a slash in a field", async () => {
    const { user, box } = await open();
    await user.keyboard("/");
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("");
    const post = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Post" });
    await user.type(post, "and/or");
    expect(post.value).toBe("and/or");
    expect(document.activeElement).toBe(post);
  });

  test("does nothing with Control, or when it is switched off", async () => {
    const { user, box } = await open(PAGES.preferences);
    await user.keyboard("{Control>}/{/Control}");
    expect(document.activeElement).not.toBe(box);
    const choice = screen.getByRole("checkbox", { name: "Press / to search" });
    await user.click(choice);
    act(() => choice.blur());
    await user.keyboard("/");
    expect(document.activeElement).not.toBe(box);
  });
});

describe("the results", () => {
  test("a kind shows alone, with how many there are of each that has a match", async () => {
    const { user } = await open(searchPage("prov"));
    await results();
    const buttons = within(screen.getByRole("main")).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["All", "Posts 2", "Replies 1", "Messages 1"]);
    expect(buttons[0]!.getAttribute("aria-pressed")).toBe("true");
    await user.click(buttons[2]!);
    expect(await results()).toHaveLength(1);
    expect(screen.getByText("1 found")).toBeDefined();
    expect(buttons[2]!.getAttribute("aria-pressed")).toBe("true");
    await user.click(buttons[0]!);
    expect(await results()).toHaveLength(4);
  });

  test("a private one says so, and what matched is marked", async () => {
    await open(searchPage("proven private"));
    const [found, ...more] = await results();
    expect(more).toEqual([]);
    expect(found).toMatch(/^Post · Private · brian/);
    expect([...document.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Proven", "private"]);
  });

  test("choosing connections at the side leaves what they wrote", async () => {
    const { user } = await open(searchPage("prov"));
    await results();
    await user.click(screen.getByRole("button", { name: "phil" }));
    expect(await results()).toHaveLength(1);
    expect(location.hash).toBe(searchPage("prov"));
    expect(screen.getByText(/^Only what phil wrote\./)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(await results()).toHaveLength(4);
  });

  test("a tag adds itself to the search, once", async () => {
    const { user, box } = await open(searchPage("cold"));
    await results();
    const main = () => within(screen.getByRole("main"));
    await user.click(main().getByRole("link", { name: "#bread" }));
    await waitFor(() => expect(box.value).toBe("cold #bread"));
    expect(await results()).toHaveLength(1);
    expect(main().queryByRole("link", { name: "#bread" })).toBeNull();
  });

  test("with more than 50 it says how many there are", async () => {
    const many = Array.from({ length: 60 }, (_, n) => thread(item(PHIL, `many${n}`, { ...phil, text: "Loaf" })));
    await open(searchPage("loaf"), { feed: feed(...many) });
    expect(await results()).toHaveLength(50);
    expect(screen.getByText("Showing the latest 50 of 60. Add a word to see fewer.")).toBeDefined();
  });

  test("nothing found says so", async () => {
    await open(searchPage("croissant"));
    expect(await screen.findByText("Nothing found.")).toBeDefined();
  });

  test("the posts do not wait for the messages, and nothing is said to be missing before those are read", async () => {
    history.replaceState(null, "", `/${searchPage("soup")}`);
    serve({ feed: FEED });
    let read: (groups: { groups: (typeof GROUP)[] }) => void = () => undefined;
    vi.mocked(api.groups).mockReturnValue(new Promise((resolve) => (read = resolve)));
    show(<App />);
    await screen.findByText("Proven in private.");
    expect(screen.queryByText("Nothing found.")).toBeNull();
    act(() => {
      location.hash = searchPage("cold");
    });
    expect(await results()).toHaveLength(1);
    act(() => {
      location.hash = searchPage("soup");
    });
    await waitFor(() => expect(screen.queryByRole("list", { name: "Results" })).toBeNull());
    act(() => read({ groups: [GROUP] }));
    expect(await results()).toHaveLength(1);
  });

  test("messages that cannot be read are an error, and the posts are searched all the same", async () => {
    history.replaceState(null, "", `/${searchPage("cold")}`);
    serve({ feed: FEED });
    vi.mocked(api.groups).mockRejectedValue(new Error("no groups today"));
    show(<App />);
    expect((await screen.findByRole("alert", {}, { timeout: 5000 })).textContent).toBe("no groups today");
    expect(await results()).toHaveLength(1);
  });
});

test.each([
  ["prov", "prov #bread"],
  ['"proving over', '"proving over" #bread'],
  ["prov #bread", undefined],
  ["#breadmaking ", "#breadmaking #bread"],
])("adding a tag to %j gives %j", (words, added) => {
  expect(withTagAdded(words, "bread")).toBe(added);
});

describe("one item", () => {
  test("pressing a result opens the reply in its thread, marked and with the focus", async () => {
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    const { user, box } = await open(searchPage("mine"));
    await results();
    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "I am proving mine for a day." }));
    await waitFor(() => expect(opened()).not.toBeNull());
    expect(location.hash).toBe(itemPage(`${BRIAN}/${id(2)}`));
    expect(opened()!.textContent).toContain("I am proving mine for a day.");
    expect(opened()!.textContent).not.toContain("Proving overnight");
    expect(document.activeElement).toBe(opened());
    expect(scrolled.mock.contexts).toContain(opened());
    scrolled.mockRestore();
    expect(within(screen.getByRole("main")).getByText("Proving overnight"), "the post it answers").toBeDefined();
    expect(screen.getByRole("link", { name: "Posts" }).getAttribute("aria-current")).toBe("page");
    expect(box.value).toBe("");
  });

  test("the card of a link in a post opens the item that it names, marked and with the focus", async () => {
    const ref = `${PHIL}/${id(1)}`;
    const linking = item(BRIAN, id(8), {
      ...brian,
      text: `Phil explains it:\n\n[the loaf](nntp2:${ref})`,
      links: [{ ref, author: PHIL, ...phil, item: { kind: "post", created: MONDAY, title: "Proving overnight" } }],
    });
    const { user } = await open("", { feed: feed(thread(linking), ...FEED.threads) });
    await user.click(within(await screen.findByTestId("item-card")).getByRole("link", { name: "Proving overnight" }));
    await waitFor(() => expect(opened()?.textContent).toContain("In the cold."));
    expect(location.hash).toBe(itemPage(ref));
    expect(document.activeElement).toBe(opened());
  });

  test.each([
    ["the card of a link", (ref: string) => `Phil explains it:\n\n[the loaf](nntp2:${ref})`, "Proving overnight"],
    ["a link in a sentence", (ref: string) => `Phil explains it in [the loaf](nntp2:${ref}).`, "the loaf"],
  ])("pressing %s again goes to the item again", async (_, text, name) => {
    const ref = `${PHIL}/${id(1)}`;
    const linking = item(BRIAN, id(8), {
      ...brian,
      text: text(ref),
      links: [{ ref, author: PHIL, ...phil, item: { kind: "post", created: MONDAY, title: "Proving overnight" } }],
    });
    const { user, box } = await open("", { feed: feed(thread(linking), ...FEED.threads) });
    const link = await screen.findByRole("link", { name });
    await user.click(link);
    await waitFor(() => expect(document.activeElement).toBe(opened()));
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    onTestFinished(() => scrolled.mockRestore());
    // The user goes elsewhere on the page, and the address stays.
    await user.click(box);
    expect(document.activeElement).toBe(box);
    expect(scrolled).not.toHaveBeenCalled();
    await user.click(link);
    expect(location.hash).toBe(itemPage(ref));
    expect(document.activeElement).toBe(opened());
    expect(scrolled.mock.contexts).toEqual([opened()]);
    // With the keyboard too.
    act(() => link.focus());
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(opened());
    // With Control the browser opens another tab, and this one stays as it is.
    await user.click(box);
    scrolled.mockClear();
    await user.keyboard("{Control>}");
    await user.click(link);
    await user.keyboard("{/Control}");
    expect(scrolled).not.toHaveBeenCalled();
  });

  test("a vote opens among the votes", async () => {
    await open(itemPage(`${PHIL}/${id(4)}`));
    await waitFor(() => expect(opened()?.textContent).toContain("Tea?"));
    expect(screen.getByRole("link", { name: "Votes" }).getAttribute("aria-current")).toBe("page");
  });

  test("a photo is found by its caption, and opens among the photos, whoever is chosen", async () => {
    const loaf = item(PHIL, id(7), { ...phil, tags: ["bread"] });
    const photos = [photo(PHIL, id(7), { item: loaf, caption: "Out of the oven" }), photo(BRIAN, id(8))];
    const { user } = await open(searchPage("oven"), { feed: { ...FEED, photos } });
    const [found, ...more] = await results();
    expect(more).toEqual([]);
    expect(found).toMatch(/^Photo · phil · .*#bread.*Out of the oven$/);
    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "Out of the oven" }));
    await waitFor(() => expect(opened()?.textContent).toContain("Out of the oven"));
    expect(document.activeElement).toBe(opened());
    expect(screen.getByRole("link", { name: "Photo feed" }).getAttribute("aria-current")).toBe("page");
    await user.click(screen.getByRole("button", { name: "brian" }));
    expect(screen.getAllByTestId("photo"), "Phil's, which is open, and Brian's").toHaveLength(2);
  });

  test("a message is found by its tag, which its result shows", async () => {
    const said = message(BRIAN, id(9), { text: "more on #rye", tags: ["rye"] });
    await open(searchPage("#rye"), { groups: [{ ...GROUP, messages: [said] }] });
    const [found, ...more] = await results();
    expect(more).toEqual([]);
    expect(found).toMatch(/^Message · Private · brian · .* · #ryemore on #rye$/);
  });

  test("when the messages cannot be read, it says so and not that nothing was found", async () => {
    history.replaceState(null, "", `/${searchPage("nowhere")}`);
    serve({ connections: connections([connection(PHIL, "phil")]), feed: FEED });
    vi.mocked(api.groups).mockRejectedValue(new Error("the messages are bad"));
    show(<App />);
    await screen.findByText("the messages are bad");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Nothing found.")).toBeNull();
  });

  test("a message opens in its group, and the box there does not take its place", async () => {
    const { user } = await open(groupPage(GROUP.id));
    await screen.findByText("Soup, and proven bread");
    act(() => {
      location.hash = searchPage("soup");
    });
    await results();
    expect(opened()).toBeNull();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "Soup, and proven bread" }));
    await waitFor(() => expect(opened()?.textContent).toContain("Soup, and proven bread"));
    expect(document.activeElement).toBe(opened());
    expect(scrolled.mock.contexts.every((at) => at === opened())).toBe(true);
    scrolled.mockRestore();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeDefined();
  });

  test("it shows also when the connections chosen have no part in its thread", async () => {
    const { user } = await open();
    await screen.findByText("Proven in private.");
    await user.click(screen.getByRole("button", { name: "phil" }));
    expect(screen.getByText("Proven in private.").closest("[hidden]")).not.toBeNull();
    act(() => {
      location.hash = itemPage(`${BRIAN}/${id(3)}`);
    });
    await waitFor(() => expect(opened()?.textContent).toContain("Proven in private."));
    expect(screen.getByText("Proven in private.").closest("[hidden]")).toBeNull();
  });

  test("one that is not here says so, once the feed and the messages are read", async () => {
    await open(itemPage(`${PHIL}/${id(9)}`));
    expect(await screen.findByText(/^This is not here/)).toBeDefined();
    expect(opened()).toBeNull();
  });

  test("one that is removed while it is open leaves the page where it was, with what became of it", async () => {
    const mine = item(ME, id(1), { created: MONDAY, text: "Mine" });
    const { user } = await open(itemPage(`${ME}/${id(1)}`), { feed: feed(thread(mine)) });
    await waitFor(() => expect(opened()).not.toBeNull());
    vi.mocked(api.remove).mockResolvedValue({ ...feed(), sent: "no" });
    vi.mocked(api.feed).mockResolvedValue(feed());
    await user.click(screen.getByRole("button", { name: "Remove" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
    await screen.findByText(/^Removed from your repository/);
    expect(screen.queryByText(/^This is not here/)).toBeNull();
    expect(within(screen.getByRole("main")).getByText("No posts yet.")).toBeDefined();
  });
});
