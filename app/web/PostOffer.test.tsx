import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { PostOffer } from "./PostOffer.tsx";
import { expectAccessible, jpeg, serve, show, signed } from "./testing.tsx";
import { offersPage, PAGES } from "./usePage.ts";
import { endOf } from "./usePostOffer.ts";

vi.mock("./api.ts");

const title = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
const send = () => screen.getByRole<HTMLButtonElement>("button", { name: "Offer" });
const lastDay = () => screen.getByLabelText<HTMLInputElement>("Last day (optional)");

beforeEach(() => {
  serve();
  vi.mocked(api.offer).mockResolvedValue(signed());
});

test("an offer is sent with its kind, its last day to the end of it, and its images, and the box is empty then", async () => {
  history.replaceState(null, "", `/${offersPage("teach")}`);
  const posted = vi.fn();
  const { user, container } = show(<PostOffer onPosted={posted} />);
  expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).labels![0]!.textContent)).toEqual([
    "Give away",
    "Lend",
    "Help",
    "Teach",
  ]);
  await expectAccessible(container);
  await user.click(screen.getByRole("radio", { name: "Lend" }));
  await user.type(title(), "A bread tin, two pound");
  await user.type(screen.getByRole("textbox", { name: "About the offer" }), "Heavy steel");
  fireEvent.change(lastDay(), { target: { value: "2999-01-03" } });
  await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, jpeg());
  await user.type(await screen.findByRole("textbox", { name: "Description of the image" }), "A tin");
  await user.click(send());
  await waitFor(() => expect(api.offer).toHaveBeenCalledOnce());
  expect(vi.mocked(api.offer).mock.lastCall![0]).toEqual({
    kind: "lend",
    title: "A bread tin, two pound",
    text: "Heavy steel",
    until: endOf("2999-01-03"),
    images: [{ data: expect.any(String) as string, alt: "A tin" }],
  });
  await waitFor(() => expect(posted).toHaveBeenCalledOnce());
  expect([title().value, lastDay().value]).toEqual(["", ""]);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "New offer" }));
  expect(screen.queryByTestId("chosen-image")).toBeNull();
  expect(location.hash, "it shows, whatever kind was open").toBe(PAGES.offers);
});

test("one with no title is refused beside the title, and nothing is sent", async () => {
  const { user } = show(<PostOffer onPosted={vi.fn()} />);
  expect(send().disabled, "there is nothing to send").toBe(true);
  await user.type(screen.getByRole("textbox", { name: "About the offer" }), "Something");
  await user.click(send());
  const said = await screen.findByRole("alert");
  expect(title().getAttribute("aria-describedby")).toContain(said.id);
  expect(title().getAttribute("aria-invalid")).toBe("true");
  await user.type(title(), "A tin");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(api.offer).not.toHaveBeenCalled();
});

test("a last day that is over is refused beside it, and nothing is sent", async () => {
  const { user } = show(<PostOffer onPosted={vi.fn()} />);
  await user.type(title(), "A tin");
  fireEvent.change(lastDay(), { target: { value: "2020-01-03" } });
  await user.click(send());
  expect((await screen.findByRole("alert")).textContent).toBe(
    "The last day is over already. Choose today or a later day.",
  );
  expect(lastDay().getAttribute("aria-invalid")).toBe("true");
  expect(api.offer).not.toHaveBeenCalled();
  fireEvent.change(lastDay(), { target: { value: "2999-01-03" } });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the end of a day is its last second, where the user is", () => {
  expect(new Date(endOf("2027-01-03")!).toString()).toContain("Jan 03 2027 23:59:59");
  expect(endOf("")).toBeUndefined();
});
