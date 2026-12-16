import { act, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { BRIAN, feedActions, run, settle } from "./testing.tsx";
import { useRespond } from "./useRespond.ts";

vi.mock("./api.ts");
afterEach(() => document.body.replaceChildren());

const REF = `${BRIAN}/post/2`;

function start(actions = feedActions()) {
  const { result } = run(() => useRespond(REF, actions));
  return { result, actions };
}

test("the reply box opens and closes, and keeps what is in it", () => {
  const { result } = start();
  expect(result.current.replying).toBe(false);
  act(() => result.current.toggle());
  expect(result.current.replying).toBe(true);
  act(() => result.current.setText("Yes"));
  act(() => result.current.cancel());
  expect(result.current.replying).toBe(false);
  act(() => result.current.toggle());
  expect(result.current).toMatchObject({ replying: true, text: "Yes" });
  act(() => result.current.toggle());
  expect(result.current.replying).toBe(false);
});

test("a reply stays until it is saved, and when it is refused", async () => {
  const { result, actions } = start();
  const answer = Promise.withResolvers<boolean>();
  actions.reply.mockResolvedValueOnce(false).mockReturnValueOnce(answer.promise);
  act(() => result.current.toggle());
  act(() => result.current.setText("Yes"));
  await settle(() => result.current.send());
  expect(actions.reply).toHaveBeenCalledExactlyOnceWith(REF, "Yes");
  expect(result.current).toMatchObject({ replying: true, text: "Yes" });

  act(() => result.current.send());
  expect(result.current).toMatchObject({ replying: true, text: "Yes" });
  answer.resolve(true);
  await waitFor(() => expect(result.current).toMatchObject({ replying: false, text: "" }));
});

test("it is being saved while a reply to the same item is", () => {
  const { result, actions } = start();
  expect(result.current.saving).toBe(false);
  actions.isReplying.mockImplementation((ref) => ref === REF);
  expect(start(actions).result.current.saving).toBe(true);
});

test("a reply cannot be sent without text, or while another change runs", () => {
  const { result } = start();
  act(() => result.current.setText(" \n"));
  expect(result.current.canSend).toBe(false);
  act(() => result.current.setText("Yes"));
  expect(result.current.canSend).toBe(true);

  const busy = start(feedActions(true)).result;
  act(() => busy.current.setText("Yes"));
  expect(busy.current.canSend).toBe(false);
});

test("the picker closes once the reaction is saved, and its button gets the focus", async () => {
  const { result, actions } = start();
  actions.react.mockResolvedValueOnce(false);
  const picker = document.createElement("div");
  const add = document.createElement("button");
  document.body.append(picker, add);
  const hidePopover = vi.fn();
  picker.hidePopover = hidePopover;
  result.current.picker.current = picker;
  result.current.add.current = add;

  await settle(() => result.current.react("👍"));
  expect(actions.react).toHaveBeenCalledExactlyOnceWith(REF, "👍", false);
  expect(hidePopover, "it stays open when that failed").not.toHaveBeenCalled();
  expect(document.activeElement).toBe(document.body);

  await settle(() => result.current.react("👍"));
  expect(hidePopover).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(add);
});
