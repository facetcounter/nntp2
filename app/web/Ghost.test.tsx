/** The ghost beside a name, the check under a post, and the page of ghosts. */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Feed as FeedState, GhostView, StandInView, ThreadView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { checkResult } from "./CheckGhosts.tsx";
import { day, when } from "./common.tsx";
import { ghostMarkLabel, LISTED, nameOfGhost } from "./Ghost.tsx";
import { shortKey } from "./names.ts";
import { QUESTIONS } from "./useAskFirst.ts";
import { answersInWords, connectedSince } from "./GhostPage.tsx";
import {
  BRIAN,
  connection,
  connections,
  feed,
  ghost,
  ghosts,
  item,
  ME,
  MONDAY,
  PHIL,
  prefer,
  serve,
  show,
  thread,
  TUESDAY,
  isBusy,
} from "./testing.tsx";
import { ghostsPage } from "./usePage.ts";

vi.mock("./api.ts");

const ANOTHER = "d".repeat(64);
const POST = `${PHIL}/post`;
const followed = { publicKey: PHIL, name: "phil", handle: "brianKantor", alias: "brian" };
const post = item(PHIL, "post", { name: "phil" });
const reply = item(BRIAN, "reply", { ghost: true, followed });
const plain = feed(thread(post), thread(item(ME, "mine")));
const checked: FeedState = {
  ...feed(thread(post, [thread(reply)]), thread(item(ME, "mine"))),
  checks: { [POST]: { of: 2, failed: 0, replies: 1 } },
};

/** The app of someone who follows Phil, and knows already what reading a ghost tells. */
async function open(change: Parameters<typeof serve>[0] = {}) {
  serve({ connections: connections([connection(PHIL, "phil")]), feed: plain, ...change });
  const shown = show(<App />);
  await screen.findByRole("button", { name: "phil" });
  await screen.findByText("The text of post");
  return shown;
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  prefer(QUESTIONS.ghosts.key, "told");
  vi.mocked(api.ghostProgress).mockResolvedValue({ checked: 0, of: 0 });
  vi.mocked(api.checkGhosts).mockReset();
  vi.mocked(api.findGhost).mockReset();
  vi.mocked(api.previewGhost).mockReset();
});

describe("the ghost beside a name", () => {
  test("says how many people the last fetch answered, in the left column only", async () => {
    await open({ feed: { ...plain, ghosts: { [PHIL]: { latest: 3 } } } });
    const marks = screen.getAllByRole("button", {
      name: "phil answered 3 people you do not follow in the last fetch that brought something",
    });
    expect(marks.map((m) => m.textContent)).toEqual(["3"]);
    expect(within(screen.getByTestId("connection-row")).getAllByRole("button")).toContain(marks[0]);
    for (const mark of marks) expect(mark.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
  });

  test("opens a list of the first few of their ghosts, under a link to all of them", async () => {
    const many = ["1", "2", "3", "4", "5"].map((n) => ghost(n.repeat(64)));
    const { user } = await open({
      feed: { ...plain, ghosts: { [PHIL]: { latest: 0 } } },
      ghosts: ghosts(
        ghost(BRIAN, { line: { type: "pull", location: "https://example.com/brian.git", handle: "brianKantor" } }),
        ...many,
      ),
    });
    expect(api.ghosts, "nothing is read before it is asked for").not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "phil answers people you do not follow" }));
    const all = await screen.findByRole("link", { name: "All ghosts" });
    const list = within(all.parentElement!);
    await list.findByRole("link", { name: "brianKantor" });
    expect(list.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      ghostsPage(PHIL),
      ghostsPage(PHIL, BRIAN),
      ...many.slice(0, LISTED - 1).map((g) => ghostsPage(PHIL, g.publicKey)),
    ]);
  });

  test("is empty when the last fetch brought none, and not there when they answer nobody", async () => {
    const { unmount } = await open({ feed: { ...plain, ghosts: { [PHIL]: { latest: 0 } } } });
    const [mark] = screen.getAllByRole("button", { name: "phil answers people you do not follow" });
    expect(mark!.textContent).toBe("");
    unmount();
    await open();
    expect(screen.queryByRole("button", { name: /you do not follow/ })).toBeNull();
  });

  test("its words for one person", () => {
    expect(ghostMarkLabel("phil", 1)).toBe(
      "phil answered 1 person you do not follow in the last fetch that brought something",
    );
  });
});

describe("checking a post", () => {
  test("is offered on a connection's public post, and on nothing else", async () => {
    const secret = item(PHIL, "secret", { private: { to: [], leftOut: [] } });
    await open({ feed: feed(thread(post, [thread(item(PHIL, "below"))]), thread(secret), thread(item(ME, "mine"))) });
    expect(screen.getAllByRole("button", { name: "Check for ghosts" })).toHaveLength(1);
  });

  test("says how far it is, shows what it found, and hides it again", async () => {
    let finish!: (found: FeedState) => void;
    vi.mocked(api.checkGhosts).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    vi.mocked(api.ghostProgress).mockResolvedValue({ checked: 4, of: 11 });
    const { user } = await open();
    await user.click(button("Check for ghosts"));
    const doing = await screen.findByRole("button", { name: "Checked 4 of 11" });
    expect(api.checkGhosts).toHaveBeenCalledWith(POST);
    await user.click(doing);
    expect(api.checkGhosts, "pressing it again does nothing").toHaveBeenCalledTimes(1);

    vi.mocked(api.feed).mockResolvedValue(checked);
    finish(checked);
    const found = await screen.findByText("The text of reply");
    const entry = within(found.closest("li")!);
    expect(entry.getByText("brianKantor, as phil follows them")).toBeDefined();
    expect(found.closest(".by-ghost")!.textContent).toMatch(/^ghost brianKantor, as phil follows them/);
    expect(
      entry.getByRole("link", { name: "Add connection: brianKantor, as phil follows them" }).getAttribute("href"),
    ).toBe(ghostsPage(PHIL, BRIAN));
    expect(entry.getByRole("button", { name: "Reply" })).toBeDefined();
    expect(screen.getByText("Replies from ghosts: 1.")).toBeDefined();

    vi.mocked(api.hideGhosts).mockResolvedValue(plain);
    vi.mocked(api.feed).mockResolvedValue(plain);
    await user.click(button("Hide ghosts"));
    await waitFor(() => expect(screen.queryByText("The text of reply")).toBeNull());
    expect(api.hideGhosts).toHaveBeenCalledWith(POST);
    expect(screen.queryByRole("button", { name: "Hide ghosts" })).toBeNull();
    expect(document.activeElement, "the focus goes to the top of the page").toBe(
      document.querySelector("main:not([hidden]) h2"),
    );
  });

  test("says who learns of it until it is told not to, and no reads nothing", async () => {
    prefer(QUESTIONS.ghosts.key, null);
    vi.mocked(api.checkGhosts).mockResolvedValue(checked);
    const { user } = await open();
    await user.click(button("Check for ghosts"));
    expect(screen.getByRole("dialog").textContent).toMatch(/Whoever hosts one, such as GitHub, can see/);
    await user.click(button("Cancel"));
    expect(api.checkGhosts).not.toHaveBeenCalled();
    await user.click(button("Check for ghosts"));
    await user.click(button("Read them"));
    await waitFor(() => expect(api.checkGhosts).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(isBusy(button("Check for ghosts"))).toBe(false));
    await user.click(button("Check for ghosts"));
    expect(screen.getByRole("checkbox", { name: "Don't show this again" })).toHaveProperty("checked", false);
    await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
    expect(screen.getByRole("dialog").textContent).toMatch(/You can turn this back on under "Settings"/);
    await user.click(button("Read them"));
    await waitFor(() => expect(api.checkGhosts).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(isBusy(button("Check for ghosts"))).toBe(false));
    await user.click(button("Check for ghosts"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(api.checkGhosts).toHaveBeenCalledTimes(3));
  });

  test("links to why some could not be read", async () => {
    await open({ feed: { ...checked, checks: { [POST]: { of: 11, failed: 2, replies: 0 } } } });
    expect(screen.getByText("No replies from ghosts. 2 of 11 repositories could not be read.")).toBeDefined();
    expect(screen.getByRole("link", { name: /See why/ }).getAttribute("href")).toBe(ghostsPage(PHIL));
  });

  test("with nobody to check", () => {
    expect(checkResult("phil", { of: 0, failed: 0, replies: 0 })).toBe("phil follows nobody whom you do not.");
  });
});

describe("a stand-in for a missing reply of a ghost's", () => {
  const ref = `${BRIAN}/reply`;
  const answer = thread(item(PHIL, "answer", { name: "phil" }));
  const standIn = (ghost: Partial<StandInView> = {}): ThreadView => ({
    missing: { ref, author: BRIAN, ghost: { followed, located: true, earlier: true, ...ghost } },
    replies: [answer],
    reactions: [],
  });
  const standing = (ghost: Partial<StandInView> = {}) => feed(thread(post, [standIn(ghost)]));
  const found = feed(thread(post, [thread({ ...reply, key: `${ref}/1` }, [answer])]));

  test("says whose it is, that earlier replies may be missing, and which reply it looks for", async () => {
    await open({ feed: standing() });
    const entry = within(screen.getByText(/^A reply by someone you do not follow/).closest("li")!);
    expect(entry.getByText("Earlier replies may be missing.")).toBeDefined();
    expect(screen.getByText(/^A reply by someone you do not follow/).textContent).toBe(
      "A reply by someone you do not follow: ghost brianKantor, as phil follows them Add…",
    );
    expect(
      entry.getByRole("link", { name: "Add connection: brianKantor, as phil follows them" }).getAttribute("href"),
    ).toBe(ghostsPage(PHIL, BRIAN));
    expect(
      entry.getByRole("button", { name: "Look for it: the reply by brianKantor, as phil follows them" }),
    ).toBeDefined();
    expect(entry.getByText("This may read the repositories of several people.")).toBeDefined();
    expect(entry.getByText("The text of answer")).toBeDefined();
  });

  test("has no button when nobody says where its author publishes, and says why the last lookup found nothing", async () => {
    await open({
      feed: standing({ located: false, problem: "It is not in their repository. They may have removed it." }),
    });
    expect(screen.queryByRole("button", { name: /^Look for it/ })).toBeNull();
    expect(screen.getByText("None of your connections says where they publish.")).toBeDefined();
    expect(screen.getByText("It is not in their repository. They may have removed it.")).toBeDefined();
  });

  test("puts what it found in its place, reads out the result, and keeps the focus in the thread", async () => {
    vi.mocked(api.findGhost).mockResolvedValue(found);
    const { user } = await open({ feed: standing() });
    vi.mocked(api.feed).mockResolvedValue(found);
    await user.click(screen.getByRole("button", { name: /^Look for it/ }));
    expect(api.findGhost).toHaveBeenCalledWith(ref);
    const shown = await screen.findByText("The text of reply");
    const entry = shown.closest("li")!;
    // The item's acknowledgements have a place to speak too, so this finds the thread's by what it says.
    expect(
      within(entry).getByText("The reply was found, and is in its place.").closest('[role="status"]'),
    ).not.toBeNull();
    expect(entry.contains(document.activeElement)).toBe(true);
    expect(within(entry).getByText("The text of answer")).toBeDefined();

    vi.mocked(api.hideGhosts).mockResolvedValue(standing());
    vi.mocked(api.feed).mockResolvedValue(standing());
    await user.click(button("Hide ghosts"));
    expect(await screen.findByRole("button", { name: /^Look for it/ })).toBeDefined();
    expect(screen.queryByText("The reply was found, and is in its place."), "it is not in its place now").toBeNull();
  });

  test("says when it found nothing, and the button keeps the focus", async () => {
    const problem = "It is not in their repository. They may have removed it.";
    vi.mocked(api.findGhost).mockResolvedValue(standing({ problem }));
    const { user } = await open({ feed: standing() });
    vi.mocked(api.feed).mockResolvedValue(standing({ problem }));
    const look = screen.getByRole("button", { name: /^Look for it/ });
    await user.click(look);
    const said = `The reply was not found. ${problem}`;
    await waitFor(() => expect(screen.getAllByRole("status").some((s) => s.textContent === said)).toBe(true));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Look for it/ }));
  });

  test("says first who learns of it", async () => {
    prefer(QUESTIONS.ghosts.key, null);
    const { user } = await open({ feed: standing() });
    await user.click(screen.getByRole("button", { name: /^Look for it/ }));
    expect(screen.getByRole("dialog", { name: "Read people you do not follow?" })).toBeDefined();
    await user.click(button("Cancel"));
    expect(api.findGhost).not.toHaveBeenCalled();
  });
});

describe("a ghost's missing post at the top of a thread", () => {
  const ref = `${BRIAN}/lunch`;
  const mine = thread(item(ME, "answer"));
  const problem = "It is not in their repository. They may have removed it.";
  const topped = (ghost: Partial<StandInView> = {}): FeedState =>
    feed(thread(post), {
      missing: { ref, author: BRIAN, ghost: { followed, located: true, earlier: false, top: true, ...ghost } },
      replies: [mine],
      reactions: [],
    });
  const lunch = item(BRIAN, "lunch", { ghost: true, followed });
  const found = feed(thread(post), thread(lunch, [mine]));
  const look = () => screen.getByRole("button", { name: "Look for it: what brianKantor, as phil follows them wrote" });

  test("says whose it is, and not that it is a reply or that earlier ones are missing", async () => {
    await open({ feed: topped() });
    expect(screen.getByText(/^Something by someone you do not follow/).textContent).toBe(
      "Something by someone you do not follow: ghost brianKantor, as phil follows them Add…",
    );
    expect(screen.queryByText("Earlier replies may be missing.")).toBeNull();
    expect(look()).toBeDefined();
    expect(screen.queryByRole("button", { name: "Hide ghosts" })).toBeNull();
  });

  test("is in its place once found, with the focus and the result, and can be hidden again", async () => {
    vi.mocked(api.findGhost).mockResolvedValue(found);
    vi.mocked(api.hideGhosts).mockResolvedValue(topped());
    const { user } = await open({ feed: topped() });
    vi.mocked(api.feed).mockResolvedValue(found);
    await user.click(look());
    expect(api.findGhost).toHaveBeenCalledWith(ref);
    const entry = (await screen.findByText("The text of lunch")).closest("li")!;
    expect(within(entry).getByText("The post was found, and is in its place.")).toBeDefined();
    expect(entry.contains(document.activeElement)).toBe(true);
    vi.mocked(api.feed).mockResolvedValue(topped());
    await user.click(button("Hide ghosts"));
    expect(api.hideGhosts).toHaveBeenCalledWith(ref);
    expect(await screen.findByText(/^Something by someone you do not follow/)).toBeDefined();
    expect(screen.queryByText("The post was found, and is in its place."), "it is not in its place now").toBeNull();
  });

  test("says when it was not found", async () => {
    vi.mocked(api.findGhost).mockResolvedValue(topped({ problem }));
    const { user } = await open({ feed: topped() });
    vi.mocked(api.feed).mockResolvedValue(topped({ problem }));
    await user.click(look());
    const said = `It was not found. ${problem}`;
    await waitFor(() => expect(screen.getAllByRole("status").some((s) => s.textContent === said)).toBe(true));
  });

  test("has Hide ghosts when a lookup found something under it", async () => {
    const above = topped({ problem });
    const under = { ...above.threads[1]!, replies: [thread(reply, [mine])] };
    vi.mocked(api.hideGhosts).mockResolvedValue(topped());
    const { user } = await open({ feed: { ...above, threads: [above.threads[0]!, under] } });
    await user.click(button("Hide ghosts"));
    expect(api.hideGhosts).toHaveBeenCalledWith(ref);
  });
});

describe("an item of a ghost's", () => {
  test("shows an image by its description alone", async () => {
    const name = `${"0".repeat(64)}.png`;
    const image = { ...reply, text: `![A cat](files/${name})`, files: [name] };
    const { container } = await open({ feed: { ...checked, threads: [thread(post, [thread(image)])] } });
    expect(screen.getByText("[image: A cat]")).toBeDefined();
    expect(container.querySelector(".by-ghost img")).toBeNull();
  });

  test("has the name that a connection gives them, or the start of their key", () => {
    expect(nameOfGhost(undefined)).toBeUndefined();
    expect(nameOfGhost({ publicKey: PHIL })).toBeUndefined();
    expect(nameOfGhost({ publicKey: PHIL, alias: "b" })).toBe("b, as cccccccc…cccc follows them");
  });
});

describe("the page", () => {
  const brian: GhostView = ghost(BRIAN, {
    line: {
      type: "pull",
      location: "https://example.com/brian.git",
      handle: "brianKantor",
      alias: "brian",
      trust: 4,
      since: MONDAY,
    },
    others: [{ publicKey: ANOTHER, name: "another", handle: "phil", trust: 1 }],
    answered: { count: 2, first: MONDAY, latest: TUESDAY },
    answers: { count: 1, first: MONDAY, latest: MONDAY },
    threads: [
      { missing: { ref: `${BRIAN}/gone`, author: BRIAN }, replies: [thread(item(PHIL, "answer"))], reactions: [] },
    ],
  });

  /** Opens the page, and gives the section of each ghost. */
  async function visit(address: string, ...list: GhostView[]) {
    const shown = await open({ ghosts: ghosts(...list) });
    location.hash = address;
    await waitFor(() => expect(screen.queryAllByTestId("ghost")).toHaveLength(list.length));
    return { ...shown, sections: screen.queryAllByTestId("ghost").map((s) => within(s)) };
  }

  test("has the focus on its heading, and says what is known, with each name said to be a connection's", async () => {
    const { user, sections } = await visit(ghostsPage(PHIL), brian, ghost(ANOTHER, { located: false }));
    const heading = await screen.findByRole("heading", { name: "People phil answers or follows that you do not" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    const [first, second] = sections;
    expect(first!.getByRole("heading", { level: 3 }).textContent).toBe("brianKantor");
    expect(first!.queryByText(/calls them/), "what a connection calls them is not said").toBeNull();
    expect(first!.getByRole("heading", { name: "Mutual connections" })).toBeDefined();
    expect(first!.getAllByTestId("mutual").map((m) => m.textContent)).toEqual([
      `phil${connectedSince(MONDAY)}phil knows them well.phil answered them 2 times, between ${when(MONDAY)} and ${when(TUESDAY)}.They answered phil 1 time, on ${when(MONDAY)}.`,
      "anotheranother knows them slightly.",
    ]);
    expect(within(first!.getAllByTestId("mutual")[0]!).getAllByRole("listitem")).toHaveLength(3);
    expect(first!.getByText(shortKey(BRIAN))).toBeDefined();
    expect(first!.queryByText(BRIAN), "the whole key shows when it is asked for").toBeNull();
    await user.click(first!.getByRole("button", { name: "Show the whole public key" }));
    expect(first!.getByText(BRIAN)).toBeDefined();
    expect(first!.getByRole("button", { name: "Copy public key" }).textContent).toBe("Copy");
    expect(second!.getByRole("heading", { level: 3 }).textContent).toBe(shortKey(ANOTHER));
    expect(second!.queryByRole("button", { name: "Connect" }), "nobody says where they are").toBeNull();
    for (const text of ["https://example.com/brian.git", "pull"]) {
      expect(first!.getByText(text)).toBeDefined();
    }
    expect(second!.getByTestId("mutual").textContent).toBe("philDoes not follow them");
    expect(second!.getByText("None of your connections says where they publish.")).toBeDefined();
    expect(second!.queryByRole("button", { name: /Preview/ })).toBeNull();
    expect(second!.queryByRole("button", { name: /answers/ })).toBeNull();

    expect(screen.queryByText("The text of answer")).toBeNull();
    await user.click(first!.getByRole("button", { name: "Show phil's answers" }));
    expect(first!.getByText("The text of answer")).toBeDefined();
  });

  test("a link to one ghost shows that one alone, with the focus, and a way to all of them", async () => {
    const { user } = await open({ ghosts: ghosts(ghost(ANOTHER), brian) });
    location.hash = ghostsPage(PHIL, BRIAN);
    const heading = await screen.findByRole("heading", { name: "brianKantor" });
    expect(screen.getAllByTestId("ghost")).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await user.click(screen.getByRole("link", { name: "Show all 2 people" }));
    await waitFor(() => expect(screen.getAllByTestId("ghost")).toHaveLength(2));
    expect(screen.queryByRole("link", { name: /^Show all/ })).toBeNull();
  });

  test("Connect opens the form with their key and where they publish, as the connection says", async () => {
    const { user, sections } = await visit(ghostsPage(PHIL), brian);
    await user.click(sections[0]!.getByRole("button", { name: "Connect" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add connection" }));
    const line = dialog
      .getAllByRole<HTMLInputElement>("textbox")
      .map((box) => box.value)
      .join(" ");
    expect(line).toContain(BRIAN);
    expect(line).toContain("https://example.com/brian.git");
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("someone who was added is no ghost any more, and the focus goes to the top of the page", async () => {
    const { user, sections } = await visit(ghostsPage(PHIL), brian);
    await user.click(sections[0]!.getByRole("button", { name: "Connect" }));
    vi.mocked(api.connect).mockResolvedValue(connections([connection(PHIL, "phil")]));
    vi.mocked(api.ghosts).mockResolvedValue(ghosts());
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add and publish" }));
    await waitFor(() => expect(screen.queryByTestId("ghost")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: /^People phil answers or follows/ }));
  });

  test("a preview shows their posts, and why when it cannot", async () => {
    const { user, sections } = await visit(ghostsPage(PHIL), brian);
    vi.mocked(api.previewGhost).mockRejectedValueOnce(new Error("Could not read it."));
    await user.click(sections[0]!.getByRole("button", { name: "Preview their posts" }));
    expect((await sections[0]!.findByRole("alert")).textContent).toBe("Could not read it.");

    const location = "https://example.com/brian.git";
    const posts = [item(BRIAN, "theirs", { ghost: true })];
    vi.mocked(api.previewGhost).mockResolvedValueOnce({ publicKey: BRIAN, location, posts });
    await user.click(sections[0]!.getByRole("button", { name: "Preview their posts" }));
    const preview = within(await sections[0]!.findByTestId("preview"));
    expect(preview.getByText("The text of theirs")).toBeDefined();
    expect(preview.queryByRole("button"), "there is nothing to do with it").toBeNull();
    expect(sections[0]!.queryByRole("alert")).toBeNull();
    expect(vi.mocked(api.previewGhost).mock.calls.map(([key]) => key)).toEqual([BRIAN, BRIAN]);

    vi.mocked(api.previewGhost).mockResolvedValueOnce({ publicKey: BRIAN, location, posts: [] });
    await user.click(sections[0]!.getByRole("button", { name: "Preview their posts" }));
    expect(await sections[0]!.findByText("They have no public posts.")).toBeDefined();
  });

  test("says why a ghost could not be read, and where the copy is from when that is another address", async () => {
    const { sections } = await visit(
      ghostsPage(PHIL),
      { ...brian, problem: "Could not read https://example.com/brian.git", copiedFrom: "https://example.com/b.git" },
      ghost(ANOTHER),
    );
    expect(sections[0]!.getByText("Could not read https://example.com/brian.git")).toBeDefined();
    expect(sections[0]!.getByText("https://example.com/b.git")).toBeDefined();
    expect(sections[1]!.queryByText("Read from")).toBeNull();
  });

  test("with nobody on it", async () => {
    await visit(ghostsPage(PHIL));
    expect(await screen.findByText("There is nobody.")).toBeDefined();
  });

  test("its sentences, with and without each name", () => {
    expect(connectedSince(MONDAY)).toBe(`Connected since ${day(MONDAY)}`);
    expect(answersInWords("phil", "them", { count: 1, first: MONDAY, latest: MONDAY })).toBe(
      `phil answered them 1 time, on ${when(MONDAY)}.`,
    );
  });
});
