import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Tag } from "./Tag.tsx";

vi.mock("../api.ts");

test("it shows its word", () => {
  show(<Tag>vote</Tag>);
  expect(screen.getByText("vote").className).toBe("ui-tag");
});
