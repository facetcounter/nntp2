import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Hint } from "./Hint.tsx";

test("a hint is a paragraph, and takes what one takes", () => {
  render(<Hint id="about">Nothing is published yet.</Hint>);
  const hint = screen.getByText("Nothing is published yet.");
  expect([hint.tagName, hint.id]).toEqual(["P", "about"]);
});
