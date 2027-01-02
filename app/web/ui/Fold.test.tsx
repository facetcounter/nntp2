import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { Fold } from "./Fold.tsx";

test("it is a button with its label and what is under it, and says whether it is open", async () => {
  const toggle = vi.fn();
  const { rerender } = render(<Fold open={false} onToggle={toggle} label="phils" under="Amazon S3, 2 guests" />);
  const button = screen.getByRole("button", { name: "phils Amazon S3, 2 guests" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await userEvent.click(button);
  expect(toggle).toHaveBeenCalledTimes(1);
  rerender(<Fold open onToggle={toggle} label="phils" />);
  expect(screen.getByRole("button", { name: "phils" }).getAttribute("aria-expanded")).toBe("true");
});
