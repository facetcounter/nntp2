/** The checks that `testing.tsx` runs after every test, each beside the same page done right. */
import { screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { thenToTop } from "./focus.ts";
import { show } from "./testing.tsx";
import { Button } from "./ui/Button.tsx";

vi.mock("./api.ts");

const press = async (page: React.ReactElement) => {
  const { user } = show(<main tabIndex={-1}>{page}</main>);
  await user.click(screen.getByRole("button"));
};

describe("a button that was pressed", () => {
  function Save({ keeps }: { keeps: boolean }) {
    const [saving, setSaving] = useState(false);
    const state = keeps ? { busy: saving } : { disabled: saving };
    return (
      <Button {...state} onClick={() => setSaving(true)}>
        Save
      </Button>
    );
  }

  test("may wait for its change with `busy`", async () => {
    await press(<Save keeps />);
    await waitFor(() => expect(screen.getByRole("button").getAttribute("aria-disabled")).toBe("true"));
  });

  // The fault is found after the test, so all that the test itself asks is true.
  test.fails("may not become `disabled` with the focus on it", async () => {
    await press(<Save keeps={false} />);
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true));
  });
});

describe("a button that goes away as it is pressed", () => {
  function Hide({ gives }: { gives: boolean }) {
    const [there, setThere] = useState(true);
    const hide = () => setThere(false);
    return there ? <button onClick={gives ? thenToTop(hide) : hide}>Hide</button> : null;
  }

  test("may give the focus to something else", async () => {
    await press(<Hide gives />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  test.fails("may not leave it nowhere", async () => {
    await press(<Hide gives={false} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
