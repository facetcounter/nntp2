import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { writePlaceCode } from "../../src/placecode.ts";
import type { Check, JoinedRepository, Status } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { mutationCache } from "./operations.ts";
import { Place } from "./Place.tsx";
import { useStatus } from "./queries.ts";
import { connection, connections, PHIL, serve, show, status, unready } from "./testing.tsx";

vi.mock("./api.ts");

const SECRET = "Recognise-Me";
const BY = `connection: key=${PHIL} type=pull location=https://github.com/philLapsley/nntp2.git handle=philLapsley`;
const FOLDER = "guests/0123456789abcdef/";
const SHARED = `files+https://phils.example.com/${FOLDER}`;
const codeFor = (address: string) =>
  writePlaceCode({
    address,
    endpoint: "https://s3.example.com",
    region: "auto",
    bucket: "phils",
    prefix: FOLDER,
    keyId: "id",
    secret: SECRET,
    by: BY,
  });
const CODE = codeFor(SHARED);
const OTHER = "https://github.com/brianKantor/nntp2.git";
const KEY = { publishesWith: "an upload", signIn: "key", signsInWith: "a key", signInOf: { name: "SHARED" } } as const;
/** Brian, who publishes in the place that Phil shares. */
const guest = (more: Partial<Status> = {}): Status =>
  status({ location: SHARED, destination: { name: "phils.example.com", ...KEY, sharedBy: BY }, ...more });
/** On the way from Phil's place to a bucket of his own. */
const OWN = "files+https://brian.example.com/";
const leaving = guest({
  location: OWN,
  destination: { name: "brian.example.com", ...KEY, signInOf: { name: "S3" } },
  moving: { from: SHARED, told: true, stillThere: [] },
});
const check = (name: string, result: Check["result"] = "ok"): Check => ({ name, result, detail: `${name}.` });
const joined = (now: Status, more: Partial<JoinedRepository> = {}): JoinedRepository => ({
  ...now,
  signIn: "SHARED",
  checks: [],
  by: BY,
  ...more,
});

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => void vi.mocked(api.connectSteps).mockResolvedValue({ checks: [] }));

function Here() {
  const { data } = useStatus();
  return data === undefined ? null : <Place status={data} />;
}
const open = (now: Status, list = connections()) => {
  serve({
    status: now,
    connections: list,
    signIns: { signIns: [{ name: "SHARED", lines: [], from: ".env" }] },
  });
  return show(<Here />);
};

/** Nothing in the page or in what the query library holds has the code. */
async function expectForgotten(): Promise<void> {
  const held = () => JSON.stringify(mutationCache.getAll().map((m) => m.state.variables ?? null));
  await waitFor(() => expect(held()).not.toContain("nntp2-place-1."));
  expect(document.documentElement.outerHTML).not.toContain(CODE.slice(20));
  for (const input of document.querySelectorAll("input")) expect(input.value).not.toContain("nntp2-place");
}

test("Brian sets up with a code and no handle, and each step shows, and a code that fails leaves the field empty", async () => {
  serve({ status: unready("no-repo") });
  const { user } = show(<App />);
  await user.click(await screen.findByRole("radio", { name: "I have a code from someone" }));
  const box = field("Code for the place");
  expect([box.type, box.autocomplete]).toEqual(["password", "off"]);
  expect(button("Use the code").disabled).toBe(true);

  await user.type(box, "something else");
  await user.click(button("Use the code"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/no code for a place/);
  expect([box.value, document.activeElement]).toEqual(["", box]);
  expect(api.joinPlace, "what is no code is not sent").not.toHaveBeenCalled();

  const answer = Promise.withResolvers<JoinedRepository>();
  vi.mocked(api.joinPlace).mockReturnValueOnce(answer.promise);
  vi.mocked(api.connectSteps).mockResolvedValue({ checks: [check("Anyone can read it", "problem")] });
  await user.type(box, ` ${CODE} `);
  await user.click(button("Use the code"));
  expect(api.joinPlace).toHaveBeenCalledExactlyOnceWith(CODE);
  expect(await screen.findAllByTestId("check")).toHaveLength(1);
  answer.reject(new Error("the place no longer takes your code"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/no longer takes/);
  await expectForgotten();

  vi.mocked(api.joinPlace).mockResolvedValueOnce(joined(unready("no-key")));
  vi.mocked(api.status).mockResolvedValue(unready("no-key"));
  await user.type(box, CODE);
  await user.click(button("Use the code"));
  await screen.findByRole("heading", { name: "Set up your key" });
  expect(api.publishProfile, "there is no profile yet").not.toHaveBeenCalled();
  await expectForgotten();
});

test("a move with a code publishes the profile", async () => {
  const { user } = open(status({ location: OTHER }));
  await user.click(await screen.findByText("Move to another place"));
  await user.click(screen.getByRole("radio", { name: "I have a code from someone" }));
  expect(screen.queryByRole("button", { name: "Move and publish" }), "one button at most").toBeNull();
  const now = guest({ moving: { from: OTHER, told: false, stillThere: [] } });
  vi.mocked(api.joinPlace).mockResolvedValue(joined(now));
  vi.mocked(api.status).mockResolvedValue(now);
  await user.type(field("Code for the place"), CODE);
  await user.click(button("Use the code, move and publish"));
  await waitFor(() => expect(api.publishProfile).toHaveBeenCalledOnce());
  expect(api.joinPlace).toHaveBeenCalledExactlyOnceWith(CODE);
  expect(screen.queryByRole("button", { name: /for the old place/ }), "a git repository has no code").toBeNull();
  await expectForgotten();
});

test("a shared place takes a new code and no key, and nothing is published after it", async () => {
  const { user } = open(guest());
  await user.click(await screen.findByRole("button", { name: "Give a new code" }));
  expect(screen.queryByText(/There is a key called/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Change the key" })).toBeNull();
  const box = field("New code for the place");
  expect([box.type, document.activeElement]).toEqual(["password", box]);

  await user.type(box, "x");
  await user.click(button("Cancel"));
  expect(document.activeElement).toBe(button("Give a new code"));
  await user.click(button("Give a new code"));
  expect(field("New code for the place").value).toBe("");

  vi.mocked(api.joinPlace).mockResolvedValue(joined(guest(), { renewed: true }));
  await user.type(field("New code for the place"), CODE);
  await user.click(button("Use the new code"));
  await screen.findByText("nntp2 has the new code.");
  expect(screen.queryByRole("dialog"), "it is no move").toBeNull();
  expect(api.joinPlace).toHaveBeenCalledExactlyOnceWith(CODE);
  expect(document.activeElement).toBe(button("Give a new code"));
  await expectForgotten();
  expect(api.publishProfile).not.toHaveBeenCalled();
});

test("a code for another place asks before it moves", async () => {
  const { user } = open(guest());
  await user.click(await screen.findByRole("button", { name: "Give a new code" }));
  const code = codeFor(SHARED.replace("phils", "others"));
  await user.type(field("New code for the place"), code);
  await user.click(button("Use the new code"));
  const dialog = () => within(screen.getByRole("dialog", { name: "Move to another place?" }));
  expect(dialog().getByText(SHARED.replace("phils", "others"))).toBeDefined();
  expect(dialog().getByText(/^A place that philLapsley shares/)).toBeDefined();
  await user.click(dialog().getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.joinPlace).not.toHaveBeenCalled();
  expect(field("New code for the place").value, "it stays until it is sent").toBe(code);

  await user.click(button("Use the new code"));
  vi.mocked(api.joinPlace).mockResolvedValue(joined(guest({ moving: { from: SHARED, told: false, stillThere: [] } })));
  await user.click(dialog().getByRole("button", { name: "Move and publish" }));
  expect(api.joinPlace).toHaveBeenCalledExactlyOnceWith(code);
  await waitFor(() => expect(api.publishProfile).toHaveBeenCalledOnce());
});

test("while Brian moves to a bucket of his own, the old place takes a new code, and the new one keeps its key", async () => {
  const { user } = open({ ...leaving });
  await user.click(await screen.findByRole("button", { name: "Give a new code for the old place" }));
  expect(screen.queryByRole("button", { name: "Give a new code" })).toBeNull();
  expect(screen.getByRole("form", { name: "Keep the key" }), "the sign-in of the new place").toBeDefined();
  vi.mocked(api.joinPlace).mockResolvedValue(joined(leaving, { renewed: true }));
  await user.type(field("New code for the place"), CODE);
  await user.click(button("Use the new code"));
  await screen.findByText("nntp2 has the new code.");
  expect(screen.queryByRole("dialog")).toBeNull();
  await expectForgotten();
  expect(api.publishProfile).not.toHaveBeenCalled();
});

test("while he moves from one shared place to another, one field takes both codes", async () => {
  open(guest({ moving: { from: SHARED.replace("phils", "others"), told: true, stillThere: [] } }));
  await screen.findByRole("button", { name: "Give a new code" });
  expect(screen.queryByRole("button", { name: /for the old place/ })).toBeNull();
});

test("whoever shares the place can be followed, and nothing is read before the user asks", async () => {
  const { user } = open(guest());
  await user.click(await screen.findByRole("button", { name: "Follow philLapsley" }));
  const dialog = within(screen.getByRole("dialog", { name: "Add connection" }));
  expect(dialog.getAllByDisplayValue("https://github.com/philLapsley/nntp2.git").length).toBeGreaterThan(0);
  expect([vi.mocked(api.find).mock.calls, vi.mocked(api.connect).mock.calls]).toEqual([[], []]);

  const list = connections([connection(PHIL, "philLapsley")]);
  vi.mocked(api.connect).mockResolvedValue(list);
  vi.mocked(api.connections).mockResolvedValue(list);
  await user.click(dialog.getByText("More options"));
  await user.click(dialog.getByRole("button", { name: "Add and publish" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(vi.mocked(api.connect).mock.lastCall![0]).toMatchObject({ key: PHIL });
  expect(screen.queryByRole("button", { name: "Follow philLapsley" })).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Where you publish" })));
});

test.each([
  ["they are a connection already", BY, connections([connection(PHIL, "phil")])],
  ["nobody knows who it is", "", connections()],
])("there is no offer to follow when %s", async (_, sharedBy, list) => {
  open(guest({ destination: { name: "phils.example.com", ...KEY, sharedBy } }), list);
  await screen.findByRole("button", { name: "Give a new code" });
  await waitFor(() => expect(api.connections).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: /^Follow/ })).toBeNull();
});
