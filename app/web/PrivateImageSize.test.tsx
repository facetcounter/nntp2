import { screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { isPrivateImageLimit } from "../../src/image.ts";
import type { Status } from "../types.ts";
import { api } from "./api.ts";
import { PrivateImageSize, SIZES } from "./PrivateImageSize.tsx";
import { expectAccessible, serve, show, status } from "./testing.tsx";

vi.mock("./api.ts");

const list = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Largest image in a private post" });
const shown = () => [...list().options].map((o) => o.textContent);

async function draw(privateImageBytes = 500_000) {
  serve({ status: status({ privateImageBytes }) });
  const page = show(<PrivateImageSize />);
  await screen.findByRole("combobox");
  return page;
}

test("every size in the list is one that the server takes", () => {
  expect(SIZES.filter((bytes) => !isPrivateImageLimit(bytes))).toEqual([]);
});

test("a size is kept once it is chosen, and nothing is published after it", async () => {
  vi.mocked(api.limitPrivateImages).mockImplementation((bytes) => {
    const next = status({ privateImageBytes: bytes, publishes: "at-once" });
    serve({ status: next });
    return Promise.resolve(next);
  });
  const { user, container } = await draw();
  expect(list().value).toBe("500000");
  expect(shown()).toEqual(["263 KB", "500 KB", "1 MB", "2 MB", "5 MB"]);
  expect(document.getElementById(list().getAttribute("aria-describedby")!)!.textContent).toMatch(/is made smaller/);
  await expectAccessible(container);
  await user.selectOptions(list(), "2 MB");
  expect(api.limitPrivateImages).toHaveBeenCalledExactlyOnceWith(2_000_000);
  await waitFor(() => expect(list().value).toBe("2000000"));
  expect(api.publishAtOnce).not.toHaveBeenCalled();
});

test("the size that was chosen shows while it is saved, and a second choice waits for the first", async () => {
  const answers = [Promise.withResolvers<Status>(), Promise.withResolvers<Status>()] as const;
  vi.mocked(api.limitPrivateImages).mockReturnValueOnce(answers[0].promise).mockReturnValueOnce(answers[1].promise);
  const answer = (which: 0 | 1, privateImageBytes: number) => {
    const next = status({ privateImageBytes });
    serve({ status: next });
    answers[which].resolve(next);
  };
  const sent = () => vi.mocked(api.limitPrivateImages).mock.calls.map(([bytes]) => bytes);
  const { user } = await draw();
  await user.selectOptions(list(), "2 MB");
  expect(list().value, "nothing is saved yet").toBe("2000000");
  await user.selectOptions(list(), "1 MB");
  expect(list().value).toBe("1000000");
  expect(sent(), "the server could take two at once in either order").toEqual([2_000_000]);
  answer(0, 2_000_000);
  await waitFor(() => expect(sent()).toEqual([2_000_000, 1_000_000]));
  expect(list().value, "the first is saved, and it is not the one that shows").toBe("1000000");
  answer(1, 1_000_000);
  await waitFor(() => expect(screen.getByRole("option", { name: "1 MB", selected: true })).toBeDefined());
});

test("one that was set with the command is in the list, in its place", async () => {
  await draw(700_000);
  expect(list().value).toBe("700000");
  expect(shown()).toEqual(["263 KB", "500 KB", "700 KB", "1 MB", "2 MB", "5 MB"]);
});

test("one that is refused says why, and the old one still shows", async () => {
  vi.mocked(api.limitPrivateImages).mockRejectedValue(new Error("the disk is full"));
  const { user } = await draw();
  await user.selectOptions(list(), "1 MB");
  expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
  expect(list().value).toBe("500000");
});
