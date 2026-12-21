import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Choice, Choices } from "./Choices.tsx";

vi.mock("../api.ts");

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });

test("with one, the choices are radio buttons of one group, apart from any other", async () => {
  const change = vi.fn();
  const pair = (legend: string) => (
    <Choices legend={legend} one>
      <Choice chosen onChange={change}>{`${legend}: light`}</Choice>
      <Choice chosen={false} onChange={change}>{`${legend}: dark`}</Choice>
    </Choices>
  );
  const { user } = show(
    <>
      {pair("Look")}
      {pair("Other")}
    </>,
  );
  expect(screen.getByRole("group", { name: "Look" }).contains(radio("Look: dark"))).toBe(true);
  expect(radio("Look: light").name).toBe(radio("Look: dark").name);
  expect(radio("Look: light").name).not.toBe(radio("Other: light").name);
  await user.click(radio("Look: dark"));
  expect(change).toHaveBeenCalledTimes(1);
  expect(change).toHaveBeenCalledWith(true);
});

test("what it means shows on hover and is read out, and is not in its name", () => {
  show(
    <Choice chosen={false} onChange={vi.fn()} means="Nothing waits.">
      At once
    </Choice>,
  );
  const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "At once", description: "Nothing waits." });
  expect(box.labels![0]!.title).toBe("Nothing waits.");
});

test("otherwise they are checkboxes, and the line under one describes it", async () => {
  const change = vi.fn();
  const { user } = show(
    <Choices legend="Who">
      <Choice chosen onChange={change}>
        brian
      </Choice>
      <Choice chosen={false} disabled onChange={change} note="Cannot be chosen yet.">
        phil
      </Choice>
    </Choices>,
  );
  const phil = screen.getByRole<HTMLInputElement>("checkbox", { name: "phil", description: "Cannot be chosen yet." });
  expect(phil.disabled).toBe(true);
  const brian = screen.getByRole("checkbox", { name: "brian" });
  expect(brian.getAttribute("aria-describedby")).toBeNull();
  await user.click(brian);
  expect(change).toHaveBeenCalledWith(false);
});
