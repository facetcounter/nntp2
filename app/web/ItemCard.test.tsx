import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { FoundItem, LinkView } from "../types.ts";
import { api } from "./api.ts";
import { ItemCard, ItemLink, LinkedItems } from "./ItemCard.tsx";
import { BRIAN, feed, ghosts, item, MONDAY, PHIL, prefer, remembered, saved, serve, show } from "./testing.tsx";
import { QUESTIONS } from "./useAskFirst.ts";

vi.mock("./api.ts");

const REF = `${BRIAN}/${"1".repeat(32)}`;
const LINK = { ref: REF, author: BRIAN };
const MISSING: LinkView = { ...LINK, missing: { located: true } };

beforeEach(() => {
  vi.mocked(api.findItem).mockReset();
  serve();
});

/** Draws the card of `link`. */
const open = (link: LinkView) =>
  show(
    <LinkedItems value={new Map([[REF, link]])}>
      <ItemCard to={REF}>the words</ItemCard>
    </LinkedItems>,
  );
const card = () => screen.getByTestId("item-card");
const button = () => screen.queryByRole("button", { name: /^Try to fetch/ });

test("the card of an item says what it is, whose and when, and opens it", () => {
  open({ ...LINK, name: "brian", item: { kind: "reply", created: MONDAY, title: "On bread", start: "Prove it." } });
  expect(card().textContent).toMatch(/^A reply by brian · .*On breadProve it\.$/);
  expect(card().querySelector("time")!.dateTime).toBe(MONDAY);
  expect(screen.getByRole("link", { name: "On bread" }).getAttribute("href")).toBe(`#/item/${REF}`);
  expect(button()).toBeNull();
});

test("without a title the first words open it, and without words those of the link do", () => {
  const { unmount } = open({ ...LINK, item: { kind: "post", created: MONDAY, start: "Prove it." } });
  expect(within(card()).getByRole("link", { name: "Prove it." })).toBeDefined();
  unmount();
  open({ ...LINK, item: { kind: "vote", created: MONDAY } });
  expect(card().textContent).toMatch(/^A vote by bbbbbbbb…bbbb · /);
  expect(within(card()).getByRole("link", { name: "the words" })).toBeDefined();
});

test("the card of a private item that opens says that it is private, and opens it", () => {
  const first = open({
    ...LINK,
    name: "brian",
    private: true,
    item: { kind: "post", created: MONDAY, title: "Plans" },
  });
  expect(card().textContent).toMatch(/^A post by brian · Private · .*Plans$/);
  expect(within(card()).getByRole("link", { name: "Plans" }).getAttribute("href")).toBe(`#/item/${REF}`);
  first.unmount();
  const second = open({
    ...LINK,
    name: "brian",
    private: true,
    item: { kind: "message", created: MONDAY, start: "hi" },
  });
  expect(card().textContent).toMatch(/^A message by brian · Private · .*hi$/);
  second.unmount();
  const changed = { kind: "message", created: MONDAY, start: "Bike trip", groupTitle: true } as const;
  open({ ...LINK, name: "brian", private: true, item: changed });
  expect(within(card()).getByRole("link").textContent).toBe("brian changed the group's title to: Bike trip");
});

test("in a sentence, a link to a private item leads to it only when it opens", () => {
  const draw = (link: LinkView) =>
    show(
      <LinkedItems value={new Map([[REF, link]])}>
        <ItemLink to={REF}>this</ItemLink>
      </LinkedItems>,
    );
  const first = draw({ ...LINK, private: true, item: { kind: "post", created: MONDAY } });
  expect(screen.getByRole("link", { name: "this" }).getAttribute("href")).toBe(`#/item/${REF}`);
  first.unmount();
  draw({ ...LINK, private: true });
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("this (private)")).toBeDefined();
});

test("the card of a private item that does not open says whose it is and nothing else", () => {
  open({ ...LINK, name: "brian", private: true });
  expect(card().textContent).toBe("A private item by brian");
  expect(button()).toBeNull();
});

test("the card of a missing item says whose it is, and offers to fetch it only where there is an address", () => {
  const first = open({ ...MISSING, name: "brian" });
  expect(card().textContent).toContain("A post by brian that is not here");
  expect(button()).not.toBeNull();
  first.unmount();
  const second = open({ ...LINK, missing: { located: true, problem: "It is not there now." } });
  expect(card().textContent).toContain("An item by someone you do not read, bbbbbbbb…bbbb");
  expect(screen.getByText("It is not there now.")).toBeDefined();
  expect(button()).not.toBeNull();
  second.unmount();
  open({ ...LINK, missing: { located: false } });
  expect(screen.getByText("None of your connections says where they publish.")).toBeDefined();
  expect(button()).toBeNull();
});

const FOUND: FoundItem = {
  item: item(BRIAN, "1".repeat(32), { text: "Prove it.", ghost: true }),
  link: {
    ...LINK,
    item: {
      kind: "post",
      created: MONDAY,
      start: "Prove it.",
      ghost: true,
      foundOnly: true,
      followed: { publicKey: PHIL, name: "phil", handle: "brianKantor" },
    },
  },
  feed: feed(),
};

test("the first press explains what fetching tells a host, and what it found shows as a ghost's", async () => {
  vi.mocked(api.findItem).mockResolvedValue(FOUND);
  const { user } = open(MISSING);
  await user.click(button()!);
  const dialog = screen.getByRole("dialog", { name: "Fetch this item?" });
  expect(dialog.textContent).toContain(
    "Fetching reads this from the repository of someone you do not read. Their host can see that someone at your " +
      "address asked for it. Nothing is kept.",
  );
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(api.findItem).not.toHaveBeenCalled();

  await user.click(button()!);
  await user.click(screen.getByRole("button", { name: "Fetch" }));
  expect(api.findItem).toHaveBeenCalledExactlyOnceWith(REF);
  expect(await screen.findByText("Prove it.")).toBeDefined();
  expect(card().className).toContain("by-ghost");
  expect(card().textContent).toContain("ghost brianKantor, as phil follows them");
  expect(screen.getByText("The item was found.").closest('[role="status"]')).not.toBeNull();
  expect(within(card()).queryByRole("link", { name: "Prove it." }), "it is in no thread to open").toBeNull();
  expect(document.activeElement).toBe(card());
  expect(saved()[QUESTIONS.fetching.key], "nothing was ticked").toBeUndefined();
});

test('after "Don\'t show this again" a press fetches at once', async () => {
  const gone: FoundItem = {
    link: { ...LINK, missing: { located: true, problem: "It is not there now." } },
    feed: feed(),
  };
  vi.mocked(api.findItem).mockResolvedValue(gone);
  const { user } = open(MISSING);
  await user.click(button()!);
  await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
  await user.click(screen.getByRole("button", { name: "Fetch" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("It is not there now."));
  expect(saved()["links.explainFetch"]).toBe("told");
  await user.click(button()!);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.findItem).toHaveBeenCalledTimes(2);
  expect(screen.getAllByText("It is not there now.")).toHaveLength(1);
});

test("while it is fetched the button says so and does nothing, and a private one shows as private", async () => {
  prefer(QUESTIONS.fetching.key, "told");
  const answer = Promise.withResolvers<FoundItem>();
  vi.mocked(api.findItem).mockReturnValue(answer.promise);
  vi.mocked(api.ghosts).mockResolvedValue(ghosts());
  const { user } = open(MISSING);
  await remembered();
  await user.click(button()!);
  const busy = await screen.findByRole("button", { name: "Fetching…" });
  expect(busy.getAttribute("aria-disabled")).toBe("true");
  await user.click(busy);
  expect(api.findItem).toHaveBeenCalledTimes(1);
  act(() => answer.resolve({ link: { ...LINK, private: true }, feed: feed() }));
  await waitFor(() => expect(card().textContent).toContain("A private item by bbbbbbbb…bbbb"));
});
