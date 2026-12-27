import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Destination, SignIn as Kept, Status } from "../types.ts";
import { api } from "./api.ts";
import { mutationCache } from "./operations.ts";
import { Operations } from "./Operations.tsx";
import { Place } from "./Place.tsx";
import { Setup } from "./Profile.tsx";
import { SignIn } from "./SignIn.tsx";
import { expectAccessible, serve, show, status } from "./testing.tsx";

vi.mock("./api.ts");

const TOKEN = "Recognise-Me#=1";
const HOST = { host: "codeberg.org" };
const token: Kept = { ...HOST, lines: ["NNTP2_HOST_TOKENS"], from: ".env" };
const key: Kept = { name: "S3", lines: ["NNTP2_S3_KEY_ID", "NNTP2_S3_SECRET"], from: ".env" };

const box = (label = "Token for codeberg.org") => screen.getByLabelText<HTMLInputElement>(label);
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

/** Nothing in the page or in what the query library holds has the value. */
async function expectForgotten(): Promise<void> {
  await waitFor(() =>
    expect(mutationCache.getAll().filter((m) => m.options.mutationKey?.[0] === "sign-ins")).toEqual([]),
  );
  expect(document.documentElement.outerHTML).not.toContain("Recognise-Me");
  for (const input of document.querySelectorAll("input")) expect(input.value).not.toContain("Recognise-Me");
  expect(JSON.stringify(localStorage)).not.toContain("Recognise-Me");
}

test("a token is sent once, the form closes, and nothing holds the token", async () => {
  serve();
  const { user } = show(
    <>
      <SignIn of={HOST} />
      <Operations />
    </>,
  );
  await screen.findByLabelText("Token for codeberg.org");
  expect([box().type, box().autocomplete]).toEqual(["password", "off"]);
  expect(button("Keep the token").disabled, "there is nothing to send").toBe(true);
  expect(screen.getByRole("link").getAttribute("href")).toBe("https://codeberg.org/user/settings/applications");
  expect(screen.getByText(/for every user that runs from this checkout/)).toBeDefined();

  const answer = Promise.withResolvers<{ signIns: Kept[] }>();
  vi.mocked(api.keepSignIn).mockReturnValue(answer.promise);
  await user.type(box(), `${TOKEN}{Enter}`);
  expect(api.keepSignIn).toHaveBeenCalledExactlyOnceWith({ ...HOST, token: TOKEN });
  expect(box().readOnly, "it cannot change while it is sent").toBe(true);
  vi.mocked(api.signIns).mockResolvedValue({ signIns: [token] });
  answer.resolve({ signIns: [token] });

  expect(await screen.findByText("There is a token for codeberg.org already.")).toBeDefined();
  expect(screen.getAllByText(/Kept the token for codeberg\.org\./).length, "beside it and in the list").toBe(2);
  expect(screen.queryByLabelText("Token for codeberg.org")).toBeNull();
  expect(document.activeElement).toBe(button("Change it"));
  await expectForgotten();
});

test("after a refusal the box is empty, the reason shows, and nothing holds the token", async () => {
  serve();
  const { user } = show(
    <>
      <SignIn of={HOST} />
      <Operations />
    </>,
  );
  await screen.findByLabelText("Token for codeberg.org");
  vi.mocked(api.keepSignIn).mockRejectedValue(new Error("NNTP2_HOST_TOKENS is set in the environment"));
  await user.type(box(), TOKEN);
  await user.click(button("Keep the token"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/NNTP2_HOST_TOKENS is set in the environment/);
  expect(box().value).toBe("");
  expect(document.activeElement).toBe(box());
  await expectForgotten();
});

test("one that is there is closed until the user changes it, and Cancel forgets what was typed", async () => {
  serve({ signIns: { signIns: [token] } });
  const { user } = show(<SignIn of={HOST} />);
  const change = await screen.findByRole("button", { name: "Change it" });
  expect(document.activeElement, "the focus stays where it was").toBe(document.body);
  await user.click(change);
  expect(document.activeElement).toBe(box());
  await user.type(box(), TOKEN);
  await user.click(button("Cancel"));
  expect(document.activeElement).toBe(button("Change it"));
  await user.click(button("Change it"));
  expect(box().value).toBe("");
  expect(api.keepSignIn).not.toHaveBeenCalled();
});

test("one from the environment names its lines, and has no box", async () => {
  serve({ signIns: { signIns: [{ ...key, from: "environment" }] } });
  show(<SignIn of={{ name: "S3" }} />);
  expect(await screen.findByText("NNTP2_S3_KEY_ID and NNTP2_S3_SECRET")).toBeDefined();
  expect(document.querySelector("input")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

test("a key has two boxes, and both are needed", async () => {
  serve({ signIns: { signIns: [token] } });
  const { user, container } = show(<SignIn of={{ name: "WORK" }} />);
  await user.type(await screen.findByLabelText("Key id"), "Recognise-Me-id");
  expect(button("Keep the key").disabled).toBe(true);
  await user.type(box("Secret"), TOKEN);
  expect(box("Key id").type).toBe("password");
  await expectAccessible(container);
  vi.mocked(api.keepSignIn).mockResolvedValue({ signIns: [token, { ...key, name: "WORK" }] });
  await user.click(button("Keep the key"));
  expect(api.keepSignIn).toHaveBeenCalledExactlyOnceWith({ name: "WORK", keyId: "Recognise-Me-id", secret: TOKEN });
  expect(await screen.findByText("Kept the key WORK.")).toBeDefined();
  await expectForgotten();
});

const nobody: Status = {
  stage: "no-repo",
  publishes: "on-demand",
  privateImageBytes: 500_000,
  meDir: "/me",
  keyFile: "/me/identity.key",
  shell: "sh",
};

test("in setup, a git repository of your own has a form for the host in its address, closed at first", async () => {
  serve({ status: nobody });
  const { user } = show(<Setup status={nobody} />);
  await user.click(screen.getByRole("radio", { name: "A git repository you made yourself" }));
  const details = screen.getByText("Sign in with a token").closest("details")!;
  expect(details.open).toBe(false);
  await user.click(screen.getByText("Sign in with a token"));
  expect(within(details).getByText(/Type the address of your repository first/)).toBeDefined();
  await user.type(screen.getByRole("textbox", { name: "Git URL" }), "https://git.example.org/phil/nntp2.git");
  await user.type(await within(details).findByLabelText("Token for git.example.org"), TOKEN);

  // What was typed for one host is not kept for another.
  await user.type(screen.getByRole("textbox", { name: /^Address to push to/ }), "git@codeberg.org:phil/nntp2.git");
  expect(within(details).getByLabelText<HTMLInputElement>("Token for codeberg.org").value).toBe("");
  expect(api.init).not.toHaveBeenCalled();
});

test("in setup, the key of a bucket is asked for, and that of a folder is not", async () => {
  serve({ status: nobody });
  const { user } = show(<Setup status={nobody} />);
  await user.click(screen.getByRole("radio", { name: "A bucket or a web server" }));
  await user.type(await screen.findByLabelText("Key id"), "id");
  await user.type(box("Secret"), `${TOKEN}`);
  vi.mocked(api.keepSignIn).mockResolvedValue({ signIns: [key] });
  await user.click(button("Keep the key"));
  expect(api.keepSignIn).toHaveBeenCalledExactlyOnceWith({ name: "S3", keyId: "id", secret: TOKEN });
  expect(api.init, "keeping a key sets nothing up").not.toHaveBeenCalled();
  expect(await screen.findByText("There is a key called S3 already.")).toBeDefined();
  await user.click(screen.getByRole("radio", { name: "A folder on this computer" }));
  expect(screen.queryByText("There is a key called S3 already.")).toBeNull();
});

test("what the server would refuse has no box, and says why", async () => {
  serve({ signIns: { signIns: [], fixed: ["NNTP2_HOST_TOKENS", "NNTP2_S3_SECRET"] } });
  const fixed = show(<SignIn of={HOST} />);
  expect(await screen.findByText(/There is no token for codeberg\.org\..*can be set only there/)).toBeDefined();
  expect(screen.getByText("NNTP2_HOST_TOKENS")).toBeDefined();
  expect(screen.queryByLabelText("Token for codeberg.org")).toBeNull();
  fixed.rerender(<SignIn of={{ name: "S3" }} />);
  expect(await screen.findByText("NNTP2_S3_SECRET")).toBeDefined();
  expect(screen.queryByLabelText("Secret")).toBeNull();
  fixed.unmount();

  serve({ signIns: { signIns: [], problem: "NNTP2_HOST_TOKENS in .env, in its entry 1: write each as x." } });
  const { rerender } = show(<SignIn of={HOST} />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/entry 1.*Mend that line by hand/);
  expect(screen.queryByLabelText("Token for codeberg.org")).toBeNull();
  rerender(<SignIn of={{ host: "github.com" }} />);
  expect(await screen.findByLabelText("Token for github.com"), "GitHub's is on a line of its own").toBeDefined();
});

test("what was typed or said for one place is gone when the user has moved to another", async () => {
  const github: Kept = { host: "github.com", lines: ["NNTP2_GITHUB_TOKEN"], from: ".env" };
  serve({ signIns: { signIns: [token, github, key] } });
  const { user, rerender } = show(<Place status={at({ signIn: "token", signInOf: HOST })} />);
  await user.click(await screen.findByRole("button", { name: "Change the token" }));
  await user.type(box(), TOKEN);
  rerender(<Place status={at({ signIn: "token", signInOf: { host: "github.com" } })} />);
  await user.click(await screen.findByRole("button", { name: "Change the token" }));
  expect(box("Token for github.com").value).toBe("");

  vi.mocked(api.keepSignIn).mockResolvedValue({ signIns: [token, github, key] });
  await user.type(box("Token for github.com"), `${TOKEN}{Enter}`);
  expect(await screen.findByText("Kept the token for github.com.")).toBeDefined();
  rerender(<Place status={at({ signIn: "key", signInOf: { name: "S3" } })} />);
  await user.click(await screen.findByRole("button", { name: "Change the key" }));
  expect(box("Key id").value).toBe("");
  expect(screen.queryByText(/^Kept/)).toBeNull();
});

const at = (change: Partial<Destination>): Status =>
  status({
    destination: { name: "x", publishesWith: "x", signIn: "git", signsInWith: "x", ...change },
  });

test("the card changes the token or the key of a place that signs in with one, and of no other", async () => {
  serve({ signIns: { signIns: [token, key] } });
  const { user, rerender } = show(<Place status={at({})} />);
  expect(api.signIns).not.toHaveBeenCalled();
  rerender(<Place status={at({ signIn: "token", signInOf: HOST })} />);
  expect(await screen.findByRole("button", { name: "Change the token" })).toBeDefined();
  rerender(<Place status={at({ signIn: "key", signInOf: { name: "S3" } })} />);
  await user.click(await screen.findByRole("button", { name: "Change the key" }));
  expect(box("Secret")).toBeDefined();

  await user.click(button("Cancel"));
  await user.click(screen.getByText("Move to another place"));
  await user.click(screen.getByRole("radio", { name: "A bucket or a web server" }));
  expect(await screen.findByRole("button", { name: "Change it" })).toBeDefined();
  expect(screen.getByText(/signs in with this key too/), "the old place still needs it").toBeDefined();
});
