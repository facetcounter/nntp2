import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { KeyValue, Pair } from "./KeyValue.tsx";

vi.mock("../api.ts");

test("each name is a term, with what it is after it", () => {
  show(
    <KeyValue>
      <Pair name="Handle">brianKantor</Pair>
      <Pair name="Alias">brian</Pair>
    </KeyValue>,
  );
  expect(screen.getAllByRole("term").map((t) => [t.textContent, t.nextElementSibling!.textContent])).toEqual([
    ["Handle", "brianKantor"],
    ["Alias", "brian"],
  ]);
});
