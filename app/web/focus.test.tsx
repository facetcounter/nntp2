import { screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { content, moveFocus, moveFocusToTop, useFocusAfter, usePanelFocus } from "./focus.ts";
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

describe("a button that goes away", () => {
  /** Two pages, of which the second shows. Its button takes itself away, and its heading is `heading`. */
  function Pages({ heading }: { heading: React.ReactNode }) {
    const [there, setThere] = useState(true);
    return (
      <>
        <main hidden tabIndex={-1}>
          <h2>Feed</h2>
        </main>
        <main tabIndex={-1}>
          <div hidden>
            <h2>Left out</h2>
          </div>
          {heading}
          <input />
          {there && (
            <button
              onClick={(e) => {
                setThere(false);
                moveFocusToTop(e.currentTarget);
              }}
            >
              Hide
            </button>
          )}
        </main>
      </>
    );
  }

  test("gives the focus to the first heading that shows on the page", async () => {
    const { user } = show(
      <Pages
        heading={
          <>
            <h3>Ghosts</h3>
            <h2>More</h2>
          </>
        }
      />,
    );
    await user.click(screen.getByRole("button"));
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Ghosts" }));
  });

  test("gives it to the page when that has no heading", async () => {
    const { user } = show(<Pages heading={null} />);
    await user.click(screen.getByRole("button"));
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  test("leaves alone someone who has gone on to something else", () => {
    show(<Pages heading={<h2>Ghosts</h2>} />);
    screen.getByRole("textbox").focus();
    moveFocusToTop(screen.getByRole("button"));
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });
});

describe("a part that is drawn again once a change is saved", () => {
  function Vote({ open }: { open: boolean | undefined }) {
    const card = useRef<HTMLDivElement>(null);
    useFocusAfter(open, () => moveFocus(null, card.current));
    return (
      <div ref={card} tabIndex={-1} data-testid="card">
        {open !== false && <button>Vote</button>}
        <input />
      </div>
    );
  }

  test("gets the focus when what had it has gone", () => {
    const { rerender } = show(<Vote open />);
    screen.getByRole("button").focus();
    rerender(<Vote open={false} />);
    expect(document.activeElement).toBe(screen.getByTestId("card"));
  });

  test("leaves alone someone who had it nowhere, or on something that stays", () => {
    const { rerender } = show(<Vote open />);
    screen.getByRole("textbox").focus();
    rerender(<Vote open={false} />);
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    screen.getByRole("textbox").blur();
    rerender(<Vote open />);
    rerender(<Vote open={false} />);
    expect(document.activeElement).toBe(document.body);
  });

  test("does nothing when the value is known for the first time", () => {
    const { rerender } = show(<Vote open={undefined} />);
    screen.getByRole("button").focus();
    rerender(<Vote open={false} />);
    expect(document.activeElement).toBe(document.body);
  });
});
