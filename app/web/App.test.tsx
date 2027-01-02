import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import {
  BRIAN,
  connection,
  connections,
  feed,
  item,
  ME,
  outdated,
  PHIL,
  serve,
  server,
  signed,
  show,
  status,
  thread,
  unready,
  photo,
  unpublished,
} from "./testing.tsx";
import { ghostsPage, itemPage, PAGES, searchPage, tagPage } from "./usePage.ts";

vi.mock("./api.ts");

describe("before you are set up", () => {
  test.each([
    ["no-repo", "Choose a handle"],
    ["no-key", "Set up your key"],
    ["wrong-key", "This is another identity's key"],
    ["no-profile", "Make your profile"],
    ["not-published", "Publish your profile"],
  ] as const)("at %s every page is the profile page, with the first step that is not done", async (stage, step) => {
    serve({ status: unready(stage) });
    show(<App />);
    expect((await screen.findByRole("heading", { level: 2 })).textContent).toBe(step);
    await waitFor(() => expect(location.hash).toBe("#/profile"));
    expect(screen.queryByRole("textbox", { name: "Post" })).toBeNull();
    expect(api.feed, "nothing else is read").not.toHaveBeenCalled();

    // The link to the feed leads back here.
    location.hash = "#/";
    await waitFor(() => expect(location.hash).toBe("#/profile"));
  });

  test("the next step gets the focus when one is done", async () => {
    serve({ status: unready("no-key") });
    const { user } = show(<App />);
    vi.mocked(api.keygen).mockResolvedValue(unready("no-profile"));
    await user.click(await screen.findByRole("button", { name: "Create a new identity" }));
    await screen.findByRole("heading", { name: "Make your profile" });
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  test("a handle being typed outlives a look at the settings", async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<App />);
    await user.type(await screen.findByRole("textbox", { name: "Handle" }), "brianKantor");
    await user.click(screen.getByRole("link", { name: "Settings" }));
    await screen.findByRole("heading", { name: "Settings" });
    expect(screen.queryByRole("textbox", { name: "Handle" }), "one page shows at a time").toBeNull();
    location.hash = PAGES.profile;
    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Handle" })).value).toBe("brianKantor");
  });

  test("a status that cannot be read is an error and no step", async () => {
    serve();
    vi.mocked(api.status).mockRejectedValue(new Error("the key file is bad"));
    show(<App />);
    expect(screen.getByText("Working out who you are…")).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toBe("the key file is bad");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.queryByText("Working out who you are…")).toBeNull();
  });

  test.each([
    ["under a step", undefined],
    ["under an error, which it may put right", new Error("a newer format. Update nntp2, then try again.")],
  ])("an update is on offer %s", async (_, error) => {
    serve({ status: unready("no-repo"), app: outdated() });
    if (error !== undefined) vi.mocked(api.status).mockRejectedValue(error);
    show(<App />);
    expect(await screen.findByRole("button", { name: "Update" })).toBeDefined();
    expect(screen.getByRole("main").contains(screen.getByTestId("update"))).toBe(true);
  });

  test("it says when the code changed under the server", async () => {
    serve({ status: unready("no-repo"), server: server({ stale: true }) });
    show(<App />);
    expect(await screen.findByText(/has changed since this app started/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Restart" })).toBeDefined();
  });
});

const GEAR = "Profile, hosting and settings";

describe("once you are", () => {
  async function open(change: Parameters<typeof serve>[0] = {}) {
    serve(change);
    const { user } = show(<App />);
    const me = await screen.findByRole("button", { name: /^facetcounter-test/ });
    /** Opens the menu under the gear and presses the link `name` in it. */
    const toPage = async (name: string) => {
      await user.click(screen.getByRole("button", { name: GEAR }));
      await user.click(await screen.findByRole("link", { name }));
    };
    return { user, me, toPage, post: screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Post" }) };
  }

  test("the feed is the first page, and a post being written outlives a look at the profile", async () => {
    const { user, toPage, post } = await open();
    await user.type(post, "Half a thou");
    await toPage("Profile");
    expect(await screen.findByText(ME)).toBeDefined();
    expect(screen.queryByRole("textbox", { name: "Post" }), "the feed is hidden").toBeNull();
    expect(screen.queryByRole("group", { name: "Where you publish" }), "that has a page of its own").toBeNull();

    await user.click(screen.getByRole("link", { name: "Close profile" }));
    await waitFor(() => expect(screen.queryByText(ME)).toBeNull());
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Post" }).value).toBe("Half a thou");
  });

  test("the page of connections opens from the top, and what is typed there outlives a look at the feed", async () => {
    const { user } = await open({ connections: connections([connection(BRIAN, "brian")]) });
    const link = screen.getByRole("link", { name: "Connections" });
    expect(link.getAttribute("aria-current")).toBeNull();
    await user.click(link);
    const box = await screen.findByRole("textbox", { name: "Location" });
    expect(link.getAttribute("aria-current")).toBe("page");
    await user.type(box, "https://example.com/a");
    location.hash = "#/";
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Location" })).toBeNull());
    await user.click(link);
    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Location" })).value).toBe(
      "https://example.com/a",
    );
  });

  test("the links at the side open the form, and test the connection they are beside", async () => {
    const { user } = await open({ connections: connections([connection(BRIAN, "brian", { unreachable: true })]) });
    await user.click(screen.getByRole("link", { name: "Add connection" }));
    const box = await screen.findByRole("textbox", { name: "GitHub handle" });
    expect(document.activeElement).toBe(box);
    expect(location.hash).toBe("#/connections");
    expect(api.troubleshoot, "opening the page tests nobody").not.toHaveBeenCalled();

    vi.mocked(api.troubleshoot).mockResolvedValue({ location: "https://github.com/brian/nntp2.git", checks: [] });
    for (const times of [1, 2]) {
      await user.click(await screen.findByRole("link", { name: "Troubleshoot brian" }));
      await waitFor(() => expect(api.troubleshoot).toHaveBeenCalledTimes(times));
      expect(api.troubleshoot).toHaveBeenLastCalledWith(BRIAN);
      expect(document.activeElement).toBe(screen.getByRole("rowheader", { name: "brian" }));
      expect(location.hash, "a reload does not test again").toBe("#/connections");
      await screen.findByText("Nothing stops a fetch.");
    }
  });

  test("choosing a connection shows the feed with their threads, and a new post shows them all", async () => {
    const all = [thread(item(BRIAN, "theirs")), thread(item(PHIL, "other"))];
    const { user, toPage, post } = await open({
      connections: connections([connection(BRIAN, "brian"), connection(PHIL, "phil")]),
      feed: feed(...all),
    });
    await toPage("Profile");
    await screen.findByText(ME);
    await user.click(await screen.findByRole("button", { name: "brian" }));
    await waitFor(() => expect(location.hash).toBe("#/"));
    expect(await screen.findByText("The text of theirs")).toBeDefined();
    const isShown = (text: string) => screen.getByText(text).closest("[hidden]") === null;
    expect(isShown("The text of theirs")).toBe(true);
    expect(isShown("The text of other")).toBe(false);

    vi.mocked(api.post).mockResolvedValue(signed(thread(item(ME, "new")), ...all));
    await user.type(post, "Hi");
    await user.click(within(screen.getByTestId("compose")).getByRole("button", { name: "Post" }));
    expect(await screen.findByText("The text of new")).toBeDefined();
    expect(isShown("The text of other")).toBe(true);
  });

  test("the header has the way home, the search, the tags, you and the gear, and nothing else", async () => {
    const { user, me } = await open();
    const header = within(screen.getByRole("banner"));
    const links = () => header.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links()).toEqual(["#/", PAGES.tags]);
    expect(header.getByRole("searchbox", { name: "Search" })).toBeDefined();
    expect(header.queryByRole("navigation")).toBeNull();
    expect(header.getAllByRole("button")).toEqual([me, header.getByRole("button", { name: GEAR })]);

    await user.click(header.getByRole("button", { name: GEAR }));
    expect(links()).toEqual(["#/", PAGES.tags, PAGES.profile, PAGES.hosting, PAGES.preferences]);
    expect(header.getAllByRole("link").map((a) => a.textContent)).toEqual([
      "nntp2",
      "Tags",
      "Profile",
      "Publishing and hosting",
      "Settings",
    ]);
  });

  test("the gear opens a menu, which closes when a page is chosen and marks the one that is open", async () => {
    const { user, toPage } = await open();
    const gear = screen.getByRole("button", { name: GEAR });
    expect(gear.dataset["open"]).toBeUndefined();
    await toPage("Publishing and hosting");
    await waitFor(() => expect(location.hash).toBe(PAGES.hosting));
    expect(screen.queryByRole("link", { name: "Profile" }), "the menu is closed").toBeNull();
    expect(await screen.findByRole("tab", { name: "Where you publish" })).toBeDefined();
    const bar = screen.getByRole("navigation", { name: "Publishing and hosting" });
    const under = bar.compareDocumentPosition(screen.getByRole("tablist")) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(under, "the tabs are below the link that closes the page").toBeTruthy();
    expect(gear.dataset["open"], "a line is under the gear").toBe("true");

    await user.click(gear);
    const current = () =>
      screen
        .getAllByRole("link")
        .filter((a) => a.getAttribute("aria-current") === "page")
        .map((a) => a.textContent);
    expect(current()).toEqual(["Publishing and hosting"]);
  });

  test("your name opens the copy of your connection line, and nothing else", async () => {
    const { user, me } = await open();
    await user.click(me);
    expect(location.hash, "it opens no page").toBe("");
    await user.click(await screen.findByRole("button", { name: "Copy connection string" }));
    expect(await screen.findByText(/^Copied\./)).toBeDefined();
    expect(await navigator.clipboard.readText()).toMatch(/^connection: /);
  });

  test("with no public address your name says so, and links to the profile, which says why", async () => {
    const { user, me } = await open({ status: status({ unreadableOrigin: "git@gitlab.com:a/b.git" }) });
    await user.click(me);
    expect(screen.queryByRole("button", { name: "Copy connection string" })).toBeNull();
    await user.click(await screen.findByRole("link", { name: "Your profile" }));
    await waitFor(() => expect(location.hash).toBe(PAGES.profile));
    expect(screen.queryByRole("link", { name: "Your profile" }), "the menu is closed").toBeNull();
  });

  test("fetching is over the connections, and publishing over the tabs, which are over the page", async () => {
    const changes = [{ path: "items/1", kind: "new", what: "your post", private: false }] as const;
    await open({ publish: unpublished({ changes }) });
    const side = screen.getByRole("complementary", { name: "Connections" });
    const publish = await screen.findByRole("button", { name: "Publish" });
    const main = screen.getByRole("main");
    const column = main.parentElement!;
    const fetch = screen.getByRole("button", { name: "Fetch" });
    expect(side.contains(fetch)).toBe(true);
    expect(column.contains(fetch)).toBe(false);
    const inOrder = [
      fetch,
      within(side).getByRole("heading", { name: "Connections" }),
      publish,
      screen.getByRole("button", { name: "Fetch and publish" }),
      screen.getByRole("navigation"),
      main,
    ];
    const isBefore = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    for (const [i, next] of inOrder.slice(1).entries()) expect(isBefore(inOrder[i]!, next)).toBe(true);
    for (const e of inOrder.slice(2, 5)) expect(column.contains(e)).toBe(true);
  });

  test("the row of tabs scrolls to the one that is open, when they do not all fit", async () => {
    const sizes = { offsetLeft: 300, offsetWidth: 100, clientWidth: 200 };
    for (const [name, value] of Object.entries(sizes)) {
      vi.spyOn(HTMLElement.prototype, name as "offsetLeft", "get").mockReturnValue(value);
    }
    await open();
    expect(screen.getByRole("navigation").scrollLeft, "it is in the middle").toBe(250);
    vi.restoreAllMocks();
  });

  test("the tabs have a link to each page, and mark the one that is open", async () => {
    const { user, toPage } = await open();
    const nav = within(screen.getByRole("navigation"));
    const links = nav.getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["Posts", "Votes", "Messages", "Photo feed", "Offers", "Events"]);
    const current = () => links.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent);
    expect(current()).toEqual(["Posts"]);
    await user.click(nav.getByRole("link", { name: "Votes" }));
    await waitFor(() => expect(current()).toEqual(["Votes"]));
    await toPage("Settings");
    await waitFor(() => expect(screen.queryByRole("link", { name: "Votes" })).toBeNull());
  });

  test.each([
    ["Profile", "Close profile"],
    ["Publishing and hosting", "Close publishing and hosting"],
    ["Settings", "Close settings"],
  ])("%s has a way back to the page before it in the place of the tabs", async (name, close) => {
    const { user, toPage } = await open();
    await user.click(screen.getByRole("link", { name: "Votes" }));
    await toPage(name);
    await user.click(await screen.findByRole("link", { name: close }));
    await waitFor(() => expect(location.hash).toBe(PAGES.votes));
    expect((await screen.findByRole("link", { name: "Votes" })).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: close })).toBeNull();
  });

  test("the connections have the same way back, also after a look at another of those pages", async () => {
    const { user, toPage } = await open();
    await user.click(screen.getByRole("link", { name: "Votes" }));
    await user.click(screen.getByRole("link", { name: "Connections" }));
    expect(await screen.findByRole("link", { name: "Close connections" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Votes" }), "the tabs are gone").toBeNull();
    await toPage("Settings");
    await user.click(await screen.findByRole("link", { name: "Close settings" }));
    await waitFor(() => expect(location.hash, "not the connections, which are closed with it").toBe(PAGES.votes));
  });

  test("the photos are a page of their own, with a tag in its address, and choosing a connection stays on it", async () => {
    const tagged = photo(BRIAN, "loaves", {
      item: item(BRIAN, "loaves", { name: "brian", tags: ["bread"], files: [] }),
      caption: "Proving #bread",
    });
    const { user } = await open({
      connections: connections([connection(BRIAN, "brian"), connection(PHIL, "phil")]),
      feed: { ...feed(thread(item(PHIL, "a-post"))), photos: [tagged, photo(PHIL, "rack")] },
    });
    const tab = () => within(screen.getByRole("navigation")).getByRole("link", { name: "Photo feed" });
    expect(tab().className, "it looks as the others do until it is open").toBe("");
    await user.click(tab());
    await screen.findByRole("heading", { name: "Photo feed" });
    expect(tab().className).toBe("photos-page");
    expect(location.hash).toBe("#/photos");
    expect(screen.getAllByTestId("photo")).toHaveLength(2);
    expect(screen.getByText("The text of a-post").closest("main")!.hidden, "no post is among them").toBe(true);

    await user.click(screen.getByRole("link", { name: "#bread" }));
    await waitFor(() => expect(location.hash).toBe("#/photos/bread"));
    await waitFor(() => expect(screen.getAllByTestId("photo")).toHaveLength(1));
    expect(tab().getAttribute("aria-current")).toBe("page");

    await user.click(screen.getByRole("link", { name: "Show all" }));
    await waitFor(() => expect(screen.getAllByTestId("photo")).toHaveLength(2));
    await user.click(await screen.findByRole("button", { name: "phil" }));
    await waitFor(() => expect(screen.getAllByTestId("photo")).toHaveLength(1));
    expect(location.hash, "it does not go to the posts").toBe("#/photos");
    expect(screen.getByText("The caption of rack")).toBeDefined();
  });

  test("there is no way to sign in to choose", async () => {
    await open();
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("button", { name: GEAR })).toBeDefined();
    expect(header.queryByRole("radio")).toBeNull();
  });

  test("the first button goes past the header and the connections, to the page that shows", async () => {
    const { user, toPage } = await open();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Skip to the content" }));
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("main"));
    await toPage("Profile");
    await screen.findByText(ME);
    await user.click(screen.getByRole("button", { name: "Skip to the content" }));
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(within(screen.getByRole("main")).getByText(ME)).toBeDefined();
    expect(location.hash, "the page is the same one").toBe("#/profile");
  });

  test("the branch is named when it is not the default one", async () => {
    await open({ status: status({ branch: "try-1" }) });
    expect(screen.getByText("branch try-1")).toBeDefined();
  });

  test("the version is at the side, and every page says when the code changed under the server", async () => {
    const { toPage } = await open({ app: outdated(), server: server({ stale: true }) });
    const box = await screen.findByTestId("update");
    expect(await within(box).findByText(/has changed since this app started/)).toBeDefined();
    expect(within(box).queryByText("A new version of nntp2 is available"), "a restart comes first").toBeNull();
    expect(screen.getByRole("main").contains(box)).toBe(false);
    await toPage("Profile");
    await screen.findByText(ME);
    expect(screen.getByText(/has changed since this app started/)).toBeDefined();
  });

  test("a server that runs what is on disk is not worth a word", async () => {
    await open();
    await waitFor(() => expect(api.server).toHaveBeenCalled());
    await vi.mocked(api.server).mock.results[0]!.value;
    expect(screen.queryByText(/has changed since/)).toBeNull();
  });

  test("a status that cannot be read any more is an error on every page", async () => {
    await open();
    vi.mocked(api.status).mockRejectedValue(new Error("the key file is bad"));
    // Coming back to the page reads everything again.
    fireEvent.focus(window);
    const main = () => document.querySelector<HTMLElement>("main:not([hidden])")!;
    const said = () =>
      within(main())
        .queryAllByRole("alert")
        .map((alert) => alert.textContent);
    await waitFor(() => expect(said(), "feed").toContain("the key file is bad"));
    const pages = {
      ...PAGES,
      tag: tagPage("bread"),
      search: searchPage("bread"),
      item: itemPage(`${PHIL}/${"1".repeat(32)}`),
      ghosts: ghostsPage(PHIL),
    };
    // The feed is the one that is open now.
    for (const [name, page] of Object.entries(pages).filter(([, page]) => page !== PAGES.feed)) {
      const before = main();
      location.hash = page;
      await waitFor(() => expect(main(), `${name} opens`).not.toBe(before));
      await waitFor(() => expect(said(), name).toContain("the key file is bad"));
    }
  });

  test("the default branch is not worth a word", async () => {
    await open();
    expect(screen.queryByText(/^branch/)).toBeNull();
  });
});

test("fetches by itself while the page is open and at once is chosen", async () => {
  vi.useFakeTimers();
  try {
    serve({ status: status({ publishes: "at-once" }) });
    vi.mocked(api.refresh).mockClear().mockResolvedValue(connections());
    show(<App />);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.refresh).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
