import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { TagPage } from "./TagPage.tsx";
import {
  BRIAN,
  connection,
  connections,
  event,
  feed,
  item,
  offer,
  PHIL,
  photo,
  serve,
  show,
  signed,
  thread,
} from "./testing.tsx";
import { itemPage, tagPage } from "./usePage.ts";

vi.mock("./api.ts");

const bread = thread(item(BRIAN, "loaf", { text: "Proving #bread", tags: ["bread"] }));
const answered = thread(item(PHIL, "question", { text: "What is everyone baking?" }), [
  thread(item(BRIAN, "answer", { text: "Mostly #sourdough and #bread", tags: ["sourdough", "bread"] })),
]);
const other = thread(item(PHIL, "other", { text: "Unrelated, though #bread is in it" }));

test("the page of a tag has the threads with it, whole", async () => {
  serve({ feed: feed(bread, answered, other) });
  show(<TagPage tag="bread" />);
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("#bread");
  await screen.findByText(/Proving/);
  expect(screen.getByText("What is everyone baking?")).toBeDefined();
  expect(screen.getByText(/Mostly/)).toBeDefined();
  expect(screen.queryByText(/Unrelated/)).toBeNull();
  expect(screen.queryByText("Nothing you read has this tag.")).toBeNull();
});

test("the page of a tag that nothing has says so, and not before the feed is read", async () => {
  serve({ feed: feed(other) });
  show(<TagPage tag="bread" />);
  expect(screen.queryByText("Nothing you read has this tag.")).toBeNull();
  await screen.findByText("Nothing you read has this tag.");
});

test("under the threads is a link to each photo, offer and event with the tag, also with no thread", async () => {
  const tags = ["bread"];
  const apart = {
    photos: [
      photo(BRIAN, "loaves", { item: item(BRIAN, "loaves", { name: "brian", tags }), caption: "Two loaves #bread" }),
      photo(BRIAN, "rack"),
    ],
    // Only a reply to it has the tag.
    offers: [offer(PHIL, "tin", { replies: [thread(item(BRIAN, "asks", { tags }))] })],
    events: [event(PHIL, "sale", { item: item(PHIL, "sale", { name: "phil", title: "Bake sale", tags }) })],
  };
  const links = async () => {
    const list = within(await screen.findByRole("list", { name: "Photos, offers and events" }));
    return list.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
  };
  const expected = [
    ["Two loaves #bread", itemPage(`${BRIAN}/loaves`)],
    ["The title of tin", itemPage(`${PHIL}/tin`)],
    ["Bake sale", itemPage(`${PHIL}/sale`)],
  ];
  serve({ feed: { ...feed(bread), ...apart } });
  const { unmount } = show(<TagPage tag="bread" />);
  expect(await links()).toEqual(expected);
  const lists = screen.getAllByRole("list");
  expect(lists.indexOf(screen.getByTestId("threads"))).toBeLessThan(
    lists.indexOf(screen.getByRole("list", { name: "Photos, offers and events" })),
  );
  expect(screen.getByText(/^Photo ·/).textContent).toMatch(/^Photo · brian · .+ · Two loaves #bread$/);
  unmount();

  serve({ feed: { ...feed(other), ...apart } });
  show(<TagPage tag="bread" />);
  expect(await links()).toEqual(expected);
  expect(screen.queryByText("Nothing you read has this tag.")).toBeNull();
});

test("a reply being written stays when the thread loses the tag", async () => {
  serve({ feed: feed(bread, answered) });
  const { user, container } = show(<TagPage tag="bread" />);
  const entry = within((await screen.findByText("What is everyone baking?")).closest("li")!);
  await user.click(entry.getAllByRole("button", { name: "Reply" })[0]!);
  await user.type(entry.getByRole("textbox", { name: "Reply" }), "Rye, mostly");

  // A reaction to the other thread brings a feed in which Brian took the tag out of their answer.
  const [post] = [answered.item!];
  vi.mocked(api.react).mockResolvedValue(signed(bread, thread(post)));
  vi.mocked(api.feed).mockResolvedValue(feed(bread, thread(post)));
  const loaf = within(screen.getByText(/Proving/).closest("li")!);
  await user.click(loaf.getAllByRole("button", { name: "React" })[0]!);
  await user.click(loaf.getAllByRole("button", { name: "React with 👍" })[0]!);
  await waitFor(() => expect(container.querySelectorAll("li[data-testid=thread][hidden]")).toHaveLength(1));
  expect(container.querySelector<HTMLTextAreaElement>("li[hidden] textarea")?.value).toBe("Rye, mostly");
});

test("a tag in a post leads to its page, which gets the focus, and so does another tag there", async () => {
  serve({ connections: connections([connection(BRIAN, "brian")]), feed: feed(bread, answered, other) });
  const { user } = show(<App />);
  const [first] = await screen.findAllByRole("link", { name: "#bread" });
  expect(first!.getAttribute("href")).toBe(tagPage("bread"));
  await user.click(first!);
  await screen.findByRole("heading", { name: "#bread" });
  const main = screen.getByRole("main");
  expect(document.activeElement).toBe(main);
  expect(within(main).queryByRole("textbox", { name: "Post" })).toBeNull();

  await user.click(within(main).getByRole("link", { name: "#sourdough" }));
  await screen.findByRole("heading", { name: "#sourdough" });
  expect(document.activeElement).toBe(screen.getByRole("main"));
  expect(screen.queryByText(/Proving/, { ignore: "[hidden] *" })).toBeNull();
});
