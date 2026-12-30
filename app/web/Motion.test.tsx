import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { VOTE_WARNING } from "../../src/privacy.ts";
import type { ThreadView } from "../types.ts";
import { api } from "./api.ts";
import { Feed } from "./Feed.tsx";
import { Motion } from "./Motion.tsx";
import {
  BRIAN,
  expectAccessible,
  feed,
  item,
  ME,
  motion,
  type MotionChange,
  PHIL,
  serve,
  show,
  voter,
  filterOf,
} from "./testing.tsx";

vi.mock("./api.ts");
beforeEach(() => serve());

const draw = (change: MotionChange = {}) => show(<Motion motion={motion(change)} />);
const button = (name: string) => screen.getByRole("button", { name });
const card = () => screen.getByTestId("motion").textContent;

/** Everyone voted: Brian and you for coffee, Phil for tea. */
const over = (change: MotionChange = {}) => ({
  options: [
    { text: "Tea", count: 1, voters: [voter(PHIL, "phil")] },
    { text: "Coffee", count: 2, voters: [voter(BRIAN, "brian"), voter(ME)] },
  ],
  notVoted: [],
  over: true,
  wins: 2,
  outcome: 'Option 2, "Coffee" wins. 3 of 3 voted.',
  mine: 2 as const,
  todo: "sign" as const,
  ...change,
});

describe("before the user has voted", () => {
  test("shows the votes with names as they come in, and who has not voted", () => {
    draw();
    expect(card()).toContain("1 of 3 have voted.");
    expect(card()).toContain("1. Tea: 0");
    expect(card()).toContain("2. Coffee: 1 (brian)");
    expect(card()).toContain("Abstain: 0");
    expect(card()).toContain("Not voted yet: you and phil.");
    expect(card()).toContain("No decision yet: fewer than 2 voted. 1 of 3 voted.");
  });

  test("the options are a fieldset with a legend, with Abstain, and the warning is said before voting", async () => {
    const { user, container } = draw();
    const group = screen.getByRole("group", { name: "Your vote" });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((r) => r.parentElement!.textContent),
    ).toEqual(["1. Tea", "2. Coffee", "Abstain"]);
    expect(group.getAttribute("aria-describedby")).toBe(screen.getByText(VOTE_WARNING).id);
    expect(button("Vote").matches(":disabled"), "nothing is chosen").toBe(true);
    vi.mocked(api.vote).mockResolvedValue({ key: `${ME}/v/1`, feed: feed() });
    await user.click(screen.getByRole("radio", { name: "Abstain" }));
    await user.click(button("Vote"));
    await waitFor(() => expect(api.vote).toHaveBeenCalledExactlyOnceWith({ ref: `${PHIL}/vote`, choice: "abstain" }));
    await expectAccessible(container);
  });
});

describe("afterwards", () => {
  test("a vote of the user's shows, and there is nothing to choose", () => {
    draw({ todo: undefined, mine: 2 });
    expect(card()).toContain("Your vote: 2. Coffee.");
    expect(screen.queryByRole("radio")).toBeNull();
  });

  test("someone who may not vote sees no radio buttons and is told how far they can see", () => {
    draw({
      voter: false,
      todo: undefined,
      notes: ["You may not vote on this, so the count is only as far as you can see."],
    });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign this result" })).toBeNull();
    expect(card()).toContain("only as far as you can see");
  });

  test("signing fetches the votes, shows the result, and signs exactly what it showed", async () => {
    vi.mocked(api.pullVoters).mockResolvedValue({ people: [] });
    vi.mocked(api.signResult).mockImplementation(({ shown }) =>
      Promise.resolve(
        shown === undefined
          ? {
              shown: "a".repeat(64),
              outcome: 'Option 2, "Coffee" wins. 3 of 3 voted.',
              votes: [{ publicKey: BRIAN, name: "brian", choice: 2 }],
              question: "Sign this result?",
            }
          : { shown, outcome: "", votes: [], key: `${ME}/r/1`, feed: feed() },
      ),
    );
    const { user, container } = draw(over());
    expect(card()).toContain("Everyone has voted, so voting is over.");
    await user.click(button("Sign this result"));
    const dialog = await screen.findByRole("dialog", { name: "Sign this result?" });
    expect(api.pullVoters).toHaveBeenCalledExactlyOnceWith({ ref: `${PHIL}/vote` });
    expect(dialog.textContent).toContain('Option 2, "Coffee" wins.');
    expect(dialog.textContent).toContain("brian: 2. Coffee");
    await expectAccessible(container);
    await user.click(within(dialog).getByRole("button", { name: "Sign" }));
    await waitFor(() =>
      expect(api.signResult).toHaveBeenLastCalledWith({ ref: `${PHIL}/vote`, shown: "a".repeat(64) }),
    );
  });

  test("fetching the votes asks first when it would tell hosts, and reads nothing on cancel", async () => {
    vi.mocked(api.pullVoters).mockImplementation(({ confirm }) =>
      Promise.resolve(confirm === true ? { people: [] } : { question: "Their hosts can see it.", people: [] }),
    );
    const { user } = draw({ voter: false, todo: undefined });
    await user.click(button("Fetch the votes"));
    const dialog = await screen.findByRole("dialog", { name: "Fetch the votes?" });
    expect(dialog.textContent).toContain("Their hosts can see it.");
    await user.click(within(dialog).getByRole("button", { name: "Fetch the votes" }));
    await waitFor(() => expect(api.pullVoters).toHaveBeenLastCalledWith({ ref: `${PHIL}/vote`, confirm: true }));
  });

  test("a final result offers nothing more, and says who signed", () => {
    draw(
      over({
        todo: undefined,
        final: true,
        signing: "Final, signed by 2 of 3.",
        outcome: 'Option 2, "Coffee" won. 3 of 3 voted.',
      }),
    );
    expect(card()).toContain('Option 2, "Coffee" won. 3 of 3 voted. Final, signed by 2 of 3.');
    expect(screen.queryByRole("button", { name: "Sign this result" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fetch the votes" })).toBeNull();
  });

  test("a broken vote says why, and still shows the count", async () => {
    const { container } = draw(
      over({ broken: ["phil voted twice, with different choices, and neither vote counts."], todo: undefined }),
    );
    const broken = screen.getByTestId("broken").textContent;
    expect(broken).toContain("This vote is broken.");
    expect(broken).toContain("phil voted twice");
    expect(card()).toContain("2. Coffee: 2 (brian and you)");
    await expectAccessible(container);
  });
});

describe("in the feed", () => {
  // A motion has no text that the app shows as a post.
  const motionItem = item(PHIL, "vote", { name: "phil", title: "Tea or coffee?", type: "application/x-nntp2-motion" });
  delete (motionItem as { text?: string }).text;
  const motionThread = (change: MotionChange = {}): ThreadView => ({
    item: motionItem,
    replies: [],
    reactions: [],
    motion: motion(change),
  });
  const drawFeed = async (...threads: ThreadView[]) => {
    serve({ feed: feed(...threads) });
    const shown = show(
      <main tabIndex={-1}>
        <Feed filter={filterOf()} kind="votes" />
      </main>,
    );
    await screen.findAllByTestId("thread");
    return shown;
  };

  test("a line at the top says what waits for the user and leads to it, and Not now hides it", async () => {
    const { user, container } = await drawFeed(motionThread());
    const waiting = screen.getByTestId("waiting");
    expect(waiting.textContent).toContain("A vote waits for you: Tea or coffee?");
    expect(screen.queryByText(/which the app cannot show/)).toBeNull();
    await expectAccessible(container);
    await user.click(within(waiting).getByRole("button", { name: "Tea or coffee?" }));
    expect(document.activeElement).toBe(screen.getByTestId("motion"));
    await user.click(within(waiting).getByRole("button", { name: "Not now" }));
    expect(screen.queryByTestId("waiting")).toBeNull();
  });

  test('"Not now" lasts through a fetch, and another vote or something else to do brings the line back', async () => {
    const line = () => screen.queryByTestId("waiting");
    const another = { ...motionThread({ key: `${PHIL}/other/1` }), item: { ...motionItem, key: `${PHIL}/other/1` } };
    const first = await drawFeed(motionThread());
    await first.user.click(button("Not now"));
    first.unmount();
    const again = await drawFeed(motionThread());
    expect(line()).toBeNull();
    again.unmount();
    const signs = await drawFeed(motionThread({ todo: "sign" }));
    expect(line()?.textContent).toContain("A result waits for your signature");
    signs.unmount();
    await drawFeed(motionThread(), another);
    expect(line()?.querySelectorAll("p")).toHaveLength(2);
  });

  test('"Vote" goes once it is saved, and leaves the focus on the vote', async () => {
    const { user } = await drawFeed(motionThread());
    const voted = feed(motionThread({ todo: undefined, mine: 1 }));
    vi.mocked(api.vote).mockResolvedValue({ key: `${ME}/v/1`, feed: voted });
    await user.click(screen.getByRole("radio", { name: "1. Tea" }));
    await user.click(button("Vote"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Vote" })).toBeNull());
    expect(document.activeElement).toBe(screen.getByTestId("motion"));
  });

  test("nothing waits when the user has voted", async () => {
    await drawFeed(motionThread({ todo: undefined, mine: 1 }));
    expect(screen.queryByTestId("waiting")).toBeNull();
  });

  test("a vote whose motion was removed shows its question and its count", async () => {
    await drawFeed({
      missing: { ref: `${PHIL}/vote`, author: PHIL, name: "phil" },
      replies: [],
      reactions: [],
      motion: motion({ gone: true, todo: undefined }),
    });
    expect(screen.getByText("Tea or coffee?")).toBeDefined();
    expect(screen.getByTestId("thread").textContent).toContain("A vote by phil, who removed it.");
    expect(card()).toContain("2. Coffee: 1 (brian)");
  });
});
