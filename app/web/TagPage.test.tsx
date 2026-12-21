import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { TagPage } from "./TagPage.tsx";
import { BRIAN, connection, connections, feed, item, PHIL, serve, show, signed, thread } from "./testing.tsx";
import { tagPage } from "./usePage.ts";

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
