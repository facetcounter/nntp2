import { screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { content, moveFocus, usePanelFocus } from "./focus.ts";
import { show } from "./testing.tsx";

vi.mock("./api.ts");

test("a panel has the focus while it is open, and its button gets it back", async () => {
  function Panel() {
    const [open, setOpen] = useState(false);
    const { opener, box } = usePanelFocus<HTMLTextAreaElement>(open);
    return open ? (
      <>
        <textarea ref={box} aria-label="Text" />
        <button onClick={() => setOpen(false)}>Cancel</button>
      </>
    ) : (
      <button ref={opener} onClick={() => setOpen(true)}>
        Edit
      </button>
    );
  }
  const { user } = show(<Panel />);
  expect(document.activeElement, "nothing is taken at the start").toBe(document.body);
  await user.click(screen.getByRole("button", { name: "Edit" }));
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit" }));
});

test("a panel that closes by itself leaves alone someone who is typing elsewhere", async () => {
  function Panel({ open }: { open: boolean }) {
    const { opener, box } = usePanelFocus<HTMLTextAreaElement>(open);
    return (
      <>
        <button ref={opener}>Reply</button>
        {open && <textarea ref={box} aria-label="Reply" />}
        <input aria-label="Title" />
      </>
    );
  }
  const { user, rerender } = show(<Panel open={false} />);
  rerender(<Panel open />);
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Reply" }));
  await user.click(screen.getByRole("textbox", { name: "Title" }));
  rerender(<Panel open={false} />);
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Title" }));
});

test("the focus moves from what is going, or from nowhere, and not from anything else", () => {
  show(
    <>
      <h2 tabIndex={-1}>Feed</h2>
      <div data-testid="going">
        <button>Remove</button>
      </div>
      <input />
    </>,
  );
  const heading = screen.getByRole("heading");
  const going = screen.getByTestId("going");
  moveFocus(going, heading);
  expect(document.activeElement, "nothing had it").toBe(heading);
  screen.getByRole("button").focus();
  moveFocus(going, heading);
  expect(document.activeElement, "what is going had it").toBe(heading);
  screen.getByRole("textbox").focus();
  moveFocus(going, heading);
  expect(document.activeElement, "the user is typing").toBe(screen.getByRole("textbox"));
});

test("the content is the page that shows", () => {
  show(
    <>
      <main hidden tabIndex={-1} />
      <main tabIndex={-1}>Profile</main>
    </>,
  );
  expect(content()?.textContent).toBe("Profile");
});
