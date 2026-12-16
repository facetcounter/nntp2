import { act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BRIAN, connection, PHIL, run } from "./testing.tsx";
import { useConnectionDialog } from "./useConnectionDialog.ts";

vi.mock("./api.ts");

const brian = connection(BRIAN, "brian");
const phil = connection(PHIL, "phil");

test("it opens for one connection, closes, and keeps the name of the one removed", () => {
  const { result } = run(() => useConnectionDialog([brian, phil]));
  expect(result.current.shown).toBeUndefined();
  act(() => result.current.open(phil, "remove", document.createElement("button")));
  expect(result.current.shown).toMatchObject({ c: phil, start: "remove" });
  const { onClose, onRemoved } = result.current.shown!;
  act(onClose);
  expect(result.current.shown).toBeUndefined();
  expect(result.current.removed).toBeUndefined();
  act(onRemoved);
  expect(result.current.removed).toBe("phil");
});

test("it closes when its connection is gone", () => {
  const { result } = run(() => useConnectionDialog([brian]));
  act(() => result.current.open(phil, "details", document.createElement("button")));
  expect(result.current.shown).toBeUndefined();
});
