import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ConnectionView } from "../types.ts";
import { api } from "./api.ts";
import { ConnectionsBar } from "./Connections.tsx";
import { ConnectionsPage } from "./ConnectionsPage.tsx";
import { Moved } from "./Follow.tsx";
import { FetchBar } from "./Fetch.tsx";
import { BRIAN, connection, connections, PHIL, serve, show, tick, TUESDAY, filterOf } from "./testing.tsx";
import { seeConnection } from "./usePage.ts";

vi.mock("./api.ts");

const NEW = "https://codeberg.org/phil/nntp2.git";
const QUESTION = "This is signed by phil, but phil does not say they publish here. Read them here anyway?";
const brian = connection(BRIAN, "brian");
const phil = connection(PHIL, "phil");
const moved = connection(PHIL, "phil", { moved: NEW });

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const filter = filterOf();
/** Answers a move with Phil read at the new address, or with a question. */
const answer = (question?: string) => {
  const list = connections([brian, question === undefined ? phil : moved]);
  vi.mocked(api.moveConnection).mockResolvedValueOnce(
    question === undefined
      ? { ...list, changed: { name: "phil", publicKey: PHIL, from: "old", to: NEW } }
      : { ...list, question },
  );
  vi.mocked(api.connections).mockResolvedValue(list);
};

test("the bar at the side marks whoever waits for the user, and nobody else", async () => {
  const marks = async (...list: ConnectionView[]) => {
    serve({ connections: connections(list) });
    const { unmount } = show(<ConnectionsBar filter={filter} />);
    await screen.findAllByTestId("connection-row");
    const found = screen.queryAllByRole("link", { name: /see what to do/ });
    const said = found.map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")]);
    unmount();
    return said;
  };
  expect(await marks(brian, phil)).toEqual([]);
  expect(await marks(brian, moved)).toEqual([["phil has moved: see what to do", seeConnection(PHIL)]]);
  expect(await marks({ ...brian, unreachable: true }, { ...phil, cloned: false })).toEqual([
    ["brian could not be reached: see what to do", seeConnection(BRIAN)],
    ["phil has not been fetched: see what to do", seeConnection(PHIL)],
  ]);
});

test("the mark leads to their row, and starts no test", async () => {
  serve({ connections: connections([brian, moved]) });
  location.hash = seeConnection(PHIL);
  show(<ConnectionsPage />);
  await waitFor(() => expect(document.activeElement?.textContent.trim()).toBe("phil"));
  expect(location.hash).toBe("#/connections");
  expect(api.troubleshoot).not.toHaveBeenCalled();
});

test('"Read them there" follows someone, and publishes the profile', async () => {
  serve({ connections: connections([brian, moved]) });
  const { user } = show(<ConnectionsPage />);
  const offer = within(await screen.findByTestId("follow"));
  expect(offer.getByText(NEW)).toBeDefined();
  expect(api.moveConnection, "nothing is read before the press").not.toHaveBeenCalled();

  answer();
  await user.click(button("Read them there: phil"));
  expect(api.moveConnection).toHaveBeenCalledExactlyOnceWith({ name: PHIL, confirm: false });
  await waitFor(() => expect(screen.queryByTestId("follow")).toBeNull());
  expect(api.publishProfile).toHaveBeenCalledOnce();
  expect(document.activeElement?.textContent.trim()).toBe("phil");
});

test('"Try there" asks when they do not name the address, and publishes nothing until the yes', async () => {
  serve({ connections: connections([brian, phil]) });
  const elsewhere = [{ publicKey: BRIAN, name: "brian", location: NEW }];
  const failed = { ...phil, unreachable: true as const, elsewhere, warnings: ["gone"] };
  vi.mocked(api.refresh).mockResolvedValue(connections([brian, failed]));
  const { user } = show(
    <>
      <FetchBar />
      <ConnectionsPage />
    </>,
  );
  await screen.findAllByTestId("connection-entry");
  expect(screen.queryByTestId("follow")).toBeNull();
  await user.click(button("Fetch"));
  await screen.findByRole("button", { name: `Try there: phil at ${NEW}` });

  answer(QUESTION);
  await user.click(button(/^Try there/));
  const dialog = within(await screen.findByRole("dialog", { name: "Read phil there?" }));
  expect(dialog.getByText(QUESTION)).toBeDefined();
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.publishProfile).not.toHaveBeenCalled();

  answer(QUESTION);
  await user.click(button(/^Try there/));
  await screen.findByRole("dialog");
  answer();
  await user.click(button("Read them there and publish"));
  expect(api.moveConnection).toHaveBeenLastCalledWith({ name: PHIL, location: NEW, confirm: true });
  await waitFor(() => expect(api.publishProfile).toHaveBeenCalledOnce());
});

test("an address that they sent goes in the details, where an error and the question show too", async () => {
  serve({ connections: connections([phil]) });
  const { user } = show(<ConnectionsPage />);
  await user.click(await screen.findByRole("button", { name: "Details of phil" }));
  await user.click(screen.getByText("Their address changed"));
  const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Their new address" });
  await user.type(box, ` ${NEW} `);

  vi.mocked(api.moveConnection).mockRejectedValueOnce(new Error("what is there is older"));
  await user.click(button("Read them there and publish"));
  expect((await screen.findByRole("alert")).textContent).toBe("what is there is older");
  expect(box.value, "what was typed stays").toContain(NEW);

  answer(QUESTION);
  await user.click(button("Read them there and publish"));
  await screen.findByText(QUESTION);
  answer();
  await user.click(button("Yes, read them there"));
  expect(api.moveConnection).toHaveBeenLastCalledWith({ name: PHIL, location: NEW, confirm: true });
  await screen.findByText("You read them at the new address now.");
  expect(box.value).toBe("");
});

/** The line where the app draws it, in a page that can have the focus. */
const Page = () => (
  <main tabIndex={-1}>
    <Moved />
  </main>
);

test('the line over the feed goes with "Not now", and is back once another has moved', async () => {
  serve({ connections: connections([brian, moved]) });
  const first = show(<Page />);
  expect(within(await screen.findByTestId("moved")).getByText(/^phil has moved, and will stop/)).toBeDefined();
  await first.user.click(button("Not now"));
  expect(screen.queryByTestId("moved")).toBeNull();
  first.unmount();

  const again = show(<Page />);
  await waitFor(() => expect(api.connections).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId("moved"), "a reload does not bring it back").toBeNull();
  again.unmount();

  serve({ connections: connections([brian, { ...moved, fetchedAt: TUESDAY }]) });
  const fetched = show(<Page />);
  await waitFor(() => expect(api.connections).toHaveBeenCalledTimes(3));
  await tick();
  expect(screen.queryByTestId("moved"), "nor does a fetch").toBeNull();
  fetched.unmount();

  serve({ connections: connections([{ ...brian, moved: "https://example.com/b" }, moved]) });
  const both = show(<Page />);
  expect((await screen.findByTestId("moved")).textContent).toMatch(/^brian and phil have moved/);
  both.unmount();

  localStorage.clear();
  serve({ connections: connections([brian, moved]) });
  const { user } = show(<Page />);
  await screen.findByTestId("moved");
  answer();
  await user.click(button("Read them there"));
  await waitFor(() => expect(screen.queryByTestId("moved")).toBeNull());
});

test("several people who moved share one line, which leads to the page of connections", async () => {
  serve({ connections: connections([{ ...brian, moved: "https://example.com/b" }, moved]) });
  show(<Page />);
  expect(await screen.findByText(/^brian and phil have moved/)).toBeDefined();
  expect(screen.getByRole("link", { name: "See where" }).getAttribute("href")).toBe("#/connections");
  expect(screen.queryByRole("button", { name: "Read them there" })).toBeNull();
});
