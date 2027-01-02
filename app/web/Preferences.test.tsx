import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { prefer, saved, serve, show, unpublished, unready } from "./testing.tsx";
import { QUESTIONS } from "./useAskFirst.ts";

vi.mock("./api.ts");

const PENDING = unpublished({ changes: [{ path: "items/1", kind: "new", what: "a post", private: false }] });
const asks = () => screen.getByRole<HTMLInputElement>("checkbox", { name: /^Ask before publishing something public/ });
const link = (name: string) => screen.getByRole("link", { name });

test("the question that was turned off when publishing is turned on again here", async () => {
  serve({ publish: PENDING });
  vi.mocked(api.publish).mockResolvedValue(PENDING);
  const { user } = show(<App />);
  const publish = () => screen.getByRole<HTMLButtonElement>("button", { name: "Publish" });
  await screen.findByTestId("publish-summary");
  await user.click(publish());
  await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
  expect(screen.getByText(/You can turn this back on under "Settings"/)).toBeDefined();
  await user.click(screen.getByRole("button", { name: "Publish now" }));

  await user.click(screen.getByRole("button", { name: "Profile, hosting and settings" }));
  await user.click(link("Settings"));
  expect((await screen.findByRole("heading", { name: "Publishing" })).tagName).toBe("H3");
  expect(
    screen.getByRole("button", { name: "Profile, hosting and settings" }).dataset["open"],
    "a line is under the gear",
  ).toBe("true");
  expect(asks().checked).toBe(false);
  await user.click(asks());
  expect(asks().checked).toBe(true);
  await waitFor(() => expect(publish().disabled).toBe(false));
  await user.click(publish());
  expect(screen.getByRole("dialog", { name: "Publish" })).toBeDefined();
  expect(api.publish).toHaveBeenCalledTimes(1);
});

test("each other question that was turned off is turned on again here", async () => {
  prefer(QUESTIONS.ghosts.key, "told");
  serve();
  const { user } = show(<App />);
  await user.click(await screen.findByRole("link", { name: "Settings" }));
  expect((await screen.findByRole("heading", { name: "Questions" })).tagName).toBe("H3");
  const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
  expect(Object.values(QUESTIONS).map((q) => box(q.label).checked)).toEqual([false, true, true, true]);
  await user.click(box(QUESTIONS.ghosts.label));
  await user.click(box(QUESTIONS.acknowledging.label));
  expect(Object.values(QUESTIONS).map((q) => [box(q.label).checked, saved()[q.key]])).toEqual([
    [true, undefined],
    [true, undefined],
    [false, "told"],
    [true, undefined],
  ]);
});

test("how large an image in a private post may be is chosen here, once the user is set up", async () => {
  location.hash = "#/preferences";
  serve();
  show(<App />);
  const heading = await screen.findByRole("heading", { name: "Private posts" });
  const list = await screen.findByRole("combobox", { name: "Largest image in a private post" });
  expect(heading.closest("section")!.contains(list)).toBe(true);
});

test("it says what is wrong with the private memory, and a change asks before the file is replaced", async () => {
  const problem = "Your private memory cannot be used: it does not open with your key.";
  serve({ memory: { memory: {}, problem } });
  vi.mocked(api.setMemory).mockResolvedValueOnce({ memory: {}, problem, question: "Replace it with a new one?" });
  location.hash = "#/preferences";
  const { user } = show(<App />);
  expect(await screen.findByText(problem)).toBeDefined();
  await user.click(screen.getByRole("radio", { name: "Light" }));
  const dialog = await screen.findByRole("dialog", { name: "Replace your private memory?" });
  expect(await screen.findByText("Your settings are not saved yet.")).toBeDefined();
  expect(within(dialog).getByText("Replace it with a new one?")).toBeDefined();
  await user.click(within(dialog).getByRole("button", { name: "Replace it" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(saved()).toEqual({ look: "light" }));
  await waitFor(() => expect(screen.queryByText(problem)).toBeNull());
  expect(vi.mocked(api.setMemory).mock.lastCall![0].confirm).toBe(true);
});

test("a post being written is still there after a look at the page, and closing it opens the feed again", async () => {
  serve();
  const { user } = show(<App />);
  await user.type(await screen.findByRole("textbox", { name: "Post" }), "Half a thou");
  await user.click(screen.getByRole("button", { name: "Profile, hosting and settings" }));
  await user.click(link("Settings"));
  await screen.findByRole("heading", { name: "Settings" });
  expect(screen.queryByRole("textbox", { name: "Post" })).toBeNull();
  await user.click(link("Close settings"));
  expect((await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Post" })).value).toBe("Half a thou");
  expect(document.activeElement, "the link that closed it is gone").toBe(screen.getByRole("main"));
});

test("it opens before the user is set up, without what belongs to an identity, and leads back to the step", async () => {
  serve({ status: unready("no-key") });
  const { user } = show(<App />);
  await screen.findByRole("heading", { name: "Set up your key" });
  await user.click(link("Settings"));
  expect(await screen.findByRole("group", { name: "Look" })).toBeDefined();
  expect(location.hash).toBe("#/preferences");
  const boxes = within(screen.getByRole("main")).getAllByRole("checkbox");
  expect(boxes, "the search key, and no question").toEqual([
    screen.getByRole("checkbox", { name: "Press / to search" }),
  ]);
  expect(screen.queryByRole("group", { name: "When to publish" })).toBeNull();
  await user.click(link("Back to setting up"));
  expect(await screen.findByRole("heading", { name: "Set up your key" })).toBeDefined();
});

test("a reload before the user is set up keeps the page open", async () => {
  location.hash = "#/preferences";
  serve({ status: unready("no-key") });
  show(<App />);
  expect(await screen.findByRole("link", { name: "Back to setting up" })).toBeDefined();
  expect(location.hash).toBe("#/preferences");
});
