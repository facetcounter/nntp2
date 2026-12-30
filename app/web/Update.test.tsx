import { useQueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { AppState } from "../types.ts";
import { api } from "./api.ts";
import { checkQuietly } from "./queries.ts";
import { reload } from "./reload.ts";
import { appState, MONDAY, outdated, serve, server, show, TUESDAY, isBusy } from "./testing.tsx";
import { Update } from "./Update.tsx";

vi.mock("./api.ts");
vi.mock("./reload.ts");

async function open(app: AppState, running = server()) {
  serve({ app, server: running });
  const { user } = show(<Update />);
  const box = await screen.findByRole("region", { name: "Version" });
  return { user, box, said: () => within(box).getByRole("status").textContent };
}
const press = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

test("with nothing new it says which version this is and how old, and looks when asked", async () => {
  const { user, box, said } = await open(appState({ blocked: "This copy is on the branch try-1." }));
  expect(said()).toBe(`Version 1.2.3, ${new Date(MONDAY).toLocaleDateString()}.`);
  expect(box.textContent, "there is nothing to be kept from").not.toContain("try-1");

  vi.mocked(api.checkApp).mockRejectedValueOnce(new Error("no answer"));
  await user.click(press("Check for updates"));
  expect((await screen.findByRole("alert")).textContent).toBe("no answer");

  vi.mocked(api.checkApp).mockResolvedValueOnce(appState());
  await user.click(press("Check for updates"));
  await waitFor(() => expect(said()).toContain("This is the newest version."));
  expect(screen.queryByRole("alert")).toBeNull();

  vi.mocked(api.checkApp).mockResolvedValue(outdated());
  await user.click(press("Check for updates"));
  await waitFor(() => expect(said()).toBe("A new version of nntp2 is available"));
});

test("a copy that does not follow main is offered nothing, and says why when asked", async () => {
  const blocked = "This copy is on the branch try-1.";
  const { user, said } = await open(outdated({ blocked, apart: true, branch: "try-1" }));
  expect(said()).toMatch(/^Version 1\.2\.3 on try-1, /);
  expect(screen.queryByRole("button", { name: "How to update" })).toBeNull();
  vi.mocked(api.checkApp).mockResolvedValue(outdated({ blocked, apart: true }));
  await user.click(press("Check for updates"));
  await waitFor(() => expect(said()).toContain(blocked));
  expect(said()).not.toContain("newest version");
});

test("it shows what is new before it updates, waits for the new server, and loads the page again", async () => {
  const { user, said } = await open(outdated());
  await user.click(press("Update"));
  const dialog = screen.getByRole("dialog", { name: "Update nntp2" });
  expect(dialog.textContent).toContain("There are 2 changes:");
  // As plain text: someone else wrote it.
  expect(
    within(dialog)
      .getAllByRole("listitem")
      .map((li) => li.textContent),
  ).toEqual(["Show <b>polls</b>", "Fix the feed"]);
  for (const words of [outdated().origin!, "Your content is not touched", "have not posted is lost"]) {
    expect(dialog.textContent).toContain(words);
  }
  expect(press("Cancel").hasAttribute("autofocus")).toBe(true);
  expect(api.updateApp).not.toHaveBeenCalled();

  const answer = Promise.withResolvers<AppState>();
  vi.mocked(api.updateApp).mockReturnValue(answer.promise);
  await user.click(press("Update now"));
  expect(isBusy(press("Updating…"))).toBe(true);
  expect(api.updateApp).toHaveBeenCalledWith(outdated().target);
  answer.resolve(outdated());
  await waitFor(() => expect(said()).toBe("Restarting…"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.activeElement?.textContent, "its button is gone").toBe("Restarting…");
  expect(reload).not.toHaveBeenCalled();
  vi.mocked(api.server).mockResolvedValue(server({ startedAt: TUESDAY }));
  await waitFor(() => expect(reload).toHaveBeenCalled(), { timeout: 3000 });
});

test("a version that is found while the dialog is open is not in it, and is not what is installed", async () => {
  // A fetch on a timer looks for one on the side.
  function LooksOnTheSide() {
    const client = useQueryClient();
    return <button onClick={() => void checkQuietly(client)}>Look</button>;
  }
  serve({ app: outdated() });
  const { user } = show(
    <>
      <Update />
      <LooksOnTheSide />
    </>,
  );
  await user.click(await screen.findByRole("button", { name: "Update" }));
  const dialog = within(screen.getByRole("dialog", { name: "Update nntp2" }));
  expect(dialog.queryByText(/Something newer/)).toBeNull();
  const newer = { commit: "4".repeat(40), subject: "Read the key", date: TUESDAY };
  const now = outdated({ target: newer.commit, updates: [newer, ...outdated().updates] });
  for (const read of [api.checkApp, api.app]) vi.mocked(read).mockResolvedValue(now);
  await user.click(press("Look"));
  expect(await dialog.findByText(/^Something newer has come out/)).toBeDefined();
  expect(dialog.getAllByRole("listitem")).toHaveLength(2);
  vi.mocked(api.updateApp).mockClear().mockRejectedValue(new Error("there is another new version"));
  await user.click(press("Update now"));
  expect(api.updateApp).toHaveBeenCalledExactlyOnceWith(outdated().target);

  await user.click(press("Cancel"));
  await user.click(press("Update"));
  expect(within(screen.getByRole("dialog")).getAllByRole("listitem")[0]!.textContent).toBe("Read the key");
});

test("an update that fails says why in the dialog, and under the button once that is closed", async () => {
  const { user } = await open(outdated());
  vi.mocked(api.updateApp).mockRejectedValue(new Error("could not install"));
  await user.click(press("Update"));
  await user.click(press("Update now"));
  const dialog = screen.getByRole("dialog");
  expect((await within(dialog).findByRole("alert")).textContent).toBe("could not install");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  await user.click(press("Cancel"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("alert").textContent).toBe("could not install");
  expect(press("Update").disabled).toBe(false);
});

test("when the app cannot do it, it says why and what to run, and has no button that updates", async () => {
  const commands = ["cd /home/facet/nntp2", "git pull --ff-only"];
  const { user } = await open(outdated({ blocked: "The new version needs other tools.", commands }));
  await user.click(press("How to update"));
  const dialog = screen.getByRole("dialog", { name: "How to update nntp2" });
  expect(dialog.textContent).toContain("The new version needs other tools.");
  expect(dialog.querySelector("pre")!.textContent).toBe("cd /home/facet/nntp2 &&\ngit pull --ff-only");
  expect(screen.queryByRole("button", { name: "Update now" })).toBeNull();
  await user.click(press("Close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("when the code changed under the app, a restart is offered before an update, and loads the page again", async () => {
  const { user, said } = await open(outdated(), server({ stale: true }));
  await waitFor(() => expect(said()).toContain("nntp2 has changed since this app started"));
  expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
  await user.click(press("Restart"));
  const dialog = screen.getByRole("dialog", { name: "Restart nntp2" });
  expect(dialog.textContent).toContain("have not posted is lost");
  expect(press("Cancel").hasAttribute("autofocus")).toBe(true);
  expect(api.restart).not.toHaveBeenCalled();

  vi.mocked(api.restart).mockRejectedValueOnce(new Error("could not install"));
  await user.click(press("Restart now"));
  expect((await within(dialog).findByRole("alert")).textContent).toBe("could not install");

  vi.mocked(api.restart).mockResolvedValue(server({ stale: true }));
  await user.click(press("Restart now"));
  await waitFor(() => expect(said()).toBe("Restarting…"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(reload).not.toHaveBeenCalled();
  vi.mocked(api.server).mockResolvedValue(server({ startedAt: TUESDAY }));
  await waitFor(() => expect(reload).toHaveBeenCalled(), { timeout: 3000 });
  expect(api.updateApp).not.toHaveBeenCalled();
});

test("code that changes while the update dialog is open does not turn it into another question", async () => {
  function ReadsTheServer() {
    const client = useQueryClient();
    return <button onClick={() => void client.invalidateQueries({ queryKey: ["server"] })}>Read</button>;
  }
  serve({ app: outdated() });
  const { user } = show(
    <>
      <Update />
      <ReadsTheServer />
    </>,
  );
  await user.click(await screen.findByRole("button", { name: "Update" }));
  vi.mocked(api.server).mockResolvedValue(server({ stale: true }));
  await user.click(press("Read"));
  expect(await screen.findByText("nntp2 has changed since this app started")).toBeDefined();
  expect(screen.getAllByRole("dialog")).toEqual([screen.getByRole("dialog", { name: "Update nntp2" })]);
  expect(screen.queryByRole("button", { name: "Restart now" })).toBeNull();
  await user.click(press("Cancel"));
  await user.click(press("Restart"));
  expect(screen.getByRole("dialog", { name: "Restart nntp2" })).toBeDefined();
});

test("when the app cannot restart itself, it says why and what to run", async () => {
  const blocked = { why: "The code needs other tools now.", commands: ["cd /home/facet/nntp2", "npm start"] };
  const { user } = await open(appState(), server({ stale: true, blocked }));
  await user.click(await screen.findByRole("button", { name: "How to restart" }));
  const dialog = screen.getByRole("dialog", { name: "How to restart nntp2" });
  expect(dialog.textContent).toContain(blocked.why);
  expect(dialog.querySelector("pre")!.textContent).toBe("cd /home/facet/nntp2 &&\nnpm start");
  expect(screen.queryByRole("button", { name: "Restart now" })).toBeNull();
});
