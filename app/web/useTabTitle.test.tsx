import { screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "./App.tsx";
import {
  BRIAN,
  connection,
  connections,
  feed,
  group,
  message,
  MONDAY,
  newest,
  person,
  serve,
  show,
  TUESDAY,
} from "./testing.tsx";
import { PAGES } from "./usePage.ts";

vi.mock("./api.ts");

const WEDNESDAY = "2026-12-09T10:00:00.000Z";
const brought = { before: MONDAY, last: WEDNESDAY };

beforeEach(() => {
  document.title = "nntp2";
  history.replaceState(null, "", PAGES.photos);
});

test("the title counts the pages with a dot, and each goes as its page opens", async () => {
  serve({
    connections: connections([connection(BRIAN, "brian", { brought })]),
    feed: { ...feed(), newest: newest({ posts: { [BRIAN]: TUESDAY } }) },
    groups: [group("1", [person(BRIAN, "brian")], [message(BRIAN, "m", { created: TUESDAY })])],
  });
  const { user, unmount } = show(<App />);
  await waitFor(() => expect(document.title).toBe("(2) nntp2"));
  await user.click(screen.getByRole("link", { name: "Messages, new" }));
  await waitFor(() => expect(document.title).toBe("(1) nntp2"));
  await user.click(screen.getByRole("link", { name: "Posts, new" }));
  await waitFor(() => expect(document.title).toBe("nntp2"));
  unmount();
  expect(document.title).toBe("nntp2");
});
