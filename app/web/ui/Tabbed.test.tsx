import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { Tabbed } from "./Tabbed.tsx";

const TABS = [
  { id: "a", name: "First", panel: <input aria-label="In the first" /> },
  { id: "b", name: "Second", panel: <p>In the second</p> },
  { id: "c", name: "Third", panel: <p>In the third</p> },
] as const;

function Here() {
  const [open, setOpen] = useState<"a" | "b" | "c">("a");
  return <Tabbed label="Parts" tabs={TABS} open={open} onOpen={setOpen} />;
}
const tab = (name: string) => screen.getByRole("tab", { name });
const chosen = () => screen.getAllByRole("tab", { selected: true }).map((one) => one.textContent);

test("one panel shows, named by its tab, and what was typed in another stays", async () => {
  render(<Here />);
  expect(screen.getByRole("tablist", { name: "Parts" })).toBeDefined();
  expect(chosen()).toEqual(["First"]);
  expect(screen.getByRole("tabpanel", { name: "First" })).toBeDefined();
  await userEvent.type(screen.getByRole("textbox"), "soup");
  await userEvent.click(tab("Second"));
  expect(chosen()).toEqual(["Second"]);
  expect(screen.getAllByRole("tabpanel")).toEqual([screen.getByRole("tabpanel", { name: "Second" })]);
  expect(screen.queryByRole("textbox")).toBeNull();
  await userEvent.click(tab("First"));
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("soup");
});

test("the arrow keys, Home and End go from tab to tab, and Tab goes into the panel", async () => {
  render(<Here />);
  await userEvent.tab();
  expect(document.activeElement).toBe(tab("First"));
  for (const [key, name] of [
    ["ArrowRight", "Second"],
    ["End", "Third"],
    ["ArrowRight", "First"],
    ["ArrowLeft", "Third"],
    ["Home", "First"],
  ] as const) {
    await userEvent.keyboard(`{${key}}`);
    expect(chosen(), key).toEqual([name]);
    expect(document.activeElement, key).toBe(tab(name));
  }
  await userEvent.tab();
  expect(document.activeElement, "the other tabs are passed over").toBe(screen.getByRole("textbox"));
});

test("the keys that it takes do not scroll the page, and one with Alt, Control, Command or Shift is the browser's", () => {
  render(<Here />);
  const press = (init: KeyboardEventInit) => {
    const event = createEvent.keyDown(tab("First"), init);
    fireEvent(tab("First"), event);
    return event.defaultPrevented;
  };
  for (const held of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
    expect(press({ key: "ArrowRight", [held]: true }), held).toBe(false);
    expect(chosen(), held).toEqual(["First"]);
  }
  expect(press({ key: "a" })).toBe(false);
  for (const key of ["End", "Home", "ArrowRight", "ArrowLeft"]) expect(press({ key }), key).toBe(true);
});
