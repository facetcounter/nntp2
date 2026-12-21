import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Act } from "./Act.tsx";
import { Status } from "./Status.tsx";

vi.mock("../api.ts");

test.each(["done", "waits", "failed", "note"] as const)("%s has its own look, and only the words are text", (kind) => {
  show(
    <Status kind={kind} data-testid="status">
      It is so.
    </Status>,
  );
  const status = screen.getByTestId("status");
  expect(status.className).toBe(`ui-status ui-${kind}`);
  expect(status.textContent).toBe("It is so.");
  expect(status.getAttribute("role"), "read out only when it is told to be").toBeNull();
});

test("it takes a role, and shows what settles it", () => {
  show(
    <Status kind="failed" role="alert" action={<Act>Try again</Act>}>
      It broke.
    </Status>,
  );
  expect(screen.getByRole("alert").contains(screen.getByRole("button", { name: "Try again" }))).toBe(true);
});
