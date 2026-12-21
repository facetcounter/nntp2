import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Notice } from "./Notice.tsx";

vi.mock("../api.ts");

test("a notice is in the page before it has something to say", () => {
  const { rerender } = show(
    <Notice>
      {false}
      {undefined}
    </Notice>,
  );
  const place = screen.getByRole("status");
  expect(place.childElementCount).toBe(0);
  rerender(<Notice kind="waits">Saved, and not published yet.</Notice>);
  expect(screen.getByRole("status")).toBe(place);
  expect(place.textContent).toBe("Saved, and not published yet.");
  expect(place.firstElementChild!.className).toBe("ui-status ui-waits");
});
