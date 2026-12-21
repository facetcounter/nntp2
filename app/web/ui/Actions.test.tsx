import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Act } from "./Act.tsx";
import { Actions } from "./Actions.tsx";

vi.mock("../api.ts");

test("it holds its controls, and passes on what names it", () => {
  show(
    <Actions role="group" aria-label="What to do">
      <Act>Reply</Act>
      <Act>Edit</Act>
    </Actions>,
  );
  const group = screen.getByRole("group", { name: "What to do" });
  expect([...group.children].map((c) => c.textContent)).toEqual(["Reply", "Edit"]);
});
