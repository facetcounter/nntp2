import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { Hosting } from "./Hosting.tsx";
import { useStatus } from "./queries.ts";
import { serve, show, status } from "./testing.tsx";
import { PAGES, TEST_PLACE } from "./usePage.ts";

vi.mock("./api.ts");

function Page() {
  const { data } = useStatus();
  return <main tabIndex={-1}>{data !== undefined && <Hosting status={data} />}</main>;
}
const PLACE = "Where you publish";
const GUESTS = "Content hosting for guests";
const tab = (name: string) => screen.findByRole("tab", { name });
const chosen = () => screen.getAllByRole("tab", { selected: true }).map((one) => one.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  history.replaceState(null, "", `/${PAGES.hosting}`);
  serve({ status: status(), memory: { memory: {} } });
});

test("where you publish, its test and the move are in the first tab, and the guests in the other", async () => {
  const { user } = show(<Page />);
  await tab(PLACE);
  expect(screen.getAllByRole("tab").map((one) => one.textContent)).toEqual([PLACE, GUESTS]);
  expect(chosen()).toEqual([PLACE]);
  const place = screen.getByRole("tabpanel", { name: PLACE });
  expect(place.contains(screen.getByRole("button", { name: "Test" }))).toBe(true);
  expect(place.contains(screen.getByText("Move to another place"))).toBe(true);
  expect(screen.queryByRole("button", { name: "Set up content hosting for guests" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Open your connections" })).toBeNull();

  await user.click(await tab(GUESTS));
  expect(await screen.findByRole("button", { name: "Set up content hosting for guests" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Test" })).toBeNull();
});

test("what was typed in one tab is there after a look at the other", async () => {
  const { user } = show(<Page />);
  await user.click(await tab(GUESTS));
  await user.click(await screen.findByRole("button", { name: "Set up content hosting for guests" }));
  await user.type(screen.getByLabelText("Key id for Amazon S3"), "id");
  await user.click(await tab(PLACE));
  await user.click(await tab(GUESTS));
  expect(screen.getByLabelText<HTMLInputElement>("Key id for Amazon S3").value).toBe("id");
});

test("a link to the test of where you publish opens its tab and runs it, also from the other tab", async () => {
  vi.mocked(api.testPlace).mockResolvedValue({ location: "https://example.com/a.git", checks: [] });
  const { user } = show(<Page />);
  await user.click(await tab(GUESTS));
  act(() => {
    location.hash = TEST_PLACE;
  });
  const test = await screen.findByRole("group", { name: "Test of where you publish" });
  expect(chosen()).toEqual([PLACE]);
  await waitFor(() => expect(document.activeElement).toBe(test));
  expect(api.testPlace).toHaveBeenCalledOnce();
  await waitFor(() => expect(location.hash).toBe(PAGES.hosting));

  await user.click(await tab(GUESTS));
  expect(chosen(), "the link was followed once").toEqual([GUESTS]);
});

test("with no address at all the first tab says so, and a link to the test does not lock the other", async () => {
  const { stage, publishes, privateImageBytes, meDir, keyFile, shell } = status();
  serve({ status: { stage, publishes, privateImageBytes, meDir, keyFile, shell } });
  history.replaceState(null, "", `/${TEST_PLACE}`);
  const { user } = show(<Page />);
  expect(await screen.findByText(/^You publish nowhere/)).toBeDefined();
  await waitFor(() => expect(location.hash).toBe(PAGES.hosting));
  await user.click(await tab(GUESTS));
  expect(chosen()).toEqual([GUESTS]);
  expect(await screen.findByText(/which you cannot do right now/)).toBeDefined();
  expect(api.testPlace).not.toHaveBeenCalled();
});

test.each([
  ["nothing stands in the way", {}, true],
  ["a move goes on", { moving: { from: "https://example.com/old.git", told: true, stillThere: [] } }, false],
  ["on a branch", { branch: "try-1" }, false],
])("a guest is sent to the move only where it is there: %s", async (_, more, isThere) => {
  serve({ status: status(more) });
  const { user } = show(<Page />);
  await tab(PLACE);
  expect(screen.queryByText("Move to another place") !== null).toBe(isThere);
  await user.click(await tab(GUESTS));
  await screen.findByText(/^Has someone given you a code/);
  expect(screen.queryByText(/open “Move to another place” and choose/) !== null).toBe(isThere);
});
