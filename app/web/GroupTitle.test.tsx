import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { GroupView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { BRIAN, connection, connections, group, groups, ME, message, PHIL, person, serve, show } from "./testing.tsx";
import { groupPage } from "./usePage.ts";

vi.mock("./api.ts");

const TITLE = "Bike trip";
const OTHERS = ["d", "e", "f"].map((c, i) => person(c.repeat(64), `tester ${i + 1}`));
const FIVE = [person(BRIAN, "brianKantor"), person(PHIL, "philLapsley"), ...OTHERS];
const ALL = "brianKantor, philLapsley, tester 1, tester 2, and tester 3";
const change = (author: string, id: string, more = {}) =>
  message(author, id, { groupTitle: TITLE, text: TITLE, ...more });
const PLAIN = group("1", [person(PHIL, "philLapsley")], [message(ME, "hello")]);
const TITLED = group(
  "2",
  FIVE,
  [message(PHIL, "hello"), change(BRIAN, "theirs"), change(ME, "mine", { unpublished: true })],
  { title: TITLE },
);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

async function open(shown: GroupView, ...others: GroupView[]) {
  serve({ connections: connections([connection(PHIL, "philLapsley")]), groups: [shown, ...others] });
  location.hash = groupPage(shown.id);
  const page = show(<App />);
  await screen.findByRole("heading", { name: shown.title ?? "philLapsley" });
  return page;
}
const heading = (name: string) => within(screen.getByTestId("group")).getByRole("button", { name });
const box = () => screen.queryByRole<HTMLInputElement>("textbox", { name: "Title of the group" });
/** What the server gives once the group has `title`. */
function answers(title: string) {
  const after = groups({ ...PLAIN, title, messages: [...PLAIN.messages, change(ME, "new", { groupTitle: title })] });
  vi.mocked(api.setTitle).mockResolvedValue({ ...after, key: `${ME}/new/1`, group: PLAIN.id });
  vi.mocked(api.groups).mockResolvedValue(after);
}

test("a press on the heading opens a box, and Return changes the title and leaves a line", async () => {
  const { user } = await open(PLAIN);
  await user.click(heading("philLapsley"));
  expect(document.activeElement).toBe(box());
  expect(box()!.value, "there is no title yet").toBe("");
  answers(TITLE);
  await user.type(box()!, `  ${TITLE} {Enter}`);
  await screen.findByRole("heading", { name: TITLE });
  expect(api.setTitle).toHaveBeenCalledExactlyOnceWith([PHIL], TITLE);
  expect(document.activeElement, "the focus goes back").toBe(heading(TITLE));
  expect(screen.getByText(/^You changed the group's title to: Bike trip/)).toBeDefined();
  expect(
    within(screen.getByTestId("operations")).getByText("Changed the group's title. It is not published yet."),
  ).toBeDefined();
});

test("Escape, an empty box, the same title and leaving the box send nothing", async () => {
  const { user } = await open(TITLED);
  for (const keys of ["x{Escape}", "{Backspace}{Enter}", "{Enter}", "{Backspace}   {Enter}"]) {
    await user.click(heading(TITLE));
    expect(box()!.value).toBe(TITLE);
    await user.keyboard(keys);
    expect(box(), keys).toBeNull();
    expect(document.activeElement, keys).toBe(heading(TITLE));
  }
  await user.click(heading(TITLE));
  await user.keyboard("other");
  await user.click(screen.getByRole("textbox", { name: "Message" }));
  expect(box()).toBeNull();
  expect(document.activeElement, "whoever left stays where they went").toBe(
    screen.getByRole("textbox", { name: "Message" }),
  );
  await user.click(heading(TITLE));
  expect(box()!.value, "what was typed is gone").toBe(TITLE);
  expect(api.setTitle).not.toHaveBeenCalled();
});

test("a title that is too long says so and is not sent, and one that was not saved stays in the box", async () => {
  const { user } = await open(PLAIN);
  await user.click(heading("philLapsley"));
  await user.click(box()!);
  await user.paste("x".repeat(81));
  expect(screen.getByRole("alert").textContent).toMatch(/at most 80 characters/);
  expect(box()!.getAttribute("aria-invalid")).toBe("true");
  await user.keyboard("{Enter}");
  expect(api.setTitle).not.toHaveBeenCalled();
  await user.keyboard("{Backspace}");
  expect(screen.queryByRole("alert")).toBeNull();
  vi.mocked(api.setTitle).mockRejectedValueOnce(new Error("no key of philLapsley"));
  await user.keyboard("{Enter}");
  expect((await screen.findByRole("alert")).textContent).toBe("no key of philLapsley");
  expect(box()!.value).toHaveLength(80);
});

test("the first message of yours in a group asks, also when it is a title", async () => {
  const theirs = { ...PLAIN, messages: [message(PHIL, "hello")] };
  const { user } = await open(theirs);
  await user.click(heading("philLapsley"));
  await user.keyboard(`${TITLE}{Enter}`);
  const dialog = () => within(screen.getByRole("dialog", { name: "Send your first message here?" }));
  expect(dialog().getByText(/^Only the people you chose can open this.*They can also copy it\.$/)).toBeDefined();
  expect(dialog().getByText(/^Everyone in a group learns/)).toBeDefined();
  await user.click(dialog().getByRole("button", { name: "Cancel" }));
  expect(api.setTitle).not.toHaveBeenCalled();
  expect(box()!.value, "what was typed stays").toBe(TITLE);
  answers(TITLE);
  await user.type(box()!, "{Enter}");
  await user.click(dialog().getByRole("button", { name: "Send" }));
  await screen.findByRole("heading", { name: TITLE });
  expect(api.setTitle).toHaveBeenCalledExactlyOnceWith([PHIL], TITLE);
});

test("a change is a line with no text, and yours can be removed and not edited", async () => {
  await open(TITLED);
  const [, theirs, mine] = screen.getAllByTestId("message");
  expect(theirs!.textContent).toMatch(/^brianKantor changed the group's title to: Bike trip · /);
  expect(within(theirs!).queryByRole("button")).toBeNull();
  expect(mine!.textContent).toMatch(/^You changed the group's title to: Bike trip · .*Not published yet/);
  expect(mine!.querySelector(".markdown")).toBeNull();
  expect(
    within(mine!)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["Remove"]);
});

test("the people are on one line that is cut off, and is read out whole", async () => {
  await open(TITLED, PLAIN);
  const lines = [screen.getByTestId("group"), screen.getByRole("navigation", { name: "Groups" })].map(
    (part) => within(part).getByText(ALL).parentElement!,
  );
  for (const line of lines) {
    const cut = line.querySelector("[aria-hidden=true]")!;
    expect([...cut.children].map((c) => c.textContent)).toEqual(["brianKantor, philLapsley", "+3"]);
  }
  const nav = within(screen.getByRole("navigation", { name: "Groups" }));
  expect(nav.getByRole("link", { name: TITLE }).getAttribute("href")).toBe(groupPage(TITLED.id));
  const plain = nav.getByRole("link", { name: "philLapsley" }).closest("li")!;
  expect(plain.querySelector("[aria-hidden=true]"), "a group with no title has its people once").toBeNull();
});

test("the title of a group that is not read cannot be changed", async () => {
  await open({ ...TITLED, reading: false, messages: [] });
  await waitFor(() => expect(screen.getByText(/^You stopped reading this group/)).toBeDefined());
  expect(screen.queryByRole("button", { name: TITLE })).toBeNull();
});
