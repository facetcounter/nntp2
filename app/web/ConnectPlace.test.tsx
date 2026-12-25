import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Check, ConnectedRepository } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { mutationCache } from "./operations.ts";
import { Place } from "./Place.tsx";
import { serve, show, status, unready } from "./testing.tsx";

vi.mock("./api.ts");

const VALUE = "Recognise-Me";
const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const region = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Region" });
const step = (name: string, result: Check["result"] = "ok"): Check => ({ name, result, detail: `${name}.` });
const connected = (more: Partial<ConnectedRepository>): ConnectedRepository => ({
  ...unready("no-repo"),
  signIn: "AWS",
  checks: [],
  ...more,
});

/** Nothing in the page or in what the query library holds has the value. */
async function expectForgotten(): Promise<void> {
  await waitFor(() =>
    expect(JSON.stringify(mutationCache.getAll().map((m) => m.state.variables ?? null))).not.toContain(VALUE),
  );
  expect(document.documentElement.outerHTML).not.toContain(VALUE);
  for (const input of document.querySelectorAll("input")) expect(input.value).not.toContain(VALUE);
}

/** The first step of setting up, with the host `name` chosen. */
async function setUp(name: string) {
  serve({ status: unready("no-repo") });
  vi.mocked(api.connectSteps).mockResolvedValue({ checks: [] });
  const { user } = show(<App />);
  await user.type(await screen.findByRole("textbox", { name: "Handle" }), "brianKantor");
  await user.click(screen.getByRole("radio", { name }));
  return user;
}

test("a profile that was found is used after one yes, and one that cannot be used says why", async () => {
  const user = await setUp("Amazon S3");
  expect(api.findSignIns, "nothing is looked at before the press").not.toHaveBeenCalled();
  vi.mocked(api.findSignIns).mockResolvedValue({
    found: [
      { signIn: "aws-profile:default", name: "default" },
      { signIn: "aws-profile:work", name: "work", problem: "it signs in as a role" },
    ],
  });
  await user.click(button("Look on this computer"));
  await user.click(await screen.findByRole("radio", { name: "The profile default" }));
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "The profile work" }).disabled).toBe(true);
  expect(screen.getByText("nntp2 cannot use it: it signs in as a role.")).toBeDefined();
  expect(screen.queryByLabelText("Secret for Amazon S3")).toBeNull();
  await user.type(region(), "eu-west-1");

  const request = { host: "aws", region: "eu-west-1", handle: "brianKantor", signIn: "aws-profile:default" };
  vi.mocked(api.connectAccount).mockResolvedValueOnce(
    connected({ signIn: "aws-profile:default", question: "It is on for every new bucket. Go on?" }),
  );
  await user.click(button("Connect"));
  expect(api.connectAccount).toHaveBeenLastCalledWith(request);
  const dialog = within(await screen.findByRole("dialog", { name: "Make a public bucket?" }));
  expect(dialog.getByText(/on for every new bucket/)).toBeDefined();
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.connectAccount).toHaveBeenCalledTimes(1);

  vi.mocked(api.connectAccount).mockResolvedValueOnce(connected({ question: "Go on?", signIn: "aws-profile:default" }));
  await user.click(button("Connect"));
  vi.mocked(api.connectAccount).mockResolvedValueOnce(connected({ stage: "no-key" }));
  await user.click(await screen.findByRole("button", { name: "Make it public" }));
  expect(api.connectAccount).toHaveBeenLastCalledWith({ ...request, confirm: true });
  expect(api.publishProfile, "there is no profile yet").not.toHaveBeenCalled();
});

test("each step shows as it is done, and after a refusal the boxes are empty and the reason shows", async () => {
  const user = await setUp("DigitalOcean Spaces");
  expect(screen.queryByRole("button", { name: "Look on this computer" })).toBeNull();
  expect([box("Secret for DigitalOcean Spaces").type, box("Secret for DigitalOcean Spaces").autocomplete]).toEqual([
    "password",
    "off",
  ]);
  await user.type(box("Key id for DigitalOcean Spaces"), `${VALUE}-id`);
  await user.type(box("Secret for DigitalOcean Spaces"), `${VALUE}-secret`);
  expect(button("Connect").disabled).toBe(true);
  await user.type(region(), "ams3");

  const answer = Promise.withResolvers<ConnectedRepository>();
  vi.mocked(api.connectAccount).mockReturnValue(answer.promise);
  vi.mocked(api.connectSteps).mockResolvedValue({ checks: [step("The host knows the sign-in")] });
  await user.click(button("Connect"));
  expect(api.connectAccount).toHaveBeenCalledExactlyOnceWith({
    host: "digitalocean",
    region: "ams3",
    handle: "brianKantor",
    keyId: `${VALUE}-id`,
    secret: `${VALUE}-secret`,
  });
  expect(await screen.findAllByTestId("check")).toHaveLength(1);
  vi.mocked(api.connectSteps).mockResolvedValue({
    checks: [step("The host knows the sign-in"), step("There is a bucket", "problem")],
  });
  await waitFor(() => expect(screen.getAllByTestId("check")).toHaveLength(2));
  const key = { name: "DIGITALOCEAN", lines: [], from: ".env" as const };
  vi.mocked(api.signIns).mockResolvedValue({ signIns: [key, { ...key, name: "AWS" }] });
  answer.reject(new Error("could not make the bucket"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/could not make the bucket/);
  // The key was kept before that, so the next try needs no paste.
  const kept = await screen.findByRole<HTMLInputElement>("radio", { name: "The key DIGITALOCEAN, which nntp2 has" });
  expect(kept.checked).toBe(true);
  expect(screen.queryByRole("radio", { name: /The key AWS/ })).toBeNull();
  await user.click(screen.getByRole("radio", { name: "A key that you paste" }));
  expect(box("Secret for DigitalOcean Spaces").value).toBe("");
  await expectForgotten();
});

test("a bucket that an earlier try left is named, also once the form is gone", async () => {
  const user = await setUp("DigitalOcean Spaces");
  await user.type(box("Key id for DigitalOcean Spaces"), "id");
  await user.type(box("Secret for DigitalOcean Spaces"), "secret");
  await user.type(region(), "ams3");
  // The next step of setting up, in place of the form.
  const next = { ...unready("no-key"), signIn: "DIGITALOCEAN", checks: [], unused: ["nntp2-briankantor-0a1b2c3d"] };
  vi.mocked(api.status).mockResolvedValue(unready("no-key"));
  vi.mocked(api.connectAccount).mockResolvedValue(next);
  await user.click(button("Connect"));
  await screen.findAllByRole("heading", { name: /key/i });
  expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  expect(screen.getByText(/nothing uses them.*nntp2-briankantor-0a1b2c3d/)).toBeDefined();
});

test("Phil moves to Gcore with one token, which nothing holds afterwards, and the profile is published", async () => {
  serve();
  const { user } = show(<Place status={status()} />);
  await user.click(await screen.findByText("Move to another place"));
  await user.click(screen.getByRole("radio", { name: "Gcore" }));
  expect(screen.queryByRole("button", { name: "Move and publish" }), "one button at most").toBeNull();
  await user.type(box("Token for Gcore"), VALUE);
  await user.type(region(), "s-ed1");
  vi.mocked(api.connectSteps).mockResolvedValue({ checks: [] });
  vi.mocked(api.connectAccount).mockResolvedValue({
    ...status(),
    signIn: "GCORE",
    checks: [],
    unused: ["nntp2-phil-0a1b2c3d"],
    moving: { from: "https://github.com/x/y.git", told: false, stillThere: [] },
  });
  await user.click(button("Connect, move and publish"));
  expect(api.connectAccount).toHaveBeenCalledExactlyOnceWith({ host: "gcore", region: "s-ed1", token: VALUE });
  await waitFor(() => expect(api.publishProfile).toHaveBeenCalledOnce());
  expect(screen.getByText(/Delete them there yourself: nntp2-phil-0a1b2c3d/)).toBeDefined();
  await expectForgotten();
});
