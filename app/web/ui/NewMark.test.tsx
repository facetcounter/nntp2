import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { NewMark } from "./NewMark.tsx";

vi.mock("../api.ts");

test("a mark is in the name of what it is on, and the dot itself has no text", () => {
  show(
    <a href="#/votes">
      Votes
      <NewMark />
    </a>,
  );
  const link = screen.getByRole("link", { name: "Votes, new" });
  expect(link.querySelector("[aria-hidden]")!.textContent).toBe("");
});
