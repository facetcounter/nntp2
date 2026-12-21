import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { MONDAY, show } from "../testing.tsx";
import { Meta } from "./Meta.tsx";
import { Time } from "./Time.tsx";

vi.mock("../api.ts");

test("it is one paragraph with what it is given", () => {
  show(
    <Meta data-testid="meta">
      brian <Time at={MONDAY} />
    </Meta>,
  );
  const meta = screen.getByTestId("meta");
  expect(meta.tagName).toBe("P");
  expect(meta.querySelector("time")!.dateTime).toBe(MONDAY);
});
