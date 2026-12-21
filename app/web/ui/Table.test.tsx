import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Table } from "./Table.tsx";

vi.mock("../api.ts");

test("a table, in something that can scroll", () => {
  show(
    <Table aria-label="Your connections">
      <tbody>
        <tr>
          <td>brian</td>
        </tr>
      </tbody>
    </Table>,
  );
  const table = screen.getByRole("table", { name: "Your connections" });
  expect(table.parentElement!.className).toBe("ui-table");
  expect(screen.getByRole("cell", { name: "brian" })).toBeDefined();
});
