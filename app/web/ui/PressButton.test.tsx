import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Act } from "./Act.tsx";
import { Button } from "./Button.tsx";

vi.mock("../api.ts");

const button = () => screen.getByRole<HTMLButtonElement>("button");
/** Presses it `times` times before any timer runs, which is how the page hears that a change has started. */
const pressAtOnce = (times: number) => {
  for (let i = 0; i < times; i++) fireEvent.click(button());
};
/** Longer than a press is held. */
const released = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

describe.each([
  ["Button", Button],
  ["Act", Act],
])("%s", (_, Piece) => {
  test("a busy one keeps the focus, shows what it waits for, and does nothing when it is pressed", async () => {
    const press = vi.fn();
    const draw = (busy: boolean) => (
      <Piece busy={busy} waiting="Fetching…" disabled={busy} onClick={press}>
        Fetch
      </Piece>
    );
    const { user, rerender } = show(draw(false));
    expect([button().textContent, button().getAttribute("aria-disabled")]).toEqual(["Fetch", null]);
    await user.click(button());
    expect(press).toHaveBeenCalledTimes(1);
    await released();

    rerender(draw(true));
    expect(document.activeElement).toBe(button());
    expect(button().textContent).toBe("Fetching…");
    expect([button().disabled, button().getAttribute("aria-disabled")]).toEqual([false, "true"]);
    await user.click(button());
    await user.keyboard("{Enter}");
    expect(press).toHaveBeenCalledTimes(1);

    rerender(draw(false));
    expect([button().textContent, button().getAttribute("aria-disabled")]).toEqual(["Fetch", null]);
    await user.keyboard("{Enter}");
    expect(press).toHaveBeenCalledTimes(2);
  });

  test("without words for it a busy one keeps its own, and one that waits for something else is disabled", () => {
    const { rerender } = show(<Piece busy>Save</Piece>);
    expect(button().textContent).toBe("Save");
    rerender(
      <Piece busy={false} disabled>
        Save
      </Piece>,
    );
    expect(button().disabled).toBe(true);
  });

  test("two presses with no drawing between them count once, and one that changed nothing leaves it working", async () => {
    const press = vi.fn();
    show(
      <Piece busy={false} onClick={press}>
        Save
      </Piece>,
    );
    pressAtOnce(2);
    expect(press).toHaveBeenCalledTimes(1);
    await released();
    pressAtOnce(1);
    expect(press).toHaveBeenCalledTimes(2);
  });

  test("one that starts no change counts every press", () => {
    const press = vi.fn();
    show(<Piece onClick={press}>More</Piece>);
    pressAtOnce(2);
    expect(press).toHaveBeenCalledTimes(2);
  });

  test("a form is sent once, by a press or by Return, and not while it is busy", async () => {
    const send = vi.fn();
    function Form() {
      const [busy, setBusy] = useState(false);
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
            // As late as TanStack Query says it.
            setTimeout(() => setBusy(true));
          }}
        >
          <input />
          <Piece type="submit" busy={busy}>
            Send
          </Piece>
        </form>
      );
    }
    const { user } = show(<Form />);
    pressAtOnce(2);
    expect(send).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button().getAttribute("aria-disabled")).toBe("true"));
    await released();
    await user.click(button());
    await user.type(screen.getByRole("textbox"), "Hello{Enter}");
    expect(send).toHaveBeenCalledTimes(1);
  });
});
