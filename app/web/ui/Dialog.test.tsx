import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { show } from "../testing.tsx";
import { Dialog } from "./Dialog.tsx";

vi.mock("../api.ts");

test("a dialog is open and named by its title, and says when the browser closes it", async () => {
  const onClose = vi.fn();
  show(
    <Dialog title="Publish" onClose={onClose}>
      <p>Everything?</p>
    </Dialog>,
  );
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Publish" });
  expect(dialog.open).toBe(true);
  // Strict mode closes it and opens it again. The event that comes late from that is not the user's.
  fireEvent(dialog, new Event("close"));
  expect(onClose).not.toHaveBeenCalled();
  // What Escape does in a browser.
  dialog.close();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});
