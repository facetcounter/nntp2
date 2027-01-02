import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { OfferView } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { day, during } from "./common.tsx";
import { utcOf } from "./localTime.ts";
import { Offers } from "./Offers.tsx";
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
  offer,
  person,
  PHIL,
  profileOf,
  serve,
  show,
  signed,
  thread,
  TUESDAY,
} from "./testing.tsx";
import { groupPage, itemPage, offersPage, offersTagged, PAGES } from "./usePage.ts";

vi.mock("./api.ts");

const id = (n: number) => String(n).repeat(32);
const named = (name: string, title: string, change = {}) => ({ name, title, ...change });

const tin = offer(PHIL, id(1), {
  item: item(PHIL, id(1), named("phil", "A bread tin, two pound", { text: "Heavy steel. #bread", tags: ["bread"] })),
});
const lesson = offer(PHIL, id(2), {
  item: item(PHIL, id(2), named("phil", "Shaping a loaf")),
  kind: "teach",
  interested: { count: 2, mine: false, names: ["brian", "phil"], people: [BRIAN, PHIL] },
});
const jars = offer(BRIAN, id(3), {
  item: item(BRIAN, id(3), named("brian", "Jars")),
  kind: "give",
  state: "unavailable",
  readsYou: false,
});
const over = offer(BRIAN, id(4), {
  item: item(BRIAN, id(4), named("brian", "Old starter")),
  kind: "give",
  state: "ended",
  until: TUESDAY,
});
const mine = offer(ME, id(5), { item: item(ME, id(5), { title: "Carrying things" }), kind: "help" });

const offers = (...list: OfferView[]) => ({ ...feed(), offers: list });
const card = (title: string) => within(screen.getByText(title).closest<HTMLElement>("li")!);
const titles = () =>
  screen
    .getAllByTestId("offer")
    .filter((li) => !li.hidden)
    .map((li) => within(li).getByRole("heading", { level: 3 }).textContent);
const all = {};

beforeEach(() => serve({ feed: offers(tin, lesson, jars, over, mine) }));

describe("the list", () => {
  test("each offer is a card with its kind and how it stands, and one that has ended is not there", async () => {
    const { container } = show(<Offers filter={filterOf()} only={all} />);
    await screen.findAllByTestId("offer");
    expect(titles()).toEqual(["A bread tin, two pound", "Shaping a loaf", "Jars", "Carrying things"]);
    expect(card("A bread tin, two pound").getByText(/Available/)).toBeDefined();
    expect(card("Jars").getByText(/Not available/)).toBeDefined();
    expect(card("Shaping a loaf").getAllByText("Teach")).toHaveLength(1);
    expect(card("A bread tin, two pound").queryByRole("button", { name: "React" })).toBeNull();
    await expectAccessible(container);
  });

  test('"Show ended" shows those that ended, with the day', async () => {
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    await user.click(await screen.findByRole("button", { name: "Show ended" }));
    expect(titles()).toContain("Old starter");
    expect(card("Old starter").getByText(new RegExp(`Ended on ${day(TUESDAY)}`))).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Show ended" }));
    expect(titles()).not.toContain("Old starter");
  });

  test("a kind, a tag and a chosen connection each leave fewer", async () => {
    const { rerender } = show(<Offers filter={filterOf()} only={{ kind: "teach" }} />);
    await screen.findAllByTestId("offer");
    expect(titles()).toEqual(["Shaping a loaf"]);
    expect(screen.getByRole("link", { name: "Teach" }).getAttribute("aria-current")).toBe("page");
    rerender(<Offers filter={filterOf()} only={{ tag: "bread" }} />);
    expect(titles()).toEqual(["A bread tin, two pound"]);
    expect(screen.getByText(/Offers tagged #bread/)).toBeDefined();
    rerender(<Offers filter={filterOf([connection(BRIAN, "brian")])} only={all} />);
    expect(titles()).toEqual(["Jars"]);
    rerender(<Offers filter={filterOf([connection(BRIAN, "brian")])} only={{ kind: "teach" }} />);
    expect(screen.getByText("No offers from them here.")).toBeDefined();
  });

  test("a card says who marked the offer as trustworthy", async () => {
    serve({ feed: offers(lesson, { ...tin, trustmarks: [{ publicKey: BRIAN, name: "brian", mine: false }] }) });
    show(<Offers filter={filterOf()} only={all} />);
    const line = await screen.findByText("brian marked this as trustworthy");
    expect(line.closest('[data-testid="offer"]')!.textContent).toContain("A bread tin, two pound");
    expect(screen.getAllByText(/marked/)).toHaveLength(1);
  });

  test("a tag that only a reply has finds the offer too", async () => {
    const reply = thread(item(BRIAN, id(6), { name: "brian", text: "For #rye?", tags: ["rye"] }));
    serve({ feed: offers(lesson, { ...tin, replies: [reply] }) });
    show(<Offers filter={filterOf()} only={{ tag: "rye" }} />);
    await screen.findAllByTestId("offer");
    expect(titles()).toEqual(["A bread tin, two pound"]);
  });

  test("a tag in an offer leads to the offers that have it", async () => {
    show(<Offers filter={filterOf()} only={all} />);
    const link = await screen.findByRole("link", { name: "#bread" });
    expect(link.getAttribute("href")).toBe(offersTagged("bread"));
  });

  test("an offer of a kind that this code does not know is an offer", async () => {
    serve({ feed: offers({ ...tin, kind: "swap" }) });
    show(<Offers filter={filterOf()} only={all} />);
    await screen.findAllByTestId("offer");
    expect(card("A bread tin, two pound").getByText("Offer")).toBeDefined();
  });

  test("the replies are under it, and a reply can be written", async () => {
    const asked = thread(item(BRIAN, id(6), { name: "brian", text: "Does it fit a small oven?" }));
    serve({ feed: offers({ ...tin, replies: [asked] }) });
    vi.mocked(api.reply).mockResolvedValue({ ...signed(), feed: offers(tin) });
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    expect(await screen.findByText("Does it fit a small oven?")).toBeDefined();
    await user.click(screen.getAllByRole("button", { name: "Reply" })[0]!);
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "It does");
    const form = within(screen.getByRole("textbox", { name: "Reply" }).closest("form")!);
    await user.click(form.getByRole("button", { name: "Reply" }));
    expect(vi.mocked(api.reply).mock.lastCall![0]).toEqual({ ref: tin.item.key, text: "It does" });
  });
});

describe("your own", () => {
  test("only yours has the switch, Edit and Remove, and the switch signs the next version", async () => {
    vi.mocked(api.switchOffer).mockResolvedValue(signed());
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    await screen.findAllByTestId("offer");
    const toggle = screen.getByRole<HTMLInputElement>("checkbox", { name: "Available" });
    expect(toggle.closest("li")).toBe(screen.getByText("Carrying things").closest("li"));
    expect(toggle.checked).toBe(true);
    expect(screen.getAllByRole("button", { name: /^Edit/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(1);
    expect(card("Carrying things").queryByRole("button", { name: /^Message/ })).toBeNull();
    await user.click(toggle);
    expect(vi.mocked(api.switchOffer).mock.lastCall![0]).toEqual({ ref: mine.item.key, available: false });
  });

  test("the switch keeps the focus while it is saved, and a press meanwhile does nothing", async () => {
    vi.mocked(api.switchOffer).mockReset();
    vi.mocked(api.switchOffer).mockReturnValue(new Promise(() => undefined));
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    const toggle = await screen.findByRole<HTMLInputElement>("checkbox", { name: "Available" });
    await user.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-disabled")).toBe("true"));
    expect(toggle.disabled, "that would take the focus away").toBe(false);
    expect(document.activeElement).toBe(toggle);
    await user.click(toggle);
    expect(api.switchOffer).toHaveBeenCalledOnce();
    const interested = screen.getByRole<HTMLButtonElement>("button", { name: "Interested" });
    expect([interested.disabled, interested.getAttribute("aria-disabled")]).toEqual([false, "true"]);
    vi.mocked(api.interest).mockReset();
    await user.click(interested);
    expect(api.interest).not.toHaveBeenCalled();
  });

  test("an edit has the title, needs one, and does without a text", async () => {
    vi.mocked(api.edit).mockResolvedValue({ ...signed(), feed: offers(mine) });
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    await user.click(await screen.findByRole("button", { name: /^Edit/ }));
    const title = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    expect(title.value).toBe("Carrying things");
    await user.clear(title);
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    expect(save.disabled).toBe(true);
    await user.type(title, "Carrying");
    await user.clear(screen.getByRole("textbox", { name: "Text" }));
    await user.click(save);
    expect(vi.mocked(api.edit).mock.lastCall![0]).toMatchObject({ ref: mine.item.key, title: "Carrying", text: "" });
  });
});

describe("interest", () => {
  test("only help and teaching can have it, with who is interested", async () => {
    vi.mocked(api.interest).mockResolvedValue({ ...signed(), feed: offers(lesson) });
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    const button = await screen.findByRole("button", { name: "Interested" });
    expect(button.closest("li")).toBe(screen.getByText("Shaping a loaf").closest("li"));
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(card("Shaping a loaf").getByText("2 interested: brian and phil")).toBeDefined();
    expect(card("Carrying things").getByText("You see only the people you read.")).toBeDefined();
    await user.click(button);
    expect(vi.mocked(api.interest).mock.lastCall![0]).toBe(lesson.item.key);
  });

  test("yours is pressed, and pressing it takes it back", async () => {
    serve({ feed: offers({ ...lesson, interested: { count: 1, mine: true, names: ["you"], people: [ME] } }) });
    vi.mocked(api.unanswer).mockResolvedValue({ ...offers(lesson), removed: 1, sent: "yes" });
    const { user } = show(<Offers filter={filterOf()} only={all} />);
    const button = await screen.findByRole("button", { name: "Interested" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    await user.click(button);
    expect(vi.mocked(api.unanswer).mock.lastCall![0]).toBe(lesson.item.key);
  });

  test("someone who does not read you will not see it, and cannot be messaged", async () => {
    serve({ feed: offers({ ...lesson, readsYou: false }) });
    show(<Offers filter={filterOf()} only={all} />);
    expect(await screen.findByText("phil does not read you, and will not see this.")).toBeDefined();
    const message = screen.getByRole<HTMLButtonElement>("button", { name: "Message phil" });
    expect(message.disabled).toBe(true);
    expect(screen.getByText("phil does not read you, so you cannot message them.")).toBeDefined();
  });
});

describe("in the app", () => {
  const phil = connection(PHIL, "phil", { profile: profileOf(PHIL) });
  const brian = connection(BRIAN, "brian", { profile: profileOf(BRIAN) });
  const chat = group("d", [person(PHIL, "phil")]);
  const ABOUT = `[A bread tin, two pound](nntp2:${PHIL}/${id(1)})\n\n`;
  const at = (hash: string) => history.replaceState(null, "", `/${hash}`);

  test('"Message" opens the chat that is there, with a link to the offer in the box and the cursor after it', async () => {
    serve({ feed: offers(tin), connections: connections([phil]), groups: [chat] });
    at(PAGES.offers);
    const { user } = show(<App />);
    await user.click(await screen.findByRole("button", { name: "Message phil" }));
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
    await waitFor(() => expect(box.value).toBe(ABOUT));
    expect(location.hash).toBe(groupPage(chat.id));
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(api.send).not.toHaveBeenCalled();
  });

  test('"Message" starts a new one to the author when there is no chat, and never changes one to someone else', async () => {
    serve({ feed: offers(tin), connections: connections([phil, brian]), groups: [] });
    at(PAGES.offers);
    const { user } = show(<App />);
    await user.click(await screen.findByRole("button", { name: "Message phil" }));
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "New message" });
    await waitFor(() => expect(box.value).toBe(ABOUT));
    const person = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
    expect([person("phil").checked, person("brian").checked]).toEqual([true, false]);
    expect(location.hash).toBe(PAGES.messages);
    expect(api.send).not.toHaveBeenCalled();

    await user.click(person("phil"));
    await user.click(person("brian"));
    await user.clear(box);
    await user.type(box, "For Brian");
    location.hash = PAGES.offers;
    await user.click(await screen.findByRole("button", { name: "Message phil" }));
    expect(await screen.findByText(/You are writing another message here/)).toBeDefined();
    expect(box.value).toBe("For Brian");
    expect([person("phil").checked, person("brian").checked]).toEqual([false, true]);
  });

  test("a link to an offer opens the tab at it, also when it has ended or is a reply under one", async () => {
    const reply = thread(item(PHIL, id(7), { name: "phil", text: "I would take it" }));
    serve({ feed: offers(tin, { ...over, replies: [reply] }) });
    at(itemPage(`${BRIAN}/${id(4)}`));
    show(<App />);
    await screen.findAllByTestId("offer");
    expect(titles()).toEqual(["A bread tin, two pound", "Old starter"]);
    expect(screen.getByRole("link", { name: "Offers" }).getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Old starter"));
    location.hash = itemPage(`${PHIL}/${id(7)}`);
    await waitFor(() => expect(document.activeElement?.textContent).toContain("I would take it"));
  });

  test("a search finds an offer by its title and its text, and leads to it", async () => {
    serve({ feed: offers(tin, over) });
    const { user } = show(<App />);
    await user.type(await screen.findByRole("searchbox", { name: "Search" }), "steel");
    const results = within(await screen.findByRole("list", { name: "Results" }));
    expect(results.getByRole("link", { name: "A bread tin, two pound" }).getAttribute("href")).toBe(
      itemPage(`${PHIL}/${id(1)}`),
    );
    expect(results.getByText(/^Offer/)).toBeDefined();
    await user.click(results.getByRole("link", { name: "A bread tin, two pound" }));
    await screen.findByRole("heading", { level: 2, name: "Offers" });
  });

  test("the finder of links lists an offer, and puts a link with its title", async () => {
    serve({ feed: offers(tin) });
    const { user } = show(<App />);
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Post" });
    await screen.findByText("No posts yet.");
    await user.click(screen.getByRole("button", { name: "Link to an item" }));
    await user.type(screen.getByRole("combobox", { name: "Find an item to link to" }), "tin");
    await user.click(await screen.findByRole("option", { name: /An offer by phil/ }));
    expect(box.value).toBe(`[A bread tin, two pound](nntp2:${PHIL}/${id(1)})`);
  });

  test("the tab has the box and the kinds, and choosing a connection stays on it", async () => {
    serve({ feed: offers(tin, jars), connections: connections([phil, brian]) });
    const { user } = show(<App />);
    await user.click(await screen.findByRole("link", { name: "Offers" }));
    await screen.findByRole("heading", { level: 2, name: "New offer" });
    await user.click(screen.getByRole("link", { name: "Lend" }));
    await waitFor(() => expect(location.hash).toBe(offersPage("lend")));
    expect(titles()).toEqual(["A bread tin, two pound"]);
  });
});

describe("the dates of an offer to teach", () => {
  const at = (n: number) => `2999-01-${String(n).padStart(2, "0")}T10:00:00Z`;
  const ref = (author: string) => ({ offer: { ref: `${author}/${id(7)}`, title: "Shaping a loaf" } });
  const dateBy = (author: string, n: number, change = {}) =>
    event(author, `d${n}`.padEnd(32, "0"), {
      item: item(author, `d${n}`.padEnd(32, "0"), { title: "Shaping a loaf" }),
      when: at(n),
      ...ref(author),
      ...change,
    });
  const teach = (author: string, change: Partial<OfferView> = {}) =>
    offer(author, id(7), {
      item: item(author, id(7), { title: "Shaping a loaf" }),
      kind: "teach",
      dates: [],
      ...change,
    });
  const rows = () => screen.queryAllByTestId("date");
  const row = (n: number) => within(rows()[n]!);
  const open = async (view: OfferView) => {
    serve({ feed: offers(view) });
    const shown = show(<Offers filter={filterOf()} only={all} />);
    await screen.findAllByTestId("offer");
    return shown;
  };

  test("each is a row with its time, who answered and the three buttons, and a help has none", async () => {
    const brian = { name: "brian", publicKey: BRIAN };
    const off = dateBy(PHIL, 2, { state: "cancelled", item: item(PHIL, id(8), { title: "With rye" }) });
    const lessons = teach(PHIL, { dates: [dateBy(PHIL, 1, { yes: answered(brian) }), off] });
    vi.mocked(api.answer).mockResolvedValue({ ...signed(), feed: offers(lessons) });
    const { user, container } = await open(lessons);
    expect(rows()).toHaveLength(2);
    expect(rows()[0]!.querySelector("time")!.textContent).toBe(during(at(1)));
    expect(row(0).getByText("Yes: brian. Maybe: nobody. No: nobody.")).toBeDefined();
    expect(row(0).queryByText(/Shaping a loaf/), "the title of the offer is over it already").toBeNull();
    expect(row(1).getByText("Cancelled")).toBeDefined();
    expect(row(1).getByText(/With rye/)).toBeDefined();
    expect(row(1).getByRole<HTMLButtonElement>("button", { name: "Yes" }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Add a date" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Cancel/ })).toBeNull();
    await expectAccessible(container);
    await user.click(row(0).getByRole("button", { name: "Maybe" }));
    await waitFor(() => expect(api.answer).toHaveBeenCalledOnce());
    expect(vi.mocked(api.answer).mock.lastCall![0]).toEqual({ ref: lessons.dates![0]!.item.key, word: "maybe" });
  });

  test("a help says nothing of dates, and a teach with none says so", async () => {
    serve({ feed: offers(mine, teach(PHIL)) });
    show(<Offers filter={filterOf()} only={all} />);
    await screen.findAllByTestId("offer");
    expect(card("Carrying things").queryByText("Dates")).toBeNull();
    expect(card("Shaping a loaf").getByText("No dates yet")).toBeDefined();
  });

  test("the fourth date is behind a button that says how many more there are", async () => {
    const dates = [1, 2, 3, 4].map((n) => dateBy(PHIL, n));
    const { user } = await open(teach(PHIL, { dates }));
    expect(rows()).toHaveLength(3);
    const more = screen.getByRole("button", { name: "1 more date" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await user.click(more);
    expect(rows()).toHaveLength(4);
  });

  test('"Add a date" on your own sends the times in UTC and the offer, with no title', async () => {
    vi.mocked(api.event).mockResolvedValue({ ...signed(), feed: offers(teach(ME, { dates: [dateBy(ME, 1)] })) });
    const { user, container } = await open(teach(ME));
    const add = screen.getByRole("button", { name: "Add a date" });
    await user.click(add);
    expect(
      within(screen.getByRole("form", { name: "Add a date" })).queryByRole("radio", { name: "Private" }),
    ).toBeNull();
    const starts = screen.getByLabelText<HTMLInputElement>("Starts");
    expect(document.activeElement).toBe(starts);
    await expectAccessible(container);
    const send = screen.getByRole("button", { name: "Publish date" });
    await user.type(screen.getByRole("textbox", { name: "About the date" }), "Bring an apron.");
    await user.click(send);
    expect(screen.getByText("Say when it starts.")).toBeDefined();
    expect(api.event).not.toHaveBeenCalled();
    fireEvent.change(starts, { target: { value: "2999-01-09T10:00" } });
    fireEvent.change(screen.getByLabelText("Ends (optional)"), { target: { value: "2999-01-09T12:00" } });
    await user.click(send);
    await waitFor(() => expect(api.event).toHaveBeenCalledOnce());
    expect(vi.mocked(api.event).mock.lastCall![0]).toEqual({
      offer: `${ME}/${id(7)}`,
      when: utcOf("2999-01-09T10:00"),
      ends: utcOf("2999-01-09T12:00"),
      text: "Bring an apron.",
      images: [],
    });
    await waitFor(() => expect(add.getAttribute("aria-expanded")).toBe("false"));
    expect(document.activeElement).toBe(add);
  });

  test("your own that is not available takes no new date, and each date to come has a Cancel that asks", async () => {
    const dates = [dateBy(ME, 1), dateBy(ME, 2, { state: "cancelled" })];
    const lessons = teach(ME, { state: "unavailable", dates });
    const calledOff = { ...lessons, dates: [dateBy(ME, 1, { state: "cancelled" }), dates[1]!] };
    vi.mocked(api.cancelEvent).mockResolvedValue({ ...signed(), feed: offers(calledOff) });
    const { user } = await open(lessons);
    expect(screen.queryByRole("button", { name: "Add a date" })).toBeNull();
    expect(row(1).queryByRole("button", { name: /^Cancel/ })).toBeNull();
    await user.click(row(0).getByRole("button", { name: `Cancel ${during(at(1))}` }));
    expect(api.cancelEvent).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("dialog", { name: "Cancel this event?" }));
    await user.click(dialog.getByRole("button", { name: "Cancel event" }));
    await waitFor(() => expect(api.cancelEvent).toHaveBeenCalledOnce());
    expect(vi.mocked(api.cancelEvent).mock.lastCall![0]).toBe(dates[0]!.item.key);
  });

  test("a date being written stays when the offer is not available for a while", async () => {
    vi.mocked(api.switchOffer).mockReset();
    vi.mocked(api.switchOffer)
      .mockResolvedValueOnce({ ...signed(), feed: offers(teach(ME, { state: "unavailable" })) })
      .mockResolvedValueOnce({ ...signed(), feed: offers(teach(ME)) });
    const { user } = await open(teach(ME));
    await user.click(screen.getByRole("button", { name: "Add a date" }));
    await user.type(screen.getByRole("textbox", { name: "About the date" }), "Bring an apron.");
    await user.click(screen.getByRole("checkbox", { name: "Available" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Add a date" })).toBeNull());
    expect(screen.queryByRole("textbox", { name: "About the date" })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Available" }));
    await screen.findByRole("button", { name: "Add a date" });
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "About the date" }).value).toBe("Bring an apron.");
  });

  test("only what the last change has to say is there, of the offer or of a date", async () => {
    // Which change was last is told by the clock, in milliseconds.
    const pause = () => new Promise((done) => setTimeout(done, 5));
    const view = teach(PHIL, { dates: [dateBy(PHIL, 1)] });
    vi.mocked(api.interest).mockReset();
    vi.mocked(api.interest).mockRejectedValueOnce(new Error("the disk is full"));
    vi.mocked(api.answer).mockReset();
    vi.mocked(api.answer)
      .mockRejectedValueOnce(new Error("that event is over"))
      .mockResolvedValueOnce({ ...signed(), feed: offers(view) });
    const { user } = await open(view);
    await user.click(screen.getByRole("button", { name: "Interested" }));
    expect(await screen.findByText(/the disk is full/)).toBeDefined();
    await pause();
    await user.click(row(0).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText(/that event is over/)).toBeDefined();
    expect(screen.queryByText(/the disk is full/)).toBeNull();
    await pause();
    await user.click(row(0).getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(screen.queryByText(/that event is over/)).toBeNull());
    expect(screen.queryByText(/the disk is full/)).toBeNull();
  });

  test('"Remove" says that the events to come stay, and says yes to that', async () => {
    vi.mocked(api.remove).mockResolvedValue({ ...feed(), sent: "yes" });
    const { user } = await open(teach(ME, { dates: [dateBy(ME, 1), dateBy(ME, 2)] }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Remove this offer?" }));
    expect(dialog.getByText(/2 events to come\. They stay/)).toBeDefined();
    await user.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledExactlyOnceWith(`${ME}/${id(7)}`, true));
  });

  test("a removal that comes back with a question says that nothing was removed", async () => {
    const question = "This offer has an event to come. Remove the offer?";
    vi.mocked(api.remove).mockReset();
    vi.mocked(api.remove).mockResolvedValue({
      ...offers(teach(ME, { dates: [dateBy(ME, 1)] })),
      sent: "yes",
      question,
    });
    const { user } = await open(teach(ME));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(`Nothing was removed. ${question}`)).toBeDefined();
    expect(api.remove).toHaveBeenCalledExactlyOnceWith(`${ME}/${id(7)}`);
    expect(rows()).toHaveLength(1);
  });
});
