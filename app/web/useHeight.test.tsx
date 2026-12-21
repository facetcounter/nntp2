import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "./testing.tsx";
import { useHeight } from "./useHeight.ts";

vi.mock("./api.ts");

function Bar() {
  return <div ref={useHeight("--bar")}>bar</div>;
}

test("the height is on the page's root, follows each change, and goes with the element", () => {
  const changed: (() => void)[] = [];
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(change: () => void) {
        changed.push(change);
      }
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  const { unmount } = show(<Bar />);
  const height = () => document.documentElement.style.getPropertyValue("--bar");
  for (const now of [40, 64]) {
    Object.defineProperty(screen.getByText("bar"), "offsetHeight", { value: now, configurable: true });
    changed.at(-1)!();
    expect(height()).toBe(`${now}px`);
  }
  unmount();
  expect(height()).toBe("");
  expect(disconnect).toHaveBeenCalled();
  vi.unstubAllGlobals();
});
