import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Button } from "./Button.tsx";

vi.mock("../api.ts");

test("it sends a form only when it says so, and danger looks different", () => {
  show(
    <>
      <Button>Post</Button>
      <Button type="submit">Send</Button>
      <Button danger>Remove</Button>
    </>,
  );
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
  expect(button("Post").type).toBe("button");
  expect(button("Send").type).toBe("submit");
  expect(button("Post").className).toBe("ui-button");
  expect(button("Remove").className).toBe("ui-button ui-danger");
});
