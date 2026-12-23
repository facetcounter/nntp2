import { act, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { appState, outdated, serve } from "./testing.tsx";

vi.mock("./api.ts");

test("the app looks for a new version once as it opens, and offers what it finds", async () => {
  serve({ app: appState() });
  vi.mocked(api.checkApp).mockResolvedValue(outdated());
  document.body.innerHTML = '<div id="root"></div>';
  await act(() => import("./main.tsx"));
  const box = await screen.findByTestId("update");
  expect(await within(box).findByText("A new version of nntp2 is available")).toBeDefined();
  expect(api.checkApp).toHaveBeenCalledTimes(1);
});
