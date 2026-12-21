import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Act } from "./Act.tsx";

vi.mock("../api.ts");

test("without an address it is a button that sends no form", async () => {
  const [press, send] = [vi.fn(), vi.fn()];
  const { user } = show(
    <form onSubmit={send}>
      <Act onClick={press}>Reply</Act>
    </form>,
  );
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Reply" });
  expect(button.textContent, "the brackets are the style sheet's").toBe("Reply");
  await user.click(button);
  expect(press).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();
});

test("with an address it is a link", () => {
  show(
    <Act href="#/votes" aria-current="page">
      Votes
    </Act>,
  );
  const link = screen.getByRole("link", { name: "Votes" });
  expect(link.getAttribute("href")).toBe("#/votes");
  expect(link.getAttribute("aria-current")).toBe("page");
  expect(screen.queryByRole("button")).toBeNull();
});
