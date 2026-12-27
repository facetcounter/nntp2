import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { feedActions, item, ME, run, settle } from "./testing.tsx";
import { useOwn } from "./useOwn.ts";

vi.mock("./api.ts");

const mine = item(ME, "mine", { key: `${ME}/mine/2`, title: "Hello", text: "All" });

function start(isPost = true, actions = feedActions()) {
  const { result } = run(() => useOwn(mine, isPost, actions));
  return { result, actions };
}

test("an edit starts from the item each time, whatever was typed before", () => {
  const { result, actions } = start();
  expect(result.current.mode).toBe("view");
  act(() => result.current.edit());
  act(() => result.current.setTitle("Other"));
  act(() => result.current.setText("Other"));
  act(() => result.current.cancel());
  expect(result.current.mode).toBe("view");
  act(() => result.current.edit());
  expect(result.current).toMatchObject({ mode: "edit", title: "Hello", text: "All" });
  expect(actions.edit).not.toHaveBeenCalled();
});

test("an edit of the version shown stays open until it is saved, and when it is refused", async () => {
  const { result, actions } = start();
  const answer = Promise.withResolvers<boolean>();
  actions.edit.mockResolvedValueOnce(false).mockReturnValueOnce(answer.promise);
  act(() => result.current.edit());
  act(() => result.current.setText("All of you"));
  await settle(() => result.current.save());
  expect(actions.edit).toHaveBeenCalledExactlyOnceWith(`${ME}/mine/2`, { title: "Hello", text: "All of you" });
  expect(result.current).toMatchObject({ mode: "edit", text: "All of you" });

  act(() => result.current.save());
  expect(result.current.mode).toBe("edit");
  answer.resolve(true);
  await waitFor(() => expect(result.current.mode).toBe("view"));
});

test("an edit is of the version it was opened on, also when a newer one arrives meanwhile", async () => {
  const actions = feedActions();
  let shown = mine;
  const { result, rerender } = run(() => useOwn(shown, true, actions));
  act(() => result.current.edit());
  shown = { ...mine, key: `${ME}/mine/3`, text: "Newer" };
  rerender();
  await settle(() => result.current.save());
  expect(actions.edit).toHaveBeenLastCalledWith(`${ME}/mine/2`, { title: "Hello", text: "All" });
  act(() => result.current.cancel());
  act(() => result.current.edit());
  await settle(() => result.current.save());
  expect(actions.edit).toHaveBeenLastCalledWith(`${ME}/mine/3`, { title: "Hello", text: "Newer" });
});

test("it is being saved while an edit of the same item is", () => {
  const { result, actions } = start();
  expect(result.current.saving).toBe(false);
  actions.isEditing.mockImplementation((ref) => ref === mine.key);
  expect(start(true, actions).result.current.saving).toBe(true);
});

test("a reply is saved with no title", async () => {
  const { result, actions } = start(false);
  act(() => result.current.edit());
  await settle(() => result.current.save());
  expect(actions.edit).toHaveBeenCalledExactlyOnceWith(`${ME}/mine/2`, { text: "All" });
});

test("an edit cannot be saved without text, or while another change runs", () => {
  const { result } = start();
  act(() => result.current.edit());
  expect(result.current.canSave).toBe(true);
  act(() => result.current.setText(" \n"));
  expect(result.current.canSave).toBe(false);

  const busy = start(true, feedActions(true)).result;
  act(() => busy.current.edit());
  expect(busy.current.canSave).toBe(false);
});

test("a removal asks first, then removes every version and stops asking at once", () => {
  const { result, actions } = start();
  actions.remove.mockReturnValue(new Promise(() => undefined));
  const button = document.createElement("button");
  result.current.removeButton.current = button;
  act(() => result.current.askRemove());
  expect(result.current.mode).toBe("remove");
  expect(actions.remove).not.toHaveBeenCalled();
  act(() => result.current.remove());
  expect(actions.remove).toHaveBeenCalledExactlyOnceWith(`${ME}/mine`, button, false);
  expect(result.current.mode).toBe("view");
});
