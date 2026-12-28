import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { EVENT_PEOPLE_NOTE, PRIVATE_IMAGES_NOTE, PRIVATE_WARNING } from "../../src/privacy.ts";
import { api } from "./api.ts";
import { utcOf, zoneNote } from "./localTime.ts";
import { PostEvent } from "./PostEvent.tsx";
import {
  BRIAN,
  connection,
  connections,
  expectAccessible,
  jpeg,
  PHIL,
  profileOf,
  serve,
  show,
  signed,
  status,
} from "./testing.tsx";
import { eventsTagged, PAGES } from "./usePage.ts";

vi.mock("./api.ts");

const title = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
const send = () => screen.getByRole<HTMLButtonElement>("button", { name: "Publish event" });
const starts = () => screen.getByLabelText<HTMLInputElement>("Starts");
const ends = () => screen.getByLabelText<HTMLInputElement>("Ends (optional)");
const choose = (box: HTMLInputElement, value: string) => fireEvent.change(box, { target: { value } });
/** What is said beside `box`, which has to be marked as wrong. */
const beside = (box: HTMLInputElement) => {
  const alert = screen.getByRole("alert");
  expect(box.getAttribute("aria-describedby")).toContain(alert.id);
  expect(box.getAttribute("aria-invalid")).toBe("true");
  return alert.textContent;
};

beforeEach(() => {
  serve();
  vi.mocked(api.event).mockReset();
  vi.mocked(api.event).mockResolvedValue(signed());
});

test("an event is sent with its times in UTC and its images, and the box is empty then", async () => {
  history.replaceState(null, "", `/${eventsTagged("bread")}`);
  const posted = vi.fn();
  const { user, container } = show(<PostEvent onPosted={posted} />);
  expect(screen.getByText(zoneNote()).id).toBe(starts().getAttribute("aria-describedby"));
  await expectAccessible(container);
  await user.type(title(), "Bake sale");
  choose(starts(), "2999-01-09T10:00");
  choose(ends(), "2999-01-09T12:00");
  await user.type(screen.getByRole("textbox", { name: "About the event" }), "At the hall");
  await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, jpeg());
  await user.type(await screen.findByRole("textbox", { name: "Description of the image" }), "A cake");
  await user.click(send());
  await waitFor(() => expect(api.event).toHaveBeenCalledOnce());
  expect(vi.mocked(api.event).mock.lastCall![0]).toEqual({
    title: "Bake sale",
    when: utcOf("2999-01-09T10:00"),
    ends: utcOf("2999-01-09T12:00"),
    text: "At the hall",
    images: [{ data: expect.any(String) as string, alt: "A cake" }],
  });
  await waitFor(() => expect(posted).toHaveBeenCalledOnce());
  expect([title().value, starts().value, ends().value]).toEqual(["", "", ""]);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "New event" }));
  expect(screen.queryByTestId("chosen-image")).toBeNull();
  expect(location.hash, "it shows, whatever tag was open").toBe(PAGES.events);
});

test("no title, no start, a start in the past and an end before the start are each refused beside the field", async () => {
  const { user } = show(<PostEvent onPosted={vi.fn()} />);
  expect(send().disabled, "there is nothing to send").toBe(true);
  choose(starts(), "2999-01-09T10:00");
  await user.click(send());
  expect(beside(title())).toBe("An event needs a title.");
  await user.type(title(), "Bake sale");
  expect(screen.queryByRole("alert")).toBeNull();

  choose(starts(), "");
  await user.click(send());
  expect(beside(starts())).toBe("Say when it starts.");
  choose(starts(), "2020-01-09T10:00");
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(send());
  expect(beside(starts())).toBe("That is over already. Choose a later time.");

  choose(starts(), "2999-01-09T10:00");
  // The browser takes such a year, and it must not pass for an event with no end.
  choose(ends(), "12999-01-09T12:00");
  expect(beside(ends())).toBe("Choose a date with a year of four digits.");
  fireEvent.submit(screen.getByTestId("post-event"));
  expect(api.event).not.toHaveBeenCalled();
  choose(ends(), "2999-01-09T10:00");
  await user.click(send());
  expect(beside(ends())).toBe("The end has to be after the start.");
  expect(api.event).not.toHaveBeenCalled();
  choose(ends(), "");
  await user.click(send());
  await waitFor(() => expect(api.event).toHaveBeenCalledOnce());
  expect(vi.mocked(api.event).mock.lastCall![0]).not.toHaveProperty("ends");
});

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const person = (name: string) => screen.findByRole<HTMLInputElement>("checkbox", { name });
const phil = connection(PHIL, "phil", { profile: profileOf(PHIL) });

test("a private event is for the people who are ticked, with the warnings, and is public again after it", async () => {
  serve({ connections: connections([phil, connection(BRIAN, "brian", { profile: profileOf(BRIAN, []) })]) });
  const { user, container } = show(<PostEvent onPosted={vi.fn()} />);
  expect(radio("Public").checked).toBe(true);
  expect(screen.queryByText(EVENT_PEOPLE_NOTE)).toBeNull();
  expect(screen.getByRole("button", { name: "Link to an item" })).toBeDefined();
  await user.type(title(), "Shaping a loaf");
  choose(starts(), "2999-01-09T10:00");
  await user.click(radio("Private"));
  expect(screen.getByText(`${PRIVATE_WARNING} ${PRIVATE_IMAGES_NOTE}`)).toBeDefined();
  expect(screen.getByText(EVENT_PEOPLE_NOTE)).toBeDefined();
  expect(screen.queryByRole("button", { name: "Link to an item" })).toBeNull();
  expect(send().disabled, "nobody is ticked").toBe(true);
  const brian = await person("brian");
  expect(brian.disabled).toBe(true);
  expect(document.getElementById(brian.getAttribute("aria-describedby")!)!.textContent).toMatch(
    /^brian has to add you/,
  );
  await user.click(await person("phil"));
  expect(send().disabled).toBe(false);
  await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, jpeg());
  expect(await screen.findByText(/^In a private event, an image over/)).toBeDefined();
  await expectAccessible(container);
  await user.click(send());
  await waitFor(() => expect(api.event).toHaveBeenCalledOnce());
  expect(vi.mocked(api.event).mock.lastCall![0]).toMatchObject({ title: "Shaping a loaf", with: [PHIL] });
  await waitFor(() => expect(radio("Public").checked).toBe(true));
  await user.click(radio("Private"));
  expect((await person("phil")).checked).toBe(false);
});

test("someone with no connection and no key of their own is told what to do", async () => {
  const profile = Object.fromEntries(Object.entries(status().profile!).filter(([name]) => name !== "encryptKey"));
  serve({ status: status({ profile: profile as unknown as NonNullable<ReturnType<typeof status>["profile"]> }) });
  const { user } = show(<PostEvent onPosted={vi.fn()} />);
  await user.click(radio("Private"));
  expect(await screen.findByText("You need a connection to invite. Add one first.")).toBeDefined();
  expect(await screen.findByText(/^No one can answer you privately until you/)).toBeDefined();
});
