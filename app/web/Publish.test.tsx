import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { Publishes, PublishState } from "../types.ts";
import { api } from "./api.ts";
import { when } from "./common.tsx";
import { FetchBar } from "./Fetch.tsx";
import { PublishBar, summary } from "./Publish.tsx";
import {
  BRIAN,
  connection,
  connections,
  ME,
  MONDAY,
  PHIL,
  serve,
  settle,
  show,
  status,
  TUESDAY,
  unpublished,
  prefer,
  saved,
  isBusy,
  newest,
} from "./testing.tsx";
import { AT_ONCE_MEANS } from "./useWhenToPublish.ts";

vi.mock("./api.ts");

const change = (n: number, isPrivate = false) =>
  ({ path: `items/${n}`, kind: "new", what: `post ${n}`, private: isPrivate }) as const;
const SECRET = change(9, true);
const PENDING = unpublished({ changes: [change(1)] });

test.each([
  [unpublished(), "Everything is published"],
  [unpublished({ unpushed: 1 }), "1 commit not pushed"],
  [unpublished({ unpushed: 2 }), "2 commits not pushed"],
  [unpublished({ changes: [change(1)], unpushed: 2 }), "1 change not published"],
  [unpublished({ changes: [change(1), change(2)] }), "2 changes not published"],
])("%j is %s", (state, words) => {
  expect(summary(state)).toBe(words);
});

/** Both bars, as the page has them: each shows what the other started. */
const Bars = () => (
  <>
    <FetchBar />
    <PublishBar />
  </>
);

/** The bars, once they know what is not published. */
async function draw(publish: PublishState, list = connections([connection(BRIAN, "brian")])) {
  serve({ publish, connections: list });
  vi.mocked(api.refresh).mockResolvedValue(list);
  vi.mocked(api.publish).mockResolvedValue(unpublished());
  const { user } = show(<Bars />);
  await screen.findByTestId("publish-summary");
  return user;
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
/** The buttons that are there and can be pressed. */
const enabled = () =>
  ["Fetch", "Publish", "Fetch and publish"].filter((name) => {
    const it = screen.queryByRole<HTMLButtonElement>("button", { name });
    return it !== null && !it.disabled && !isBusy(it);
  });
const calls = () => ({
  publish: vi.mocked(api.publish).mock.calls.length,
  fetch: vi.mocked(api.refresh).mock.calls.length,
});

describe("the bar", () => {
  test("says what is saved and not published, and lists each file", async () => {
    await draw(unpublished({ changes: [change(1)], unpushed: 2, unpushedPublic: 2, warnings: ["A large file."] }));
    expect(screen.getByTestId("publish-summary").textContent).toContain("1 change not published");
    const list = within(screen.getByTestId("unpublished"));
    expect(list.getByText("items/1")).toBeDefined();
    expect(list.getByText("A large file.")).toBeDefined();
    expect(list.getByText("2 commits not pushed yet.")).toBeDefined();
    expect(enabled()).toEqual(["Fetch", "Publish", "Fetch and publish"]);
  });

  test("says when you last fetched from anyone", async () => {
    const list = connections([connection(BRIAN, "brian"), connection(PHIL, "phil", { fetchedAt: TUESDAY })]);
    await draw(PENDING, list);
    const time = await screen.findByTitle(when(TUESDAY));
    expect(time.parentElement!.textContent).toMatch(/^Fetched /);
    expect(screen.queryByTitle(when(MONDAY))).toBeNull();
  });

  test("with nothing to publish, all there is to do is fetch, and nothing is asked", async () => {
    const user = await draw(unpublished(), connections());
    expect(screen.getByText("Nothing fetched yet")).toBeDefined();
    expect(screen.getByText("There is nothing to publish.")).toBeDefined();
    expect(enabled()).toEqual(["Fetch"]);
    expect(screen.queryByRole("button", { name: /^(Fetch and p|P)ublish$/ }), "neither would do anything").toBeNull();
    await user.click(button("Fetch"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls()).toEqual({ publish: 0, fetch: 1 });
  });

  test('"Fetch" keeps the focus while it fetches, and a press meanwhile does nothing', async () => {
    const user = await draw(unpublished());
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.refresh>>>();
    vi.mocked(api.refresh).mockReturnValue(answer.promise);
    const fetch = button("Fetch");
    await user.click(fetch);
    await waitFor(() => expect(fetch.textContent).toBe("Fetching…"));
    expect([fetch.disabled, fetch.getAttribute("aria-disabled")]).toEqual([false, "true"]);
    await user.click(fetch);
    expect(calls().fetch).toBe(1);
    const groups = Promise.withResolvers<Awaited<ReturnType<typeof api.pullGroups>>>();
    vi.mocked(api.pullGroups).mockReturnValue(groups.promise);
    answer.resolve(connections());
    await waitFor(() => expect(api.pullGroups).toHaveBeenCalledOnce());
    await settle(() => undefined);
    expect([fetch.disabled, fetch.textContent], "the messages come after it").toEqual([false, "Fetching…"]);
    groups.resolve({ groups: [] });
    await waitFor(() => expect(fetch.textContent).toBe("Fetch"));
    expect(document.activeElement).toBe(fetch);
  });

  test("a problem is shown, and stops every publish but not a fetch", async () => {
    await draw(unpublished({ changes: [change(1)], problems: ["A secret is in the folder."] }));
    expect(screen.getByTestId("publish-summary").textContent).toContain("Something stops a publish");
    expect(within(screen.getByTestId("unpublished")).getByText("A secret is in the folder.")).toBeDefined();
    expect(enabled()).toEqual(["Fetch"]);
  });

  test("a profile that did not get through says so and why, and can be tried again", async () => {
    const user = await draw(unpublished({ unpushed: 1, unpushedPublic: 1, unpushedProfile: true }));
    expect(screen.getByText(/^Your profile is saved/).closest('[role="status"]')).not.toBeNull();
    expect(within(screen.getByTestId("unpublished")).getByText(/^Your profile is in/)).toBeDefined();
    vi.mocked(api.publishProfile).mockRejectedValue(new Error("no network"));
    await user.click(button("Try again"));
    expect(document.activeElement, "the button goes while it runs").toBe(screen.getByTestId("publish-summary"));
    expect((await screen.findByRole("alert")).textContent).toBe("no network");

    serve();
    await user.click(button("Try again"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
    expect(screen.queryByText(/^Your profile is saved/)).toBeNull();
    expect(calls().publish, "nothing else is published").toBe(0);
  });

  test("a profile that waits with no publish that failed, as after an upgrade, is only in the list", async () => {
    const profile = { path: `${ME}/profile.txt`, kind: "changed", what: "your profile", private: false } as const;
    await draw(unpublished({ changes: [profile] }));
    expect(screen.queryByText(/^Your profile is saved/)).toBeNull();
    expect(within(screen.getByTestId("unpublished")).getByText("your profile", { exact: false })).toBeDefined();
  });

  test("nothing can be published before it is known what would be", async () => {
    serve();
    vi.mocked(api.publishState).mockRejectedValue(new Error("not a repository"));
    show(<Bars />);
    expect((await screen.findByRole("alert")).textContent).toBe("not a repository");
    expect(enabled()).toEqual(["Fetch"]);
  });
});

describe("the bar of someone who publishes at once", () => {
  async function drawAtOnce(publish: PublishState) {
    serve({ publish, status: status({ publishes: "at-once" }) });
    vi.mocked(api.refresh).mockResolvedValue(connections());
    const { user } = show(<Bars />);
    await waitFor(() => expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(true));
    await screen.findByTestId("publish-summary");
    return user;
  }
  const shown = () => screen.getAllByRole("button").map((b) => b.textContent.replace(/ ▾$/, ""));

  test("has only the fetch while nothing waits", async () => {
    await drawAtOnce(unpublished());
    expect(shown()).toEqual(["Fetch", "Everything is published"]);
    expect(screen.queryByText("Saved, and not published yet.")).toBeNull();
  });

  test("says when something waits, and publishes it with no question", async () => {
    const user = await drawAtOnce(PENDING);
    expect(shown()).toEqual(["Fetch", "1 change not published", "Publish", "Fetch and publish"]);
    expect(screen.getByText("Saved, and not published yet.").closest('[role="status"]')).not.toBeNull();

    vi.mocked(api.publish).mockRejectedValue(new Error("no network"));
    await user.click(button("Publish"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement, "the button went while it ran").toBe(screen.getByTestId("publish-summary"));
    expect((await screen.findByRole("alert")).textContent).toBe("no network");

    vi.mocked(api.publish).mockResolvedValue(unpublished());
    await user.click(button("Publish"));
    await waitFor(() => expect(shown()).toEqual(["Fetch", "Everything is published"]));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Saved, and not published yet.")).toBeNull();
  });

  test("says it also of a commit that did not arrive before the page was loaded", async () => {
    await drawAtOnce(unpublished({ unpushed: 1, unpushedPublic: 1 }));
    expect(screen.getByText("Saved, and not published yet.")).toBeDefined();
  });

  test("says nothing about what was written when only the profile waits", async () => {
    await drawAtOnce(unpublished({ unpushed: 1, unpushedPublic: 1, unpushedProfile: true }));
    expect(screen.getByText(/^Your profile is saved/)).toBeDefined();
    expect(screen.queryByText("Saved, and not published yet.")).toBeNull();
  });

  test("shows a problem, with the button that removes it", async () => {
    const what = {
      problem: "a/1.txt: no signature line",
      kind: "item",
      ref: "a/1",
      path: "a/1.txt",
      sent: "no",
    } as const;
    const user = await drawAtOnce({ ...PENDING, problems: [what.problem], removable: [what] });
    expect(enabled()).toEqual(["Fetch"]);
    await user.click(screen.getByTestId("publish-summary"));
    expect(within(screen.getByTestId("unpublished")).getByRole("button", { name: "Remove" })).toBeDefined();
  });
});

describe("the choice of when to publish, in the bar", () => {
  const SEEN = unpublished({ hash: "seen", changes: [change(1)] });
  const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: "Publish what you write at once" });
  const question = () => within(screen.getByRole("dialog", { name: "Publish at once?" }));

  async function drawChoice(publish: PublishState, publishes: Publishes) {
    serve({ publish, status: status({ publishes }) });
    vi.mocked(api.refresh).mockResolvedValue(connections());
    vi.mocked(api.choosePublish).mockImplementation((choice) => {
      serve({ publish, status: status({ publishes: choice.publish }) });
      return Promise.resolve(status({ publishes: choice.publish }));
    });
    const { user } = show(<Bars />);
    await screen.findByTestId("publish-summary");
    await waitFor(() => expect(box().checked).toBe(publishes === "at-once"));
    return user;
  }

  test("is a box beside the buttons, which says what it does to the pointer and to a screen reader", async () => {
    await drawChoice(SEEN, "on-demand");
    expect(box().closest("label")!.title).toBe(AT_ONCE_MEANS);
    expect(document.getElementById(box().getAttribute("aria-describedby")!)!.textContent).toBe(AT_ONCE_MEANS);
  });

  test("asks before it is turned on, and only yes turns it on", async () => {
    const user = await drawChoice(SEEN, "on-demand");
    await user.click(box());
    expect(question().getByText(/^From now on, everything you do here is published at once/)).toBeDefined();
    await user.click(question().getByRole("button", { name: "Cancel" }));
    expect([box().checked, vi.mocked(api.choosePublish).mock.calls.length]).toEqual([false, 0]);

    await user.click(box());
    await user.click(question().getByRole("button", { name: "Publish at once from now on" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "at-once", confirm: true, shown: "seen" });
    await waitFor(() => expect(box().checked).toBe(true));
    await waitFor(() => expect(api.publishAtOnce).toHaveBeenCalledOnce());
  });

  test("is turned off with no question", async () => {
    const user = await drawChoice(unpublished(), "at-once");
    await user.click(box());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "on-demand" });
    await waitFor(() => expect(box().checked).toBe(false));
    expect(api.publishAtOnce).not.toHaveBeenCalled();
  });

  test("one that is refused says why, and stays off", async () => {
    const user = await drawChoice(SEEN, "on-demand");
    vi.mocked(api.choosePublish).mockRejectedValue(new Error("it changed"));
    await user.click(box());
    await user.click(question().getByRole("button", { name: "Publish at once from now on" }));
    expect((await screen.findByRole("alert")).textContent).toBe("it changed");
    expect(box().checked).toBe(false);
  });

  test("cannot be turned on before it is known what would be published", async () => {
    serve();
    vi.mocked(api.publishState).mockRejectedValue(new Error("not a repository"));
    show(<Bars />);
    await screen.findByRole("alert");
    expect(box().disabled).toBe(true);
  });

  test("can be turned off when it is not known what waits", async () => {
    serve({ status: status({ publishes: "at-once" }) });
    vi.mocked(api.publishState).mockRejectedValue(new Error("not a repository"));
    vi.mocked(api.choosePublish).mockResolvedValue(status({ publishes: "on-demand" }));
    const { user } = show(<Bars />);
    await screen.findByRole("alert");
    await waitFor(() => expect(box().checked).toBe(true));
    await user.click(box());
    expect(api.choosePublish).toHaveBeenCalledExactlyOnceWith({ publish: "on-demand" });
  });
});

describe("a file that stops a publish", () => {
  const item = {
    problem: "a/1.txt: no signature line",
    kind: "item",
    ref: "a/1",
    path: "a/1.txt",
    sent: "yes",
  } as const;
  const image = {
    problem: "files/b.png: not used",
    kind: "image",
    ref: "b.png",
    path: "files/b.png",
    sent: "yes",
  } as const;
  const SEALED = `${"c".repeat(64)}.sealed`;
  const secret = {
    problem: `files/${SEALED}: not used`,
    kind: "image",
    ref: SEALED,
    path: `files/${SEALED}`,
    sent: "yes",
  } as const;
  const other = "A secret is in the folder.";
  const stopped = unpublished({
    problems: [item.problem, other, image.problem, secret.problem],
    removable: [item, image, secret],
  });
  const list = () => within(screen.getByTestId("unpublished"));
  const removeButtons = () => list().getAllByRole("button", { name: "Remove" });

  test("has a button when it can be removed, which says what it is for", async () => {
    await (await draw(stopped)).click(screen.getByTestId("publish-summary"));
    expect(
      removeButtons().map((b) => document.getElementById(b.getAttribute("aria-describedby")!)!.textContent),
    ).toEqual([item.problem, image.problem, secret.problem]);
  });

  test.each([
    ["Remove this file?", 0, item, () => vi.mocked(api.remove)],
    ["Remove this image?", 1, image, () => vi.mocked(api.removeFile)],
    ["Remove this file?", 2, secret, () => vi.mocked(api.removeFile)],
  ] as const)("%s is asked first, and only yes removes it", async (title, at, what, call) => {
    vi.mocked(api.remove).mockResolvedValue({
      threads: [],
      photos: [],
      offers: [],
      events: [],
      ghosts: {},
      newest: newest(),
      sent: "yes",
    });
    vi.mocked(api.removeFile).mockResolvedValue({ ...unpublished(), sent: "yes" });
    const user = await draw(stopped);
    await user.click(screen.getByTestId("publish-summary"));
    await user.click(removeButtons()[at]!);
    const dialog = () => within(screen.getByRole("dialog", { name: title }));
    expect(dialog().getByText(what.path)).toBeDefined();
    expect(dialog().getByText(/^Copies may remain\./)).toBeDefined();
    const words = screen.getByRole("dialog", { name: title }).textContent;
    expect(/image/.test(words), "only of an image is it known that it is one").toBe(what === image);
    expect(/cannot be opened/.test(words), "a copy is no use without the key").toBe(what === secret);
    expect(dialog().getAllByRole("button")[0]!.textContent, "the first button gets the focus").toBe("Cancel");
    expect(screen.getByTestId("unpublished").contains(screen.getByRole("dialog")), "the list is hidden").toBe(false);
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("publish-summary"));
    expect(call()).not.toHaveBeenCalled();

    vi.mocked(api.publishState).mockResolvedValue(unpublished());
    // The dialog closed the list.
    await user.click(screen.getByTestId("publish-summary"));
    await user.click(removeButtons()[at]!);
    await user.click(dialog().getByRole("button", { name: "Remove" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(call()).toHaveBeenCalledExactlyOnceWith(what.ref);
    expect(await screen.findByText("Everything is published", { exact: false })).toBeDefined();
  });
});

test("while a file is removed, no other can be", async () => {
  const problems = ["a/1.txt: no signature line", "a/2.txt: no signature line"];
  const removable = problems.map((problem, i) => {
    return { problem, kind: "item", ref: `a/${i + 1}`, path: `a/${i + 1}.txt`, sent: "yes" } as const;
  });
  const user = await draw(unpublished({ problems, removable }));
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.remove>>>();
  vi.mocked(api.remove).mockReturnValue(answer.promise);
  await user.click(screen.getByTestId("publish-summary"));
  const removes = () =>
    within(screen.getByTestId("unpublished")).getAllByRole<HTMLButtonElement>("button", { name: "Remove" });
  await user.click(removes()[0]!);
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
  // The dialog closed the list.
  await user.click(screen.getByTestId("publish-summary"));
  expect(removes().map((b) => b.disabled)).toEqual([true, true]);
  answer.reject(new Error("the disk is full"));
  await waitFor(() => expect(removes().map((b) => b.disabled)).toEqual([false, false]));
});

describe("publishing", () => {
  test("asks first, with the files and the warning, and nothing happens on the way out", async () => {
    const user = await draw(PENDING);
    await user.click(button("Publish"));
    const dialog = within(screen.getByRole("dialog", { name: "Publish" }));
    expect(dialog.getByText("items/1")).toBeDefined();
    expect(dialog.getByText(/^Publishing is permanent\./)).toBeDefined();
    expect(dialog.getByText("The list of what you publish is updated too.")).toBeDefined();
    expect(dialog.getAllByRole("button")[0]!.textContent, "the first button gets the focus").toBe("Cancel");
    expect(calls()).toEqual({ publish: 0, fetch: 0 });
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls()).toEqual({ publish: 0, fetch: 0 });
  });

  test("says where it goes, and that anyone can read it there only when something is public", async () => {
    const user = await draw(PENDING);
    await user.click(button("Publish"));
    const github = "github.com/facetcounter-test/facetcounter-test-nntp2";
    expect(screen.getByRole("dialog").textContent).toContain(`This goes to ${github}, where anyone can read it.`);
    await user.click(button("Cancel"));
    cleanup();

    const again = await draw(unpublished({ changes: [SECRET] }));
    await again.click(button("Publish"));
    expect(screen.getByRole("dialog").textContent).toContain(`This goes to ${github}.`);
  });

  test("happens once, on yes, and asks again the next time", async () => {
    const user = await draw(PENDING);
    vi.mocked(api.publish).mockResolvedValue(PENDING);
    await user.click(button("Publish"));
    await user.click(button("Publish now"));
    expect(screen.queryByRole("dialog"), "it closes at once").toBeNull();
    expect(document.activeElement, "the button goes once it is published").toBe(screen.getByTestId("publish-summary"));
    expect(calls()).toEqual({ publish: 1, fetch: 0 });
    await waitFor(() => expect(button("Publish").disabled).toBe(false));
    await user.click(button("Publish"));
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(calls().publish).toBe(1);
  });

  test("says what was on the screen, also when that changed while the question was open", async () => {
    const user = await draw(PENDING);
    await user.click(button("Publish"));
    serve({ publish: unpublished({ hash: "newer", changes: [change(1), change(2)] }) });
    window.dispatchEvent(new Event("focus"));
    const dialog = within(screen.getByRole("dialog"));
    expect(await dialog.findByText("items/2")).toBeDefined();
    await user.click(button("Publish now"));
    expect(api.publish).toHaveBeenCalledExactlyOnceWith("newer");
  });

  test("that is refused shows what there is now, and publishes it only when asked again", async () => {
    const user = await draw(PENDING);
    vi.mocked(api.publish).mockRejectedValue(new Error("it changed"));
    vi.mocked(api.publishState).mockResolvedValue(unpublished({ hash: "newer", changes: [change(1), change(2)] }));
    await user.click(button("Publish"));
    await user.click(button("Publish now"));
    expect(await screen.findByText("2 changes not published", { exact: false })).toBeDefined();
    expect(api.publish).toHaveBeenCalledExactlyOnceWith("shown");
  });

  test("does not ask once it was told not to", async () => {
    const user = await draw(PENDING);
    vi.mocked(api.publish).mockResolvedValue(PENDING);
    await user.click(button("Publish"));
    await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
    await user.click(button("Publish now"));
    await waitFor(() => expect(button("Publish").disabled).toBe(false));
    await user.click(button("Publish"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement, "the button goes once it is published").toBe(screen.getByTestId("publish-summary"));
    expect(calls()).toEqual({ publish: 2, fetch: 0 });
    expect(api.publish, "the server still hears what was shown").toHaveBeenLastCalledWith("shown");
  });

  test("while it runs, it cannot start again, and nothing can be discarded", async () => {
    const discards = [{ path: "items/1", what: "post 1", private: false, becomes: "deleted" }] as const;
    const user = await draw(unpublished({ changes: [change(1)], discards }));
    const answer = Promise.withResolvers<PublishState>();
    vi.mocked(api.publish).mockReturnValue(answer.promise);
    await user.click(button("Publish"));
    await user.click(button("Publish now"));
    await user.click(screen.getByTestId("publish-summary"));
    const waiting = (publish: string) => [
      isBusy(button(publish)),
      isBusy(button("Fetch and publish")),
      button("Discard all").disabled,
    ];
    expect(waiting("Publishing…")).toEqual([true, true, true]);
    answer.reject(new Error("no network"));
    await waitFor(() => expect(waiting("Publish")).toEqual([false, false, false]));
  });

  test("with a fetch waits for a fetch that runs, and alone does not", async () => {
    const user = await draw(PENDING);
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.refresh>>>();
    vi.mocked(api.refresh).mockReturnValue(answer.promise);
    expect(enabled()).toEqual(["Fetch", "Publish", "Fetch and publish"]);
    await user.click(button("Fetch"));
    expect(enabled()).toEqual(["Publish"]);
    answer.resolve(connections());
    await waitFor(() => expect(enabled()).toEqual(["Fetch", "Publish", "Fetch and publish"]));
  });

  test("never waits for the fetch beside it, in which more could be written", async () => {
    const user = await draw(PENDING);
    vi.mocked(api.refresh).mockReturnValue(new Promise(() => undefined));
    await user.click(button("Fetch and publish"));
    expect(screen.getByRole("dialog", { name: "Fetch and publish" })).toBeDefined();
    await user.click(button("Fetch and publish now"));
    expect(calls()).toEqual({ publish: 1, fetch: 1 });
    expect(await screen.findByText("Everything is published", { exact: false })).toBeDefined();
    expect(button("Fetching…").getAttribute("aria-disabled")).toBe("true");
  });
});

describe("discarding", () => {
  const of = (n: number, becomes: "deleted" | "undone" | "back") =>
    ({ path: `items/${n}`, what: `post ${n}`, private: false, becomes }) as const;
  const ALL = unpublished({
    changes: [change(1), change(2), change(3)],
    discards: [of(1, "deleted"), of(2, "undone"), of(3, "back")],
  });
  const asked = () => within(screen.getByRole("dialog", { name: "Discard all changes?" }));
  const press = async (user: Awaited<ReturnType<typeof draw>>) => {
    await user.click(screen.getByTestId("publish-summary"));
    await user.click(within(screen.getByTestId("unpublished")).getByRole("button", { name: "Discard all" }));
  };

  test("is not offered when there is nothing to discard", async () => {
    await draw(unpublished());
    expect(screen.queryByRole("button", { name: "Discard all" })).toBeNull();
  });

  test("asks first, says what becomes of each change, and does nothing on the way out", async () => {
    const user = await draw(ALL);
    await press(user);
    expect(
      asked()
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "post 1: deleteditems/1",
      "post 2: goes back to what you publisheditems/2",
      "post 3: comes backitems/3",
    ]);
    expect(asked().getByText(/^This cannot be undone\. What you never published exists nowhere else\.$/)).toBeDefined();
    expect(asked().queryByText(/An earlier publish/)).toBeNull();
    expect(asked().getAllByRole("button")[0]!.textContent, "the first button gets the focus").toBe("Cancel");
    await user.click(asked().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.discard).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByTestId("publish-summary"));
  });

  test("sends what was shown, and leaves the focus on the summary when the list is empty", async () => {
    const user = await draw(ALL);
    vi.mocked(api.discard).mockResolvedValue(unpublished());
    await press(user);
    vi.mocked(api.publishState).mockResolvedValue(unpublished());
    await user.click(asked().getByRole("button", { name: "Discard all" }));
    expect(api.discard).toHaveBeenCalledExactlyOnceWith("shown");
    expect(await screen.findByText("Everything is published", { exact: false })).toBeDefined();
    expect(document.activeElement).toBe(screen.getByTestId("publish-summary"));
    expect(screen.queryByRole("button", { name: "Discard all" })).toBeNull();
    expect(calls().publish).toBe(0);
  });

  test("that is refused shows what there is now", async () => {
    const user = await draw(ALL);
    vi.mocked(api.discard).mockRejectedValue(new Error("it changed"));
    await press(user);
    vi.mocked(api.publishState).mockResolvedValue(unpublished({ changes: [change(1)] }));
    await user.click(asked().getByRole("button", { name: "Discard all" }));
    expect(await screen.findByText("1 change not published", { exact: false })).toBeDefined();
  });

  test("is also in the question before a publish, and asks in place of it", async () => {
    const user = await draw(ALL);
    await user.click(button("Publish"));
    await user.click(
      within(screen.getByRole("dialog", { name: "Publish" })).getByRole("button", { name: "Discard all" }),
    );
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(asked().getByText("items/1")).toBeDefined();
    expect(calls().publish).toBe(0);
  });

  test("keeps apart what an earlier publish may have sent, and works when a problem stops a publish", async () => {
    const discards = [of(1, "deleted"), { ...of(2, "deleted"), unsure: true as const }];
    const user = await draw(unpublished({ changes: [change(1)], unpushed: 1, discards, problems: ["A broken file."] }));
    await press(user);
    const [sure, unsure] = asked().getAllByRole("list");
    expect(sure!.textContent).toMatch(/post 1/);
    expect(unsure!.textContent).toMatch(/post 2/);
    expect(asked().getByText(/^An earlier publish of these failed/)).toBeDefined();
  });
});

describe("the two questions", () => {
  const BOTH = unpublished({ changes: [change(1), change(2), SECRET] });
  const PUBLIC = `publish-without-asking ${ME} `;
  const PRIVATE = `publish-private-without-asking ${ME} `;
  const PERMANENT = /^Publishing is permanent\./;
  const ENCRYPTED = /^Only the people you chose can open this\..*An image in it is encrypted too\./;
  const dialog = () => within(screen.getByRole("dialog", { name: "Publish" }));
  const section = (name: string) => within(dialog().getByRole("region", { name }));

  test("each section has its own list, warning and way to turn it off", async () => {
    const user = await draw(BOTH);
    vi.mocked(api.publish).mockResolvedValue(BOTH);
    await user.click(button("Publish"));
    expect(dialog().getAllByRole("region")).toHaveLength(2);
    const [open, secret] = [section("Public"), section("Private")];
    expect(open.getByText("items/1")).toBeDefined();
    expect(open.queryByText("items/9")).toBeNull();
    expect(open.getByText(PERMANENT)).toBeDefined();
    expect(secret.getByText("items/9")).toBeDefined();
    expect(secret.getByText(ENCRYPTED)).toBeDefined();
    expect(secret.queryByText(PERMANENT)).toBeNull();

    await user.click(open.getByRole("checkbox", { name: "Don't show this again" }));
    expect(secret.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
    await user.click(button("Publish now"));
    expect(calls().publish).toBe(1);
    await waitFor(() => expect(button("Publish").disabled).toBe(false));

    // Someone who is tired of the question about public posts has not yet read the other.
    await user.click(button("Publish"));
    expect(dialog().getAllByRole("region")).toHaveLength(1);
    expect(dialog().getByText(ENCRYPTED)).toBeDefined();
    expect(dialog().getByText("Also publishes 2 public changes.")).toBeDefined();
    expect(calls().publish, "nothing went out").toBe(1);
    await user.click(section("Private").getByRole("checkbox"));
    await user.click(button("Publish now"));
    await waitFor(() => expect(button("Publish").disabled).toBe(false));
    await user.click(button("Publish"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls().publish).toBe(3);
  });

  test("a section with nothing in it does not show, and does not ask", async () => {
    prefer(PUBLIC, "yes");
    const user = await draw(PENDING);
    await user.click(button("Publish"));
    expect(screen.queryByRole("dialog"), "only the private question is on").toBeNull();
    expect(calls().publish).toBe(1);
  });

  test("a box that was ticked changes nothing when the answer is no", async () => {
    const user = await draw(unpublished({ changes: [SECRET] }));
    await user.click(button("Publish"));
    expect(dialog().queryByRole("region", { name: "Public" })).toBeNull();
    await user.click(dialog().getByRole("checkbox"));
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(saved()[PRIVATE]).toBeUndefined();
    expect(calls().publish).toBe(0);
  });

  test("a private commit that was not pushed asks, with the public one in a line", async () => {
    prefer(PUBLIC, "yes");
    const user = await draw(unpublished({ unpushed: 2, unpushedPublic: 1, unpushedPrivate: 2 }));
    await user.click(button("Publish"));
    expect(dialog().queryByText(/is updated too/), "the commits have the index already").toBeNull();
    expect(section("Private").getByText("2 commits not pushed yet.")).toBeDefined();
    expect(dialog().getByText("Also publishes 1 public change.")).toBeDefined();
  });
});
