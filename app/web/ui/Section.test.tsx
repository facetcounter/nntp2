import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Act } from "./Act.tsx";
import { Section } from "./Section.tsx";

vi.mock("../api.ts");

test("its label is a heading of its level, with its actions beside it", () => {
  show(
    <Section label="Connections" actions={<Act>Add</Act>}>
      <Section label="Strays" level={3} />
    </Section>,
  );
  const heading = screen.getByRole("heading", { level: 2, name: "Connections" });
  expect(heading.parentElement!.contains(screen.getByRole("button", { name: "Add" }))).toBe(true);
  expect(heading.getAttribute("tabindex")).toBeNull();
  expect(screen.getByRole("heading", { level: 3, name: "Strays" })).toBeDefined();
});

test("a script can move the focus to its label when it is given a ref", () => {
  const heading = { current: null as HTMLHeadingElement | null };
  show(<Section label="Connections" heading={heading} />);
  heading.current!.focus();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Connections" }));
});

test("what is said about the label is between it and the rest", () => {
  show(
    <Section label="Bike trip" under={<p>brianKantor</p>}>
      <p>The rest</p>
    </Section>,
  );
  expect(screen.getByText("The rest").parentElement!.textContent).toBe("Bike tripbrianKantorThe rest");
});
