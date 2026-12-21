import { screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Act } from "./Act.tsx";
import { Row, Rows } from "./Rows.tsx";

vi.mock("../api.ts");

test("a list, whose rows have a start, an end and what is under them", () => {
  show(
    <Rows aria-label="Connections">
      <Row start="brian" end={<Act>Details</Act>} data-testid="brian">
        <p>Could not be reached.</p>
      </Row>
      <Row start="phil" />
    </Rows>,
  );
  const rows = within(screen.getByRole("list", { name: "Connections" })).getAllByRole("listitem");
  expect(rows.map((r) => r.textContent)).toEqual(["brianDetailsCould not be reached.", "phil"]);
  expect(screen.getByTestId("brian")).toBe(rows[0]);
});
