import { screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { linksIn } from "../../src/links.ts";
import { tagsIn } from "../../src/tags.ts";
import type { ItemView, ThreadView } from "../types.ts";
import { api } from "./api.ts";
import { Compose } from "./Compose.tsx";
import { Group } from "./Group.tsx";
import { Own } from "./Own.tsx";
import { useFeed } from "./queries.ts";
import { Respond } from "./Respond.tsx";
import {
  BRIAN,
  feed,
  feedActions,
  group,
  item,
  ME,
  message,
  person,
  PHIL,
  serve,
  show,
  thread,
  TUESDAY,
} from "./testing.tsx";

vi.mock("./api.ts");
beforeEach(() => serve());

/** A content id, which has to be a real one for the link to be a link. */
const id = (n: number) => n.toString(16).padStart(32, "0");
const phils = (n: number, change: Partial<ItemView> = {}) => item(PHIL, id(n), { name: "phil", ...change });
const LOAF = phils(1, { title: "Proving overnight", text: "Leave the dough in the cold.", created: TUESDAY });
const REPLY = item(BRIAN, id(2), { name: "brian", text: "I am **proving** it now" });
const SECRET = phils(3, {
  title: "Proving in secret",
  private: { to: [{ publicKey: ME, me: true }], leftOut: [] },
});
const THREADS = [thread(LOAF, [thread(REPLY)]), thread(SECRET)];

/** Reads the feed, as the page around a box does, and says when it is there. */
function Held() {
  return <p>{useFeed().data === undefined ? "reading" : "read"}</p>;
}

async function write(ui: React.ReactNode, threads: readonly ThreadView[] = THREADS) {
  serve({ feed: feed(...threads) });
  const shown = show(
    <>
      <Held />
      {ui}
    </>,
  );
  await screen.findByText("read");
  return shown;
}
const post = (threads?: readonly ThreadView[]) => write(<Compose onPosted={() => undefined} />, threads);

const box = (name = "Post") => screen.getByRole<HTMLTextAreaElement>("textbox", { name });
const field = () => screen.queryByRole<HTMLInputElement>("combobox", { name: "Find an item to link to" });
const button = () => screen.queryByRole("button", { name: "Link to an item" });
const options = () => screen.queryAllByRole("option");
const selected = ({ value, selectionStart, selectionEnd }: HTMLTextAreaElement) =>
  value.slice(selectionStart, selectionEnd);
const linkTo = ({ key }: ItemView, words: string) => `[${words}](nntp2:${key.slice(0, key.lastIndexOf("/"))})`;

test("typing in the finder searches what the page holds, public items only, and asks the server for nothing", async () => {
  const { user } = await post();
  expect(field()).toBeNull();
  await user.click(button()!);
  expect(document.activeElement).toBe(field());
  const asked = [api.feed, api.groups].map((call) => vi.mocked(call).mock.calls.length);
  await user.type(field()!, "prov");
  expect(options().map((o) => o.textContent)).toEqual([
    expect.stringMatching(/^A post by phil · .*Proving overnightLeave the dough in the cold\.$/),
    expect.stringMatching(/^A reply by brian · .*I am \*\*proving\*\* it now$/),
  ]);
  expect(screen.getByText("2 found.").getAttribute("role")).toBe("status");
  await user.type(field()!, "x");
  expect(options()).toEqual([]);
  expect(screen.getByText("Nothing found.")).toBeDefined();
  expect([api.feed, api.groups].map((call) => vi.mocked(call).mock.calls.length)).toEqual(asked);
});

test("it lists eight at most, and says how many there are", async () => {
  const many = Array.from({ length: 11 }, (_, n) => thread(phils(n + 10, { text: "soup" })));
  const { user } = await post(many);
  await user.click(button()!);
  await user.type(field()!, "soup");
  expect(options()).toHaveLength(8);
  expect(screen.getByText("Showing the latest 8 of 11. Add a word to see fewer.")).toBeDefined();
});

test("choosing puts the link at the cursor, with its words selected and the cursor in the box", async () => {
  const { user } = await post();
  await user.type(box(), "See  there.");
  box().setSelectionRange(4, 4);
  await user.click(button()!);
  await user.type(field()!, "overnight");
  await user.click(options()[0]!);
  expect(box().value).toBe(`See ${linkTo(LOAF, "Proving overnight")} there.`);
  expect(linksIn(box().value).map((l) => l.alone)).toEqual([false]);
  expect(field(), "it is closed").toBeNull();
  expect(document.activeElement).toBe(box());
  expect(selected(box())).toBe("Proving overnight");
  await user.keyboard("this");
  expect(box().value, "typing goes over them").toBe(`See ${linkTo(LOAF, "this")} there.`);

  await user.click(button()!);
  expect(field()!.value, "it opens empty").toBe("");
});

test("with the keyboard alone: the arrows go round the results, and Enter chooses one and does not send the post", async () => {
  const { user } = await post();
  await user.type(box(), "Phil explains it better:{Enter}[[[[");
  expect(document.activeElement).toBe(field());
  const active = () => {
    const chosen = options().filter((o) => o.getAttribute("aria-selected") === "true");
    expect(chosen.map((o) => o.id)).toEqual([field()!.getAttribute("aria-activedescendant")]);
    return options().indexOf(chosen[0]!);
  };
  await user.keyboard("{Enter}");
  expect(field(), "Enter does nothing with nothing found").not.toBeNull();
  await user.keyboard("prov");
  expect(active()).toBe(0);
  await user.keyboard("{ArrowDown}");
  expect(active()).toBe(1);
  await user.keyboard("{ArrowDown}");
  expect(active()).toBe(0);
  await user.keyboard("{ArrowUp}");
  expect(active()).toBe(1);
  await user.keyboard("{Enter}");
  // It has no title, so its first words are those of the link, without their marks.
  expect(box().value).toBe(`Phil explains it better:\n\n${linkTo(REPLY, "I am proving it now")}`);
  expect(
    linksIn(box().value).map((l) => l.alone),
    "it shows as a card",
  ).toEqual([true]);
  expect(document.activeElement).toBe(box());
  expect(api.post).not.toHaveBeenCalled();
});

test("[[ opens it with the cursor in its field, and choosing takes the two away", async () => {
  const { user } = await post();
  await user.type(box(), "See [[");
  expect(field(), "one bracket opens nothing").toBeNull();
  await user.keyboard("[[overnight");
  expect(field()!.value).toBe("overnight");
  expect(box().value).toBe("See [[");
  await user.keyboard("{Enter}");
  expect(box().value).toBe(`See ${linkTo(LOAF, "Proving overnight")}`);
});

test("Escape leaves the two and puts the cursor back, and typing on does not open it again", async () => {
  const { user } = await post();
  await user.type(box(), "a [[[[prov");
  await user.keyboard("{Escape}");
  expect(field()).toBeNull();
  expect(document.activeElement).toBe(box());
  await user.keyboard("b{Backspace}[[");
  expect(box().value).toBe("a [[[");
  expect(field()).toBeNull();
  // Opened from the button after that, it takes no brackets away.
  await user.click(button()!);
  await user.keyboard("overnight{Enter}");
  expect(box().value).toBe(`a [[[${linkTo(LOAF, "Proving overnight")}`);
});

test("after Escape from the button's finder the cursor is in the box too", async () => {
  const { user } = await post();
  await user.click(button()!);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(box());
});

test("a title with marks in it stays the words of one link, and gives the post no tag", async () => {
  const title = "Why [this] #bread_is *so* `good` \\";
  const marked = phils(4, { title, text: "" });
  const { user } = await post([thread(marked)]);
  await user.type(box(), "[[[[good{Enter}");
  const [link, ...more] = linksIn(box().value);
  expect(more).toEqual([]);
  expect(link!.id).toBe(id(4));
  expect(link!.words.replace(/\\(.)/g, "$1")).toBe(title);
  expect(tagsIn(box().value)).toEqual([]);
});

test("the first words are cut between words, and an item with none is called what it is", async () => {
  const long = phils(5, { text: "crust ".repeat(40) });
  const bare = phils(6, { tags: ["photo"] });
  delete (bare as { text?: string }).text;
  const { user } = await post([thread(long), thread(bare)]);
  await user.type(box(), "[[[[crust{Enter}");
  expect(selected(box())).toBe(`${"crust ".repeat(10).trim()}…`);
  await user.clear(box());
  await user.type(box(), "[[[[photo{Enter}");
  expect(selected(box())).toBe("A post by phil");
});

test("the box of a private post has no finder, and [[ there is two brackets", async () => {
  const { user } = await post();
  expect(screen.getByText("Type [[ to link to an item.").id).toBe(box().getAttribute("aria-describedby"));
  await user.click(screen.getByRole("radio", { name: "Private" }));
  const failed = vi.fn((e: ErrorEvent) => e.preventDefault());
  window.addEventListener("error", failed);
  expect(button()).toBeNull();
  expect(screen.queryByText("Type [[ to link to an item.")).toBeNull();
  await user.type(box(), "[[[[prov");
  window.removeEventListener("error", failed);
  expect(failed).not.toHaveBeenCalled();
  expect(box().value).toBe("[[prov");
  expect(field()).toBeNull();
});

test("a reply has the finder, and a reply to something private has not", async () => {
  const reply = (isPrivate: ItemView["private"]) => (
    <Respond reactions={[]} refKey={LOAF.key} isPrivate={isPrivate} actions={feedActions()} />
  );
  const open = await write(reply(undefined));
  await open.user.click(screen.getByRole("button", { name: "Reply" }));
  await open.user.type(box("Reply"), "Like [[[[overnight{Enter}");
  expect(box("Reply").value).toBe(`Like ${linkTo(LOAF, "Proving overnight")}`);
  open.unmount();

  const { user } = await write(reply(SECRET.private));
  await user.click(screen.getByRole("button", { name: "Reply" }));
  expect(button()).toBeNull();
  await user.type(box("Reply"), "[[[[");
  expect(field()).toBeNull();
});

test.each(["post", "reply"] as const)("an edit of a public %s has the finder, and the link is saved", async (what) => {
  const actions = feedActions();
  const mine = item(ME, id(7), { text: "Like this:" });
  const { user } = await write(
    <Own item={mine} what={what} actions={actions}>
      shown
    </Own>,
  );
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await user.type(box("Text"), "{Enter}[[[[overnight{Enter}");
  const text = `Like this:\n\n${linkTo(LOAF, "Proving overnight")}`;
  expect(box("Text").value).toBe(text);
  expect(document.activeElement).toBe(box("Text"));
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(actions.edit).toHaveBeenCalledExactlyOnceWith(mine.key, { ...(what === "post" ? { title: "" } : {}), text });
});

test.each([
  ["a private post", "post", SECRET.private],
  ["a message", "message", undefined],
] as const)("an edit of %s has no finder", async (_, what, isPrivate) => {
  const mine = item(ME, id(8), { text: "a", ...(isPrivate && { private: isPrivate }) });
  const { user } = await write(
    <Own item={mine} what={what} actions={feedActions()}>
      shown
    </Own>,
  );
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await user.type(box("Text"), "[[[[");
  expect(box("Text").value).toBe("a[[");
  expect(button()).toBeNull();
  expect(field()).toBeNull();
});

test("the box of a message has no finder", async () => {
  const shown = group("1", [person(BRIAN, "brian")], [message(ME, "hello")]);
  const { user } = await write(<Group group={shown} shown />);
  await user.type(box("Message"), "[[[[");
  expect(box("Message").value).toBe("[[");
  expect(button()).toBeNull();
  expect(field()).toBeNull();
});
