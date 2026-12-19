import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ItemView, ThreadView, TrustmarkView } from "../types.ts";
import { api } from "./api.ts";
import { BRIAN, expectAccessible, feed, feedActions, item, ME, motion, PHIL, serve, show, thread } from "./testing.tsx";
import { Thread } from "./Thread.tsx";

vi.mock("./api.ts");
beforeEach(() => serve());
afterEach(() => document.body.replaceChildren());

const phils = item(PHIL, "post", { name: "philLapsley" });
const by = (publicKey: string, name?: string, change: Partial<TrustmarkView> = {}): TrustmarkView => ({
  publicKey,
  ...(name === undefined ? {} : { name }),
  mine: publicKey === ME,
  ...change,
});
const draw = (shown: ItemView, trustmarks?: TrustmarkView[], change: Partial<ThreadView> = {}) =>
  show(
    <ul>
      <Thread
        thread={{ ...thread(shown), ...(trustmarks === undefined ? {} : { trustmarks }), ...change }}
        depth={0}
        actions={feedActions()}
      />
    </ul>,
  );
const button = (name: string) => screen.getByRole("button", { name });
const anyMark = () => screen.queryByRole("button", { name: /trustworthy|your mark/ });

test("names who marked the text shown, and on a second line who marked another", () => {
  draw(phils, [by(BRIAN, "brianKantor"), by(ME), by("d".repeat(64), "facetcounter-test", { otherText: true })]);
  expect(screen.getByText("You and brianKantor marked this as trustworthy")).toBeDefined();
  expect(screen.getByText("facetcounter-test marked a different version of this as trustworthy")).toBeDefined();
});

test("with no marks there is no line", () => {
  draw(phils);
  expect(screen.queryByText(/marked/)).toBeNull();
});

test("asks first, saying who can see it, and keeps the button that the browser gives the focus back to", async () => {
  vi.mocked(api.trust).mockResolvedValue({ key: `${ME}/mark/1`, feed: feed() });
  const { user } = draw(phils);
  const opener = button("Mark as trustworthy");
  for (const answer of ["Cancel", "Mark as trustworthy"]) {
    await user.click(button("Mark as trustworthy"));
    const box = screen.getByRole("dialog", { name: "Mark this as trustworthy?" });
    expect(box.textContent).toContain(
      "This says that you believe what this post says. Everyone who follows you can see it, with your name. " +
        "If philLapsley edits the post, your mark stays with the text you read.",
    );
    expect(api.trust).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole("button", { name: answer }).at(-1)!);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The stand-in for a page cannot move the focus out of a dialog. Scenario 40 of the walkthrough checks it.
    expect(button("Mark as trustworthy")).toBe(opener);
  }
  // The version on the screen.
  await waitFor(() => expect(api.trust).toHaveBeenCalledExactlyOnceWith(phils.key));
});

test("for a private item, names who can read the mark and who is left out", async () => {
  const [me, brian, gone] = [
    { publicKey: ME, me: true },
    { publicKey: BRIAN, name: "brianKantor", me: false },
    { publicKey: "d".repeat(64), name: "facetcounter-test", me: false },
  ];
  const { user } = draw({ ...phils, private: { to: [me, brian, gone], leftOut: [gone] } });
  await user.click(button("Mark as trustworthy"));
  const said = screen.getByRole("dialog").textContent;
  expect(said).toContain("philLapsley and brianKantor can see it, with your name.");
  expect(said).not.toContain("Everyone who follows you");
  expect(said).toContain("this leaves out: facetcounter-test.");
});

test("your mark can be taken back, and the app says that copies may remain", async () => {
  vi.mocked(api.untrust).mockResolvedValue({ ...feed(), removed: 1, sent: "yes" });
  const { user } = draw(phils, [by(ME)]);
  await user.click(button("Take back your mark"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.untrust).toHaveBeenCalledWith(`${PHIL}/post`);
  expect(await screen.findByText(/Copies may remain\./)).toBeDefined();
});

test("a mark of yours on another text offers to mark this version", async () => {
  vi.mocked(api.trust).mockResolvedValue({ key: `${ME}/mark/1`, feed: feed() });
  const { user } = draw(phils, [by(ME, undefined, { otherText: true })]);
  await user.click(button("Mark this version as trustworthy"));
  await user.click(button("Mark as trustworthy"));
  await waitFor(() => expect(api.trust).toHaveBeenCalledWith(phils.key));
});

test("there is no button on your own item, a ghost's, a vote or a placeholder", () => {
  const cases: [ItemView, Partial<ThreadView>][] = [
    [item(ME, "mine"), {}],
    [{ ...phils, ghost: true }, {}],
    [phils, { motion: motion() }],
  ];
  for (const [shown, change] of cases) {
    draw(shown, [by(BRIAN, "brianKantor")], change);
    expect(anyMark()).toBeNull();
    document.body.replaceChildren();
  }
  const missing = { missing: { ref: `${PHIL}/gone`, author: PHIL }, replies: [], reactions: [] };
  show(
    <ul>
      <Thread thread={missing} depth={0} actions={feedActions()} />
    </ul>,
  );
  expect(anyMark()).toBeNull();
});

test("is accessible, with the box open", async () => {
  const { container, user } = draw(phils, [by(BRIAN, "brianKantor"), by(ME, undefined, { otherText: true })]);
  await user.click(button("Mark this version as trustworthy"));
  await expectAccessible(container.ownerDocument.body);
});
