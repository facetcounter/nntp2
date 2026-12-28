import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { ConnectionView, ReactionView, ThreadView } from "../types.ts";
import { api } from "./api.ts";
import { Compose } from "./Compose.tsx";
import { Feed } from "./Feed.tsx";
import { BRIAN, connection, feed, filterOf, item, ME, PHIL, serve, show, signed, thread, isBusy } from "./testing.tsx";

vi.mock("./api.ts");
// The picker is a custom element that keeps its list in IndexedDB, which the stand-in page has not got.
vi.mock("./AllEmoji.tsx", () => ({
  AllEmoji: ({ onPick }: { onPick: (emoji: string) => void }) => (
    <button data-testid="all-emoji" onClick={() => onPick("🦔")}>
      a hedgehog
    </button>
  ),
}));

/** The feed of `threads`, or of those that `chosen` are part of. */
async function draw(threads: readonly ThreadView[], chosen: readonly ConnectionView[] = [], you = false) {
  serve({ feed: feed(...threads) });
  const clear = vi.fn();
  const shown = show(
    <Feed
      filter={filterOf(chosen, { clear, you })}
      kind={threads.some((t) => t.motion !== undefined) ? "votes" : "posts"}
    />,
  );
  await waitFor(() =>
    expect(screen.queryByTestId("threads") ?? screen.queryByText(/^No (posts|votes) yet/)).not.toBeNull(),
  );
  return { ...shown, clear };
}

/** The post, reply or placeholder that says `text`, with everything under it. */
const entry = (text: string | RegExp) => within(screen.getByText(text).closest("li")!);
const press = (name: string, within_ = within(document.body)) =>
  within_.getAllByRole<HTMLButtonElement>("button", { name })[0]!;
/** Everything in the places that are read out when they change. */
const said = () =>
  screen
    .getAllByRole("status")
    .map((s) => s.textContent)
    .join("");
/** What "React" offers before every emoji is asked for. */
const OFFERED = ["👍", "❤️", "😂", "🎉", "😮", "😢"];
const isOffered = (emoji: string) => screen.queryByRole("button", { name: `React with ${emoji}` }) !== null;
const reaction = (emoji: string, people: readonly string[], change: Partial<ReactionView> = {}): ReactionView => ({
  emoji,
  count: people.length,
  mine: people.includes(ME),
  names: [],
  people,
  ...change,
});

describe("what it shows", () => {
  test("an author by what you call them, else by the start of their key", async () => {
    await draw([thread(item(BRIAN, "one", { name: "brian" })), thread(item(PHIL, "two"))]);
    expect(entry("The text of one").getByText("brian").tagName).toBe("STRONG");
    expect(entry("The text of two").getByTitle(PHIL).textContent).toBe("cccccccc…cccc");
  });

  test("a placeholder where a post is missing, with the replies under it", async () => {
    const missing = { ref: `${PHIL}/gone`, author: PHIL };
    await draw([{ missing, replies: [thread(item(BRIAN, "reply"))], reactions: [reaction("🎉", [BRIAN])] }]);
    const gone = entry(/that is not here/);
    expect(gone.getByTitle(PHIL).textContent).toBe("cccccccc…cccc");
    expect(gone.getByText("The text of reply")).toBeDefined();
    expect(gone.getByRole("button", { name: "🎉 1" })).toBeDefined();
    expect(screen.queryByRole("alert"), "a missing post is not an error").toBeNull();
  });

  test("a reply to a version other than the one shown says which", async () => {
    const post = item(BRIAN, "post", { key: `${BRIAN}/post/2`, edited: true });
    await draw([
      thread(post, [
        { ...thread(item(PHIL, "early")), toVersion: 1 },
        { ...thread(item(PHIL, "late")), toVersion: 3 },
      ]),
    ]);
    expect(entry("The text of early").getByText(/to an earlier version/)).toBeDefined();
    expect(entry("The text of late").getByText(/to version 3/)).toBeDefined();
  });

  test("other people's text as text or Markdown, never as HTML, and no image from another site", async () => {
    const html = '<img src="https://evil.example/a.png" onerror="alert(1)">';
    const { container } = await draw([
      thread(item(BRIAN, "markdown", { title: html, text: `**bold** ${html} ![cat](https://evil.example/b.png)` })),
      thread(item(BRIAN, "plain", { type: "text/plain", text: `**not bold** ${html}` })),
      thread({ ...item(BRIAN, "film"), type: "video/mp4", text: undefined } as ThreadView["item"] & object),
    ]);
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getByText(/\*\*not bold\*\*/)).toBeDefined();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe(html);
    expect(screen.getByText("This item is video/mp4, which the app cannot show.")).toBeDefined();
    expect(container.querySelector("img")).toBeNull();
  });

  test("that there is nothing, or why it could not be read", async () => {
    await draw([]);
    expect(screen.getByText("No posts yet.")).toBeDefined();
  });

  test("the error of a feed that cannot be read", async () => {
    serve();
    vi.mocked(api.feed).mockRejectedValue(new Error("the disk is gone"));
    show(<Feed filter={filterOf()} kind="posts" />);
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is gone");
  });
});

describe("the filter", () => {
  const threads = [
    thread(item(ME, "mine"), [thread(item(BRIAN, "answer")), thread(item(ME, "thanks"))]),
    thread(item(PHIL, "other", { name: "brian" })),
  ];

  /** Whether the post with this contentid can be seen. A thread that is left out is hidden. */
  const isShown = (id: string) => screen.getByText(`The text of ${id}`).closest("[hidden]") === null;

  test("shows whole threads that those chosen are part of, by key, and says so", async () => {
    const { user, clear } = await draw(threads, [connection(BRIAN, "brian")]);
    for (const text of ["mine", "answer", "thanks"]) expect(isShown(text)).toBe(true);
    expect(isShown("other"), "someone else with the same name").toBe(false);
    expect(said()).toContain("Only threads that brian posted or took part in.");
    await user.click(press("Show all"));
    expect(clear).toHaveBeenCalledTimes(1);
  });

  test("shows only the threads you are part of when you are chosen, alone or with others", async () => {
    const { rerender } = await draw(threads, [], true);
    expect([isShown("mine"), isShown("other")]).toEqual([true, false]);
    expect(said()).toContain("Only threads that you posted or took part in.");
    rerender(<Feed filter={filterOf([connection(PHIL, "phil")], { you: true })} kind="posts" />);
    expect([isShown("mine"), isShown("other")]).toEqual([true, true]);
    expect(said()).toContain("Only threads that you or phil posted or took part in.");
  });

  test("Only mine is beside the heading, chooses you, and is pressed when you are chosen", async () => {
    const toggleYou = vi.fn();
    serve({ feed: feed(...threads) });
    const { user, rerender } = show(<Feed filter={filterOf([], { toggleYou })} kind="posts" />);
    await screen.findByText("The text of mine");
    expect(press("Only mine").getAttribute("aria-pressed")).toBe("false");
    await user.click(press("Only mine"));
    expect(toggleYou).toHaveBeenCalledTimes(1);
    rerender(<Feed filter={filterOf([], { you: true })} kind="posts" />);
    expect(press("Only mine").getAttribute("aria-pressed")).toBe("true");
  });

  test("with nobody chosen shows everything and says nothing", async () => {
    await draw(threads);
    expect(isShown("mine")).toBe(true);
    expect(isShown("other")).toBe(true);
    expect(said()).toBe("");
  });

  test("says when those chosen are part of nothing", async () => {
    await draw([thread(item(ME, "mine"))], [connection(BRIAN, "brian"), connection(PHIL, "phil")]);
    expect(said()).toContain("brian or phil");
    expect(screen.getByText("Nothing from them yet.")).toBeDefined();
    expect(isShown("mine")).toBe(false);
  });

  test("keeps a reply and an edit that are open in a thread it leaves out", async () => {
    const all = filterOf();
    const { user, rerender } = await draw(threads);
    await user.click(entry("The text of other").getByRole("button", { name: "Reply" }));
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "Yes");
    await user.click(entry("The text of mine").getAllByRole("button", { name: "Edit" })[0]!);
    await user.type(screen.getByRole("textbox", { name: "Text" }), " of it");

    // Nobody in either thread.
    rerender(<Feed filter={filterOf([connection("d".repeat(64))])} kind="posts" />);
    expect(screen.queryByRole("textbox"), "they are hidden").toBeNull();
    rerender(<Feed filter={all} kind="posts" />);
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Reply" }).value).toBe("Yes");
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Text" }).value).toBe("The text of mine of it");
  });
});

describe("responding", () => {
  test("a reply goes to the version shown, and the box closes once it is saved", async () => {
    const { user } = await draw([thread(item(BRIAN, "post", { key: `${BRIAN}/post/2` }))]);
    vi.mocked(api.reply).mockRejectedValueOnce(new Error("the disk is full"));
    await user.click(press("Reply"));
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Reply" });
    expect(document.activeElement, "the box has the focus").toBe(box);
    const send = within(box.closest("form")!).getByRole<HTMLButtonElement>("button", { name: "Reply" });
    expect(send.disabled, "there is nothing to send").toBe(true);
    await user.type(box, "Yes");
    await user.click(send);
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
    expect(box.value, "a refused reply is kept").toBe("Yes");

    vi.mocked(api.reply).mockResolvedValue(signed(thread(item(BRIAN, "post"), [thread(item(ME, "yes"))])));
    await user.click(send);
    expect(await screen.findByText("The text of yes")).toBeDefined();
    expect(api.reply).toHaveBeenLastCalledWith({ ref: `${BRIAN}/post/2`, text: "Yes" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Reply" })).toBeNull());
    expect(document.activeElement, "the button that opened it has the focus").toBe(press("Reply"));
    expect(screen.queryByRole("alert"), "an old error goes once something works").toBeNull();
  });

  test("the picker opens with the first few, does not offer one twice, and names the version shown", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"))]);
    vi.mocked(api.react).mockResolvedValue(signed(thread(item(BRIAN, "post"), [], [reaction("👍", [ME])])));
    expect(screen.queryByTestId("all-emoji"), "the picker is not drawn yet").toBeNull();
    expect(isOffered("👍"), "nor are the first few").toBe(false);
    await user.click(press("React"));
    expect(OFFERED.map(isOffered)).toEqual(OFFERED.map(() => true));
    await user.click(press("React with 👍"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "React with 👍" }), "it is not offered twice").toBeNull(),
    );
    expect(press("👍 1").getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(press("React"));
    expect(api.react).toHaveBeenCalledExactlyOnceWith({ ref: `${BRIAN}/post/1`, emoji: "👍" });
  });

  test("something missing cannot be answered, and a reaction of yours on it can be taken back", async () => {
    const missing = { ref: `${PHIL}/gone`, author: PHIL };
    serve({ feed: feed({ missing, replies: [], reactions: [reaction("👍", [ME]), reaction("🎉", [BRIAN])] }) });
    const { user } = show(
      <main tabIndex={-1}>
        <Feed filter={filterOf([])} kind="posts" />
      </main>,
    );
    expect(await screen.findByText(/cannot be answered while it is not here/)).toBeDefined();
    for (const name of ["Reply", "React"]) expect(screen.queryByRole("button", { name })).toBeNull();
    const isShut = (name: RegExp) => screen.getByRole("button", { name }).getAttribute("aria-disabled");
    expect([isShut(/^👍/), isShut(/^🎉/)]).toEqual([null, "true"]);
    await user.click(screen.getByRole("button", { name: /^🎉/ }));
    expect(api.react).not.toHaveBeenCalled();
    vi.mocked(api.unreact).mockResolvedValue({ ...feed(), removed: 1, sent: "no" });
    await user.click(screen.getByRole("button", { name: /^👍/ }));
    expect(api.unreact).toHaveBeenCalledExactlyOnceWith({ ref: missing.ref, emoji: "👍" });
    // There is no "React" here to give it to, as there is beside something that can be answered.
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Feed" }));
  });

  test("pressing a reaction adds yours, or takes it back and says what may remain", async () => {
    const { user } = await draw([
      thread(item(BRIAN, "post"), [], [reaction("🎉", [PHIL], { names: ["phil"] }), reaction("👍", [ME, PHIL])]),
    ]);
    vi.mocked(api.react).mockResolvedValue(
      signed(thread(item(BRIAN, "post"), [], [reaction("🎉", [ME, PHIL]), reaction("👍", [ME])])),
    );
    vi.mocked(api.unreact).mockResolvedValue({ ...feed(thread(item(BRIAN, "post"))), removed: 1, sent: "yes" });
    expect(press("🎉 1, phil").title).toBe("phil");
    await user.click(press("🎉 1, phil"));
    expect(api.react).toHaveBeenCalledExactlyOnceWith({ ref: `${BRIAN}/post/1`, emoji: "🎉" });
    expect(api.unreact).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "👍 1" }));
    expect(api.unreact).toHaveBeenCalledExactlyOnceWith({ ref: `${BRIAN}/post/1`, emoji: "👍" });
    expect(await screen.findByText(/Copies may remain\./)).toBeDefined();
  });

  test("the reaction pressed keeps the focus while it is saved, and a press meanwhile does nothing", async () => {
    const { user } = await draw([
      thread(item(BRIAN, "post"), [], [reaction("🎉", [PHIL]), reaction("👍", [PHIL])]),
      thread(item(PHIL, "other")),
    ]);
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.react>>>();
    vi.mocked(api.react).mockReturnValue(answer.promise);
    const party = press("🎉 1");
    await user.click(party);
    await waitFor(() => expect(party.getAttribute("aria-disabled")).toBe("true"));
    expect(party.disabled, "that would take the focus away").toBe(false);
    expect(press("👍 1").disabled, "it has no focus to keep").toBe(true);
    expect(document.activeElement).toBe(party);
    await user.click(party);
    expect(api.react).toHaveBeenCalledOnce();
    answer.reject(new Error("the disk is full"));
    await screen.findByRole("alert");
    expect(document.activeElement).toBe(party);
  });

  test("a reaction taken back gives the focus to React when it goes, and keeps it when others gave it too", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"), [], [reaction("🎉", [ME, PHIL]), reaction("👍", [ME])])]);
    const left = (...reactions: ReactionView[]) => ({
      ...feed(thread(item(BRIAN, "post"), [], reactions)),
      removed: 1,
      sent: "yes" as const,
    });
    vi.mocked(api.unreact).mockResolvedValue(left(reaction("🎉", [PHIL]), reaction("👍", [ME])));
    await user.click(press("🎉 2"));
    await screen.findByRole("button", { name: "🎉 1" });
    expect(document.activeElement).toBe(press("🎉 1"));
    await waitFor(() => expect(press("👍 1").disabled).toBe(false));
    vi.mocked(api.unreact).mockResolvedValue(left(reaction("🎉", [PHIL])));
    await user.click(press("👍 1"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "👍 1" })).toBeNull());
    expect(document.activeElement).toBe(press("React"));
  });

  test("an emoji that could not be added keeps the focus in what React opened", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"))]);
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.react>>>();
    vi.mocked(api.react).mockReturnValue(answer.promise);
    await user.click(press("React"));
    await user.click(press("React with 🎉"));
    await waitFor(() => expect(press("React with 👍").disabled).toBe(true));
    expect(press("React with 🎉").disabled).toBe(false);
    answer.reject(new Error("the disk is full"));
    await screen.findByRole("alert");
    expect(document.activeElement).toBe(press("React with 🎉"));
  });

  test("an emoji that is already there is not offered again", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"), [], [reaction("👍", [PHIL])])]);
    await user.click(press("React"));
    expect(screen.queryByRole("button", { name: "React with 👍" })).toBeNull();
    expect(screen.getByRole("button", { name: "React with 🎉" })).toBeDefined();
  });

  test('"More emoji" shows every other one, adds what is chosen and closes', async () => {
    const { user } = await draw([thread(item(BRIAN, "post"))]);
    vi.mocked(api.react).mockResolvedValue(signed(thread(item(BRIAN, "post"), [], [reaction("🦔", [ME])])));
    await user.click(press("React"));
    await user.click(press("More emoji"));
    expect(press("More emoji").getAttribute("aria-expanded")).toBe("true");
    await user.click(screen.getByTestId("all-emoji"));
    expect(api.react).toHaveBeenCalledExactlyOnceWith({ ref: `${BRIAN}/post/1`, emoji: "🦔" });
    await waitFor(() => expect(screen.queryByTestId("all-emoji")).toBeNull());
    expect(press("🦔 1")).toBeDefined();
    expect(document.activeElement).toBe(press("React"));
  });

  test("a reaction is called what it shows and who added it, and is pressed when it is yours", async () => {
    await draw([
      thread(
        item(BRIAN, "post"),
        [],
        [
          reaction("👍", [PHIL]),
          reaction("🎉", [ME, PHIL], { names: ["phil"] }),
          reaction("😮", [BRIAN, PHIL], { names: ["Brian", "Phil"] }),
        ],
      ),
    ]);
    const pressed = (name: string) => press(name).getAttribute("aria-pressed");
    expect(pressed("👍 1")).toBe("false");
    expect(pressed("🎉 2, phil")).toBe("true");
    expect(pressed("😮 2, Brian and Phil")).toBe("false");
  });

  test("what was done is said in a place that was there before", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"), [], [reaction("👍", [ME])])]);
    vi.mocked(api.unreact).mockResolvedValue({ ...feed(thread(item(BRIAN, "post"))), removed: 1, sent: "yes" });
    const places = screen.getAllByRole("status");
    expect(said()).toBe("");
    await user.click(press("👍 1"));
    expect(places).toContain((await screen.findByText(/Copies may remain\./)).closest('[role="status"]'));
  });

  test("nothing can be typed in a reply while it is saved, and one that fails can be changed again", async () => {
    const { user } = await draw([thread(item(BRIAN, "post")), thread(item(PHIL, "other"))]);
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.reply>>>();
    vi.mocked(api.reply).mockReturnValue(answer.promise);
    await user.click(entry("The text of post").getByRole("button", { name: "Reply" }));
    await user.click(entry("The text of other").getByRole("button", { name: "Reply" }));
    const [box, other] = screen.getAllByRole<HTMLTextAreaElement>("textbox", { name: "Reply" }) as [
      HTMLTextAreaElement,
      HTMLTextAreaElement,
    ];
    const form = within(box.closest("form")!);
    await user.type(box, "Yes");
    await user.click(form.getByRole("button", { name: "Reply" }));
    const saving = await form.findByRole<HTMLButtonElement>("button", { name: "Saving…" });
    expect([saving.disabled, press("Cancel", form).disabled]).toEqual([false, true]);
    expect(saving.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement, "the button that was pressed keeps the focus").toBe(saving);
    await user.click(saving);
    expect(api.reply).toHaveBeenCalledOnce();
    await user.type(box, " and no");
    expect(box.value).toBe("Yes");
    expect(document.activeElement, "it can still have the focus").toBe(box);
    await user.type(other, "Hello");
    expect(other.value, "another reply goes on").toBe("Hello");

    answer.reject(new Error("the disk is full"));
    await form.findByRole("button", { name: "Reply" });
    await user.type(box, " and no");
    expect(box.value).toBe("Yes and no");
  });

  test("two presses before the page is drawn again send one reply", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"))]);
    vi.mocked(api.reply).mockResolvedValue(signed());
    await user.click(press("Reply"));
    const box = screen.getByRole("textbox", { name: "Reply" });
    await user.type(box, "Yes");
    const send = press("Reply", within(box.closest("form")!));
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Reply" })).toBeNull());
    expect(api.reply).toHaveBeenCalledOnce();
  });

  test('"Cancel" closes the reply and gives the focus back', async () => {
    const { user } = await draw([thread(item(BRIAN, "post"))]);
    await user.click(press("Reply"));
    await user.click(press("Cancel"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.activeElement).toBe(press("Reply"));
  });
});

describe("your own", () => {
  test("only what you wrote can be edited or removed", async () => {
    await draw([thread(item(BRIAN, "theirs")), thread(item(ME, "mine"))]);
    expect(entry("The text of theirs").queryByRole("button", { name: /Edit|Remove/ })).toBeNull();
    expect(entry("The text of mine").getByRole("button", { name: "Edit" })).toBeDefined();
    expect(entry("The text of mine").getByRole("button", { name: "Remove" })).toBeDefined();
  });

  test("an edit starts from the text and title, and says that earlier versions stay", async () => {
    const { user } = await draw([thread(item(ME, "mine", { title: "Hello", text: "All" }))]);
    vi.mocked(api.edit).mockResolvedValue(
      signed(thread(item(ME, "mine", { key: `${ME}/mine/2`, title: "Hello!", text: "All of you" }))),
    );
    await user.click(press("Edit"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Text" }));
    await user.click(press("Cancel"));
    expect(document.activeElement).toBe(press("Edit"));
    await user.click(press("Edit"));
    expect(screen.getByText(/^Earlier versions stay/)).toBeDefined();
    await user.type(screen.getByRole("textbox", { name: "Title" }), "!");
    await user.type(screen.getByRole("textbox", { name: "Text" }), " of you");
    await user.click(press("Save"));
    expect(api.edit).toHaveBeenCalledExactlyOnceWith({ ref: `${ME}/mine/1`, title: "Hello!", text: "All of you" });
    expect(await screen.findByText("All of you")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(document.activeElement, "also when it is another version").toBe(press("Edit"));
  });

  test("nothing can be typed in an edit while it is saved", async () => {
    const { user } = await draw([thread(item(ME, "mine", { title: "Hello", text: "All" }))]);
    vi.mocked(api.edit).mockReturnValue(new Promise(() => undefined));
    await user.click(press("Edit"));
    await user.click(press("Save"));
    expect(isBusy(await screen.findByRole("button", { name: "Saving…" }))).toBe(true);
    expect(press("Cancel").disabled).toBe(true);
    const boxes = ["Title", "Text"].map((name) => screen.getByRole<HTMLInputElement>("textbox", { name }));
    for (const box of boxes) await user.type(box, "!");
    expect(boxes.map((b) => b.value)).toEqual(["Hello", "All"]);
  });

  test("an edit that is refused stays open, and what is there now is read again", async () => {
    const mine = item(ME, "mine", { key: `${ME}/mine/1`, text: "All" });
    const { user } = await draw([thread(mine)]);
    await user.click(press("Edit"));
    await user.type(screen.getByRole("textbox", { name: "Text" }), " of you");
    vi.mocked(api.edit).mockRejectedValue(new Error("there is a version 2 by now"));
    vi.mocked(api.feed).mockResolvedValue(feed(thread({ ...mine, key: `${ME}/mine/2`, text: "Newer" })));
    await user.click(press("Save"));
    expect((await screen.findByRole("alert")).textContent).toBe("there is a version 2 by now");
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Text" }).value).toBe("All of you");
    await user.click(press("Cancel"));
    expect(await screen.findByText("Newer")).toBeDefined();
  });

  test("a reply has no title to edit", async () => {
    const threads = [thread(item(BRIAN, "post"), [thread(item(ME, "mine"))])];
    const { user } = await draw(threads);
    vi.mocked(api.edit).mockResolvedValue(signed(...threads));
    await user.click(press("Edit"));
    expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
    await user.click(press("Save"));
    expect(api.edit).toHaveBeenCalledExactlyOnceWith({ ref: `${ME}/mine/1`, text: "The text of mine" });
  });

  test("a removal asks first, and says that copies may remain", async () => {
    const { user } = await draw([thread(item(ME, "mine"))]);
    vi.mocked(api.remove).mockResolvedValue({ ...feed(), sent: "yes" });
    const dialog = () => within(screen.getByRole("dialog", { name: "Remove this post?" }));
    await user.click(press("Remove"));
    expect(dialog().getByText(/every version of it/)).toBeDefined();
    expect(dialog().getByText("Copies may remain.")).toBeDefined();
    expect(dialog().getAllByRole("button")[0]!.textContent, "the first button gets the focus").toBe("Cancel");
    await user.click(press("Cancel", dialog()));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.remove).not.toHaveBeenCalled();

    await user.click(press("Remove"));
    await user.click(press("Remove", dialog()));
    expect(screen.queryByRole("dialog"), "it closes at once").toBeNull();
    expect(api.remove).toHaveBeenCalledExactlyOnceWith(`${ME}/mine`);
    expect((await screen.findByText(/Copies may remain\./)).textContent).toMatch(/^Removed from your repository\./);
    expect(screen.getByText("No posts yet.")).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Feed" }));
  });

  test.each([
    ["no", "This was never published, so nobody has it."],
    ["maybe", "An earlier publish may have sent it."],
  ] as const)("a removal of what was published: %s, says so before and after", async (sent, words) => {
    const { user } = await draw([thread(item(ME, "mine", { sent }))]);
    vi.mocked(api.remove).mockResolvedValue({ ...feed(), sent });
    await user.click(press("Remove"));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(words)).toBeDefined();
    await user.click(press("Remove", dialog));
    expect(await screen.findByText(`Removed from your repository. ${words}`)).toBeDefined();
    expect(screen.queryByText(/Copies may remain/)).toBeNull();
  });

  test("while one is removed, another cannot be", async () => {
    const { user } = await draw([thread(item(ME, "one")), thread(item(ME, "two"))]);
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.remove>>>();
    vi.mocked(api.remove).mockReturnValue(answer.promise);
    const yes = () => press("Remove", within(screen.getByRole("dialog")));
    await user.click(entry("The text of one").getByRole("button", { name: "Remove" }));
    expect(yes().disabled).toBe(false);
    await user.click(yes());
    await user.click(entry("The text of two").getByRole("button", { name: "Remove" }));
    expect(yes().disabled).toBe(true);
    answer.reject(new Error("the disk is full"));
    await waitFor(() => expect(yes().disabled).toBe(false));
  });

  test("a removal that fails says so above the feed, and the reply stays", async () => {
    const { user } = await draw([thread(item(BRIAN, "post"), [thread(item(ME, "mine"))])]);
    vi.mocked(api.remove).mockRejectedValue(new Error("the disk is full"));
    await user.click(press("Remove"));
    await user.click(press("Remove", within(screen.getByRole("dialog", { name: "Remove this reply?" }))));
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
    expect(screen.getByText("The text of mine")).toBeDefined();
    expect(document.activeElement).not.toBe(screen.getByRole("heading", { name: "Feed" }));
  });
});

describe("writing a post", () => {
  const draft = () => {
    const onPosted = vi.fn();
    const shown = show(
      <main tabIndex={-1}>
        <Compose onPosted={onPosted} />
      </main>,
    );
    const file = (bytes: number[], name: string) => new File([new Uint8Array(bytes)], name, { type: "image/jpeg" });
    return {
      ...shown,
      onPosted,
      text: screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Post" }),
      title: screen.getByRole<HTMLInputElement>("textbox", { name: "Title" }),
      post: press("Post"),
      input: shown.container.querySelector<HTMLInputElement>("input[type=file]")!,
      good: file([0xff, 0xd8, 0xff], "cat.jpg"),
      bad: file([1, 2, 3], "notes.jpg"),
    };
  };

  test("it is sent as written, without an empty title, and the boxes empty once it is saved", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error("the disk is full"));
    const { user, text, post, onPosted } = draft();
    expect(post.disabled).toBe(true);
    await user.type(text, "Hello");
    await user.click(post);
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
    expect(text.value, "a refused post is kept").toBe("Hello");
    expect(onPosted).not.toHaveBeenCalled();

    vi.mocked(api.post).mockResolvedValue(signed());
    await user.click(post);
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenLastCalledWith({ text: "Hello", images: [] });
    expect(text.value).toBe("");
  });

  test("nothing in it can be changed while it is saved", async () => {
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.post>>>();
    vi.mocked(api.post).mockReturnValue(answer.promise);
    const { user, title, text, post, input, good } = draft();
    await user.upload(input, good);
    const alt = await screen.findByRole<HTMLInputElement>("textbox", { name: "Description of the image" });
    const boxes = [title, text, alt];
    for (const box of boxes) await user.type(box, "Cats");
    await user.click(post);
    await waitFor(() => expect(post.textContent).toBe("Saving…"));
    expect([post.disabled, post.getAttribute("aria-disabled")]).toEqual([false, "true"]);
    expect(document.activeElement, "the button that was pressed keeps the focus").toBe(post);
    await user.click(post);
    await user.type(title, "{Enter}");
    expect(api.post).toHaveBeenCalledOnce();
    for (const box of boxes) await user.type(box, "!");
    expect(boxes.map((b) => b.value)).toEqual(["Cats", "Cats", "Cats"]);
    for (const name of ["Add image", "Remove image"]) expect(press(name).disabled).toBe(true);
    await user.click(screen.getByRole("radio", { name: "Private" }));
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Public" }).checked).toBe(true);

    answer.resolve(signed());
    await waitFor(() => expect(post.textContent).toBe("Post"));
    await user.type(text, "Dogs");
    expect(text.value).toBe("Dogs");
  });

  test("two presses before the page is drawn again send one post, and a refused one can be sent again", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error("the disk is full")).mockResolvedValue(signed());
    const { user, text, post, onPosted } = draft();
    const twice = () => {
      fireEvent.click(post);
      fireEvent.click(post);
    };
    await user.type(text, "Hello");
    twice();
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
    expect(api.post).toHaveBeenCalledTimes(1);
    twice();
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(post.textContent).toBe("Post"));
    expect(api.post).toHaveBeenCalledTimes(2);
    await user.type(text, "Again");
    twice();
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(2));
    expect(api.post).toHaveBeenCalledTimes(3);
  });

  test("the heading gets the focus once a post is saved, unless the user went on to something else", async () => {
    vi.mocked(api.post).mockResolvedValue(signed());
    const { user, title, text, post, onPosted } = draft();
    await user.type(text, "Hello");
    await user.click(post);
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "New post" }));
    await waitFor(() => expect(post.textContent).toBe("Post"));
    await user.type(text, "Again");
    await user.type(title, "Hello{Enter}");
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(2));
    expect(document.activeElement).toBe(title);
  });

  test("an image stays in the page until the post is sent, and one that is dropped is never sent", async () => {
    vi.mocked(api.post).mockResolvedValue(signed());
    const { user, title, input, good, post, container } = draft();
    await user.type(title, "Cats");
    await user.upload(input, good);
    await user.type(await screen.findByRole("textbox", { name: "Description of the image" }), "Dropped");
    await user.click(press("Remove image"));
    await user.upload(input, good);
    await user.type(await screen.findByRole("textbox", { name: "Description of the image" }), "A cat");
    expect(api.post, "nothing is saved yet").not.toHaveBeenCalled();
    await user.click(post);
    const data = btoa("\xff\xd8\xff");
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledExactlyOnceWith({ title: "Cats", text: "", images: [{ data, alt: "A cat" }] }),
    );
    await waitFor(() => expect(container.querySelector(".chosen")).toBeNull());
  });

  test("a file that is not an image stops the post until it is removed", async () => {
    const { user, text, input, bad, post } = draft();
    await user.type(text, "Look");
    await user.upload(input, bad);
    expect(await screen.findByText(/^That is not a JPEG/)).toBeDefined();
    expect(post.disabled).toBe(true);
    await user.click(press("Remove image"));
    expect(post.disabled).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "New post" }));
  });

  test("a fifth image cannot be added", async () => {
    const { user, input, good, container } = draft();
    for (const n of [1, 2, 3, 4]) {
      await user.upload(input, good);
      await waitFor(() => expect(container.querySelectorAll(".chosen")).toHaveLength(n));
    }
    expect(screen.queryByRole("button", { name: "Add image" })).toBeNull();
  });
});
