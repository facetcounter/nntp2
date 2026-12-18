import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Connections, Troubleshooting } from "../types.ts";
import { api } from "./api.ts";
import { ConnectionsPage } from "./ConnectionsPage.tsx";
import { BRIAN, connection, connections, ME, PHIL, serve, show } from "./testing.tsx";

vi.mock("./api.ts");

const brian = connection(BRIAN, "brian");
const phil = { ...connection(PHIL, "phil", { cloned: false }) };
delete phil.fetchedAt;

const good: Troubleshooting = {
  location: brian.connection.location,
  checks: [{ name: "Git is installed", result: "ok", detail: "git version 2" }],
};
const bad: Troubleshooting = {
  location: phil.connection.location,
  checks: [{ name: "The address can be read", result: "problem", detail: "Nothing there", fix: "Ask its owner." }],
};

async function open(list: Connections = connections([brian, phil])) {
  serve({ connections: list });
  const { user } = show(<ConnectionsPage />);
  await waitFor(() => expect(screen.queryAllByTestId("connection-entry").length).toBe(list.connections.length));
  return { user, entries: () => screen.queryAllByTestId("connection-entry").map((e) => within(e)) };
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

test("each connection has its name, address and last fetch, and no result until it is tested", async () => {
  const { entries } = await open(connections([brian, { ...phil, warnings: ["There is no copy."] }]));
  expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Your connections", "Add a connection"]);
  const [first, second] = entries();
  expect(first!.getByRole("rowheader").textContent.trim()).toBe("brian");
  expect(first!.getByText(brian.connection.location)).toBeDefined();
  expect(first!.getByRole("status").textContent).toBe("");
  expect(second!.getByText("Never")).toBeDefined();
  expect(second!.getByText("There is no copy.")).toBeDefined();
  expect(api.troubleshoot).not.toHaveBeenCalled();
});

test("the trust column has the step in short, and is empty when nothing was said or the text means nothing", async () => {
  const trusted = (c: typeof brian, trust: string) => ({ ...c, connection: { ...c.connection, trust } });
  const third = connection(ME, "third");
  await open(connections([trusted(brian, "5"), phil, trusted(third, "high")]));
  expect(screen.getByRole("columnheader", { name: "Trust" })).toBeDefined();
  const trust = screen.getAllByTestId("connection-entry").map((e) => within(e).getAllByRole("cell")[0]!.textContent);
  expect(trust).toEqual(["Long trusted", "", ""]);
});

test('"Test all" tests one at a time, and shows each result in its row', async () => {
  const { user, entries } = await open();
  const answers = [Promise.withResolvers<Troubleshooting>(), Promise.withResolvers<Troubleshooting>()];
  vi.mocked(api.troubleshoot).mockReturnValueOnce(answers[0]!.promise).mockReturnValueOnce(answers[1]!.promise);
  const said = () => entries().map((e) => e.getByRole("status").textContent);

  await user.click(button("Test all"));
  await waitFor(() => expect(said()).toEqual(["brian: Testing…", ""]));
  await user.click(button("Test all"));
  await user.click(button("Test phil"));
  expect(api.troubleshoot, "nothing else starts").toHaveBeenCalledExactlyOnceWith(BRIAN);

  answers[0]!.resolve(good);
  await waitFor(() => expect(said()).toEqual(["brian: Nothing stops a fetch.", "phil: Testing…"]));
  expect(api.troubleshoot).toHaveBeenLastCalledWith(PHIL);
  answers[1]!.resolve(bad);
  await waitFor(() => expect(said()).toEqual(["brian: Nothing stops a fetch.", "phil: Something stops a fetch."]));

  expect(entries()[0]!.queryByTestId("check"), "what is right is closed").toBeNull();
  expect(entries()[1]!.getByTestId("check").textContent, "and what is wrong is open").toContain("Ask its owner.");
  await user.click(button("Checks of brian"));
  expect(entries()[0]!.getByTestId("check").textContent).toContain("git version 2");
  await user.click(button("Checks of phil"));
  expect(entries()[1]!.queryByTestId("check")).toBeNull();
});

test('"Test" tests one, and opens its checks also when all is well', async () => {
  const { user, entries } = await open();
  vi.mocked(api.troubleshoot).mockResolvedValue(good);
  await user.click(button("Test brian"));
  expect(await entries()[0]!.findByTestId("check")).toBeDefined();
  expect(button("Checks of brian").getAttribute("aria-expanded")).toBe("true");
  expect(entries()[1]!.getByRole("status").textContent).toBe("");
});

test("a test that could not run says why in its row", async () => {
  const { user, entries } = await open();
  vi.mocked(api.troubleshoot).mockRejectedValue(new Error("the app has stopped"));
  await user.click(button("Test brian"));
  expect((await entries()[0]!.findByRole("alert")).textContent).toBe("the app has stopped");
});

test("removing one asks first, and then says what may remain", async () => {
  const { user, entries } = await open();
  vi.mocked(api.disconnect).mockResolvedValue(connections([phil]));
  vi.mocked(api.connections).mockResolvedValue(connections([phil]));
  await user.click(button("Remove brian"));
  const question = within(screen.getByRole("dialog", { name: "Remove brian from your connections?" }));
  expect(api.disconnect).not.toHaveBeenCalled();
  await user.click(question.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();

  await user.click(button("Remove brian"));
  await user.click(button("Remove and publish"));
  expect(api.disconnect).toHaveBeenCalledExactlyOnceWith(BRIAN);
  expect((await screen.findByText(/^Removed brian from your profile\./)).closest('[role="status"]')).not.toBeNull();
  expect(entries()).toHaveLength(1);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your connections" }));
});

test("the details are here too", async () => {
  const { user } = await open();
  await user.click(button("Details of brian"));
  expect(within(screen.getByRole("dialog", { name: "brian" })).getByText(BRIAN)).toBeDefined();
});

test("the form is empty again once someone is added or it is cleared, and has the focus above it", async () => {
  const { user } = await open(connections());
  const box = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Location" });
  const heading = screen.getByRole("heading", { name: "Add a connection" });
  await user.type(box(), "https://example.com/a");
  await user.click(button("Clear"));
  expect(box().value).toBe("");
  expect(document.activeElement).toBe(heading);

  const { location } = phil.connection;
  vi.mocked(api.find).mockResolvedValue({ found: [{ location, publicKey: PHIL }] });
  vi.mocked(api.connect).mockResolvedValue(connections([phil]));
  vi.mocked(api.connections).mockResolvedValue(connections([phil]));
  await user.type(box(), location);
  await user.click(button("Show their public key"));
  await user.click(await screen.findByRole("button", { name: "Add and publish" }));
  await waitFor(() => expect(box().value).toBe(""));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByTestId("connection-entry")).toBeDefined();
  expect(document.activeElement).toBe(heading);
});

test("connections that cannot be read are an error", async () => {
  serve();
  vi.mocked(api.connections).mockRejectedValue(new Error("the profile is bad"));
  show(<ConnectionsPage />);
  expect((await screen.findByRole("alert")).textContent).toBe("the profile is bad");
  expect(screen.queryByText(/^No connections/)).toBeNull();
});
