import { expect, test, vi } from "vitest";
import { run } from "./testing.tsx";
import { useLatest } from "./useLatest.ts";

vi.mock("./api.ts");

test("what was taken before a change has the value from after it", () => {
  let value = "Yes";
  const { result, rerender } = run(() => useLatest(value));
  const taken = result.current;
  expect(taken.current).toBe("Yes");
  value = "No";
  rerender();
  expect(taken.current).toBe("No");
});
