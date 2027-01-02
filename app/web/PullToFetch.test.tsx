import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Connections } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { BRIAN, connection, connections, serve, show, unready } from "./testing.tsx";
import { DRAG } from "./usePull.ts";

vi.mock("./api.ts");

const LIST = connections([connection(BRIAN, "brian")]);

/** Pulls the page down with a finger. */
function pull() {
  const finger = (clientY: number) => ({ clientX: 50, clientY });
  fireEvent.touchStart(document.body, { touches: [finger(100)], changedTouches: [finger(100)] });
  fireEvent.touchEnd(document.body, { touches: [], changedTouches: [finger(100 + DRAG)] });
}
const question = () => screen.queryByRole("dialog", { name: "Fetch from your connections?" });
const press = (name: string) => within(question()!).getByRole("button", { name });
const box = () => within(question()!).getByRole("checkbox", { name: "Don't show this again" });
const fetches = () => vi.mocked(api.refresh).mock.calls.length;
const fetchIs = (name: string) => screen.findByRole("button", { name });
const choice = (name: string) =>
  within(screen.getByRole("group", { name: "When you pull the page down at its top" })).getByRole<HTMLInputElement>(
    "radio",
    { name },
  );

async function open() {
  serve({ connections: LIST });
  vi.mocked(api.refresh).mockResolvedValue(LIST);
  const { user } = show(<App />);
  await screen.findByRole("button", { name: "brian" });
  return user;
}

test("a pull asks, and yes fetches as the button does, with no pull and no question while it runs", async () => {
  const user = await open();
  const fetched = Promise.withResolvers<Connections>();
  vi.mocked(api.refresh).mockReturnValue(fetched.promise);
  pull();
  expect(question()).not.toBeNull();
  expect(fetches(), "not before the answer").toBe(0);
  await user.click(press("Yes, fetch"));
  expect(question()).toBeNull();
  expect((await fetchIs("Fetching…")).getAttribute("aria-disabled")).toBe("true");
  expect(fetches()).toBe(1);
  pull();
  expect(question()).toBeNull();

  fetched.resolve(LIST);
  expect(await screen.findByText("Fetched from all your connections.")).toBeDefined();
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Fetch" }).disabled).toBe(false));
  pull();
  expect(question(), "a yes alone is not kept").not.toBeNull();
});

test("no fetches nothing, and the next pull asks again", async () => {
  const user = await open();
  pull();
  await user.click(press("No"));
  expect(question()).toBeNull();
  pull();
  expect(question()).not.toBeNull();
  expect(fetches()).toBe(0);
});

test("a yes that is kept makes a pull fetch with no question", async () => {
  const user = await open();
  pull();
  await user.click(box());
  expect(within(question()!).getByText(/You can change this under "Settings"/)).toBeDefined();
  await user.click(press("Yes, fetch"));
  await waitFor(() => expect(fetches()).toBe(1));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Fetch" }).disabled).toBe(false));
  pull();
  expect(question()).toBeNull();
  await waitFor(() => expect(fetches()).toBe(2));
});

test("a no that is kept makes a pull do nothing, and Settings shows it and changes it", async () => {
  const user = await open();
  pull();
  await user.click(box());
  await user.click(press("No"));
  pull();
  expect(question()).toBeNull();
  expect(fetches()).toBe(0);

  await user.click(screen.getByRole("button", { name: "Profile, hosting and settings" }));
  await user.click(screen.getByRole("link", { name: "Settings" }));
  await screen.findByRole("heading", { name: "Questions" });
  expect(choice("Do nothing").checked).toBe(true);
  await user.click(choice("Ask each time"));
  pull();
  expect(question()).not.toBeNull();
  await user.click(press("No"));

  await user.click(choice("Fetch"));
  pull();
  expect(question()).toBeNull();
  await waitFor(() => expect(fetches()).toBe(1));
});

test("closing the question is no answer, and keeps nothing", async () => {
  const user = await open();
  pull();
  await user.click(box());
  (question() as HTMLDialogElement).close();
  await waitFor(() => expect(question()).toBeNull());
  pull();
  expect(question()).not.toBeNull();
  expect(box()).toHaveProperty("checked", false);
  expect(fetches()).toBe(0);
});

test("before the user is set up a pull does nothing", async () => {
  serve({ status: unready("no-key") });
  show(<App />);
  await screen.findByRole("heading", { name: "Set up your key" });
  pull();
  expect(question()).toBeNull();
});
