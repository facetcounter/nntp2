import { act, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { BRIAN, feed, ME, run, signed } from "./testing.tsx";
import { useFeedActions } from "./useFeedActions.ts";

vi.mock("./api.ts");
afterEach(() => document.body.replaceChildren());

const REMOVED = { ...feed(), removed: 1, sent: "yes" } as const;
const REF = `${BRIAN}/post/1`;
const start = () => run(useFeedActions).result;

/** Runs a change to its end, and gives whether it says it worked. */
async function finish(change: () => Promise<boolean>) {
  let worked: boolean | undefined;
  await act(async () => void (worked = await change()));
  return worked;
}

test("each change goes to its own route, and says that it worked", async () => {
  for (const call of [api.reply, api.react, api.edit]) vi.mocked(call).mockResolvedValue(signed());
  for (const call of [api.unreact, api.remove]) vi.mocked(call).mockResolvedValue(REMOVED);
  const result = start();
  const { actions } = result.current;
  expect(await finish(() => actions.reply(REF, "Yes"))).toBe(true);
  expect(api.reply).toHaveBeenCalledExactlyOnceWith({ ref: REF, text: "Yes" });
  expect(await finish(() => actions.edit(REF, { title: "T", text: "Yes" }))).toBe(true);
  expect(api.edit).toHaveBeenCalledExactlyOnceWith({ ref: REF, title: "T", text: "Yes" });
  expect(await finish(() => actions.react(REF, "👍", false))).toBe(true);
  expect(api.react).toHaveBeenCalledExactlyOnceWith({ ref: REF, emoji: "👍" });
  expect(api.unreact).not.toHaveBeenCalled();
  expect(result.current.notice).toBeUndefined();
  expect(await finish(() => actions.react(REF, "👍", true))).toBe(true);
  expect(api.unreact).toHaveBeenCalledExactlyOnceWith({ ref: REF, emoji: "👍" });
  expect(await finish(() => actions.remove(`${ME}/mine`, null))).toBe(true);
  expect(api.remove).toHaveBeenCalledExactlyOnceWith(`${ME}/mine`);
});

test("what may remain is said after something is taken back, until the next change", async () => {
  vi.mocked(api.unreact).mockResolvedValue(REMOVED);
  vi.mocked(api.remove).mockResolvedValue({ ...REMOVED, sent: "no" });
  vi.mocked(api.reply).mockResolvedValueOnce(signed()).mockRejectedValueOnce(new Error("the disk is full"));
  const result = start();
  await finish(() => result.current.actions.react(REF, "👍", true));
  expect(result.current.notice).toMatch(/Copies may remain/);
  await finish(() => result.current.actions.reply(REF, "Yes"));
  expect(result.current.notice).toBeUndefined();
  await finish(() => result.current.actions.remove(`${ME}/mine`, null));
  expect(result.current.notice).toMatch(/never published, so nobody has it/);
  await finish(() => result.current.actions.reply(REF, "Yes"));
  expect(result.current.notice, "nor beside an error").toBeUndefined();
});

test("the error is that of the last change, and goes once something works", async () => {
  vi.mocked(api.reply).mockRejectedValue(new Error("the disk is full"));
  vi.mocked(api.react).mockResolvedValue(signed());
  const result = start();
  expect(result.current.error).toBeNull();
  expect(await finish(() => result.current.actions.reply(REF, "Yes"))).toBe(false);
  await waitFor(() => expect(result.current.error?.message).toBe("the disk is full"));
  // Which change was last is told by the clock, in milliseconds.
  await new Promise((done) => setTimeout(done, 5));
  await finish(() => result.current.actions.react(REF, "👍", false));
  await waitFor(() => expect(result.current.error).toBeNull());
});

test("it is busy while a change runs", async () => {
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.react>>>();
  vi.mocked(api.react).mockReturnValue(answer.promise);
  const result = start();
  expect(result.current.actions.busy).toBe(false);
  act(() => void result.current.actions.react(REF, "👍", false));
  await waitFor(() => expect(result.current.actions.busy).toBe(true));
  answer.resolve(signed());
  await waitFor(() => expect(result.current.actions.busy).toBe(false));
});

test("it says which item a reply or an edit is being saved for, in any version", async () => {
  const replied = Promise.withResolvers<Awaited<ReturnType<typeof api.reply>>>();
  const edited = Promise.withResolvers<Awaited<ReturnType<typeof api.edit>>>();
  vi.mocked(api.reply).mockReturnValue(replied.promise);
  vi.mocked(api.edit).mockReturnValue(edited.promise);
  const result = start();
  const now = (ref: string) => [result.current.actions.isReplying(ref), result.current.actions.isEditing(ref)];
  expect(now(REF)).toEqual([false, false]);

  act(() => void result.current.actions.reply(REF, "Yes"));
  await waitFor(() => expect(now(REF)).toEqual([true, false]));
  expect(now(`${BRIAN}/post/2`)).toEqual([true, false]);
  expect(now(`${BRIAN}/other/1`)).toEqual([false, false]);
  replied.resolve(signed());
  await waitFor(() => expect(now(REF)).toEqual([false, false]));

  act(() => void result.current.actions.edit(REF, { text: "Yes" }));
  await waitFor(() => expect(now(REF)).toEqual([false, true]));
  edited.resolve(signed());
  await waitFor(() => expect(now(REF)).toEqual([false, false]));
});

test("the heading gets the focus after a removal, and not when it fails", async () => {
  vi.mocked(api.remove).mockRejectedValueOnce(new Error("no")).mockResolvedValueOnce(REMOVED);
  const result = start();
  const heading = document.createElement("h2");
  heading.tabIndex = -1;
  const button = document.createElement("button");
  document.body.append(heading, button);
  result.current.heading.current = heading;
  button.focus();
  await finish(() => result.current.actions.remove(`${ME}/mine`, button));
  expect(document.activeElement).toBe(button);
  await finish(() => result.current.actions.remove(`${ME}/mine`, button));
  expect(document.activeElement).toBe(heading);
});

test("a removal that only asked did not work, and leaves the focus on its button", async () => {
  vi.mocked(api.remove).mockResolvedValueOnce({ ...REMOVED, question: "Remove the offer?" });
  const result = start();
  const heading = document.createElement("h2");
  heading.tabIndex = -1;
  const button = document.createElement("button");
  document.body.append(heading, button);
  result.current.heading.current = heading;
  button.focus();
  expect(await finish(() => result.current.actions.remove(`${ME}/mine`, button))).toBe(false);
  expect(document.activeElement).toBe(button);
  expect(result.current.notice).toBe("Nothing was removed. Remove the offer?");
});
