import { screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { App } from "./App.tsx";
import { TagsPage } from "./TagsPage.tsx";
import { BRIAN, connection, connections, feed, item, ME, offer, PHIL, photo, serve, show, thread } from "./testing.tsx";
import { PAGES, tagPage } from "./usePage.ts";

vi.mock("./api.ts");

const bread = thread(item(BRIAN, "loaf", { text: "Proving #bread", tags: ["bread"] }), [
  thread(item(PHIL, "answer", { text: "Mostly #rye and #bread", tags: ["rye", "bread"] })),
]);
const crust = thread(item(PHIL, "crust", { text: "The crust #bread", tags: ["bread"] }));

test("each tag is a row with how much it is used, the one that most people use first", async () => {
  const loaves = photo(ME, "loaves", { item: item(ME, "loaves", { tags: ["bread"] }) });
  const tin = offer(PHIL, "tin", { item: item(PHIL, "tin", { tags: ["tin"] }) });
  serve({ feed: { ...feed(bread, crust), photos: [loaves], offers: [tin] } });
  show(<TagsPage />);
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Tags");
  const rows = within(await screen.findByRole("list", { name: "Tags" })).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual([
    "#bread2 threads, 1 photo, 3 people",
    "#rye1 thread, 1 person",
    "#tin1 offer, 1 person",
  ]);
});

test("with no tag it says so, and not before the feed is read", async () => {
  serve({ feed: feed(thread(item(BRIAN, "plain"))) });
  show(<TagsPage />);
  expect(screen.queryByText("Nothing you read has a tag.")).toBeNull();
  await screen.findByText("Nothing you read has a tag.");
  expect(screen.queryByRole("list")).toBeNull();
});

test("the header leads to the list, a row to the page of its tag, and that page back, each with the focus", async () => {
  serve({ connections: connections([connection(BRIAN, "brian")]), feed: feed(bread, crust) });
  const { user } = show(<App />);
  const link = await within(screen.getByRole("banner")).findByRole("link", { name: "Tags" });
  expect(link.getAttribute("aria-current")).toBeNull();
  await user.click(link);
  await user.click(within(await screen.findByRole("list", { name: "Tags" })).getByRole("link", { name: "#rye" }));
  await screen.findByRole("heading", { name: "#rye" });
  expect(location.hash).toBe(tagPage("rye"));
  expect(document.activeElement).toBe(screen.getByRole("main"));
  expect(link.getAttribute("aria-current")).toBeNull();

  await user.click(within(screen.getByRole("main")).getByRole("link", { name: "All tags" }));
  await screen.findByRole("list", { name: "Tags" });
  expect(location.hash).toBe(PAGES.tags);
  expect(link.getAttribute("aria-current")).toBe("page");
  expect(document.activeElement).toBe(screen.getByRole("main"));
});
