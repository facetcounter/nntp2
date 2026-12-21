import { act, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { Operations } from "./Operations.tsx";
import { useFetchAll, useReply } from "./queries.ts";
import { BRIAN, connection, connections, groups, show, signed } from "./testing.tsx";

vi.mock("./api.ts");

/** Something that replies and fetches, far from the list that says how it went. */
function Page() {
  const reply = useReply();
  const fetchAll = useFetchAll();
  return (
    <>
      <button onClick={() => reply.mutate({ ref: `${BRIAN}/1/1`, text: "Yes" })}>Reply</button>
      <button onClick={() => fetchAll.mutate()}>Fetch</button>
      <Operations />
    </>
  );
}

/** What the list says, first to last, without the times. */
const said = () =>
  within(screen.getByRole("status"))
    .queryAllByRole("listitem")
    .map((li) => [...li.querySelectorAll("span")].map((s) => s.textContent));

// The list is the page's own and is kept from test to test, so this is one test, in the order things happen.
test("it says what runs, then how it came out, the latest first", async () => {
  const { user } = show(<Page />);
  const status = within(screen.getByRole("region", { name: "Activity" })).getByRole("status");
  expect(status.textContent).toBe("Nothing is running.");

  const saved = Promise.withResolvers<ReturnType<typeof signed>>();
  vi.mocked(api.reply).mockReturnValue(saved.promise);
  await user.click(screen.getByRole("button", { name: "Reply" }));
  expect(said()).toEqual([["Saving your reply…"]]);
  await act(async () => {
    saved.resolve(signed());
    await saved.promise;
  });
  expect(await screen.findByText("Saved your reply.")).toBeDefined();
  expect(said()).toEqual([["Saved your reply."]]);

  vi.mocked(api.reply).mockRejectedValue(new Error("the disk is full"));
  await user.click(screen.getByRole("button", { name: "Reply" }));
  expect(await screen.findByText("the disk is full")).toBeDefined();
  expect(said()).toEqual([["Could not save your reply.", "the disk is full"], ["Saved your reply."]]);

  const missed = connection(BRIAN, "brian", { unreachable: true });
  vi.mocked(api.refresh).mockResolvedValue(connections([missed]));
  vi.mocked(api.pullGroups).mockResolvedValue(groups());
  await user.click(screen.getByRole("button", { name: "Fetch" }));
  expect(await screen.findByText("Fetched. Could not reach brian.")).toBeDefined();
  expect(await screen.findByText("Fetched your messages.")).toBeDefined();
  const items = within(status).getAllByRole("listitem");
  // Each kind has a sign of its own, which the style sheet draws.
  expect(items.map((li) => li.firstElementChild!.className)).toEqual([
    "ui-status ui-done",
    "ui-status ui-waits",
    "ui-status ui-failed",
  ]);
});
