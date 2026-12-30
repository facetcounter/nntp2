import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { Photos } from "./Photos.tsx";
import { BRIAN, connection, feed, filterOf, item, ME, PHIL, photo, serve, show } from "./testing.tsx";

vi.mock("./api.ts");

const FILE = `${"ab".repeat(32)}.jpg`;
const heart = (count: number, mine: boolean, names: string[] = []) => ({
  emoji: "❤️",
  count,
  mine,
  names,
  people: [],
});
const by = (author: string, id: string, name: string | undefined, change: Parameters<typeof photo>[2] = {}) =>
  photo(author, id, {
    item: item(author, id, { ...(name === undefined ? {} : { name }), files: [FILE], tags: [] }),
    ...change,
  });

const loaves = by(PHIL, "loaves", "phil", {
  item: item(PHIL, "loaves", { name: "phil", files: [FILE], tags: ["bread"] }),
  alt: "two loaves",
  caption: "Proving overnight #bread and **not** #rye",
  hearts: heart(2, false, ["brian", "phil"]),
});
const rack = by(BRIAN, "rack", "brian", { caption: "", hearts: heart(1, true) });
const mine = by(ME, "mine", undefined, { caption: "My own" });

const photos = (...list: ReturnType<typeof photo>[]) => ({ ...feed(), photos: list });
const cards = () => screen.getAllByTestId("photo");

beforeEach(() => serve({ feed: photos(loaves, rack, mine) }));

test("each photo is a card with who and when, the picture, its heart and its caption, in the order given", async () => {
  show(<Photos filter={filterOf()} tag={undefined} />);
  await screen.findAllByTestId("photo");
  expect(screen.getByRole("heading", { level: 2, name: "Photo feed" })).toBeDefined();
  expect(cards().map((card) => within(card).getByRole("img").getAttribute("src"))).toEqual(
    [PHIL, BRIAN, ME].map((author) => `/api/file/get/${author}/${FILE}`),
  );
  const first = within(cards()[0]!);
  expect(first.getByText("phil")).toBeDefined();
  expect(first.getByRole("img", { name: "two loaves" })).toBeDefined();
  // As the characters it is, and never as Markdown.
  expect(first.getByText(/\*\*not\*\*/)).toBeDefined();
});

test("a photo with no alt text is called by its caption, and by its author when it has neither", async () => {
  show(<Photos filter={filterOf()} tag={undefined} />);
  await screen.findAllByTestId("photo");
  expect(within(cards()[1]!).getByRole("img", { name: "Photo by brian" })).toBeDefined();
  expect(within(cards()[2]!).getByRole("img", { name: "My own" })).toBeDefined();
});

test("the heart is named for what it shows and who gave one, and is pressed when yours is among them", async () => {
  show(<Photos filter={filterOf()} tag={undefined} />);
  await screen.findAllByTestId("photo");
  const [first, second, third] = cards().map((card) => within(card));
  expect(first!.getByRole("button", { name: "❤️ 2, brian and phil" }).getAttribute("aria-pressed")).toBe("false");
  expect(second!.getByRole("button", { name: "❤️ 1" }).getAttribute("aria-pressed")).toBe("true");
  const none = third!.getByRole("button", { name: "Heart" });
  expect(none.getAttribute("aria-pressed")).toBe("false");
  expect(none.textContent).toBe("♡ Heart");
});

test("pressing the heart gives one, and pressing yours takes it back", async () => {
  vi.mocked(api.react).mockResolvedValue({ key: "k", feed: photos(loaves, rack, mine) });
  vi.mocked(api.unreact).mockResolvedValue({ ...photos(loaves, rack, mine), removed: 1, sent: "yes" });
  const { user } = show(<Photos filter={filterOf()} tag={undefined} />);
  await screen.findAllByTestId("photo");
  await user.click(within(cards()[0]!).getByRole("button", { name: /❤️ 2/ }));
  await waitFor(() => expect(api.react).toHaveBeenCalledWith({ ref: `${PHIL}/loaves/1`, emoji: "❤️" }));
  await user.click(within(cards()[1]!).getByRole("button", { name: "❤️ 1" }));
  await waitFor(() => expect(api.unreact).toHaveBeenCalledWith({ ref: `${BRIAN}/rack/1`, emoji: "❤️" }));
});

test("only your own photo has Remove, which asks first, and nothing has Edit or Reply", async () => {
  vi.mocked(api.remove).mockResolvedValue({ ...photos(loaves, rack), sent: "yes" });
  const { user } = show(<Photos filter={filterOf()} tag={undefined} />);
  await screen.findAllByTestId("photo");
  expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
  expect(screen.queryByRole("button", { name: "React" })).toBeNull();

  await user.click(within(cards()[2]!).getByRole("button", { name: "Remove" }));
  const asked = within(screen.getByRole("dialog", { name: "Remove this photo?" }));
  await user.click(asked.getByRole("button", { name: "Cancel" }));
  expect(api.remove).not.toHaveBeenCalled();

  await user.click(within(cards()[2]!).getByRole("button", { name: "Remove" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(api.remove).toHaveBeenCalledWith(`${ME}/mine`));
  await waitFor(() => expect(cards()).toHaveLength(2));
});

test("a tag in a caption is a link to the photos with it, only when the photo has the tag", async () => {
  show(<Photos filter={filterOf()} tag={undefined} />);
  await screen.findAllByTestId("photo");
  expect(screen.getByRole("link", { name: "#bread" }).getAttribute("href")).toBe("#/photos/bread");
  expect(screen.queryByRole("link", { name: "#rye" })).toBeNull();
});

test("with a tag only the photos that have it show, in the same order, and Show all takes it off", async () => {
  const older = by(BRIAN, "older", "brian", {
    item: item(BRIAN, "older", { name: "brian", files: [FILE], tags: ["bread"] }),
    caption: "An older #bread",
  });
  serve({ feed: photos(loaves, rack, older) });
  show(<Photos filter={filterOf()} tag="bread" />);
  await screen.findAllByTestId("photo");
  expect(
    cards().map(
      (card) =>
        within(card)
          .getByText(/#bread/)
          .closest("p")!.textContent,
    ),
  ).toEqual(["Proving overnight #bread and **not** #rye", "An older #bread"]);
  expect(screen.getByText(/Photos tagged #bread/)).toBeDefined();
  expect(screen.getByRole("link", { name: "Show all" }).getAttribute("href")).toBe("#/photos");
});

test("with a connection chosen only their photos show, and with a tag too a photo has to pass both", async () => {
  const brian = connection(BRIAN, "brian");
  const { rerender } = show(<Photos filter={filterOf([brian])} tag={undefined} />);
  await screen.findAllByTestId("photo");
  expect(cards()).toHaveLength(1);
  expect(within(cards()[0]!).getByText("brian")).toBeDefined();
  expect(screen.getByText(/Only photos by brian/)).toBeDefined();
  rerender(<Photos filter={filterOf([brian])} tag="bread" />);
  expect(screen.queryAllByTestId("photo")).toHaveLength(0);
  expect(screen.getByText("No photo you read has this tag.")).toBeDefined();
});

test("with no photos it says so, and not before the feed is read", async () => {
  serve({ feed: feed() });
  show(<Photos filter={filterOf()} tag={undefined} />);
  expect(screen.queryByText("No photos yet.")).toBeNull();
  await screen.findByText("No photos yet.");
});
