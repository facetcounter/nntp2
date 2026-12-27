import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Destination, SignIn as Kept, Status } from "../types.ts";
import { api } from "./api.ts";
import { Place } from "./Place.tsx";
import { Setup } from "./Profile.tsx";
import { expectAccessible, serve, show, status } from "./testing.tsx";

vi.mock("./api.ts");

const noRepo: Status = {
  stage: "no-repo",
  publishes: "on-demand",
  privateImageBytes: 500_000,
  meDir: "/me",
  keyFile: "/me/key",
  shell: "sh",
};
const kept: Kept = { firebase: "FIREBASE", lines: ["NNTP2_FIREBASE_KEY_FILE"], from: ".env" };
const radio = (name: string) => screen.findByRole("radio", { name });

test("Firebase Hosting asks for the path of the key file, in a box that shows it", async () => {
  serve();
  const { user, container } = show(<Setup status={noRepo} />);
  await user.click(await radio("Firebase Hosting"));
  const box = await screen.findByRole<HTMLInputElement>("textbox", { name: "Path of the key file" });
  expect(box.type).toBe("text");
  vi.mocked(api.keepSignIn).mockRejectedValue(new Error("that is not the key file of a service account"));
  await user.type(box, "/keys/a.json");
  await user.click(screen.getByRole("button", { name: "Use this key file" }));
  expect(api.keepSignIn).toHaveBeenCalledExactlyOnceWith({ firebase: "FIREBASE", keyFile: "/keys/a.json" });
  expect((await screen.findByRole("alert")).textContent).toContain("not the key file");
  await expectAccessible(container);

  vi.mocked(api.keepSignIn).mockResolvedValue({ signIns: [kept] });
  await user.type(box, "/keys/b.json{Enter}");
  expect(await screen.findByText("There is a key file for Firebase Hosting already.")).toBeDefined();
  vi.mocked(api.init).mockRejectedValue(new Error("the project has no site yet"));
  await user.click(screen.getByRole("button", { name: "Set up" }));
  expect(api.init).toHaveBeenCalledExactlyOnceWith({ firebase: true });
  expect((await screen.findByRole("alert")).textContent).toContain("no site yet");
});

test("the card names the host and changes its key file, and a move does not offer it again", async () => {
  serve();
  const destination: Destination = {
    name: "Firebase Hosting",
    publishesWith: "an upload of the whole site, to a.web.app at Firebase Hosting",
    signIn: "key",
    signsInWith: "a key file, whose path is in .env",
    signInOf: { firebase: "FIREBASE" },
  };
  vi.mocked(api.signIns).mockResolvedValue({ signIns: [kept] });
  const { user } = show(<Place status={{ ...status(), location: "files+https://a.web.app/", destination }} />);
  expect(await screen.findByRole("button", { name: "Change the key file" })).toBeDefined();
  expect(screen.getByText(/to a\.web\.app at Firebase Hosting/)).toBeDefined();
  await user.click(screen.getByText("Move to another place"));
  expect(screen.queryByRole("radio", { name: "Firebase Hosting" })).toBeNull();
});

test("a move to Firebase Hosting asks for the key file and for no address", async () => {
  serve();
  const { user } = show(<Place status={status()} />);
  await user.click(screen.getByText("Move to another place"));
  await user.click(await radio("Firebase Hosting"));
  expect(await screen.findByLabelText("Path of the key file")).toBeDefined();
  vi.mocked(api.moveRepository).mockReturnValue(new Promise(() => undefined));
  await user.click(screen.getByRole("button", { name: "Move and publish" }));
  expect(api.moveRepository).toHaveBeenCalledExactlyOnceWith({ firebase: true });
});
