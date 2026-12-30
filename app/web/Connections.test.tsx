import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { Connections, FoundConnections } from "../types.ts";
import { CONNECTION_PUBLIC, TRUST_PUBLIC } from "../../src/privacy.ts";
import { api } from "./api.ts";
import { AddConnection, ConnectionsBar } from "./Connections.tsx";
import { day } from "./common.tsx";
import { answersInWords } from "./GhostPage.tsx";
import { BRIAN, connection, connections, filterOf, ME, PHIL, serve, show, isBusy, tick } from "./testing.tsx";
import { ADD_CONNECTION, testConnection } from "./usePage.ts";

vi.mock("./api.ts");

const brian = connection(BRIAN, "brian");
const phil = connection(PHIL, "phil");

/** The bar, once the connections are read, with those in `chosen` filtering the feed. */
async function draw(list: Connections, chosen: Connections["connections"] = []) {
  serve({ connections: list });
  const toggle = vi.fn();
  const { user } = show(<ConnectionsBar filter={filterOf(chosen, { toggle })} />);
  await waitFor(() =>
    expect(screen.queryAllByTestId("connection-row").length + screen.queryAllByText(/^No connections/).length).not.toBe(
      0,
    ),
  );
  return { user, toggle };
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

describe("the list", () => {
  test("a warning is beside its connection and is no error for the page", async () => {
    await draw(connections([{ ...brian, warnings: ["could not reach them"] }, phil]));
    const [first, second] = screen.getAllByTestId("connection-row");
    expect(within(first!).getByRole("button", { name: "brian" })).toBeDefined();
    expect(within(first!).getByText("could not reach them")).toBeDefined();
    expect(within(second!).getByRole("button", { name: "phil" })).toBeDefined();
    expect(within(second!).queryByText("could not reach them")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("someone who was not reached, or has no copy, can be troubleshot, and no one else", async () => {
    await draw(connections([{ ...brian, unreachable: true }, phil, connection(ME, "facet", { cloned: false })]));
    const links = screen.getAllByRole("link", { name: /^(Troubleshoot|Add) / });
    expect(links.map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([
      ["Add connection", ADD_CONNECTION],
      ["Troubleshoot brian", testConnection(BRIAN)],
      ["Troubleshoot facet", testConnection(ME)],
    ]);
  });

  test("a stray is a name and nothing to press", async () => {
    await draw(connections([], ["old-phil"]));
    expect(screen.getByRole("heading", { name: "Not in your profile" })).toBeDefined();
    expect(screen.getByRole("listitem").textContent).toBe("old-phil");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Fetch"]);
    // The heading, which opens the page of connections, and "Add".
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("aria-label") ?? a.textContent)).toEqual([
      "Connections",
      "Add connection",
    ]);
  });

  test("connections that cannot be read are an error", async () => {
    serve();
    vi.mocked(api.connections).mockRejectedValue(new Error("the profile is bad"));
    show(<ConnectionsBar filter={filterOf()} />);
    expect((await screen.findByRole("alert")).textContent).toBe("the profile is bad");
    expect(screen.queryByText(/^No connections/)).toBeNull();
  });

  test("without strays there is no word of them", async () => {
    await draw(connections([brian]));
    expect(screen.queryByText("Not in your profile")).toBeNull();
  });

  test("pressing a connection chooses it, and a chosen one is pressed", async () => {
    const { user, toggle } = await draw(connections([brian, phil]), [phil]);
    expect(button("brian").getAttribute("aria-pressed")).toBe("false");
    expect(button("phil").getAttribute("aria-pressed")).toBe("true");
    await user.click(button("brian"));
    expect(toggle).toHaveBeenCalledExactlyOnceWith(BRIAN);
  });
});

describe("the details", () => {
  const claimed = {
    publicKey: BRIAN,
    handle: "brianKantor",
    updated: "",
    connections: [],
    bio: "I route.",
    others: [],
    format: 1,
  };

  test("show the whole key, and what they call themselves as their claim", async () => {
    const { user } = await draw(connections([{ ...brian, profile: claimed }]));
    await user.click(button("Details of brian"));
    const dialog = within(screen.getByRole("dialog", { name: "brian" }));
    expect(dialog.getByText(BRIAN)).toBeDefined();
    expect(dialog.getByText("Calls themselves brianKantor")).toBeDefined();
    expect(dialog.getByText("I route.")).toBeDefined();
    await user.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("say since when each has followed the other, how well they know you, and how often each answered", async () => {
    const answered = { count: 12, first: "2026-05-03T10:00:00Z", latest: "2026-12-09T10:00:00Z" };
    const answers = { count: 1, first: "2026-06-01T10:00:00Z", latest: "2026-06-01T10:00:00Z" };
    const since = "2026-05-03T10:00:00Z";
    serve({
      connections: connections([brian]),
      known: { since, theirs: { follows: true, trust: 4, since: "2026-05-09T10:00:00Z" }, answered, answers },
    });
    const { user } = show(<ConnectionsBar filter={filterOf()} />);
    await user.click(await screen.findByRole("button", { name: "Details of brian" }));
    const dialog = within(screen.getByRole("dialog", { name: "brian" }));
    expect(await dialog.findByText(`You have followed brian since ${day(since)}.`)).toBeDefined();
    expect(dialog.getByText(`brian has followed you since ${day("2026-05-09T10:00:00Z")}.`)).toBeDefined();
    expect(dialog.getByText("brian knows you well.")).toBeDefined();
    expect(dialog.getByText(answersInWords("You", "brian", answered))).toBeDefined();
    expect(dialog.getByText(answersInWords("brian", "you", answers))).toBeDefined();
  });

  test("say that they do not follow you, and nothing about how well they know you when they say nothing", async () => {
    serve({ connections: connections([brian]), known: { theirs: { follows: false } } });
    const { user } = show(<ConnectionsBar filter={filterOf()} />);
    await user.click(await screen.findByRole("button", { name: "Details of brian" }));
    expect(await screen.findByText("brian does not follow you.")).toBeDefined();
    expect(screen.queryByText(/knows you|answered/)).toBeNull();
  });

  test("the choice of how well you know them starts at what is saved, and saves only once it differs", async () => {
    const saved = { ...brian, connection: { ...brian.connection, trust: "3" } };
    const { user } = await draw(connections([saved]));
    const answer = Promise.withResolvers<Connections>();
    vi.mocked(api.editConnection).mockReturnValue(answer.promise);
    await user.click(button("Details of brian"));
    const dialog = within(screen.getByRole("dialog", { name: "brian" }));
    const list = dialog.getByRole<HTMLSelectElement>("combobox", { name: "How well you know them" });
    expect(list.value).toBe("3");
    expect(dialog.getByText(TRUST_PUBLIC)).toBeDefined();
    const save = dialog.getByRole<HTMLButtonElement>("button", { name: "Save and publish" });
    expect(save.disabled).toBe(true);
    await user.selectOptions(list, "I know them well");
    expect(save.disabled).toBe(false);
    await user.click(save);
    expect(api.editConnection).toHaveBeenCalledExactlyOnceWith({ name: BRIAN, trust: 4 });
    answer.reject(new Error("could not save"));
    expect(await dialog.findByRole("alert")).toHaveProperty("textContent", "could not save");
    expect(screen.getByRole("dialog", { name: "brian" }), "it stays open").toBeDefined();
    await user.selectOptions(list, "Not said");
    vi.mocked(api.editConnection).mockResolvedValue(connections([brian]));
    vi.mocked(api.connections).mockResolvedValue(connections([brian]));
    await user.click(dialog.getByRole("button", { name: "Save and publish" }));
    expect(api.editConnection).toHaveBeenLastCalledWith({ name: BRIAN, trust: null });
    await waitFor(() => expect(document.activeElement, "there is nothing more to save").toBe(list));
  });

  test('"Remove" asks first, then says what may remain', async () => {
    const { user } = await draw(connections([brian, phil]));
    vi.mocked(api.disconnect).mockResolvedValue(connections([phil]));
    vi.mocked(api.connections).mockResolvedValue(connections([phil]));
    await user.click(button("Details of brian"));
    await user.click(button("Remove"));
    expect(screen.getByRole("dialog", { name: "Remove brian from your connections?" })).toBeDefined();
    expect(api.disconnect).not.toHaveBeenCalled();
    await user.click(button("Cancel"));
    expect(screen.getByRole("dialog", { name: "brian" })).toBeDefined();

    await user.click(button("Remove"));
    await user.click(button("Remove and publish"));
    expect(api.disconnect).toHaveBeenCalledExactlyOnceWith(BRIAN);
    expect((await screen.findByText(/^Removed brian from your profile\./)).textContent).toMatch(
      /copies of that profile may remain\./,
    );
    expect(screen.getAllByTestId("connection-row")).toHaveLength(1);
    expect(document.activeElement, "the button that opened the details is gone").toBe(
      screen.getByRole("heading", { name: "Connections" }),
    );
  });

  test("while one is removed, another cannot be", async () => {
    const { user } = await draw(connections([brian, phil]));
    const answer = Promise.withResolvers<Connections>();
    vi.mocked(api.disconnect).mockReturnValue(answer.promise);
    await user.click(button("Details of brian"));
    await user.click(button("Remove"));
    expect(button("Remove and publish").disabled).toBe(false);
    await user.click(button("Remove and publish"));
    await user.click(button("Details of phil"));
    await user.click(button("Remove"));
    expect(button("Remove and publish").disabled).toBe(true);
    answer.reject(new Error("refused"));
    await waitFor(() => expect(button("Remove and publish").disabled).toBe(false));
  });

  test("one can be removed while a fetch runs, and goes once that is over", async () => {
    const { user } = await draw(connections([brian]));
    const fetched = Promise.withResolvers<Connections>();
    vi.mocked(api.refresh).mockReturnValue(fetched.promise);
    vi.mocked(api.disconnect).mockClear().mockResolvedValue(connections());
    await user.click(button("Details of brian"));
    await user.click(button("Remove"));
    // As the timer does, with the question open.
    act(() => button("Fetch").click());
    await waitFor(() => expect(api.refresh).toHaveBeenCalled());
    await tick();
    expect(button("Remove and publish").disabled).toBe(false);
    await user.click(button("Remove and publish"));
    await tick();
    expect(api.disconnect).not.toHaveBeenCalled();
    fetched.resolve(connections([brian]));
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledOnce());
    expect(vi.mocked(api.disconnect).mock.calls[0]![0]).toBe(BRIAN);
  });

  test("a removal that is refused leaves the connection and says nothing was removed", async () => {
    const { user } = await draw(connections([brian]));
    vi.mocked(api.disconnect).mockRejectedValue(new Error("refused"));
    await user.click(button("Details of brian"));
    await user.click(button("Remove"));
    await user.click(button("Remove and publish"));
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/^Removed/)).toBeNull();
    expect(screen.getAllByTestId("connection-row")).toHaveLength(1);
  });
});

describe("adding one", () => {
  const LOCATION = phil.connection.location;
  const LINE = `connection: key=${PHIL} type=pull location=${LOCATION} alias=phil`;
  const box = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);
  const CONNECTION = "Connection";
  const CHECK = "Check that this is the public key they gave you:";

  function open() {
    const done = vi.fn();
    const { user } = show(<AddConnection onDone={done} />);
    return { user, done, submit: () => user.click(button("Add and publish")) };
  }

  const WHO = "GitHub handle";
  const HOME = "https://github.com/philLapsley/philLapsley-nntp2";
  const found = { location: `${HOME}.git`, publicKey: PHIL, handle: "philLapsley" };
  const values = () => [box(/^Location/).value, box(/^Display name/).value, box(/^Their public key/).value];

  test("an address fills in the location and the handle at once, and the key once it is read", async () => {
    const { user } = open();
    const answer = Promise.withResolvers<FoundConnections>();
    vi.mocked(api.find).mockReturnValue(answer.promise);
    await user.type(box(WHO), `${HOME}/tree/main{Enter}`);
    expect(api.find).toHaveBeenCalledExactlyOnceWith(`${HOME}/tree/main`);
    expect(values()).toEqual([found.location, "philLapsley", ""]);
    expect(isBusy(button("Looking…"))).toBe(true);
    answer.resolve({ found: [{ ...found, handle: "phil" }] });
    await waitFor(() => expect(values()).toEqual([found.location, "phil", PHIL]));
    expect(box(CONNECTION).value).toBe(`connection: key=${PHIL} type=pull location=${found.location} handle=phil`);
  });

  test("an answer that comes after the location was changed is not filled in", async () => {
    const { user } = open();
    const answer = Promise.withResolvers<FoundConnections>();
    vi.mocked(api.find).mockReturnValue(answer.promise);
    await user.type(box(WHO), `${HOME}{Enter}`);
    await user.clear(box(/^Location/));
    await user.type(box(/^Location/), LOCATION);
    answer.resolve({ found: [found] });
    await screen.findByTestId("found");
    expect(values()).toEqual([LOCATION, "", ""]);
  });

  test("a username with one repository fills everything in, and with several there is a choice", async () => {
    const { user } = open();
    vi.mocked(api.find).mockResolvedValue({ account: "philLapsley", found: [found] });
    await user.type(box(WHO), "philLapsley{Enter}");
    await waitFor(() => expect(values()).toEqual([found.location, "philLapsley", PHIL]));
    expect(screen.queryByRole("radio", { name: /philLapsley/ })).toBeNull();

    const other = { location: "https://github.com/philLapsley/b-nntp2.git", publicKey: BRIAN, handle: "brianKantor" };
    vi.mocked(api.find).mockResolvedValue({ account: "philLapsley", found: [found, other] });
    await user.click(button("Find"));
    await waitFor(() => expect(screen.getAllByTestId("found")).toHaveLength(2));
    expect(screen.queryByRole("radio"), "each has a button of its own").toBeNull();
    const second = within(screen.getAllByTestId("found")[1]!);
    expect(second.getByTestId("found-key").textContent).toBe(BRIAN);
    vi.mocked(api.connect).mockResolvedValue(connections([phil]));
    await user.click(second.getByRole("button", { name: "Add and publish" }));
    expect(api.connect, "with nothing of the first").toHaveBeenCalledExactlyOnceWith({
      location: other.location,
      key: BRIAN,
    });
  });

  test("the one found has their profile and a button that adds them, and the other boxes are under More options", async () => {
    const { user, done } = open();
    vi.mocked(api.find).mockResolvedValue({ found: [{ ...found, bio: "I wrote NNTP." }] });
    expect(button("URL").getAttribute("aria-pressed")).toBe("false");
    await user.click(button("URL"));
    expect(button("URL").getAttribute("aria-pressed")).toBe("true");
    await user.type(box("URL"), `${HOME}{Enter}`);
    const row = within(await screen.findByTestId("found"));
    expect(row.getByText("philLapsley")).toBeDefined();
    expect(row.getByText("I wrote NNTP.")).toBeDefined();
    expect(row.getByText(CHECK)).toBeDefined();
    expect(row.getByTestId("found-key").textContent).toBe(PHIL);
    expect(
      box(/^Location/)
        .closest("details")!
        .querySelector("summary")!.textContent,
    ).toBe("More options");
    expect(box(/^Location/).closest("details")!.open).toBe(false);
    vi.mocked(api.connect).mockResolvedValue(connections([phil]));
    await user.click(row.getByRole("button", { name: "Add and publish" }));
    expect(api.connect).toHaveBeenCalledExactlyOnceWith({ location: found.location, alias: "philLapsley", key: PHIL });
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  });

  test("someone who was found cannot be added twice, and nobody else can be found meanwhile", async () => {
    const { user } = open();
    vi.mocked(api.find).mockResolvedValue({ found: [found] });
    const answer = Promise.withResolvers<Connections>();
    vi.mocked(api.connect).mockReturnValue(answer.promise);
    await user.type(box(WHO), `${HOME}{Enter}`);
    const row = within(await screen.findByTestId("found"));
    await user.click(row.getByRole("button", { name: "Add and publish" }));
    expect(isBusy(row.getByRole("button", { name: "Working…" }))).toBe(true);
    expect(button("Find").disabled).toBe(true);
    answer.reject(new Error("refused"));
    expect(isBusy(await row.findByRole("button", { name: "Add and publish" }))).toBe(false);
    expect(button("Find").disabled).toBe(false);
  });

  test("someone found with another key than the one that was given cannot be added from their profile", async () => {
    const given = `connection: key=${BRIAN} type=pull location=${found.location}`;
    const { user } = show(<AddConnection onDone={vi.fn()} line={given} />);
    expect(button("URL").getAttribute("aria-pressed"), "an address that is given is an address").toBe("true");
    expect(box("URL").value).toBe(found.location);
    vi.mocked(api.find).mockResolvedValue({ found: [found] });
    await user.click(button("Find"));
    const row = within(await screen.findByTestId("found"));
    expect(row.getByText(/^This is not the public key you were given for them/)).toBeDefined();
    expect(row.queryByRole("button", { name: "Add and publish" })).toBeNull();
  });

  test("a lookup that GitHub refuses says why under the box, and the address can be given instead", async () => {
    const { user } = open();
    const why = "GitHub has answered as many lookups as it will. Try again in 12 minutes.";
    vi.mocked(api.find).mockRejectedValueOnce(new Error(why));
    await user.type(box(WHO), "philLapsley{Enter}");
    expect((await screen.findByRole("alert")).textContent).toContain(why);

    vi.mocked(api.find).mockResolvedValue({ found: [found] });
    await user.clear(box(WHO));
    await user.type(box(WHO), `${found.location}{Enter}`);
    expect(await screen.findByTestId("found")).toBeDefined();
    expect(screen.queryByText(why)).toBeNull();
  });

  test("a username with none, and one that cannot be read, say so", async () => {
    const { user } = open();
    vi.mocked(api.find).mockResolvedValue({ account: "philLapsley", found: [] });
    await user.type(box(WHO), "philLapsley{Enter}");
    expect(await screen.findByText(/^philLapsley has no repository on GitHub/)).toBeDefined();

    vi.mocked(api.find).mockResolvedValue({ found: [{ location: found.location, problem: "could not read it" }] });
    await user.click(button("Find"));
    const row = within(await screen.findByTestId("found"));
    expect(row.getByText("could not read it")).toBeDefined();
    vi.mocked(api.troubleshoot).mockResolvedValue({
      location: found.location,
      checks: [
        { name: "Git is installed", result: "ok", detail: "git version 2" },
        { name: "The address can be read", result: "problem", detail: "It asks for a sign-in", fix: "Ask its owner." },
      ],
    });
    await user.click(row.getByRole("button", { name: "Troubleshoot" }));
    expect(api.troubleshoot).toHaveBeenCalledExactlyOnceWith(found.location);
    const panel = within(row.getByRole("group", { name: "Troubleshooting" }));
    expect((await panel.findAllByTestId("check")).map((c) => c.textContent)).toEqual([
      "Git is installed: yesgit version 2",
      "The address can be read: noIt asks for a sign-inAsk its owner.",
    ]);
    expect(panel.getByText(/^Something stops a fetch/).closest('[role="status"]')).not.toBeNull();
    expect(document.activeElement, "the focus is in what opened").toBe(row.getByRole("group"));

    vi.mocked(api.troubleshoot).mockResolvedValue({
      location: found.location,
      checks: [{ name: "The address can be read", result: "note", detail: "Slowly" }],
    });
    await user.click(panel.getByRole("button", { name: "Test again" }));
    expect(await panel.findByText("Nothing stops a fetch now.")).toBeDefined();
    vi.mocked(api.troubleshoot).mockRejectedValue(new Error("the app has stopped"));
    await user.click(panel.getByRole("button", { name: "Test again" }));
    expect((await panel.findByRole("alert")).textContent).toBe("the app has stopped");
    await user.click(panel.getByRole("button", { name: "Close" }));
    expect(row.queryByRole("group")).toBeNull();
    expect(document.activeElement, "and back on what opened it").toBe(row.getByRole("button"));
  });

  test("a connection line in the first box is taken as one", async () => {
    const { user } = open();
    await user.click(box(WHO));
    await user.paste(LINE);
    await user.click(button("Find"));
    expect(api.find).not.toHaveBeenCalled();
    expect(values()).toEqual([LOCATION, "phil", PHIL]);
  });

  test("the display name starts as the handle, and is an alias only once it is changed", async () => {
    const { user, submit } = open();
    vi.mocked(api.connect).mockRejectedValue(new Error("refused"));
    const name = box(/^Display name/);
    expect(name.placeholder).toBe("enter name here");
    await user.type(box(/^Location/), found.location);
    expect(name.value).toBe("philLapsley");
    expect(box(CONNECTION).value).not.toContain("alias");
    await user.clear(name);
    expect(name.value, "it can be emptied").toBe("");
    await user.type(name, "Phil");
    expect(box(CONNECTION).value).toBe(`connection: type=pull location=${found.location} alias=Phil`);
    await user.type(box(/^Their public key/), PHIL);
    await submit();
    expect(api.connect).toHaveBeenLastCalledWith({ location: found.location, alias: "Phil", key: PHIL });
  });

  test("a pasted line fills the boxes, and a box changes the line", async () => {
    const { user } = open();
    await user.click(box(CONNECTION));
    await user.paste(LINE);
    expect([box(/^Location/).value, box(/^Display name/).value, box(/^Their public key/).value]).toEqual([
      LOCATION,
      "phil",
      PHIL,
    ]);
    await user.type(box(/^Display name/), "Lapsley");
    expect(box(CONNECTION).value).toBe(LINE.replace("alias=phil", "alias=philLapsley"));
    await user.clear(box(/^Their public key/));
    expect(box(CONNECTION).value).toBe(`connection: type=pull location=${LOCATION} alias=philLapsley`);
  });

  test("a pasted line with trust in it sets none, and the step chosen in the list is sent and shown in the line", async () => {
    const { user, submit } = open();
    vi.mocked(api.connect).mockResolvedValue(connections([phil]));
    const list = screen.getByRole<HTMLSelectElement>("combobox", { name: "How well you know them" });
    expect(list.value, "nothing is chosen for the user").toBe("");
    expect(screen.getByText(TRUST_PUBLIC)).toBeDefined();
    await user.click(box(CONNECTION));
    await user.paste(`${LINE} trust=5`);
    expect(box(CONNECTION).value).toBe(LINE);
    expect(list.value).toBe("");
    await user.selectOptions(list, "I know them casually");
    expect(box(CONNECTION).value).toBe(`${LINE} trust=2`);
    await submit();
    expect(api.connect).toHaveBeenCalledExactlyOnceWith({ location: LOCATION, alias: "phil", key: PHIL, trust: 2 });
  });

  test("a line that is wrong says why and cannot be sent", async () => {
    const { user } = open();
    // A place that is there before there is anything to say.
    const places = screen.getAllByRole("status");
    await user.click(box(CONNECTION));
    await user.paste(`key=short location=${LOCATION}`);
    expect(places).toContain(
      screen.getByText("The public key must be 64 lowercase hex characters.").closest('[role="status"]'),
    );
    expect(button("Add and publish").disabled).toBe(true);
    expect(screen.queryByTestId("key-to-check")).toBeNull();
  });

  test("it shows the key to check and what becomes public, then sends the fields, and opens no dialog", async () => {
    const { user, submit, done } = open();
    const answer = Promise.withResolvers<Connections>();
    vi.mocked(api.connect).mockReturnValue(answer.promise);
    await user.click(box(CONNECTION));
    expect(screen.queryByText(CHECK), "there is no key yet").toBeNull();
    await user.paste(LINE);
    expect(screen.getByText(CHECK).closest('[role="status"]')).not.toBeNull();
    expect(screen.getByTestId("key-to-check").textContent).toBe(PHIL);
    expect(screen.getByText(CONNECTION_PUBLIC)).toBeDefined();
    await submit();
    const boxes = screen.getAllByRole<HTMLInputElement>("textbox");
    expect(
      boxes.map((b) => b.readOnly),
      "the form empties after this, so nothing can be typed",
    ).toEqual(boxes.map(() => true));
    expect([isBusy(button("Working…")), button("Clear").disabled]).toEqual([true, true]);
    answer.resolve(connections([phil]));
    expect(api.connect).toHaveBeenCalledExactlyOnceWith({
      location: LOCATION,
      alias: "phil",
      key: PHIL,
    });
    await waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("a user name and a password in an address are not filled in and not sent", async () => {
    const { user } = open();
    const given = found.location.replace("//", "//made-up-user:made-up-password@");
    vi.mocked(api.find).mockResolvedValue({ found: [found] });
    await user.type(box(WHO), `${given}{Enter}`);
    await waitFor(() => expect(values()).toEqual([found.location, "philLapsley", PHIL]));

    vi.mocked(api.connect).mockResolvedValue(connections([phil]));
    await user.clear(box(/^Location/));
    await user.type(box(/^Location/), given);
    await user.click(button("Show their public key"));
    expect(api.find).toHaveBeenLastCalledWith(found.location);
    // The one under "More options", and not the one beside the profile that was found.
    const more = within(box(/^Location/).closest("form")!);
    await user.click(await more.findByRole("button", { name: "Add and publish" }));
    expect(api.connect).toHaveBeenCalledExactlyOnceWith({ location: found.location, alias: "philLapsley", key: PHIL });
  });

  test("the address of a page on GitHub is sent as the address of its repository", async () => {
    const { user } = open();
    vi.mocked(api.find).mockResolvedValue({ found: [{ ...found, location: `${HOME}/tree/main` }] });
    vi.mocked(api.connect).mockRejectedValue(new Error("refused"));
    await user.type(box(WHO), `${HOME}{Enter}`);
    const row = within(await screen.findByTestId("found"));
    await user.click(row.getByRole("button", { name: "Add and publish" }));
    expect(api.connect, "from the profile that was found").toHaveBeenLastCalledWith({
      location: found.location,
      key: PHIL,
    });
    await row.findByRole("button", { name: "Add and publish" });

    await user.clear(box(/^Location/));
    await user.type(box(/^Location/), `${HOME}/tree/main`);
    await user.click(button("Show their public key"));
    expect(api.find).toHaveBeenLastCalledWith(found.location);
    const more = within(box(/^Location/).closest("form")!);
    await user.click(await more.findByRole("button", { name: "Add and publish" }));
    expect(api.connect, "from the boxes").toHaveBeenLastCalledWith({
      location: found.location,
      alias: "philLapsley",
      key: PHIL,
    });
  });

  test("with only an address, the first press reads the key, and the second adds them", async () => {
    const { user } = open();
    vi.mocked(api.connect).mockResolvedValue(connections([phil]));
    const answer = Promise.withResolvers<FoundConnections>();
    vi.mocked(api.find).mockReturnValue(answer.promise);
    await user.type(box(/^Location/), LOCATION);
    await user.click(button("Show their public key"));
    expect(api.find).toHaveBeenCalledExactlyOnceWith(LOCATION);
    expect(isBusy(button("Working…"))).toBe(true);
    answer.resolve({ found: [{ location: LOCATION, publicKey: PHIL, handle: "philLapsley" }] });
    expect((await screen.findByTestId("key-to-check")).textContent).toBe(PHIL);
    expect(api.connect, "nothing is published before the key was shown").not.toHaveBeenCalled();
    await user.type(box(/^Location/), "x");
    expect(screen.queryByTestId("key-to-check"), "another address has another key").toBeNull();
    await user.type(box(/^Location/), "{Backspace}");

    await user.click(button("Show their public key"));
    await user.click(await screen.findByRole("button", { name: "Add and publish" }));
    expect(api.connect).toHaveBeenCalledExactlyOnceWith({ location: LOCATION, alias: "philLapsley", key: PHIL });
  });

  test("a profile that cannot be read says why, and goes no further", async () => {
    const { user } = open();
    vi.mocked(api.find).mockResolvedValue({ found: [{ location: LOCATION, problem: "no profile there" }] });
    await user.type(box(/^Location/), LOCATION);
    await user.click(button("Show their public key"));
    expect((await screen.findByText("no profile there")).closest('[role="status"]')).not.toBeNull();
    expect(button("Troubleshoot")).toBeDefined();
    expect(button("Show their public key").disabled).toBe(false);
    await user.type(box(/^Location/), "x");
    expect(screen.queryByText("no profile there"), "it was about another address").toBeNull();
  });

  test("a refusal is shown, and what was typed is kept to correct", async () => {
    const { user, submit } = open();
    vi.mocked(api.connect).mockRejectedValue(new Error("no profile there"));
    await user.type(box(/^Location/), LOCATION);
    await user.type(box(/^Their public key/), PHIL);
    await submit();
    expect(api.connect, "only what was given").toHaveBeenCalledWith({ location: LOCATION, key: PHIL });
    expect((await screen.findByRole("alert")).textContent).toBe("no profile there");
    expect(box(/^Location/).value).toBe(LOCATION);
    expect(button("Troubleshoot")).toBeDefined();
  });
});
