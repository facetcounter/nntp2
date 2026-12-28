import { act, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { useGroups, useMemoryQuestion } from "./queries.ts";
import { BRIAN, ME, prefer, remembered, run, saved, serve, tick, unready } from "./testing.tsx";
import { useKeepInStep, useStored } from "./useStored.ts";

vi.mock("./api.ts");

afterEach(() => vi.restoreAllMocks());

/** Two components that use one key, in a page that keeps the browser and the memory in step, as the app does. */
function usePage() {
  useKeepInStep();
  const [one, set] = useStored("look");
  const [other] = useStored("look");
  const [slash, setSlash] = useStored("slash-key");
  return { one, set, other, slash, setSlash, asked: useMemoryQuestion() };
}
async function open() {
  const { result, unmount } = run(usePage);
  await remembered();
  return { page: result, unmount };
}
/** The browser blocks site storage: even naming `localStorage` throws. */
const block = () =>
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Access is denied for this document.", "SecurityError");
  });
const sets = () => vi.mocked(api.setMemory).mock.calls.map(([request]) => request);

test("a choice is saved in the memory, shows in every component before it is, and null takes it out", async () => {
  serve();
  const { page } = await open();
  expect([page.current.one, page.current.other]).toEqual([null, null]);
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.setMemory>>>();
  vi.mocked(api.setMemory).mockReturnValueOnce(answer.promise);
  act(() => page.current.set("dark"));
  await tick();
  expect([page.current.one, page.current.other], "while it is being saved").toEqual(["dark", "dark"]);
  expect(localStorage.getItem("look"), "and it can still fail").toBeNull();
  answer.resolve({ memory: { preferences: { look: "dark" } } });
  await waitFor(() => expect(localStorage.getItem("look")).toBe("dark"));
  expect(page.current.one).toBe("dark");
  act(() => page.current.set(null));
  await waitFor(() => expect(sets()).toHaveLength(2));
  await tick();
  expect([page.current.one, saved(), localStorage.getItem("look")]).toEqual([null, {}, null]);
});

test("two choices made at once are both saved, and so is what another window changed meanwhile", async () => {
  prefer("on-pull", "ask");
  serve();
  const { page } = await open();
  prefer("on-pull", "fetch");
  act(() => {
    page.current.set("dark");
    page.current.setSlash("off");
  });
  await waitFor(() => expect(saved()).toEqual({ "on-pull": "fetch", look: "dark", "slash-key": "off" }));
});

test("a choice that cannot be saved goes back, also in the browser", async () => {
  prefer("look", "light");
  serve();
  const { page } = await open();
  vi.mocked(api.setMemory).mockRejectedValue(new Error("the disk is full"));
  act(() => page.current.set("dark"));
  await tick();
  expect([page.current.one, localStorage.getItem("look")]).toEqual(["light", "light"]);
  expect(api.memory, "by the page, before the change, and after it failed").toHaveBeenCalledTimes(3);
});

test("only the look is copied to the browser, and what the memory says wins over it", async () => {
  localStorage.setItem("look", "light");
  localStorage.setItem("light-theme", "zenbones");
  localStorage.setItem("slash-key", "on");
  prefer("look", "dark");
  prefer("slash-key", "off");
  serve();
  const { result } = run(usePage);
  expect([result.current.one, result.current.slash], "before the server has answered").toEqual(["light", null]);
  await remembered();
  expect([result.current.one, result.current.slash]).toEqual(["dark", "off"]);
  expect({ ...localStorage }, "what is older than the memory is gone").toEqual({ look: "dark" });
  expect(api.setMemory).not.toHaveBeenCalled();
});

test("what the browser held is sent once to a memory with no preferences, and only the look stays", async () => {
  const mine = `publish-without-asking ${ME} `;
  const brians = `publish-without-asking ${BRIAN} `;
  for (const [key, value] of Object.entries({ look: "dark", "return-sends": "on", [mine]: "yes", [brians]: "yes" })) {
    localStorage.setItem(key, value);
  }
  localStorage.setItem("nntp2-moved-not-now", "someone");
  serve();
  const first = await open();
  await waitFor(() => expect(saved()).toEqual({ look: "dark", "return-sends": "on", [mine]: "yes" }));
  await tick();
  expect(first.page.current.one).toBe("dark");
  expect(api.memory, "read by the page, and once more before the change").toHaveBeenCalledTimes(2);
  expect({ ...localStorage }, "what is of another identity, or of this computer, is left").toEqual({
    look: "dark",
    [brians]: "yes",
    "nntp2-moved-not-now": "someone",
  });
  first.unmount();
  await open();
  await tick();
  expect(sets(), "a second load sends nothing").toHaveLength(1);
});

test("a browser that holds nothing sends nothing", async () => {
  serve();
  await open();
  await tick();
  expect(api.setMemory).not.toHaveBeenCalled();
});

test("what could not be sent stays in the browser, and is still what the page goes by", async () => {
  localStorage.setItem("slash-key", "off");
  serve();
  vi.mocked(api.setMemory).mockRejectedValue(new Error("the disk is full"));
  const { page } = await open();
  await tick();
  expect(sets(), "and is not sent again and again").toHaveLength(1);
  expect([page.current.slash, localStorage.getItem("slash-key")]).toEqual(["off", "off"]);
});

test("before the user is set up the browser keeps a choice, or the page does when it cannot", async () => {
  serve({ status: unready("no-key") });
  const { result } = run(usePage);
  await waitFor(() => expect(api.status).toHaveResolved());
  await tick();
  act(() => result.current.setSlash("off"));
  expect([result.current.slash, localStorage.getItem("slash-key")]).toEqual(["off", "off"]);
  const blocked = block();
  act(() => result.current.set("dark"));
  expect([result.current.one, result.current.other]).toEqual(["dark", "dark"]);
  act(() => result.current.set(null));
  expect(result.current.one).toBeNull();
  blocked.mockRestore();
  expect(vi.mocked(api.memory), "there is none to read yet").not.toHaveBeenCalled();
});

test("a memory that does not open is replaced only after a yes, and nothing is sent to it before a choice", async () => {
  localStorage.setItem("slash-key", "off");
  const problem = "Your private memory cannot be used";
  serve({ memory: { memory: {}, problem } });
  const works = vi.mocked(api.setMemory).getMockImplementation()!;
  vi.mocked(api.setMemory).mockImplementation((request) =>
    request.confirm ? works(request) : Promise.resolve({ memory: {}, problem, question: "Replace it?" }),
  );
  const { page } = await open();
  await tick();
  expect(api.setMemory).not.toHaveBeenCalled();

  act(() => page.current.set("dark"));
  await waitFor(() => expect(page.current.asked.question).toBe("Replace it?"));
  act(() => page.current.asked.no());
  await tick();
  expect([page.current.asked.question, page.current.one, saved()]).toEqual([undefined, null, {}]);

  act(() => page.current.set("dark"));
  await waitFor(() => expect(page.current.asked.question).toBe("Replace it?"));
  expect(sets().some((request) => request.confirm)).toBe(false);
  act(() => page.current.asked.yes());
  await waitFor(() => expect(saved(), "an old answer in the browser is not put in").toEqual({ look: "dark" }));
  await tick();
  expect([page.current.asked.question, page.current.one]).toEqual([undefined, "dark"]);
  expect({ ...localStorage }).toEqual({ look: "dark" });
});

test("all that was chosen before the answer is saved with a yes, and everything is read again", async () => {
  serve({ memory: { memory: {}, problem: "Your private memory cannot be used" } });
  const works = vi.mocked(api.setMemory).getMockImplementation()!;
  vi.mocked(api.setMemory).mockImplementation((request) =>
    request.confirm ? works(request) : Promise.resolve({ memory: {}, problem: "x", question: "Replace it?" }),
  );
  const { result } = run(() => ({ ...usePage(), groups: useGroups() }));
  await remembered();
  await waitFor(() => expect(result.current.groups.isSuccess).toBe(true));
  act(() => result.current.set("dark"));
  await waitFor(() => expect(result.current.asked.question).toBe("Replace it?"));
  act(() => result.current.setSlash("off"));
  await waitFor(() => expect(sets()).toHaveLength(2));
  await tick();
  const before = vi.mocked(api.groups).mock.calls.length;
  act(() => result.current.asked.yes());
  await waitFor(() => expect(saved()).toEqual({ look: "dark", "slash-key": "off" }));
  await waitFor(() => expect(vi.mocked(api.groups).mock.calls.length, "the groups").toBeGreaterThan(before));
});
