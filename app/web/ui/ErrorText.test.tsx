import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { ErrorText } from "./ErrorText.tsx";

vi.mock("../api.ts");

test("an error is an alert, and no error is nothing", () => {
  const { rerender } = show(<ErrorText error={new Error("it broke")} />);
  expect(screen.getByRole("alert").textContent).toBe("it broke");
  rerender(<ErrorText error={null} />);
  expect(screen.queryByRole("alert")).toBeNull();
});
