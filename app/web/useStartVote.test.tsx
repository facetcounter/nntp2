import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { StartVote } from "./StartVote.tsx";
import {
  BRIAN,
  connection,
  connections,
  expectAccessible,
  ME,
  PHIL,
  profileOf,
  run,
  serve,
  show,
  signed,
} from "./testing.tsx";
import { useStartVote, utcOf, whyNot } from "./useStartVote.ts";

vi.mock("./api.ts");
afterEach(() => document.body.replaceChildren());

const SOMEONE = "d".repeat(64);
/** Brian follows you, Phil follows you and has no encryption key, and the other follows nobody. */
const list = connections([
  connection(BRIAN, "brian", { profile: profileOf(BRIAN) }),
  connection(PHIL, "phil", { profile: profileOf(PHIL, [ME], false) }),
  connection(SOMEONE, "someone", { profile: profileOf(SOMEONE, []) }),
]);

describe("whyNot", () => {
  test("a voter has to follow you, and for a private vote have an encryption key", () => {
    const [brian, phil, someone] = list.connections as [never, never, never];
    expect(whyNot(brian, ME, true)).toBeUndefined();
    expect(whyNot(phil, ME, false)).toBeUndefined();
    expect(whyNot(phil, ME, true)).toMatch(/phil has no encryption key here/);
    expect(whyNot(someone, ME, false)).toBe("someone has to add you first, and publish that. Then fetch.");
  });
});

test("utcOf gives the time in a box in UTC to the second, and nothing for an empty box", () => {
  expect(utcOf("")).toBeUndefined();
  expect(utcOf("nonsense")).toBeUndefined();
  expect(utcOf("2099-01-02T03:04")).toBe(new Date("2099-01-02T03:04").toISOString().replace(".000Z", "Z"));
});

describe("useStartVote", () => {
  const ready = async () => {
    serve({ connections: list });
    const hook = run(useStartVote);
    await waitFor(() => expect(hook.result.current.voters).toHaveLength(3));
    return hook;
  };

  test("starts a vote only with a question, two different options, two voters and a time", async () => {
    const { result } = await ready();
    const set = (change: () => void) => {
      act(change);
    };
    expect(result.current.canSend).toBe(false);
    set(() => result.current.setTitle("Tea or coffee?"));
    set(() => result.current.setOption(0, "Tea"));
    set(() => result.current.setOption(1, "Tea"));
    set(() => result.current.setCloses("2099-01-02T03:04"));
    set(() => result.current.toggle(BRIAN));
    expect(result.current.canSend, "two options are the same").toBe(false);
    set(() => result.current.setOption(1, "Coffee"));
    expect(result.current.canSend).toBe(true);
    set(() => result.current.setNotVoting(true));
    expect(result.current.canSend, "Brian alone").toBe(false);
    set(() => result.current.setNotVoting(false));
    set(() => result.current.toggle(SOMEONE));
    expect(result.current.voters.find((v) => v.publicKey === SOMEONE)!.chosen, "cannot be chosen").toBe(false);

    set(() => result.current.toggleRequired(BRIAN));
    set(() => result.current.setQuorum("2"));
    vi.mocked(api.startVote).mockResolvedValue(signed());
    const then = vi.fn();
    set(() => result.current.send(then));
    await waitFor(() => expect(then).toHaveBeenCalledOnce());
    expect(api.startVote).toHaveBeenCalledExactlyOnceWith({
      title: "Tea or coffee?",
      text: "",
      options: ["Tea", "Coffee"],
      voters: [BRIAN],
      required: [BRIAN],
      closes: utcOf("2099-01-02T03:04"),
      quorum: 2,
      private: false,
      notVoting: false,
    });
    expect(result.current.title, "it starts again").toBe("");
  });

  test("someone chosen who cannot read a private vote is not chosen once it is private", async () => {
    const { result } = await ready();
    act(() => result.current.toggle(PHIL));
    expect(result.current.voters.find((v) => v.publicKey === PHIL)!.chosen).toBe(true);
    act(() => result.current.setPrivate(true));
    expect(result.current.voters.find((v) => v.publicKey === PHIL)).toMatchObject({ chosen: false });
  });

  test("keeps from 2 to 20 options", async () => {
    const { result } = await ready();
    act(() => result.current.removeOption(0));
    expect(result.current.options).toHaveLength(2);
    for (let i = 0; i < 30; i++) act(() => result.current.addOption());
    expect(result.current.options).toHaveLength(20);
  });
});

test("the form opens from its button, says why someone cannot vote, and is accessible", async () => {
  serve({ connections: list });
  const { user, container } = show(<StartVote />);
  await user.click(screen.getByRole("button", { name: "Start a vote" }));
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Start a vote" }));
  expect(screen.getByRole("textbox", { name: "Question" })).toBeDefined();
  expect(screen.getByRole("textbox", { name: "Option 2" })).toBeDefined();
  expect(screen.getByRole("checkbox", { name: "You" })).toHaveProperty("checked", true);
  await screen.findByText("someone has to add you first, and publish that. Then fetch.");
  expect(screen.getByRole("checkbox", { name: "someone" }).matches(":disabled")).toBe(true);
  expect(screen.getByRole("radio", { name: "Everyone" })).toHaveProperty("checked", true);
  await user.click(screen.getByRole("radio", { name: "Only the voters" }));
  expect(screen.getByRole("checkbox", { name: "phil" }).matches(":disabled")).toBe(true);
  await expectAccessible(container);
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start a vote" }));
});
