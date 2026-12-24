import { act } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { run } from "./testing.tsx";
import { useStored } from "./useStored.ts";

vi.mock("./api.ts");

afterEach(() => vi.restoreAllMocks());

/** The browser blocks site storage: even naming `localStorage` throws. */
const block = () =>
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Access is denied for this document.", "SecurityError");
  });

test("a value is kept in this browser, shows in every component, and null removes it", () => {
  const one = run(() => useStored("kept")).result;
  const other = run(() => useStored("kept")).result;
  expect(one.current[0]).toBeNull();
  act(() => one.current[1]("yes"));
  expect([one.current[0], other.current[0], localStorage.getItem("kept")]).toEqual(["yes", "yes", "yes"]);
  act(() => other.current[1](null));
  expect([one.current[0], other.current[0], localStorage.getItem("kept")]).toEqual([null, null, null]);
});

test("with storage blocked, nothing is kept, and a choice lasts while the page is open", () => {
  block();
  const one = run(() => useStored("blocked")).result;
  const other = run(() => useStored("blocked")).result;
  expect(one.current[0]).toBeNull();
  act(() => one.current[1]("yes"));
  expect([one.current[0], other.current[0]]).toEqual(["yes", "yes"]);
  act(() => other.current[1](null));
  expect([one.current[0], other.current[0]]).toEqual([null, null]);
});

test("a value that cannot be written shows, until one can be", () => {
  localStorage.setItem("full", "old");
  const { result } = run(() => useStored("full"));
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
  });
  act(() => result.current[1]("new"));
  expect(result.current[0]).toBe("new");
  full.mockRestore();
  act(() => result.current[1]("newer"));
  expect([result.current[0], localStorage.getItem("full")]).toEqual(["newer", "newer"]);
  act(() => result.current[1](null));
  expect(result.current[0]).toBeNull();
});
