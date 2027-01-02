import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { EventView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { during } from "./common.tsx";
import { Events } from "./Events.tsx";
import { localOf, utcOf } from "./localTime.ts";
import {
  answered,
  BRIAN,
  connection,
  connections,
  event,
  expectAccessible,
  feed,
  filterOf,
  group,
  item,
  ME,
  MONDAY,
  person,
  PHIL,
  profileOf,
  serve,
  show,
  signed,
  thread,
  TUESDAY,
} from "./testing.tsx";
import { eventsTagged, eventWith, groupPage, itemPage, PAGES } from "./usePage.ts";

vi.mock("./api.ts");

const id = (n: number) => String(n).repeat(32);
const named = (name: string, title: string, change = {}) => ({ name, title, ...change });
const [WHEN, ENDS] = ["2999-01-09T10:00:00Z", "2999-01-09T12:00:00Z"];
const [brian, phil, me] = [
  { name: "brian", publicKey: BRIAN },
  { name: "phil", publicKey: PHIL },
  { name: "facetcounter-test", publicKey: ME },
];

const sale = event(PHIL, id(1), {
  item: item(PHIL, id(1), named("phil", "Bake sale", { text: "At the hall. #bread", tags: ["bread"] })),
  ends: ENDS,
  yes: answered(brian, phil),
  maybe: answered(me),
});
const walk = event(BRIAN, id(2), { item: item(BRIAN, id(2), named("brian", "Mill walk")), readsYou: false });
const off = event(PHIL, id(3), {
  item: item(PHIL, id(3), named("phil", "Oven day")),
  state: "cancelled",
  yes: answered(brian),
});
const mine = event(ME, id(4), { item: item(ME, id(4), { title: "Tasting", text: "Bring one." }), ends: ENDS });
const over = event(BRIAN, id(5), {
  item: item(BRIAN, id(5), named("brian", "Old market")),
  when: TUESDAY,
  state: "past",
});

const events = (...list: EventView[]) => ({ ...feed(), events: list });
const card = (title: string) => within(screen.getByText(title).closest<HTMLElement>("li")!);
const titles = () =>
  screen
    .getAllByTestId("event")
    .filter((li) => !li.hidden)
    .map((li) => within(li).getByRole("heading", { level: 3 }).textContent);
const answer = (title: string, name: string) => card(title).getByRole<HTMLButtonElement>("button", { name });
const pressed = (title: string) =>
  ["Yes", "Maybe", "No"].filter((name) => answer(title, name).getAttribute("aria-pressed") === "true");

beforeEach(() => serve({ feed: events(sale, walk, off, mine, over) }));

describe("the list", () => {
  test("each event is a card with when it is and who is coming, and one that is past is not there", async () => {
    const { container } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    expect(titles()).toEqual(["Bake sale", "Mill walk", "Oven day", "Tasting"]);
    const time = screen.getByText("Bake sale").closest("li")!.querySelector<HTMLTimeElement>(".event-when")!;
    expect([time.textContent, time.dateTime]).toEqual([during(WHEN, ENDS), WHEN]);
    const names = new Intl.ListFormat().format(["brian", "phil"]);
    expect(card("Bake sale").getByText(`Yes: ${names}. Maybe: facetcounter-test. No: nobody.`)).toBeDefined();
    expect(card("Bake sale").queryByRole("button", { name: "React" })).toBeNull();
    await expectAccessible(container);
  });

  test('"Show past" shows what is past, and it cannot be answered', async () => {
    const { user } = show(<Events filter={filterOf()} tag={undefined} />);
    await user.click(await screen.findByRole("button", { name: "Show past" }));
    expect(titles()).toContain("Old market");
    expect(card("Old market").getByText("Past")).toBeDefined();
    expect(answer("Old market", "Yes").disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Show past" }));
    expect(titles()).not.toContain("Old market");
  });

  test("a tag and a chosen connection each leave fewer, and a tag leads to the events that have it", async () => {
    const { rerender } = show(<Events filter={filterOf()} tag="bread" />);
    await screen.findAllByTestId("event");
    expect(titles()).toEqual(["Bake sale"]);
    expect(screen.getByText(/Events tagged #bread/)).toBeDefined();
    const link = await card("Bake sale").findByRole("link", { name: "#bread" });
    expect(link.getAttribute("href")).toBe(eventsTagged("bread"));
    rerender(<Events filter={filterOf([connection(BRIAN, "brian")])} tag={undefined} />);
    expect(titles()).toEqual(["Mill walk"]);
    rerender(<Events filter={filterOf([connection(BRIAN, "brian")])} tag="bread" />);
    expect(screen.getByText("No event you read has this tag.")).toBeDefined();
  });

  test("a cancelled event says so, with the answers still there and no button to press", async () => {
    show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    expect(card("Oven day").getByText("Cancelled")).toBeDefined();
    expect(card("Oven day").getByText("Yes: brian. Maybe: nobody. No: nobody.")).toBeDefined();
    for (const name of ["Yes", "Maybe", "No"]) expect(answer("Oven day", name).disabled, name).toBe(true);
    expect(card("Bake sale").queryByText("Cancelled")).toBeNull();
  });

  test("the replies are under it, and someone with no name is counted", async () => {
    const reply = thread(item(BRIAN, id(6), { name: "brian", text: "Which hall?" }));
    serve({ feed: events({ ...sale, replies: [reply], no: answered({ publicKey: "e".repeat(64) }) }) });
    show(<Events filter={filterOf()} tag={undefined} />);
    expect(await screen.findByText("Which hall?")).toBeDefined();
    expect(screen.getByText(/No: 1 with no name\.$/)).toBeDefined();
  });
});

test("an event of an offer has a line over it that leads to the offer, or says that the offer is not here", async () => {
  const ref = `${PHIL}/${id(7)}`;
  const lost = { ...walk, offer: { ref: `${BRIAN}/${id(8)}` } };
  serve({ feed: events({ ...sale, offer: { ref, title: "Shaping a loaf" } }, lost, mine) });
  const { container } = show(<Events filter={filterOf()} tag={undefined} />);
  const link = await screen.findByRole("link", { name: "Part of “Shaping a loaf”" });
  expect(link.getAttribute("href")).toBe(itemPage(ref));
  expect(link.closest("li")!.textContent).toContain("Bake sale");
  expect(card("Mill walk").getByText("Part of an offer that is not here")).toBeDefined();
  expect(card("Tasting").queryByText(/Part of/)).toBeNull();
  await expectAccessible(container);
});

describe("answering", () => {
  test("the one you gave is pressed, another takes its place, and the same again takes it back", async () => {
    vi.mocked(api.answer).mockResolvedValue({ ...signed(), feed: events(sale) });
    vi.mocked(api.unanswer).mockResolvedValue({ ...events(sale), removed: 1, sent: "yes" });
    const { user } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    expect([pressed("Bake sale"), pressed("Mill walk")]).toEqual([["Maybe"], []]);
    await user.click(answer("Bake sale", "Maybe"));
    await waitFor(() => expect(api.unanswer).toHaveBeenCalledOnce());
    expect(vi.mocked(api.unanswer).mock.lastCall![0]).toBe(sale.item.key);
    expect(await screen.findByText(/Copies may remain/)).toBeDefined();
    expect(api.answer).not.toHaveBeenCalled();
    await user.click(answer("Bake sale", "No"));
    await waitFor(() => expect(api.answer).toHaveBeenCalledOnce());
    expect(vi.mocked(api.answer).mock.lastCall![0]).toEqual({ ref: sale.item.key, word: "no" });
  });

  test("a button keeps the focus while the answer is saved, and a press meanwhile does nothing", async () => {
    vi.mocked(api.answer).mockReset();
    vi.mocked(api.answer).mockReturnValue(new Promise(() => undefined));
    const { user } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    await user.click(answer("Bake sale", "Yes"));
    await waitFor(() => expect(answer("Bake sale", "Yes").getAttribute("aria-disabled")).toBe("true"));
    expect(document.activeElement).toBe(answer("Bake sale", "Yes"));
    await user.click(answer("Bake sale", "No"));
    expect(api.answer).toHaveBeenCalledOnce();
  });

  test("it says who will not see your answer, and what you see on your own", async () => {
    show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    expect(card("Mill walk").getByText("brian does not read you, and will not see your answer.")).toBeDefined();
    expect(answer("Mill walk", "Yes").disabled, "it can be given all the same").toBe(false);
    expect(card("Mill walk").getByRole<HTMLButtonElement>("button", { name: "Message brian" }).disabled).toBe(true);
    expect(card("Bake sale").queryByText(/does not read you/)).toBeNull();
    expect(card("Tasting").getByText("You see only the answers of people you read.")).toBeDefined();
    expect(answer("Tasting", "Yes").disabled, "the host may say that they are coming").toBe(false);
  });
});

describe("your own", () => {
  test('"Cancel event" is only on yours, asks first, and only yes cancels it', async () => {
    vi.mocked(api.cancelEvent).mockResolvedValue({ ...signed(), feed: events({ ...mine, state: "cancelled" }) });
    const { user } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    expect(screen.getAllByRole("button", { name: "Cancel event" })).toHaveLength(1);
    await user.click(card("Tasting").getByRole("button", { name: "Cancel event" }));
    const dialog = within(screen.getByRole("dialog", { name: "Cancel this event?" }));
    expect(dialog.getByText(/stays in the list as cancelled/)).toBeDefined();
    expect(dialog.getByText(/would tell nobody/)).toBeDefined();
    await expectAccessible(screen.getByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Keep it" }));
    expect(api.cancelEvent).not.toHaveBeenCalled();
    await user.click(card("Tasting").getByRole("button", { name: "Cancel event" }));
    serve({ feed: events({ ...mine, state: "cancelled" }) });
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel event" }));
    await waitFor(() => expect(vi.mocked(api.cancelEvent).mock.lastCall![0]).toBe(mine.item.key));
    expect(await card("Tasting").findByText("Cancelled")).toBeDefined();
    expect(card("Tasting").queryByRole("button", { name: "Cancel event" })).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Tasting"));
  });

  test("an edit has the title, the text and the end, and sends the end only when it changed", async () => {
    vi.mocked(api.edit).mockResolvedValue({ ...signed(), feed: events(mine) });
    const { user } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    const open = async () => {
      await user.click(card("Tasting").getByRole("button", { name: "Edit" }));
      return screen.getByLabelText<HTMLInputElement>("Ends (optional)");
    };
    const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    expect((await open()).value).toBe(localOf(ENDS));
    await user.clear(screen.getByRole("textbox", { name: "Text" }));
    await user.click(save());
    await waitFor(() => expect(api.edit).toHaveBeenCalledOnce());
    expect(vi.mocked(api.edit).mock.lastCall![0]).toEqual({ ref: mine.item.key, title: "Tasting", text: "" });

    await screen.findByText("Tasting");
    const ends = await open();
    fireEvent.change(ends, { target: { value: localOf(WHEN) } });
    expect(screen.getByRole("alert").textContent).toBe("The end has to be after the start.");
    expect(save().disabled).toBe(true);
    fireEvent.change(ends, { target: { value: "20270-01-09T12:00" } });
    expect(screen.getByRole("alert").textContent).toBe("Choose a date with a year of four digits.");
    expect(save().disabled).toBe(true);
    fireEvent.change(ends, { target: { value: "2999-01-10T09:00" } });
    await user.click(save());
    await waitFor(() => expect(api.edit).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.edit).mock.lastCall![0]).toMatchObject({ ends: utcOf("2999-01-10T09:00") });

    await screen.findByText("Tasting");
    fireEvent.change(await open(), { target: { value: "" } });
    await user.click(save());
    await waitFor(() => expect(api.edit).toHaveBeenCalledTimes(3));
    expect(vi.mocked(api.edit).mock.lastCall![0]).toMatchObject({ ends: null });
  });
});

test("the edit of a past event has no box for its end", async () => {
  serve({ feed: events({ ...mine, when: MONDAY, ends: TUESDAY, state: "past" }) });
  const { user } = show(<Events filter={filterOf()} tag={undefined} />);
  await user.click(await screen.findByRole("button", { name: "Show past" }));
  await user.click(card("Tasting").getByRole("button", { name: "Edit" }));
  expect(screen.getByRole("textbox", { name: "Text" })).toBeDefined();
  expect(screen.queryByLabelText("Ends (optional)")).toBeNull();
});

describe("a private event", () => {
  const STRANGER = "d".repeat(64);
  const stranger = person(STRANGER, undefined, { followed: { publicKey: PHIL, name: "phil", handle: "brianKantor" } });
  const BY_NAME = "brianKantor (as phil follows them)";
  const invited = [person(PHIL, "phil"), stranger];
  /** The same one, as a reader. */
  const reader = { publicKey: STRANGER, name: BY_NAME, me: false };
  const loaf = (leftOut: (typeof reader)[] = []) =>
    event(PHIL, id(6), {
      item: item(PHIL, id(6), {
        ...named("phil", "Shaping a loaf"),
        private: { to: [{ publicKey: ME, me: true }, reader], leftOut },
      }),
      yes: answered({ name: BY_NAME, publicKey: STRANGER }),
      invited,
      waiting: [PHIL],
      warnings: ["Someone could not be read."],
    });

  test("says who it is for, who did not answer, who sees your answer and what is wrong", async () => {
    serve({ feed: events(loaf(), sale) });
    const { container } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    const shown = card("Shaping a loaf");
    expect(shown.getByText("Private.").closest("p")!.textContent).toContain(
      "phil says this is for you and brianKantor",
    );
    expect(shown.getByText("No answer yet: phil.")).toBeDefined();
    expect(shown.getByText(`Yes: ${BY_NAME}. Maybe: nobody. No: nobody.`)).toBeDefined();
    expect(shown.getByText("Everyone invited sees your answer.")).toBeDefined();
    expect(shown.getByText("Someone could not be read.")).toBeDefined();
    expect(shown.queryByText(/leaves out/)).toBeNull();
    for (const text of [/^No answer yet/, /^Everyone invited/]) expect(card("Bake sale").queryByText(text)).toBeNull();
    await expectAccessible(container);
  });

  test("names whom an answer leaves out", async () => {
    serve({ feed: events(loaf([reader])) });
    show(<Events filter={filterOf()} tag={undefined} />);
    expect(
      await screen.findByText(new RegExp(`so your answer leaves out: ${BY_NAME.replace(/[()]/g, "\\$&")}`)),
    ).toBeDefined();
  });

  test("what is missing under it says so, with what answers it, and offers no answer", async () => {
    const answers = thread(
      item(BRIAN, id(8), { name: "brian", text: "Rye is good", private: { to: [], leftOut: [] } }),
    );
    const gap = {
      missing: { ref: `${STRANGER}/${id(7)}`, author: STRANGER, name: BY_NAME },
      replies: [answers],
      reactions: [
        { emoji: "👍", count: 1, mine: true, names: [], people: [ME] },
        { emoji: "🎉", count: 1, mine: false, names: ["brian"], people: [BRIAN] },
      ],
    };
    serve({ feed: events({ ...loaf(), replies: [gap] }) });
    const { container } = show(<Events filter={filterOf()} tag={undefined} />);
    const missing = within((await screen.findByText(/^Something by/)).closest<HTMLElement>("[data-testid=thread]")!);
    expect(missing.getByText(/It cannot be answered while it is not here/)).toBeDefined();
    expect(missing.getByText("Rye is good")).toBeDefined();
    // The one is that of the reply under it.
    expect(missing.getAllByRole("button", { name: "Reply" })).toHaveLength(1);
    expect(missing.getAllByRole("button", { name: "React" })).toHaveLength(1);
    const isShut = (name: RegExp) => missing.getByRole("button", { name }).getAttribute("aria-disabled");
    expect([isShut(/^👍/), isShut(/^🎉/)], "your own can be taken back").toEqual([null, "true"]);
    await expectAccessible(container);
  });

  test("an edit of your own leaves nobody out", async () => {
    vi.mocked(api.edit).mockReset();
    vi.mocked(api.edit).mockResolvedValue({ ...signed(), feed: events(mine) });
    const own = {
      ...mine,
      item: { ...mine.item, private: { to: [reader], leftOut: [reader] } },
      invited,
    };
    serve({ feed: events(own) });
    const { user } = show(<Events filter={filterOf()} tag={undefined} />);
    await screen.findAllByTestId("event");
    await user.click(card("Tasting").getByRole("button", { name: "Edit" }));
    expect(screen.getByText(/^Everyone invited has to get a change/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.edit).toHaveBeenCalledOnce());
    expect(vi.mocked(api.edit).mock.lastCall![0]).not.toHaveProperty("leaveOut");
  });

  describe('"New event" on a group', () => {
    const chat = group("d", [person(PHIL, "phil"), stranger]);
    const philHere = connection(PHIL, "phil", { profile: profileOf(PHIL) });
    const title = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    const radio = (name: string) =>
      within(screen.getByTestId("post-event")).getByRole<HTMLInputElement>("radio", { name });
    const press = async (user: ReturnType<typeof show>["user"]) => {
      location.hash = groupPage(chat.id);
      const link = await screen.findByRole("link", { name: "New event" });
      expect(link.getAttribute("href")).toBe(eventWith(chat.id));
      await user.click(link);
      await waitFor(() => expect(location.hash).toBe(PAGES.events));
    };

    test("ticks those who can be invited, and names the others", async () => {
      serve({ connections: connections([philHere]), groups: [chat] });
      const { user, container } = show(<App />);
      await press(user);
      await waitFor(() => expect(radio("Private").checked).toBe(true));
      const box = within(screen.getByTestId("post-event"));
      expect(box.getByRole<HTMLInputElement>("checkbox", { name: "phil" }).checked).toBe(true);
      expect(box.getByRole<HTMLInputElement>("checkbox", { name: BY_NAME }).disabled).toBe(true);
      expect(box.getByText(`Not everyone in the group can be invited: ${BY_NAME}.`)).toBeDefined();
      await expectAccessible(container);
    });

    test("leaves an event that is being written as it is, and works once the box is empty", async () => {
      serve({ connections: connections([philHere]), groups: [chat] });
      location.hash = PAGES.events;
      const { user } = show(<App />);
      await screen.findByRole("heading", { level: 2, name: "New event" });
      await user.type(title(), "Bake sale");
      await press(user);
      expect(await screen.findByText(/^You are writing another event here\./)).toBeDefined();
      expect([title().value, radio("Public").checked]).toEqual(["Bake sale", true]);
      await user.clear(title());
      expect(screen.queryByText(/^You are writing another event here\./)).toBeNull();
      await press(user);
      await waitFor(() => expect(radio("Private").checked).toBe(true));
    });
  });
});

describe("in the app", () => {
  const philHere = connection(PHIL, "phil", { profile: profileOf(PHIL) });
  const at = (hash: string) => history.replaceState(null, "", `/${hash}`);

  test("the tab has the box and the events, and none is among the posts", async () => {
    serve({ feed: events(sale), connections: connections([philHere]) });
    at(PAGES.feed);
    const { user } = show(<App />);
    await screen.findByText("No posts yet.");
    await user.click(screen.getByRole("link", { name: "Events" }));
    await screen.findByRole("heading", { level: 2, name: "New event" });
    expect(titles()).toEqual(["Bake sale"]);
  });

  test('"Message" opens the chat with a link to the event in the box', async () => {
    const chat = group("d", [person(PHIL, "phil")]);
    serve({ feed: events(sale), connections: connections([philHere]), groups: [chat] });
    at(PAGES.events);
    const { user } = show(<App />);
    await user.click(await screen.findByRole("button", { name: "Message phil" }));
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
    await waitFor(() => expect(box.value).toBe(`[Bake sale](nntp2:${PHIL}/${id(1)})\n\n`));
    expect(location.hash).toBe(groupPage(chat.id));
    expect(api.send).not.toHaveBeenCalled();
  });

  test('"Message" on a private event puts neutral words in the link, and never its title', async () => {
    const secret = { ...sale, item: { ...sale.item, title: "Surprise party", private: { to: [], leftOut: [] } } };
    serve({ feed: events(secret), connections: connections([philHere]), groups: [] });
    at(PAGES.events);
    const { user } = show(<App />);
    await user.click(await screen.findByRole("button", { name: "Message phil" }));
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "New message" });
    await waitFor(() => expect(box.value).toBe(`[A private event by phil](nntp2:${PHIL}/${id(1)})\n\n`));
  });

  test("a link to an event opens the tab at it, also when it is past or is a reply under one", async () => {
    const reply = thread(item(PHIL, id(7), { name: "phil", text: "It was good" }));
    serve({ feed: events(sale, { ...over, replies: [reply] }) });
    at(itemPage(`${BRIAN}/${id(5)}`));
    show(<App />);
    await screen.findAllByTestId("event");
    expect(titles()).toEqual(["Bake sale", "Old market"]);
    expect(screen.getByRole("link", { name: "Events" }).getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Old market"));
    location.hash = itemPage(`${PHIL}/${id(7)}`);
    await waitFor(() => expect(document.activeElement?.textContent).toContain("It was good"));
  });

  test("a search finds an event, and leads to it, also one that is past", async () => {
    serve({ feed: events(sale, over) });
    at(PAGES.feed);
    const { user } = show(<App />);
    await user.type(await screen.findByRole("searchbox", { name: "Search" }), "market");
    const results = within(await screen.findByRole("list", { name: "Results" }));
    expect(results.getByText(/^Event/)).toBeDefined();
    await user.click(results.getByRole("link", { name: "Old market" }));
    await screen.findByRole("heading", { level: 2, name: "Events" });
    expect(titles()).toContain("Old market");
  });

  test("the finder of links lists an event, and puts a link with its title", async () => {
    serve({ feed: events(sale) });
    at(PAGES.feed);
    const { user } = show(<App />);
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Post" });
    await screen.findByText("No posts yet.");
    await user.click(screen.getByRole("button", { name: "Link to an item" }));
    await user.type(screen.getByRole("combobox", { name: "Find an item to link to" }), "bake");
    await user.click(await screen.findByRole("option", { name: /An event by phil/ }));
    expect(box.value).toBe(`[Bake sale](nntp2:${PHIL}/${id(1)})`);
  });
});
