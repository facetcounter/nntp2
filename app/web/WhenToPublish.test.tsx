import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Publishes, PublishState } from "../types.ts";
import { api } from "./api.ts";
import { connections, expectAccessible, serve, show, status, unpublished } from "./testing.tsx";
import { AT_ONCE_MEANS } from "./useWhenToPublish.ts";
import { WhenToPublish } from "./WhenToPublish.tsx";

vi.mock("./api.ts");

const PENDING = unpublished({
  hash: "seen",
  changes: [
    { path: "items/1", kind: "new", what: "a post", private: false },
    { path: "items/2", kind: "new", what: "a private item", private: true },
  ],
});

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const chosen = () => screen.getAllByRole<HTMLInputElement>("radio").findIndex((r) => r.checked);
const dialog = () => within(screen.getByRole("dialog", { name: "Publish at once?" }));

async function draw(publish: PublishState = PENDING, publishes: Publishes = "on-demand") {
  serve({ publish, status: status({ publishes }) });
  vi.mocked(api.refresh).mockResolvedValue(connections());
  vi.mocked(api.choosePublish).mockImplementation((choice) => {
    serve({ publish, status: status({ publishes: choice.publish }) });
    return Promise.resolve(status({ publishes: choice.publish }));
  });
  const { user, container } = show(<WhenToPublish />);
  await waitFor(() => expect(radio("At once").disabled).toBe(false));
  await waitFor(() => expect(chosen()).toBe(publishes === "at-once" ? 1 : 0));
  return { user, container };
}

test("is a group with a name, and the question before a publish is only with the first choice", async () => {
  const { user, container } = await draw();
  expect(screen.getByRole("group", { name: "When to publish" }).tagName).toBe("FIELDSET");
  expect(screen.getAllByRole("checkbox", { name: /^Ask before publishing/ })).toHaveLength(2);
  await expectAccessible(container);

  await user.click(radio("At once"));
  await user.click(dialog().getByRole("button", { name: "Publish at once from now on" }));
  await waitFor(() => expect(chosen()).toBe(1));
  expect(screen.queryByRole("checkbox")).toBeNull();
});

test("the second choice says what it does, in words that belong to it", async () => {
  await draw();
  const about = document.getElementById(radio("At once").getAttribute("aria-describedby")!)!;
  expect(about.textContent).toBe(AT_ONCE_MEANS);
  expect(radio("When I press Publish").hasAttribute("aria-describedby")).toBe(false);
});

test("choosing at once asks, with what waits and what it means, and only yes chooses it", async () => {
  const { user, container } = await draw();
  await user.click(radio("At once"));
  expect(dialog().getByRole("region", { name: "Public" }).textContent).toMatch(/items\/1.*Publishing is permanent/);
  expect(dialog().getByRole("region", { name: "Private" }).textContent).toMatch(
    /items\/2.*Only the people you chose.*An image in it is encrypted/,
  );
  expect(dialog().getByText(/^From now on, everything you do here is published at once/)).toBeDefined();
  expect(dialog().getByText(/^The time of each thing you do can be seen by anyone/)).toBeDefined();
  expect(dialog().getAllByRole("button")[0]!.textContent, "the first button gets the focus").toBe("Cancel");
  await expectAccessible(container);
  await user.click(dialog().getByRole("button", { name: "Cancel" }));
  expect([chosen(), vi.mocked(api.choosePublish).mock.calls.length]).toEqual([0, 0]);

  await user.click(radio("At once"));
  await user.click(dialog().getByRole("button", { name: "Publish at once from now on" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "at-once", confirm: true, shown: "seen" });
  await waitFor(() => expect(api.publishAtOnce).toHaveBeenCalledOnce());
});

test("something that stops a publish stops the choice, and says what", async () => {
  const { user } = await draw(unpublished({ problems: ["A secret is in the folder."] }));
  await user.click(radio("At once"));
  expect(dialog().getByText("A secret is in the folder.")).toBeDefined();
  const yes = dialog().getByRole<HTMLButtonElement>("button", { name: "Publish at once from now on" });
  expect(yes.disabled).toBe(true);
});

test("one that is refused says why, and nothing is chosen", async () => {
  const { user } = await draw();
  vi.mocked(api.choosePublish).mockRejectedValue(new Error("it changed"));
  await user.click(radio("At once"));
  await user.click(dialog().getByRole("button", { name: "Publish at once from now on" }));
  expect((await screen.findByRole("alert")).textContent).toBe("it changed");
  expect(chosen()).toBe(0);
  expect(api.publishAtOnce).not.toHaveBeenCalled();
});

test("going back asks nothing", async () => {
  const { user } = await draw(unpublished(), "at-once");
  await user.click(radio("When I press Publish"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "on-demand" });
  await waitFor(() => expect(chosen()).toBe(0));
  expect(api.publishAtOnce).not.toHaveBeenCalled();
});
