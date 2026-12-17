/** The ghost beside a name, the check under a post, and the page of ghosts. */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Feed as FeedState, GhostView, StandInView, ThreadView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { checkResult } from "./CheckGhosts.tsx";
import { day, when } from "./common.tsx";
import { ghostMarkLabel, nameOfGhost } from "./Ghost.tsx";
import { answersInWords, followsThem } from "./GhostPage.tsx";
import { TOLD } from "./TellHost.tsx";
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
  serve,
  show,
  thread,
  TUESDAY,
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
  localStorage.setItem(TOLD, "told");
  vi.mocked(api.ghostProgress).mockResolvedValue({ checked: 0, of: 0 });
  vi.mocked(api.checkGhosts).mockReset();
  vi.mocked(api.findGhost).mockReset();
  vi.mocked(api.previewGhost).mockReset();
});

describe("the ghost beside a name", () => {
  test("says how many people the last fetch answered, in the feed and in the list of connections", async () => {
    await open({ feed: { ...plain, ghosts: { [PHIL]: { latest: 3 } } } });
    const marks = screen.getAllByRole("link", {
      name: "phil answered 3 people you do not follow in the last fetch",
    });
    expect(marks.map((m) => [m.textContent, m.getAttribute("href")])).toEqual([
      ["3", ghostsPage(PHIL)],
      ["3", ghostsPage(PHIL)],
    ]);
    expect(within(screen.getByTestId("connection-row")).getAllByRole("link")).toHaveLength(1);
    for (const mark of marks) expect(mark.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
  });

  test("is empty when the last fetch brought none, and not there when they answer nobody", async () => {
    const { unmount } = await open({ feed: { ...plain, ghosts: { [PHIL]: { latest: 0 } } } });
    const [mark] = screen.getAllByRole("link", { name: "phil answers people you do not follow" });
    expect(mark!.textContent).toBe("");
    unmount();
    await open();
    expect(screen.queryByRole("link", { name: /you do not follow/ })).toBeNull();
  });

  test("its words for one person", () => {
    expect(ghostMarkLabel("phil", 1)).toBe("phil answered 1 person you do not follow in the last fetch");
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
    expect(entry.getByRole("link", { name: /^Who this ghost is/ }).getAttribute("href")).toBe(ghostsPage(PHIL, BRIAN));
    expect(entry.getByRole("button", { name: "Reply" })).toBeDefined();
    expect(screen.getByText("Replies from ghosts: 1.")).toBeDefined();

    vi.mocked(api.hideGhosts).mockResolvedValue(plain);
    vi.mocked(api.feed).mockResolvedValue(plain);
    await user.click(button("Hide ghosts"));
    await waitFor(() => expect(screen.queryByText("The text of reply")).toBeNull());
    expect(api.hideGhosts).toHaveBeenCalledWith(POST);
    expect(screen.queryByRole("button", { name: "Hide ghosts" })).toBeNull();
  });

  test("tells the first time who learns of it, and no reads nothing", async () => {
    localStorage.clear();
    vi.mocked(api.checkGhosts).mockResolvedValue(checked);
    const { user } = await open();
    await user.click(button("Check for ghosts"));
    expect(screen.getByRole("dialog").textContent).toMatch(/Whoever hosts one, such as GitHub, can see/);
    await user.click(button("Cancel"));
    expect(api.checkGhosts).not.toHaveBeenCalled();
    await user.click(button("Check for ghosts"));
    await user.click(button("Read them"));
    await waitFor(() => expect(api.checkGhosts).toHaveBeenCalledTimes(1));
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
      "A reply by someone you do not follow: ghost brianKantor, as phil follows them",
    );
    expect(entry.getByRole("link", { name: /^Who this ghost is/ }).getAttribute("href")).toBe(ghostsPage(PHIL, BRIAN));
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
    expect(screen.getByRole("button", { name: "Hide ghosts" })).toBeDefined();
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

  test("tells the first time who learns of it", async () => {
    localStorage.clear();
    const { user } = await open({ feed: standing() });
    await user.click(screen.getByRole("button", { name: /^Look for it/ }));
    expect(screen.getByRole("dialog", { name: "Read people you do not follow?" })).toBeDefined();
    await user.click(button("Cancel"));
    expect(api.findGhost).not.toHaveBeenCalled();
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
    expect(first!.getByRole("heading").textContent).toBe("bbbbbbbb…bbbb");
    for (const text of [
      `phil follows them as brianKantor, and calls them brian. phil knows them well. phil has followed them since ${day(MONDAY)}.`,
      "another follows them as phil. another knows them slightly.",
      `phil answered them 2 times, between ${when(MONDAY)} and ${when(TUESDAY)}.`,
      `They answered phil 1 time, on ${when(MONDAY)}.`,
      "https://example.com/brian.git",
      "pull",
    ]) {
      expect(first!.getByText(text)).toBeDefined();
    }
    expect(second!.getByText("phil does not follow them.")).toBeDefined();
    expect(second!.getByText("None of your connections says where they publish.")).toBeDefined();
    expect(second!.queryByRole("button", { name: /Preview/ })).toBeNull();
    expect(second!.queryByRole("button", { name: /answers/ })).toBeNull();

    expect(screen.queryByText("The text of answer")).toBeNull();
    await user.click(first!.getByRole("button", { name: "Show phil's answers" }));
    expect(first!.getByText("The text of answer")).toBeDefined();
  });

  test("a link to one ghost gives that one the focus", async () => {
    const { sections } = await visit(ghostsPage(PHIL, BRIAN), ghost(ANOTHER), brian);
    await waitFor(() => expect(document.activeElement).toBe(sections[1]!.getByRole("heading")));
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
    expect(followsThem("phil", {})).toBe("phil follows them.");
    expect(followsThem("phil", { alias: "b" })).toBe("phil follows them, and calls them b.");
    expect(answersInWords("phil", "them", { count: 1, first: MONDAY, latest: MONDAY })).toBe(
      `phil answered them 1 time, on ${when(MONDAY)}.`,
    );
  });
});
