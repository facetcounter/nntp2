import { useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { choicePublished } from "../../src/privacy.ts";
import type { PublishState, Status } from "../types.ts";
import { api } from "./api.ts";
import type { Words } from "./operations.ts";
import {
  useAppState,
  useAtOnce,
  useCheckForUpdate,
  publishedWords,
  useChoosePublish,
  useConnect,
  useConnections,
  useConnectionsBusy,
  useFetching,
  useCreateRepository,
  useDiscard,
  useDisconnect,
  useEdit,
  useEditMessage,
  useFeed,
  useFeedBusy,
  useFetchAll,
  useFetchStarts,
  useFind,
  useInit,
  useKeygen,
  useMemory,
  useMoveConnection,
  usePost,
  useProfilePublish,
  usePublish,
  usePublishError,
  usePublishing,
  usePublishProfile,
  usePublishState,
  useReact,
  useRemove,
  useRemoveFile,
  useRemoveMessage,
  useReply,
  useSend,
  useSetProfile,
  useStatus,
  useTroubleshoot,
  useUnreact,
  useUpdateApp,
  useUpgrade,
} from "./queries.ts";
import {
  appState,
  BRIAN,
  connection,
  connections,
  type Disk,
  feed,
  item,
  ME,
  MONDAY,
  outdated,
  PHIL,
  prefer,
  run,
  serve,
  server,
  status,
  thread,
  tick,
  TUESDAY,
  unpublished,
} from "./testing.tsx";

vi.mock("./api.ts");

const before: Disk = {
  status: status({ branch: "before" }),
  connections: connections([connection(BRIAN, "brian")]),
  feed: feed(thread(item(BRIAN, "before"))),
  publish: unpublished({ unpushed: 1 }),
};
const after: Disk = {
  status: status({ branch: "after" }),
  connections: connections([connection(BRIAN, "brian"), connection(PHIL, "phil")]),
  feed: feed(thread(item(ME, "after"))),
  publish: unpublished({ unpushed: 2 }),
};

/** Everything the cache holds, as the hooks give it. */
function useDisk() {
  return {
    status: useStatus().data,
    connections: useConnections().data,
    feed: useFeed().data,
    publish: usePublishState().data,
  };
}

/** How often each `GET` was sent. */
const reads = () => ({
  status: vi.mocked(api.status).mock.calls.length,
  connections: vi.mocked(api.connections).mock.calls.length,
  feed: vi.mocked(api.feed).mock.calls.length,
  publish: vi.mocked(api.publishState).mock.calls.length,
});
const once = { status: 1, connections: 1, feed: 1, publish: 1 };

beforeEach(() => serve(before));

describe("reading", () => {
  test("each hook returns what the API gave, read once", async () => {
    const { result } = run(useDisk);
    expect(result.current).toEqual({ status: undefined, connections: undefined, feed: undefined, publish: undefined });
    await waitFor(() => expect(result.current).toEqual(before));
    expect(reads()).toEqual(once);
  });

  test.each([
    ["focus", "the user comes back from a window beside it"],
    ["visibilitychange", "its tab is opened again"],
  ])("everything is read again on %s, when %s", async (event) => {
    const { result } = run(useDisk);
    await waitFor(() => expect(result.current).toEqual(before));
    serve(after);
    act(() => void window.dispatchEvent(new Event(event)));
    await waitFor(() => expect(result.current).toEqual(after));
  });

  test.each([
    { name: "useStatus", useIt: useStatus, call: vi.mocked(api.status) },
    { name: "useConnections", useIt: useConnections, call: vi.mocked(api.connections) },
    { name: "useFeed", useIt: useFeed, call: vi.mocked(api.feed) },
    { name: "usePublishState", useIt: usePublishState, call: vi.mocked(api.publishState) },
  ])("$name gives the error of a refused read at once", async ({ useIt, call }) => {
    call.mockRejectedValue(new Error("the disk is gone"));
    const { result } = run<{ data: unknown; error: Error | null }>(useIt);
    await waitFor(() => expect(result.current.error).toEqual(new Error("the disk is gone")));
    expect(result.current.data).toBeUndefined();
    expect(call).toHaveBeenCalledTimes(1);
  });
});

/**
 * One kind of change: the hook that makes it, the call it makes with `input`,
 * the part of the disk whose new state that call returns, and what it returns
 * when that is not the state alone.
 */
function change<Input, Sent, Answer, Key extends keyof Disk>(
  name: string,
  useIt: () => UseMutationResult<Disk[Key], Error, Input>,
  call: (sent: Sent) => Promise<Answer>,
  input: Input,
  own: Key,
  answer: unknown = after[own],
) {
  const mock = vi.mocked(call);
  return {
    name,
    own,
    sent: input,
    call: mock,
    works: () => mock.mockResolvedValue(answer as Awaited<Answer>),
    fails: () => mock.mockRejectedValue(new Error("refused")),
    useChange: () => {
      const { mutate, isPending, error } = useIt();
      const busy = { feed: useFeedBusy(), connections: useConnectionsBusy() };
      return { start: () => mutate(input), isPending, error, busy, disk: useDisk() };
    },
  };
}

/** What the calls that sign an item return. */
const SIGNED = { key: `${ME}/after/1`, feed: after.feed };

const PHILS = "https://example.com/phil.git";

const CHANGES = [
  change(
    "useCreateRepository",
    useCreateRepository,
    api.createRepository,
    { name: "facetcounter-test-nntp2", host: "github.com" as const },
    "status",
  ),
  change("useInit", useInit, api.init, { location: PHILS }, "status"),
  change("useKeygen", useKeygen, api.keygen, undefined, "status"),
  change("useSetProfile", useSetProfile, api.profile, { handle: "facetcounter-test", bio: "" }, "status"),
  change("useConnect", useConnect, api.connect, { location: PHILS }, "connections"),
  change("useDisconnect", useDisconnect, api.disconnect, BRIAN, "connections"),
  change("useFetchAll", useFetchAll, api.refresh, undefined, "connections"),
  change("usePost", usePost, api.post, { title: "Hello", text: "All", images: [] }, "feed", SIGNED),
  change("useReply", useReply, api.reply, { ref: `${BRIAN}/1/1`, text: "Yes" }, "feed", SIGNED),
  change("useReact", useReact, api.react, { ref: `${BRIAN}/1/1`, emoji: "👍" }, "feed", SIGNED),
  change("useUnreact", useUnreact, api.unreact, { ref: `${BRIAN}/1/1`, emoji: "👍" }, "feed"),
  change("useEdit", useEdit, api.edit, { ref: `${ME}/1/1`, text: "Better" }, "feed", SIGNED),
  change("useRemove", useRemove, api.remove, `${ME}/1/1`, "feed"),
  change("useUpgrade", useUpgrade, api.upgrade, undefined, "publish"),
  change("usePublish", usePublish, api.publish, "shown", "publish"),
];

describe("publishing the profile", () => {
  function useAll() {
    return {
      save: useSetProfile(),
      connect: useConnect(),
      again: usePublishProfile(),
      publish: usePublish(),
      profile: useProfilePublish(),
      publishing: usePublishing(),
      disk: useDisk(),
    };
  }

  test("follows a change that signs it, once that is saved, and everything is read again", async () => {
    serve({ ...before, status: status({ stage: "not-published" }) });
    const { result } = run(useAll);
    await waitFor(() => expect(result.current.disk.status?.stage).toBe("not-published"));
    const saved = Promise.withResolvers<Status>();
    const sent = Promise.withResolvers<PublishState>();
    vi.mocked(api.profile).mockReturnValue(saved.promise);
    vi.mocked(api.publishProfile).mockReturnValue(sent.promise);
    act(() => result.current.save.mutate({ bio: "Hello" }));
    expect(api.publishProfile).not.toHaveBeenCalled();
    saved.resolve(status({ stage: "not-published" }));
    await waitFor(() => expect(result.current.profile).toEqual({ running: true, error: null }));
    expect(result.current.save.isSuccess, "the save does not wait for the network").toBe(true);
    expect(result.current.publishing).toBe(true);
    serve(after);
    sent.resolve(after.publish);
    await waitFor(() => expect(result.current.disk).toEqual(after));
    expect(result.current.profile).toEqual({ running: false, error: null });
    expect(api.publishProfile).toHaveBeenCalledOnce();
  });

  test("does not follow a change that is refused", async () => {
    const { result } = run(useAll);
    vi.mocked(api.connect).mockRejectedValue(new Error("refused"));
    act(() => result.current.connect.mutate({ location: PHILS }));
    await waitFor(() => expect(result.current.connect.isError).toBe(true));
    expect(api.publishProfile).not.toHaveBeenCalled();
  });

  test("that fails leaves the change saved, and gives the reason until it works", async () => {
    const { result } = run(useAll);
    vi.mocked(api.profile).mockResolvedValue(status());
    vi.mocked(api.publishProfile).mockRejectedValue(new Error("no network"));
    act(() => result.current.save.mutate({ bio: "Hello" }));
    await waitFor(() => expect(result.current.profile.error).toEqual(new Error("no network")));
    expect(result.current.save.isSuccess).toBe(true);
    vi.mocked(api.publishProfile).mockResolvedValue(unpublished());
    act(() => result.current.again.mutate());
    await waitFor(() => expect(result.current.profile).toEqual({ running: false, error: null }));
  });

  test("waits for a publish that is running", async () => {
    const { result } = run(useAll);
    const sent = Promise.withResolvers<PublishState>();
    vi.mocked(api.publish).mockReturnValue(sent.promise);
    act(() => result.current.publish.mutate("shown"));
    act(() => result.current.again.mutate());
    await waitFor(() => expect(api.publish).toHaveBeenCalledOnce());
    expect(api.publishProfile).not.toHaveBeenCalled();
    sent.resolve(unpublished());
    await waitFor(() => expect(api.publishProfile).toHaveBeenCalledOnce());
  });
});

describe("publishing at once", () => {
  const AT_ONCE = status({ publishes: "at-once" });
  const order: string[] = [];
  beforeEach(() => {
    order.length = 0;
    serve({ ...before, status: AT_ONCE });
    vi.mocked(api.publishAtOnce).mockImplementation(() => {
      order.push("publish");
      return Promise.resolve(unpublished());
    });
    vi.mocked(api.refresh).mockImplementation(() => {
      order.push("fetch");
      return Promise.resolve(connections());
    });
  });
  const use = () => ({
    react: useReact(),
    publish: usePublish(),
    choose: useChoosePublish(),
    error: usePublishError(),
    atOnce: useAtOnce(),
    fetching: useConnectionsBusy(),
    publishing: usePublishing(),
  });
  async function ready(atOnce = true) {
    const { result } = run(use);
    await waitFor(() => expect(api.status).toHaveBeenCalled());
    await waitFor(() => expect(result.current.atOnce).toBe(atOnce));
    return result;
  }
  const idle = (result: { current: ReturnType<typeof use> }) =>
    waitFor(() => expect([result.current.publishing, result.current.fetching]).toEqual([false, false]));
  const REACTION = { ref: `${BRIAN}/1/1`, emoji: "👍" };

  const CONTENT = [
    ["usePost", usePost, api.post, { text: "All", images: [] }],
    ["useReply", useReply, api.reply, { ref: "x", text: "Yes" }],
    ["useReact", useReact, api.react, REACTION],
    ["useUnreact", useUnreact, api.unreact, REACTION],
    ["useEdit", useEdit, api.edit, { ref: "x", text: "Yes" }],
    ["useRemove", useRemove, api.remove, "x"],
    ["useRemoveFile", useRemoveFile, api.removeFile, "x"],
    ["useSend", useSend, api.send, { to: [PHIL], text: "Yes" }],
    ["useEditMessage", useEditMessage, api.edit, { ref: "x", text: "Yes" }],
    ["useRemoveMessage", useRemoveMessage, api.remove, "x"],
    ["useUpgrade", useUpgrade, api.upgrade, undefined],
  ] as const;

  test.each(CONTENT)("%s publishes once it is saved, and then fetches, and only for who chose it", async (...row) => {
    const [, useIt, call, input] = row;
    vi.mocked(call as () => Promise<unknown>).mockImplementation(() => {
      order.push("save");
      return Promise.resolve({ key: "x", feed: feed(), groups: [], group: "x", started: false });
    });
    const useBoth = () => ({
      change: (useIt as () => UseMutationResult<unknown, Error, unknown>)(),
      atOnce: useAtOnce(),
      groups: useConnectionsBusy(),
    });
    const { result } = run(useBoth);
    await waitFor(() => expect(result.current.atOnce).toBe(true));
    act(() => result.current.change.mutate(input));
    await waitFor(() => expect(order).toEqual(["save", "publish", "fetch"]));

    order.length = 0;
    serve(before);
    const other = run(useBoth);
    await waitFor(() => expect(other.result.current.atOnce).toBe(false));
    act(() => other.result.current.change.mutate(input));
    await waitFor(() => expect(other.result.current.change.isSuccess).toBe(true));
    expect(order).toEqual(["save"]);
  });

  test("a removal that only asked publishes nothing", async () => {
    vi.mocked(api.remove).mockResolvedValue({ ...feed(), sent: "yes", question: "Remove the offer?" });
    const { result } = run(() => ({ remove: useRemove(), atOnce: useAtOnce(), publishing: usePublishing() }));
    await waitFor(() => expect(result.current.atOnce).toBe(true));
    act(() => result.current.remove.mutate("x"));
    await waitFor(() => expect(result.current.remove.isSuccess).toBe(true));
    // A publish would start only after the change has ended.
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect([order, result.current.publishing]).toEqual([[], false]);
  });

  test("five at the same time share a publish: one runs, and one more takes the rest along", async () => {
    const result = await ready();
    const saved: string[] = [];
    const sent: (readonly string[])[] = [];
    const first = Promise.withResolvers<PublishState>();
    vi.mocked(api.react).mockImplementation(({ emoji }) => {
      saved.push(emoji);
      return Promise.resolve(SIGNED);
    });
    vi.mocked(api.publishAtOnce).mockImplementation(() => {
      sent.push([...saved]);
      return sent.length === 1 ? first.promise : Promise.resolve(unpublished());
    });
    act(() => result.current.react.mutate({ ref: "x", emoji: "1" }));
    await waitFor(() => expect(sent).toEqual([["1"]]));
    for (const emoji of ["2", "3", "4", "5"]) act(() => result.current.react.mutate({ ref: "x", emoji }));
    await waitFor(() => expect(saved).toHaveLength(5));
    await waitFor(() => expect(result.current.react.isSuccess).toBe(true));
    expect(sent).toHaveLength(1);
    first.resolve(unpublished());
    await waitFor(() => expect(sent).toEqual([["1"], ["1", "2", "3", "4", "5"]]));
    await idle(result);
    expect(sent).toHaveLength(2);
  });

  test("a fetch that never ends holds up no publish, and at most one more waits for it", async () => {
    const result = await ready();
    vi.mocked(api.react).mockResolvedValue(SIGNED);
    const slow = Promise.withResolvers<typeof before.connections>();
    vi.mocked(api.refresh).mockReturnValueOnce(slow.promise).mockResolvedValue(connections());
    for (let n = 1; n <= 4; n++) {
      act(() => result.current.react.mutate(REACTION));
      await waitFor(() => expect(api.publishAtOnce).toHaveBeenCalledTimes(n));
      await waitFor(() => expect(result.current.publishing).toBe(false));
    }
    expect(api.refresh).toHaveBeenCalledTimes(1);
    slow.resolve(connections());
    await idle(result);
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  test("one that fails leaves the change saved, gives the reason, fetches, and the next change tries again", async () => {
    const result = await ready();
    vi.mocked(api.react).mockResolvedValue(SIGNED);
    vi.mocked(api.publishAtOnce).mockRejectedValueOnce(new Error("no network"));
    act(() => result.current.react.mutate(REACTION));
    await waitFor(() => expect(result.current.error).toEqual(new Error("no network")));
    expect(result.current.react.isSuccess).toBe(true);
    await waitFor(() => expect(api.refresh).toHaveBeenCalledOnce());
    act(() => result.current.react.mutate(REACTION));
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(api.publishAtOnce).toHaveBeenCalledTimes(2);
  });

  test("choosing it publishes what waits, and choosing the other publishes that choice alone", async () => {
    vi.mocked(api.status).mockResolvedValue(before.status);
    const result = await ready(false);
    vi.mocked(api.choosePublish).mockImplementation(({ publish }) => Promise.resolve(status({ publishes: publish })));
    vi.mocked(api.status).mockResolvedValue(AT_ONCE);
    act(() => result.current.choose.mutate({ publish: "at-once", confirm: true, shown: "shown" }));
    await waitFor(() => expect(order).toEqual(["publish", "fetch"]));
    expect(result.current.atOnce).toBe(true);
    vi.mocked(api.status).mockResolvedValue(before.status);
    act(() => result.current.choose.mutate({ publish: "on-demand" }));
    await waitFor(() => expect(result.current.atOnce).toBe(false));
    await waitFor(() => expect(api.publishMemory).toHaveBeenCalledOnce());
    await idle(result);
    expect(order).toEqual(["publish", "fetch"]);
  });

  test.each([
    ["usePublish", usePublish, api.publish, "seen"],
    ["usePublishProfile", usePublishProfile, api.publishProfile, undefined],
    ["useDiscard", useDiscard, api.discard, "seen"],
  ] as const)("a choice that came before %s failed shows, as the error says", async (...row) => {
    const [, useIt, call, input] = row;
    vi.mocked(api.status).mockResolvedValue(before.status);
    const { result } = run(() => ({
      change: (useIt as () => UseMutationResult<unknown, Error, unknown>)(),
      atOnce: useAtOnce(),
    }));
    await waitFor(() => expect(result.current.atOnce).toBe(false));
    await waitFor(() => expect(api.status).toHaveResolved());
    vi.mocked(api.status).mockResolvedValue(AT_ONCE);
    vi.mocked(call as () => Promise<unknown>).mockRejectedValue(new Error("the push failed"));
    act(() => result.current.change.mutate(input));
    await waitFor(() => expect(result.current.atOnce).toBe(true));
  });

  test("the same when a publish of what was just done, or of the choice alone, fails", async () => {
    const result = await ready();
    vi.mocked(api.react).mockResolvedValue(SIGNED);
    vi.mocked(api.publishAtOnce).mockRejectedValue(new Error("the push failed"));
    vi.mocked(api.publishAtOnce).mockImplementationOnce(() => {
      vi.mocked(api.status).mockResolvedValue(before.status);
      return Promise.reject(new Error("the push failed"));
    });
    act(() => result.current.react.mutate(REACTION));
    await waitFor(() => expect(result.current.atOnce).toBe(false));

    vi.mocked(api.choosePublish).mockResolvedValue(status({ publishes: "on-demand" }));
    vi.mocked(api.publishMemory).mockImplementation(() => {
      vi.mocked(api.status).mockResolvedValue(AT_ONCE);
      return Promise.reject(new Error("the push failed"));
    });
    act(() => result.current.choose.mutate({ publish: "on-demand" }));
    await waitFor(() => expect(result.current.atOnce).toBe(true));
  });

  test("the fetch after a publish looks for a new version once in the longer interval", async () => {
    prefer("fetch-long", "30");
    vi.mocked(api.checkApp).mockReset().mockResolvedValue(appState());
    vi.mocked(api.react).mockResolvedValue(SIGNED);
    const { result } = run(() => ({ ...use(), memory: useMemory().data }));
    await waitFor(() => expect([result.current.atOnce, result.current.memory !== undefined]).toEqual([true, true]));
    const now = Date.now();
    const clock = vi.spyOn(Date, "now");
    const looks: number[] = [];
    for (const [n, minutes] of [0, 1, 29, 31].entries()) {
      clock.mockReturnValue(now + minutes * 60_000);
      act(() => result.current.react.mutate(REACTION));
      await waitFor(() => expect(api.refresh).toHaveBeenCalledTimes(n + 1));
      await idle(result);
      looks.push(vi.mocked(api.checkApp).mock.calls.length);
    }
    clock.mockRestore();
    expect(looks).toEqual([1, 1, 1, 2]);
  });

  test("a choice to go back that lost against a later one is not said to be published", () => {
    const { done } = publishedWords((state) => choicePublished(state.chosenElsewhere));
    const said = (when?: "at-once" | "on-demand") =>
      (done as (state: PublishState) => string)(unpublished(when === undefined ? {} : { chosenElsewhere: when }));
    expect(said()).toMatch(/^Published your choice/);
    expect(said("at-once")).toMatch(/^Your choice was not kept, .* You chose on another computer to publish at once/);
    expect(said("at-once")).not.toMatch(/Published your choice/);
  });

  test("a discard says that it brought a choice", async () => {
    vi.mocked(api.discard).mockResolvedValue(unpublished({ chosenElsewhere: "on-demand" }));
    const { result } = run(() => ({ discard: useDiscard(), client: useQueryClient() }));
    act(() => result.current.discard.mutate("seen"));
    await waitFor(() => expect(result.current.discard.isSuccess).toBe(true));
    const { done, partly } = result.current.client.getMutationCache().getAll().at(-1)!
      .meta as unknown as Words<PublishState>;
    const state = result.current.discard.data!;
    expect((done as (state: PublishState) => string)(state)).toMatch(
      /^Discarded what you had not published\. You chose on another computer to press "Publish" yourself/,
    );
    expect(partly!(state)).toBe(true);
  });

  test("a choice that another computer made shows after the publish that brought it", async () => {
    vi.mocked(api.status).mockResolvedValue(before.status);
    const result = await ready(false);
    vi.mocked(api.status).mockResolvedValue(AT_ONCE);
    vi.mocked(api.publish).mockResolvedValue(unpublished({ chosenElsewhere: "at-once" }));
    act(() => result.current.publish.mutate("seen"));
    await waitFor(() => expect(result.current.atOnce).toBe(true));
    const { done, partly } = publishedWords("Published.");
    const said = (when?: "at-once" | "on-demand") => {
      const state = unpublished(when === undefined ? {} : { chosenElsewhere: when });
      return [(done as (state: PublishState) => string)(state), partly!(state)];
    };
    expect(said()).toEqual(["Published.", false]);
    expect(said("at-once")).toEqual([
      "Published. You chose on another computer to publish at once, so that holds here too. What waits here goes out " +
        'with the next thing you do. "When to publish" under "Settings" changes it.',
      true,
    ]);
    expect(said("on-demand")[0]).toMatch(/You chose on another computer to press "Publish" yourself/);
  });
});

describe("changing", () => {
  test.each(CHANGES)("$name keeps what its route returned, and reads the rest again", async (c) => {
    const { result } = run(c.useChange);
    await waitFor(() => expect(result.current.disk).toEqual(before));

    c.works();
    // What the change returned is the only place that has the new state of its own part.
    serve({ ...after, [c.own]: before[c.own] });
    // What signs the profile publishes it next, which reads everything once more. Not in this test.
    vi.mocked(api.publishProfile).mockReturnValue(new Promise(() => undefined));
    act(() => result.current.start());
    await waitFor(() => expect(result.current.disk).toEqual(after));
    expect(c.call).toHaveBeenCalledOnce();
    // Undefined also when it was called with nothing.
    expect(c.call.mock.lastCall?.[0]).toEqual(c.sent);
    // A fetch reads the groups and the voters of votes after it, and those change the feed again.
    const feed = c.name === "useFetchAll" ? 3 : 2;
    await waitFor(() => expect(reads()).toEqual({ status: 2, connections: 2, feed, publish: 2, [c.own]: 1 }));
    expect(result.current.error).toBeNull();
  });

  test.each(CHANGES)(
    "$name reads no more than what was out of date when it is refused, and gives the error",
    async (c) => {
      const { result } = run(c.useChange);
      await waitFor(() => expect(result.current.disk).toEqual(before));

      c.fails();
      serve(after);
      act(() => result.current.start());
      await waitFor(() => expect(result.current.error).toEqual(new Error("refused")));
      // A publish or an edit is refused when what was shown is out of date, so that alone is read again. A publish can
      // also have brought a choice from another computer, which the status has.
      const again = { usePublish: ["publish", "status"] as const, useEdit: ["feed"] as const }[c.name] ?? [];
      const now = { ...before, ...Object.fromEntries(again.map((name) => [name, after[name]])) };
      await waitFor(() => expect(result.current.disk).toEqual(now));
      expect(reads()).toEqual({ ...once, ...Object.fromEntries(again.map((name) => [name, 2])) });
      expect(c.call).toHaveBeenCalledTimes(1);
    },
  );

  test.each(CHANGES)("$name is busy while it runs, and only for its own part", async (c) => {
    const { result } = run(c.useChange);
    await waitFor(() => expect(result.current.disk).toEqual(before));
    const idle = { feed: false, connections: false };
    expect(result.current.busy).toEqual(idle);

    const answer = Promise.withResolvers<never>();
    c.call.mockReturnValue(answer.promise);
    act(() => result.current.start());
    await waitFor(() => expect(result.current.isPending).toBe(true));
    expect(result.current.busy).toEqual({ feed: c.own === "feed", connections: c.own === "connections" });

    answer.reject(new Error("refused"));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.busy).toEqual(idle);
  });

  test("a read that started before a change does not put the old state back", async () => {
    const slow = Promise.withResolvers<typeof before.feed>();
    vi.mocked(api.feed).mockReturnValue(slow.promise);
    const reply = CHANGES.find((c) => c.name === "useReply")!;
    const { result } = run(reply.useChange);
    await waitFor(() => expect(result.current.disk.status).toEqual(before.status));

    reply.works();
    act(() => result.current.start());
    await waitFor(() => expect(result.current.disk.feed).toEqual(after.feed));
    await act(async () => {
      slow.resolve(before.feed);
      // Long enough for the answer to reach the hook, if anything still waits for it.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.disk.feed).toEqual(after.feed);
  });
});

test("a post's images are sent in base64, each with its description", async () => {
  vi.mocked(api.post).mockResolvedValue(SIGNED);
  const { result } = run(usePost);
  const images = [
    { id: 1, file: new Blob(["one"]), alt: "The first" },
    { id: 2, file: new Blob(["two"]), alt: "" },
  ];
  act(() => result.current.mutate({ text: "Look", images }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(api.post).toHaveBeenCalledWith({
    text: "Look",
    images: [
      { data: btoa("one"), alt: "The first" },
      { data: btoa("two"), alt: "" },
    ],
  });
});

function useAsking() {
  return { find: useFind(), troubleshoot: useTroubleshoot() };
}

test("a question gives its answer or its error, and nothing is read again for it", async () => {
  const { result } = run(() => ({ ...useAsking(), disk: useDisk() }));
  await waitFor(() => expect(result.current.disk).toEqual(before));
  const answer = { location: PHILS, checks: [] };
  vi.mocked(api.troubleshoot).mockResolvedValue(answer);
  vi.mocked(api.find).mockRejectedValue(new Error("no such account"));
  act(() => {
    result.current.troubleshoot.mutate(PHIL);
    result.current.find.mutate("philLapsley");
  });
  await waitFor(() => expect(result.current.troubleshoot.data).toEqual(answer));
  await waitFor(() => expect(result.current.find.error).toEqual(new Error("no such account")));
  expect(api.troubleshoot).toHaveBeenCalledWith(PHIL);
  expect(reads()).toEqual(once);
});

function useFetchAndList() {
  return {
    list: useConnections().data,
    fetchAll: useFetchAll(),
    disconnect: useDisconnect(),
    fetching: useFetching(),
    busy: useConnectionsBusy(),
  };
}

test("what a fetch warned about stays through later reads, until that person is fetched", async () => {
  const warnings = (list: typeof before.connections | undefined) => list?.connections.map((c) => c.warnings);
  const { result } = run(useFetchAndList);
  await waitFor(() => expect(warnings(result.current.list)).toEqual([[]]));

  const missed = connection(BRIAN, "brian", { warnings: ["could not reach them"], unreachable: true });
  vi.mocked(api.refresh).mockResolvedValue(connections([missed]));
  act(() => result.current.fetchAll.mutate());
  await waitFor(() => expect(warnings(result.current.list)).toEqual([["could not reach them"]]));

  // Another change returns the connections as they are on disk, which does not say who was reached.
  vi.mocked(api.disconnect).mockResolvedValue(connections([connection(BRIAN, "brian", { fetchedAt: MONDAY })]));
  act(() => result.current.disconnect.mutate(PHIL));
  await waitFor(() => expect(result.current.disconnect.isSuccess).toBe(true));
  expect(warnings(result.current.list)).toEqual([["could not reach them"]]);

  vi.mocked(api.refresh).mockResolvedValue(connections([connection(BRIAN, "brian", { fetchedAt: TUESDAY })]));
  act(() => result.current.fetchAll.mutate());
  await waitFor(() => expect(warnings(result.current.list)).toEqual([[]]));
});

test("each fetch says that it starts, one that waited says so again, and no other change does", async () => {
  const started = vi.fn();
  const { result } = run(() => {
    useFetchStarts(started);
    return { first: useFetchAll(), second: useFetchAll(), disconnect: useDisconnect() };
  });
  vi.mocked(api.disconnect).mockResolvedValue(before.connections);
  await act(async () => result.current.disconnect.mutateAsync(PHIL));
  expect(started).not.toHaveBeenCalled();

  const fetched = Promise.withResolvers<typeof before.connections>();
  vi.mocked(api.refresh).mockReturnValueOnce(fetched.promise).mockResolvedValue(before.connections);
  act(() => result.current.first.mutate());
  expect(started).toHaveBeenCalledTimes(1);
  act(() => result.current.second.mutate());
  const waiting = started.mock.calls.length;
  fetched.resolve(before.connections);
  await waitFor(() => expect(result.current.second.isSuccess).toBe(true));
  expect(started.mock.calls.length).toBeGreaterThan(waiting);
});

test("reading someone at another address waits for the fetch that runs", async () => {
  const { result } = run(() => ({ fetchAll: useFetchAll(), move: useMoveConnection() }));
  const fetched = Promise.withResolvers<typeof before.connections>();
  vi.mocked(api.refresh).mockReturnValue(fetched.promise);
  vi.mocked(api.moveConnection).mockClear().mockRejectedValue(new Error("not there"));
  act(() => result.current.fetchAll.mutate());
  act(() => result.current.move.mutate({ name: BRIAN, confirm: false }));
  await tick();
  expect(result.current.move.isPending).toBe(true);
  expect(api.moveConnection).not.toHaveBeenCalled();
  fetched.resolve(before.connections);
  await waitFor(() => expect(api.moveConnection).toHaveBeenCalledOnce());
});

test("a fetch is running until it ends, and another change to the connections is none", async () => {
  const { result } = run(useFetchAndList);
  await waitFor(() => expect(result.current.list).toBeDefined());
  const state = () => ({ fetching: result.current.fetching, busy: result.current.busy });
  const removed = Promise.withResolvers<typeof before.connections>();
  vi.mocked(api.disconnect).mockReturnValue(removed.promise);
  act(() => result.current.disconnect.mutate(PHIL));
  await waitFor(() => expect(state()).toEqual({ fetching: false, busy: true }));
  removed.resolve(before.connections);
  await waitFor(() => expect(state()).toEqual({ fetching: false, busy: false }));

  const fetched = Promise.withResolvers<typeof before.connections>();
  vi.mocked(api.refresh).mockReturnValue(fetched.promise);
  act(() => result.current.fetchAll.mutate());
  await waitFor(() => expect(state()).toEqual({ fetching: true, busy: true }));
  fetched.resolve(before.connections);
  await waitFor(() => expect(state()).toEqual({ fetching: false, busy: false }));
});

describe("a new version of nntp2", () => {
  const use = () => ({
    app: useAppState(),
    connections: useConnections(),
    fetchAll: useFetchAll(),
    check: useCheckForUpdate(),
    update: useUpdateApp(),
    reply: useReply(),
  });
  async function ready() {
    const { result } = run(use);
    await waitFor(() => expect(result.current.app.data).toEqual(appState()));
    await waitFor(() => expect(result.current.connections.data).toBeDefined());
    return result;
  }

  test("a fetch also looks for one", async () => {
    const result = await ready();
    vi.mocked(api.refresh).mockResolvedValue(after.connections);
    vi.mocked(api.checkApp).mockResolvedValue(outdated());
    act(() => result.current.fetchAll.mutate());
    await waitFor(() => expect(result.current.app.data).toEqual(outdated()));
    expect(api.checkApp).toHaveBeenCalledTimes(1);
  });

  test("one that cannot look is no error of the fetch, and leaves what is known", async () => {
    const result = await ready();
    vi.mocked(api.refresh).mockResolvedValue(after.connections);
    vi.mocked(api.checkApp).mockRejectedValue(new Error("no answer"));
    act(() => result.current.fetchAll.mutate());
    await waitFor(() => expect(result.current.fetchAll.isSuccess).toBe(true));
    expect(result.current.connections.data).toEqual(after.connections);
    expect([result.current.fetchAll.error, result.current.app.error]).toEqual([null, null]);
    expect(result.current.app.data).toEqual(appState());
  });

  test("looking because the user asked gives the new state, or the error", async () => {
    const result = await ready();
    vi.mocked(api.checkApp).mockRejectedValueOnce(new Error("no answer")).mockResolvedValue(outdated());
    act(() => result.current.check.mutate());
    await waitFor(() => expect(result.current.check.error).toEqual(new Error("no answer")));
    act(() => result.current.check.mutate());
    await waitFor(() => expect(result.current.app.data).toEqual(outdated()));
  });

  test("getting it gives when the old server started, and reads nothing again: there is no server", async () => {
    const result = await ready();
    const before = reads();
    vi.mocked(api.server).mockResolvedValue(server({ startedAt: TUESDAY }));
    vi.mocked(api.updateApp).mockResolvedValue(outdated());
    act(() => result.current.update.mutate("3"));
    await waitFor(() => expect(result.current.update.data).toBe(TUESDAY));
    expect(vi.mocked(api.updateApp).mock.calls[0]![0]).toBe("3");
    expect(reads()).toEqual(before);
    expect(api.app).toHaveBeenCalledTimes(1);
  });

  test("a refused one reads what is new again, because there may be something newer", async () => {
    const result = await ready();
    vi.mocked(api.updateApp).mockRejectedValue(new Error("there is another"));
    vi.mocked(api.app).mockResolvedValue(outdated());
    act(() => result.current.update.mutate("2"));
    await waitFor(() => expect(result.current.app.data).toEqual(outdated()));
    expect(result.current.update.error).toEqual(new Error("there is another"));
  });

  test("a change to what the user wrote does not read the code again", async () => {
    const result = await ready();
    vi.mocked(api.reply).mockResolvedValue({ key: "x", feed: after.feed });
    act(() => result.current.reply.mutate({ ref: "x", text: "Yes" }));
    await waitFor(() => expect(result.current.reply.isSuccess).toBe(true));
    await waitFor(() => expect(api.connections).toHaveBeenCalledTimes(2));
    expect(api.app).toHaveBeenCalledTimes(1);
  });
});
