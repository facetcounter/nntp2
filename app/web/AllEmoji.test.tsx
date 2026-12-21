import { render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AllEmoji } from "./AllEmoji.tsx";

// The picker keeps its list in IndexedDB, which the stand-in page has not got. Its element stays an empty one here.
vi.mock("emoji-picker-element", () => ({}));

const chosen = (detail: object) => Object.assign(new Event("emoji-click"), { detail });

test("the picker reads its list from this computer, and passes on the emoji that is chosen", () => {
  const onPick = vi.fn();
  const { container, unmount } = render(<AllEmoji onPick={onPick} />);
  const picker = container.querySelector("emoji-picker")!;
  const source = picker.getAttribute("data-source")!;
  expect(source).toContain("emoji-picker-element-data/en/emojibase/data.json");
  expect(source, "no other server is asked").not.toMatch(/^(https?:)?\/\//);

  picker.dispatchEvent(chosen({ unicode: "🦔" }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith("🦔");
  picker.dispatchEvent(chosen({ name: "one with no character" }));
  expect(onPick).toHaveBeenCalledTimes(1);

  unmount();
  picker.dispatchEvent(chosen({ unicode: "🦔" }));
  expect(onPick, "it stops listening when it goes").toHaveBeenCalledTimes(1);
});

test("the function it calls is the one it has now", () => {
  const [first, second] = [vi.fn(), vi.fn()];
  const { container, rerender } = render(<AllEmoji onPick={first} />);
  rerender(<AllEmoji onPick={second} />);
  container.querySelector("emoji-picker")!.dispatchEvent(chosen({ unicode: "🦔" }));
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledExactlyOnceWith("🦔");
});
