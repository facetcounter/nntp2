import { screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { Profile } from "./Profile.tsx";
import { usePublishState } from "./queries.ts";
import { serve, show, status, unpublished } from "./testing.tsx";

vi.mock("./api.ts");

const OLDER = unpublished({ older: 3, upgrades: ["Titles can be longer.", "A post can have a language."] });
const section = () => screen.queryByRole("status", { name: "A newer format" });

/** Says when the page has drawn what is not published, which is when an upgrade would be there. */
function Drawn() {
  return usePublishState().data && <p>drawn</p>;
}

test("with nothing in an older format, the profile page offers no upgrade", async () => {
  serve();
  show(
    <>
      <Profile status={status()} />
      <Drawn />
    </>,
  );
  await screen.findByText("drawn");
  expect(section()).toBeNull();
});

test("it says what changed and in how many files, and the button upgrades once", async () => {
  serve({ publish: OLDER });
  const { user } = show(
    <main tabIndex={-1}>
      <Profile status={status()} />
    </main>,
  );
  await waitFor(() => expect(section()).not.toBeNull());
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(OLDER.upgrades);
  expect(section()!.textContent).toContain("Your files in an older format: 3");
  expect(section()!.textContent).toContain("people who have not updated nntp2 cannot read it until they do");

  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.upgrade>>>();
  vi.mocked(api.upgrade).mockReturnValue(answer.promise);
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Upgrade" });
  await user.click(button);
  await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
  await user.click(button);
  expect(document.activeElement, "it keeps the focus while it runs").toBe(button);
  answer.resolve(unpublished());
  await waitFor(() => expect(section()).toBeNull());
  expect(api.upgrade).toHaveBeenCalledTimes(1);
  expect(document.activeElement, "the button is gone").toBe(screen.getByRole("main"));
});

test("an upgrade that is refused says why, and is still on offer", async () => {
  serve({ publish: OLDER });
  vi.mocked(api.upgrade).mockRejectedValue(new Error("nothing was upgraded"));
  const { user } = show(<Profile status={status()} />);
  await user.click(await screen.findByRole("button", { name: "Upgrade" }));
  expect((await screen.findByRole("alert")).textContent).toBe("nothing was upgraded");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Upgrade" }).disabled).toBe(false);
});
