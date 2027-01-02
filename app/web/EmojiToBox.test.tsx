import { act, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { EmojiToBox } from "./EmojiToBox.tsx";
import { show } from "./testing.tsx";

vi.mock("./api.ts");
// The picker is a custom element that keeps its list in IndexedDB, which the stand-in page has not got.
vi.mock("./AllEmoji.tsx", () => ({
  AllEmoji: ({ onPick }: { onPick: (emoji: string) => void }) => (
    <button data-testid="all-emoji" onClick={() => onPick("🦔")}>
      Every emoji
    </button>
  ),
}));

/** A box as a page has one, which shows what it was last told. `onText` is told too. */
function Box({ onText, saving = false }: { onText?: (text: string) => void; saving?: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("one two three");
  return (
    <>
      <textarea
        ref={box}
        aria-label="Words"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onText?.(e.target.value);
        }}
      />
      <EmojiToBox box={box} label="Add an emoji" disabled={saving} />
    </>
  );
}

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Words" });
const opener = () => screen.getByRole<HTMLButtonElement>("button", { name: "Add an emoji" });
const picker = () => screen.queryByTestId("all-emoji");

test.each([
  { where: "in the middle", from: 4, to: 4, text: "one 🦔two three" },
  { where: "in the place of what is selected", from: 4, to: 7, text: "one 🦔 three" },
  { where: "at the end", from: 13, to: 13, text: "one two three🦔" },
])("an emoji goes $where, with the cursor after it", async ({ from, to, text }) => {
  const onText = vi.fn();
  const { user } = show(<Box onText={onText} />);
  box().focus();
  box().setSelectionRange(from, to);
  expect(picker(), "the picker is not drawn yet").toBeNull();
  await user.click(opener());
  await user.click(picker()!);

  expect(onText, "the page is told, as of typing").toHaveBeenCalledExactlyOnceWith(text);
  expect(box().value).toBe(text);
  await waitFor(() => expect(picker(), "the picker has closed").toBeNull());
  expect(document.activeElement).toBe(box());
  const after = from + "🦔".length;
  expect([box().selectionStart, box().selectionEnd]).toEqual([after, after]);
  await user.keyboard("!");
  expect(box().value, "what is typed next comes after it").toBe(text.replace("🦔", "🦔!"));
});

// The stand-in page has no `execCommand`, so the tests above are of a browser without it.
afterEach(() => void Reflect.deleteProperty(document, "execCommand"));

test.each([
  { does: "types it, and it goes in once", works: true },
  { does: "refuses, and it goes in all the same", works: false },
])("the browser's own command $does", async ({ works }) => {
  const execCommand = vi.fn((_command: string, _ui: boolean, text: string) => {
    expect(document.activeElement, "it types in what has the focus").toBe(box());
    if (!works) return false;
    box().setRangeText(text, box().selectionStart, box().selectionEnd, "end");
    box().dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  });
  Object.assign(document, { execCommand });
  const onText = vi.fn();
  const { user } = show(<Box onText={onText} />);
  box().setSelectionRange(4, 7);
  await user.click(opener());
  await user.click(picker()!);
  expect(execCommand).toHaveBeenCalledExactlyOnceWith("insertText", false, "🦔");
  expect(onText).toHaveBeenCalledExactlyOnceWith("one 🦔 three");
  expect(box().value).toBe("one 🦔 three");
});

test("Escape closes the picker, changes nothing and gives the button the focus", async () => {
  const { user } = show(<Box />);
  await user.click(opener());
  picker()!.focus();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(picker()).toBeNull());
  expect(document.activeElement).toBe(opener());
  expect(box().value).toBe("one two three");
});

test("Escape gives the button the focus also when nothing had it as the picker opened", async () => {
  const { user } = show(<Box />);
  // As in Safari, where a click on a button does not give it the focus.
  expect(document.activeElement).toBe(document.body);
  act(() => document.getElementById(opener().getAttribute("popovertarget")!)!.showPopover());
  picker()!.focus();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(picker()).toBeNull());
  expect(document.activeElement).toBe(opener());
});

test("nothing goes in while what is in the box is being saved", async () => {
  const { user, rerender } = show(<Box />);
  await user.click(opener());
  // Who sends it with a key in the box has the focus there.
  box().focus();
  rerender(<Box saving />);
  expect(opener().disabled).toBe(true);
  await user.click(picker()!);
  expect(box().value).toBe("one two three");
});
