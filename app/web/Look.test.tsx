import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Look } from "./Look.tsx";
import { remembered, serve, setSystem, show } from "./testing.tsx";

vi.mock("./api.ts");

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const select = (name: string) => screen.getByLabelText<HTMLSelectElement>(name);
const on = () => document.documentElement.dataset["theme"];
const says = () => screen.getByRole("status").textContent;

test("it matches the system until a look is chosen, which applies at once", async () => {
  setSystem("light");
  const { user } = show(<Look />);
  expect(within(screen.getByRole("group", { name: "Look" })).getAllByRole("radio")).toHaveLength(3);
  expect(radio("Match the system").checked).toBe(true);
  expect(on()).toBe("github-light-default");
  expect(says()).toBe("Showing now: GitHub Light Default");
  await user.click(radio("Dark"));
  expect(radio("Dark").checked).toBe(true);
  expect(on()).toBe("catppuccin-mocha");
  expect(says()).toBe("Showing now: Catppuccin Mocha");
  await user.click(radio("Match the system"));
  expect(on()).toBe("github-light-default");
});

test("the slash key goes to the search until it is switched off, and still is when the page opens again", async () => {
  serve();
  const { user, unmount } = show(<Look />);
  await remembered();
  const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: "Press / to search" });
  expect(box().checked).toBe(true);
  await user.click(box());
  expect(box().checked).toBe(false);
  unmount();
  show(<Look />);
  await waitFor(() => expect(box().checked).toBe(false));
});

test("there are twelve themes for each look, and picking one for the other look changes nothing yet", async () => {
  const { user, container } = show(<Look />);
  expect(container.querySelector("details")!.open).toBe(false);
  await user.click(screen.getByText("More themes"));
  expect(select("Light theme").options).toHaveLength(12);
  expect(select("Dark theme").options).toHaveLength(12);
  expect(select("Light theme").options[0]!.text).toBe("GitHub Light Default");
  expect(select("Dark theme").options[0]!.text).toBe("Catppuccin Mocha");

  await user.selectOptions(select("Dark theme"), "Vesper");
  expect(on()).toBe("vesper");
  await user.selectOptions(select("Light theme"), "Zenbones");
  expect(select("Light theme").value).toBe("zenbones");
  expect(on()).toBe("vesper");
  expect(says()).toBe("Showing now: Vesper");
  await user.click(radio("Light"));
  expect(says()).toBe("Showing now: Zenbones");
});
