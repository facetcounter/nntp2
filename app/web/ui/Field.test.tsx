import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Field } from "./Field.tsx";

vi.mock("../api.ts");

const box = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Location" });

test("the control is found by its label, and nothing describes it when there is nothing to say", () => {
  show(<Field label="Location">{(control) => <input {...control} />}</Field>);
  expect(screen.getByLabelText("Location")).toBe(box());
  expect(box().getAttribute("aria-describedby")).toBeNull();
  expect(box().getAttribute("aria-invalid")).toBeNull();
});

test("the hint and the error describe it, and the error is read out", () => {
  show(
    <Field label="Location" hint="Where it is." error="That is no address.">
      {(control) => <input {...control} />}
    </Field>,
  );
  expect(screen.getByRole("textbox", { description: "Where it is. That is no address." })).toBe(box());
  expect(box().getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("alert").textContent).toBe("That is no address.");
});
