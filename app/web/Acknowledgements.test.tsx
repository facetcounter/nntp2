import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AcknowledgementView, ItemView } from "../types.ts";
import { Acknowledgements } from "./Acknowledgements.tsx";
import { api } from "./api.ts";
import { BRIAN, expectAccessible, feed, item, ME, PHIL, serve, show } from "./testing.tsx";
import { QUESTIONS } from "./useAskFirst.ts";

vi.mock("./api.ts");
beforeEach(() => {
  serve();
  localStorage.clear();
});
afterEach(() => document.body.replaceChildren());

const phils = item(PHIL, "post", { name: "philLapsley" });
const mine = item(ME, "mine");

/** An acknowledgement of version 1 by `publicKey`, called `name`. */
const ack = (publicKey: string, name?: string, change: Partial<AcknowledgementView> = {}): AcknowledgementView => ({
  publicKey,
  ...(name === undefined ? {} : { name }),
  mine: publicKey === ME,
  key: `${publicKey}/ack/1`,
  version: 1,
  ...change,
});

const draw = (shown: ItemView, acknowledgements?: AcknowledgementView[]) =>
  show(<Acknowledgements item={shown} acknowledgements={acknowledgements} />);
const button = (name: string) => screen.getByRole("button", { name });

describe("on someone else's item", () => {
  test("says who acknowledged it, and which are confirmed", () => {
    draw(phils, [ack(BRIAN, "brianKantor"), ack("d".repeat(64), "facetcounter-test")]);
    expect(screen.getByText("Acknowledged by brianKantor and facetcounter-test")).toBeDefined();
    document.body.replaceChildren();
    draw(phils, [ack(BRIAN, "brianKantor", { confirmed: true })]);
    expect(screen.getByText("Acknowledged by brianKantor, confirmed")).toBeDefined();
    document.body.replaceChildren();
    draw(phils, [ack(BRIAN, "brianKantor", { earlier: true }), ack(PHIL, undefined, { otherText: true })]);
    expect(
      screen.getByText("Acknowledged by brianKantor, an earlier version; cccccccc…, another text of this version"),
    ).toBeDefined();
  });

  test("says what an acknowledgement gives away until it is told not to, and cancel acknowledges nothing", async () => {
    vi.mocked(api.acknowledge).mockResolvedValue({ key: `${ME}/ack/1`, feed: feed() });
    const { user } = draw(phils);
    await user.click(button("Acknowledge"));
    expect(screen.getByRole("dialog").textContent).toMatch(
      /Everyone who follows you can see that you acknowledged this, and when. If philLapsley confirms it, philLapsley keeps a signed copy/,
    );
    await user.click(button("Cancel"));
    expect(api.acknowledge).not.toHaveBeenCalled();
    await user.click(button("Acknowledge"));
    await user.click(screen.getAllByRole("button", { name: "Acknowledge" }).at(-1)!);
    await waitFor(() => expect(api.acknowledge).toHaveBeenCalledExactlyOnceWith(phils.key));
    expect(localStorage.getItem(QUESTIONS.acknowledging.key), "a yes alone does not stop the question").toBeNull();
    await user.click(button("Acknowledge"));
    await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
    await user.click(screen.getAllByRole("button", { name: "Acknowledge" }).at(-1)!);
    await waitFor(() => expect(api.acknowledge).toHaveBeenCalledTimes(2));
    expect(localStorage.getItem(QUESTIONS.acknowledging.key)).not.toBeNull();
  });

  test("a private item asks nothing: the warning is about what is public", async () => {
    vi.mocked(api.acknowledge).mockResolvedValue({ feed: feed() });
    const { user } = draw({ ...phils, private: { to: [], leftOut: [] } });
    await user.click(button("Acknowledge"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(api.acknowledge).toHaveBeenCalledWith(phils.key));
  });

  test("becomes what yours says, and taking it back says that a confirmation keeps a copy", async () => {
    vi.mocked(api.unacknowledge).mockResolvedValue({ ...feed(), removed: 1, sent: "yes", confirmed: true });
    const { user } = draw(phils, [ack(ME, undefined, { confirmed: true })]);
    expect(screen.getByText("You acknowledged this, and philLapsley confirmed")).toBeDefined();
    expect(screen.queryByText(/^Acknowledged by/)).toBeNull();
    await user.click(button("Take back"));
    expect(api.unacknowledge).toHaveBeenCalledWith(`${PHIL}/post`);
    expect(await screen.findByText(/Copies may remain\. It was confirmed, and the confirmation holds/)).toBeDefined();
  });

  test("a ghost's item cannot be acknowledged here", () => {
    draw({ ...phils, ghost: true });
    expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
  });
});

describe("on your own item", () => {
  test("offers to confirm each that is not confirmed, and all of them", async () => {
    vi.mocked(api.acknowledge).mockResolvedValue({ key: `${ME}/c/1`, feed: feed() });
    const { user } = draw(mine, [
      ack(BRIAN, "brianKantor"),
      ack(PHIL, "philLapsley"),
      ack("d".repeat(64), "facetcounter-test", { confirmed: true }),
    ]);
    expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm facetcounter-test" })).toBeNull();
    await user.click(button("Confirm brianKantor"));
    await waitFor(() => expect(api.acknowledge).toHaveBeenCalledExactlyOnceWith(`${BRIAN}/ack/1`));
    await user.click(button("Confirm all"));
    await waitFor(() => expect(api.acknowledge).toHaveBeenCalledTimes(3));
    expect(vi.mocked(api.acknowledge).mock.calls.slice(1)).toEqual([[`${BRIAN}/ack/1`], [`${PHIL}/ack/1`]]);
  });

  test("with nobody, shows nothing", () => {
    const { container } = draw(mine);
    expect(container.textContent).toBe("");
  });

  test("is accessible, with the question open", async () => {
    const { container, user } = draw(phils, [ack(BRIAN, "brianKantor")]);
    await user.click(button("Acknowledge"));
    await expectAccessible(container.ownerDocument.body);
  });
});
