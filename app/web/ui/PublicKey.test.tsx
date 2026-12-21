import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BRIAN, show } from "../testing.tsx";
import { PublicKey } from "./PublicKey.tsx";

vi.mock("../api.ts");

test("a public key is shown short, with the whole key on hover", () => {
  show(<PublicKey id={BRIAN} />);
  expect(screen.getByTitle(BRIAN).textContent).toBe("bbbbbbbb…bbbb");
});
