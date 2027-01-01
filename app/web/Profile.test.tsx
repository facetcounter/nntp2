import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { PROFILE_PUBLIC } from "../../src/privacy.ts";
import type { CreatedRepository, PublishState, Status } from "../types.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { handleIn, Profile, repositoryName, Setup } from "./Profile.tsx";
import { BRIAN, ME, PHIL, serve, show, status, unready, isBusy } from "./testing.tsx";

vi.mock("./api.ts");

test("a repository is named after a handle, and the handle is found in its address", () => {
  for (const handle of ["brianKantor", "a.b_c-nntp2", "x"]) {
    const name = repositoryName(handle);
    for (const location of [`git@github.com:someone/${name}.git`, `https://example.com/${name}`, `/tmp/${name}/`]) {
      expect(handleIn(location), location).toBe(handle);
    }
  }
  for (const other of [undefined, "", "https://example.com/blog.git", "https://example.com/-nntp2.git"]) {
    expect(handleIn(other), String(other)).toBeUndefined();
  }
});

describe("setting up", () => {
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
  const step = (container: HTMLElement) => container.querySelector('[aria-current="step"]')!.textContent;

  test("without a repository, it asks for a handle, and makes one named after it", async () => {
    serve({ status: unready("no-repo") });
    const { user, container } = show(<Setup status={unready("no-repo")} />);
    expect(step(container)).toBe("Handle and repository");
    const make = screen.getByRole("button", { name: "Make my repository" });
    expect(screen.getByText("<handle>-nntp2")).toBeDefined();

    await user.type(screen.getByLabelText("Handle"), "brian kantor");
    await user.click(make);
    expect(api.createRepository, "a handle has no spaces in it").not.toHaveBeenCalled();

    vi.mocked(api.createRepository).mockRejectedValue(new Error("not signed in to GitHub"));
    await user.clear(screen.getByLabelText("Handle"));
    await user.type(screen.getByLabelText("Handle"), "brianKantor ");
    expect(screen.getByText("brianKantor-nntp2"), "it says what it will make").toBeDefined();
    await user.click(make);
    expect(api.createRepository).toHaveBeenCalledExactlyOnceWith({ name: "brianKantor-nntp2", host: "github.com" });
    expect((await screen.findByRole("alert")).textContent).toBe("not signed in to GitHub");
  });

  test("a repository that the user made can be cloned instead", async () => {
    serve({ status: unready("no-repo") });
    const { user, container } = show(<Setup status={unready("no-repo")} />);
    expect(screen.queryByRole("button", { name: "Clone" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "A git repository you made yourself" }));
    expect(screen.queryByRole("button", { name: "Make my repository" })).toBeNull();
    expect(container.querySelector("pre")!.textContent, "the command starts where it has to run").toBe(
      "cd /home/facet/nntp2 &&\ngit clone <git URL> me",
    );

    vi.mocked(api.init).mockRejectedValue(new Error("no such repository"));
    await user.type(screen.getByLabelText("Git URL"), "https://example.com/me.git");
    await user.click(screen.getByRole("button", { name: "Clone" }));
    expect(api.init).toHaveBeenCalledWith({ location: "https://example.com/me.git" });
    expect((await screen.findByRole("alert")).textContent).toBe("no such repository");

    await user.type(screen.getByRole("textbox", { name: /^Address to push to/ }), "git@example.com:me.git");
    await user.click(screen.getByRole("button", { name: "Clone" }));
    expect(api.init).toHaveBeenLastCalledWith({
      location: "https://example.com/me.git",
      push: "git@example.com:me.git",
    });
  });

  test("one question asks where posts are kept, and another answer keeps what was typed", async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<Setup status={unready("no-repo")} />);
    const question = within(screen.getByRole("group", { name: "Where should your posts be kept?" }));
    const answer = (name: string) => question.getByRole<HTMLInputElement>("radio", { name });
    expect(question.getAllByRole("radio").map((r) => r.parentElement?.textContent)).toEqual([
      "GitHub",
      "Codeberg",
      "A git repository you made yourself",
      "A bucket or a web server",
      "A web server, with SFTP",
      "Firebase Hosting",
      "Amazon S3",
      "Gcore",
      "DigitalOcean Spaces",
      "I have a code from someone",
    ]);
    expect(answer("GitHub").checked).toBe(true);
    const handle = screen.getByRole<HTMLInputElement>("textbox", { name: "Handle" });
    await user.type(handle, "brianKantor");

    await user.click(answer("A git repository you made yourself"));
    expect(handle.value).toBe("brianKantor");
    await user.type(screen.getByRole("textbox", { name: "Git URL" }), "https://example.com/me.git");
    vi.mocked(api.init).mockRejectedValue(new Error("no such repository"));
    await user.type(handle, "{Enter}");
    expect(api.init, "Enter in the handle sends the answer that is chosen").toHaveBeenCalledExactlyOnceWith({
      location: "https://example.com/me.git",
    });
    expect(api.createRepository).not.toHaveBeenCalled();

    await user.click(answer("GitHub"));
    expect(screen.queryByRole("textbox", { name: "Git URL" })).toBeNull();
    vi.mocked(api.createRepository).mockRejectedValue(new Error("not signed in to GitHub"));
    await user.click(screen.getByRole("button", { name: "Make my repository" }));
    expect(api.createRepository).toHaveBeenCalledExactlyOnceWith({ name: "brianKantor-nntp2", host: "github.com" });
    await user.click(answer("A git repository you made yourself"));
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Git URL" }).value).toBe("https://example.com/me.git");
  });

  test("Codeberg makes the repository there, and asks for a token first", async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<Setup status={unready("no-repo")} />);
    await user.type(screen.getByRole("textbox", { name: "Handle" }), "philLapsley");
    await user.click(screen.getByRole("radio", { name: "Codeberg" }));
    expect(await screen.findByLabelText("Token for codeberg.org")).toBeDefined();
    vi.mocked(api.createRepository).mockRejectedValue(new Error("there is no token for codeberg.org"));
    await user.click(screen.getByRole("button", { name: "Make my repository" }));
    expect(api.createRepository).toHaveBeenCalledExactlyOnceWith({ name: "philLapsley-nntp2", host: "codeberg.org" });
    expect((await screen.findByRole("alert")).textContent).toBe("there is no token for codeberg.org");
  });

  test("the handle typed first is there when the profile is made, whatever the repository is called", async () => {
    serve({ status: unready("no-repo") });
    const { user, rerender } = show(<Setup status={unready("no-repo")} />);
    await user.type(screen.getByLabelText("Handle"), "brianKantor");
    rerender(<Setup status={unready("no-key")} />);
    rerender(<Setup status={{ ...unready("no-profile"), location: "https://example.com/blog.git" }} />);
    expect(screen.getByLabelText<HTMLInputElement>("Handle").value).toBe("brianKantor");
  });

  test("a bucket or a folder can be set up instead, with the same form", async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<Setup status={unready("no-repo")} />);
    await user.click(screen.getByRole("radio", { name: "A bucket or a web server" }));
    const type = (label: string, text: string) => user.type(screen.getByRole("textbox", { name: label }), text);
    await type("Address people read you at", "files+https://pub.example.com/ ");
    await type("Endpoint", "https://s3.example.com");
    await type("Region", "auto");
    await type("Bucket", "posts");
    vi.mocked(api.init).mockRejectedValue(new Error("the sign-in for the bucket is missing"));
    await user.click(screen.getByRole("button", { name: "Set up" }));
    expect(api.init).toHaveBeenLastCalledWith({
      location: "files+https://pub.example.com/",
      endpoint: "https://s3.example.com",
      region: "auto",
      bucket: "posts",
    });
    expect((await screen.findByRole("alert")).textContent).toBe("the sign-in for the bucket is missing");

    await user.click(screen.getByRole("radio", { name: "A folder on this computer" }));
    await type("Folder", "/srv/www/nntp2");
    await user.click(screen.getByRole("button", { name: "Set up" }));
    expect(api.init).toHaveBeenLastCalledWith({
      location: "files+https://pub.example.com/",
      directory: "/srv/www/nntp2",
    });
  });

  test("a web server with SFTP can be set up, and the page never asks for a password", async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<Setup status={unready("no-repo")} />);
    await user.click(screen.getByRole("radio", { name: "A web server, with SFTP" }));
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    const type = (label: string, text: string) => user.type(screen.getByRole("textbox", { name: label }), text);
    await type("Address people read you at", "files+https://brian.example.com/nntp2/");
    await type("Host", "ssh.example.com ");
    await type("User", "brianKantor");
    await type("Folder on the server", "brian.example.com/nntp2");
    await user.click(screen.getByRole("button", { name: "Set up" }));
    expect(api.init).toHaveBeenLastCalledWith({
      location: "files+https://brian.example.com/nntp2/",
      host: "ssh.example.com",
      user: "brianKantor",
      folder: "brian.example.com/nntp2",
    });
    await type("Port (optional)", "2222");
    await user.click(screen.getByRole("button", { name: "Set up" }));
    expect(api.init).toHaveBeenLastCalledWith(expect.objectContaining({ port: "2222" }));
  });

  test("without a key, it offers a new one or says where to copy one", async () => {
    serve({ status: unready("no-key") });
    const { user, container } = show(<Setup status={unready("no-key")} />);
    expect(step(container)).toBe("Key");
    expect(container.querySelector("pre")!.textContent).toBe(
      "cd /home/facet/keys &&\ncp <your backup> nntp2.key &&\nchmod 600 nntp2.key",
    );
    expect(screen.queryByRole("textbox"), "a key is never typed into the page").toBeNull();

    const answer = Promise.withResolvers<Status>();
    vi.mocked(api.keygen).mockReturnValue(answer.promise);
    await user.click(screen.getByRole("button", { name: "Create a new identity" }));
    expect(isBusy(screen.getByRole("button", { name: "Making it…" }))).toBe(true);
    expect(api.keygen).toHaveBeenCalledTimes(1);
    answer.resolve(unready("no-profile"));
    expect(await screen.findByRole("button", { name: "Create a new identity" })).toBeDefined();
  });

  test("a repository cannot be made twice", async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<Setup status={unready("no-repo")} />);
    const answer = Promise.withResolvers<CreatedRepository>();
    vi.mocked(api.createRepository).mockReturnValue(answer.promise);
    await user.type(screen.getByLabelText("Handle"), "brianKantor");
    await user.click(screen.getByRole("button", { name: "Make my repository" }));
    expect(isBusy(button("Making it…"))).toBe(true);
    answer.reject(new Error("no network"));
    await waitFor(() => expect(isBusy(button("Make my repository"))).toBe(false));
  });

  test.each([
    ["A git repository you made yourself", { "Git URL": "https://example.com/me.git" }, "Clone", "Cloning…"],
    [
      "A bucket or a web server",
      { "Address people read you at": "files+https://pub.example.com/", Folder: "/srv/www/nntp2" },
      "Set up",
      "Setting up…",
    ],
  ])("%s cannot be set up twice", async (place, boxes, start, running) => {
    serve({ status: unready("no-repo") });
    const { user } = show(<Setup status={unready("no-repo")} />);
    const answer = Promise.withResolvers<Status>();
    vi.mocked(api.init).mockReturnValue(answer.promise);
    await user.click(screen.getByRole("radio", { name: place }));
    if ("Folder" in boxes) await user.click(screen.getByRole("radio", { name: "A folder on this computer" }));
    for (const [name, text] of Object.entries(boxes)) await user.type(screen.getByRole("textbox", { name }), text);
    await user.click(button(start));
    expect(isBusy(button(running))).toBe(true);
    answer.reject(new Error("no network"));
    await waitFor(() => expect(isBusy(button(start))).toBe(false));
  });

  /** What `repository create` gives when the repository holds an identity. */
  const asks = (existing: CreatedRepository["existing"] & {}): CreatedRepository => ({
    ...unready("no-repo"),
    created: false,
    host: "GitHub",
    question: "Continue as this identity?",
    existing,
  });
  const askedFor = async (existing: CreatedRepository["existing"] & {}) => {
    serve({ status: unready("no-repo") });
    const shown = show(<Setup status={unready("no-repo")} />);
    vi.mocked(api.createRepository).mockResolvedValueOnce(asks(existing));
    await shown.user.type(screen.getByRole("textbox", { name: "Handle" }), "brianKantor");
    await shown.user.click(screen.getByRole("button", { name: "Make my repository" }));
    await screen.findByRole("heading", { name: "Choose an identity" });
    return shown;
  };
  const HELD = { repository: "brian/brianKantor-nntp2", publicKey: BRIAN };

  test("a repository that holds an identity is asked about, and Continue is a yes to the key that was shown", async () => {
    const { user, container } = await askedFor(HELD);
    expect(step(container)).toBe("Handle and repository");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Choose an identity" }));
    expect(screen.getByText(HELD.repository)).toBeDefined();
    expect(screen.getByText(BRIAN), "whole").toBeDefined();
    expect(screen.getByRole("heading", { name: "Start a new identity" })).toBeDefined();
    expect(screen.queryByRole("radio"), "it is in place of the form").toBeNull();
    expect(container.querySelector("pre"), "me/ has to stay free").toBeNull();

    vi.mocked(api.createRepository).mockRejectedValueOnce(new Error("no network"));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(api.createRepository).toHaveBeenLastCalledWith({
      name: "brianKantor-nntp2",
      host: "github.com",
      confirm: true,
      shown: BRIAN,
    });
    expect((await screen.findByRole("alert")).textContent).toBe("no network");
    expect(screen.getByText(BRIAN), "the question stays").toBeDefined();
  });

  test("while one of the two answers is sent, neither can be", async () => {
    const { user } = await askedFor(HELD);
    await user.type(screen.getByRole("textbox", { name: "Handle" }), "philLapsley");
    const waiting = () => ["Continue", "Make my repository"].map((name) => isBusy(button(name)));
    expect(waiting()).toEqual([false, false]);
    const answer = Promise.withResolvers<CreatedRepository>();
    vi.mocked(api.createRepository).mockReturnValue(answer.promise);
    await user.click(button("Continue"));
    expect(waiting()).toEqual([true, true]);
    answer.reject(new Error("no network"));
    await waitFor(() => expect(waiting()).toEqual([false, false]));
  });

  test("another handle makes another repository, with no yes, and is asked about in the same way", async () => {
    const { user, rerender } = await askedFor(HELD);
    const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Handle" });
    expect(box.value).toBe("");
    const make = screen.getByRole<HTMLButtonElement>("button", { name: "Make my repository" });
    expect(make.disabled).toBe(true);
    await user.type(box, "philLapsley");
    const second = { repository: "brian/philLapsley-nntp2", publicKey: PHIL };
    vi.mocked(api.createRepository).mockResolvedValueOnce(asks(second));
    await user.click(make);
    expect(api.createRepository).toHaveBeenLastCalledWith({ name: "philLapsley-nntp2", host: "github.com" });
    expect(await screen.findByText(second.repository)).toBeDefined();
    expect(screen.queryByText(BRIAN)).toBeNull();
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Handle" }).value).toBe("");

    // `App` moves the focus from one step to the next, and it is not drawn here.
    await user.click(screen.getByRole("textbox", { name: "Handle" }));
    rerender(<Setup status={unready("no-profile")} />);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Handle" }).value).toBe("philLapsley");
  });

  test("with a key on this computer already, the second choice is for that key", async () => {
    await askedFor({ ...HELD, keyHere: PHIL });
    expect(screen.getByRole("heading", { name: "Use the key on this computer" })).toBeDefined();
    expect(screen.getByText(PHIL)).toBeDefined();
    expect(screen.queryByText(/new identity/)).toBeNull();
  });

  test("in a repository that holds an identity, the key step only says where to copy its key", () => {
    const { container } = show(<Setup status={{ ...unready("no-key"), committedKey: BRIAN }} />);
    expect(step(container)).toBe("Key");
    expect(screen.getByText(BRIAN)).toBeDefined();
    expect(container.querySelector("pre")!.textContent).toMatch(/^cd .* &&\ncp <your backup> nntp2\.key/);
    expect(screen.getByRole("button", { name: "Check again" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Create a new identity" })).toBeNull();
  });

  test("a key file for another identity is shown with both keys, and no command that writes over it", () => {
    const { container } = show(<Setup status={unready("wrong-key")} />);
    expect(step(container)).toBe("Key");
    expect(screen.getByText(BRIAN)).toBeDefined();
    expect(screen.getByText(ME)).toBeDefined();
    expect(container.querySelector("pre")).toBeNull();
    expect(screen.getByRole("button", { name: "Check again" })).toBeDefined();
  });

  test("without a profile, it asks for a handle, and there is nothing to cancel to", async () => {
    const { user, container } = show(<Setup status={unready("no-profile")} />);
    expect(step(container)).toBe("Profile");
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save and publish" }));
    expect(api.profile, "a handle is required").not.toHaveBeenCalled();
    vi.mocked(api.profile).mockResolvedValue(status());
    await user.type(screen.getByLabelText("Handle"), "facetcounter-test");
    await user.click(screen.getByRole("button", { name: "Save and publish" }));
    expect(api.profile).toHaveBeenCalledWith({ handle: "facetcounter-test", bio: "" });
  });

  test("the handle chosen for the repository is filled in, and can be another", async () => {
    const location = "git@github.com:someone/brianKantor-nntp2.git";
    const { user } = show(<Setup status={{ ...unready("no-profile"), location }} />);
    const handle = screen.getByLabelText<HTMLInputElement>("Handle");
    expect(handle.value).toBe("brianKantor");
    vi.mocked(api.profile).mockResolvedValue(status());
    await user.clear(handle);
    await user.type(handle, "brian");
    await user.click(screen.getByRole("button", { name: "Save and publish" }));
    expect(api.profile).toHaveBeenCalledWith({ handle: "brian", bio: "" });
  });

  test("what becomes public is said before the button that publishes it", () => {
    show(<Setup status={unready("no-profile")} />);
    const save = screen.getByRole("button", { name: "Save and publish" });
    // Whoever is new starts with publishing at once, and nothing asks about it later.
    for (const text of [PROFILE_PUBLIC, /published at once, without asking/, /^The time of each thing you do/]) {
      const said = screen.getByText(text);
      expect(said.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  test("an identity that cannot be made says why, and can be tried again", async () => {
    const { user } = show(<Setup status={unready("no-key")} />);
    vi.mocked(api.keygen).mockRejectedValue(new Error("the disk is full"));
    await user.click(button("Create a new identity"));
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
    expect(button("Create a new identity").disabled).toBe(false);
  });

  test("a profile that did not reach the host is the last step, with why, until it does", async () => {
    vi.mocked(api.publishProfile).mockRejectedValue(new Error("the push failed: no network"));
    const { user, container } = show(<Setup status={status({ stage: "not-published" })} />);
    expect(step(container)).toBe("Profile");
    expect(screen.getByText(PROFILE_PUBLIC)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Publish your profile" }));
    expect((await screen.findByRole("alert")).textContent).toBe("the push failed: no network");
    expect(screen.queryByRole("dialog")).toBeNull();

    const sent = Promise.withResolvers<PublishState>();
    vi.mocked(api.publishProfile).mockReturnValue(sent.promise);
    await user.click(screen.getByRole("button", { name: "Publish your profile" }));
    expect(isBusy(await screen.findByRole("button", { name: "Publishing…" }))).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.publish, "nothing but the profile").not.toHaveBeenCalled();
  });

  test('"Check again" reads the disk again', async () => {
    serve({ status: unready("no-repo") });
    const { user } = show(<App />);
    await screen.findByRole("heading", { name: "Choose a handle" });
    await user.click(screen.getByRole("radio", { name: "A git repository you made yourself" }));
    const answer = Promise.withResolvers<Status>();
    vi.mocked(api.status).mockReturnValue(answer.promise);
    await user.click(button("Check again"));
    expect(isBusy(button("Check again"))).toBe(true);
    answer.resolve(unready("no-key"));
    expect(await screen.findByRole("heading", { name: "Set up your key" })).toBeDefined();
  });
});

describe("your profile", () => {
  const draw = (change: Parameters<typeof status>[0] = {}) => {
    serve();
    return show(<Profile status={status(change)} />);
  };

  test("shows who you are", () => {
    draw({ profile: { ...status().profile!, bio: "I count facets." } });
    expect(screen.getByRole("heading", { name: "facetcounter-test" })).toBeDefined();
    expect(screen.getByText("I count facets.")).toBeDefined();
    expect(screen.getByText(ME)).toBeDefined();
  });

  test("an edit starts from what is there, and closes once it is saved", async () => {
    const { user } = draw({ profile: { ...status().profile!, bio: "I count" } });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText<HTMLInputElement>("Handle").value).toBe("facetcounter-test");
    expect(document.activeElement).toBe(screen.getByLabelText("Handle"));

    vi.mocked(api.profile).mockRejectedValue(new Error("the disk is full"));
    await user.type(screen.getByLabelText("About you"), " facets.");
    await user.click(screen.getByRole("button", { name: "Save and publish" }));
    expect((await screen.findByRole("alert")).textContent).toBe("the disk is full");
    expect(screen.getByLabelText<HTMLTextAreaElement>("About you").value, "a refused edit is kept").toBe(
      "I count facets.",
    );

    vi.mocked(api.profile).mockResolvedValue(status());
    await user.click(screen.getByRole("button", { name: "Save and publish" }));
    await waitFor(() => expect(screen.queryByLabelText("Handle")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit" }));
    expect(api.profile).toHaveBeenLastCalledWith({ handle: "facetcounter-test", bio: "I count facets." });
  });

  test("an edit cannot be saved twice", async () => {
    const { user } = draw();
    const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save and publish" });
    const answer = Promise.withResolvers<Status>();
    vi.mocked(api.profile).mockReturnValue(answer.promise);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(save());
    expect(isBusy(save())).toBe(true);
    answer.reject(new Error("the disk is full"));
    await waitFor(() => expect(isBusy(save())).toBe(false));
  });

  const LINE = `connection: key=${ME} type=pull location=https://github.com/facetcounter-test/facetcounter-test-nntp2.git handle=facetcounter-test`;

  test("your connection info is copied as a connection line", async () => {
    const { user } = draw();
    await user.click(screen.getByRole("button", { name: "Copy my connection info" }));
    expect(await screen.findByText(/^Copied\./)).toBeDefined();
    expect(await navigator.clipboard.readText()).toBe(LINE);
  });

  test("the line is shown when the browser does not allow the copy", async () => {
    const { user } = draw();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("not allowed"));
    await user.click(screen.getByRole("button", { name: "Copy my connection info" }));
    expect(await screen.findByText(LINE)).toBeDefined();
    expect(screen.queryByText(/^Copied\./)).toBeNull();
  });

  test("with no origin there is nothing to copy, and it says why", () => {
    const { stage, publishes, privateImageBytes, meDir, keyFile, shell, profile } = status();
    serve();
    show(<Profile status={{ stage, publishes, privateImageBytes, meDir, keyFile, shell, profile: profile! }} />);
    expect(screen.queryByRole("button", { name: "Copy my connection info" })).toBeNull();
    expect(screen.getByText(/so no one can add you as a connection yet/)).toBeDefined();
  });

  test("with only an SSH address there is nothing to copy, and the commands that give people one are shown", () => {
    const { stage, publishes, privateImageBytes, meDir, keyFile, shell, profile } = status();
    serve();
    const { container } = show(
      <Profile
        status={{
          stage,
          publishes,
          privateImageBytes,
          meDir,
          keyFile,
          shell,
          profile: profile!,
          unreadableOrigin: "git@gitlab.com:a/b.git",
        }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Copy my connection info" })).toBeNull();
    expect(screen.getByText(/^No one can add you as a connection yet\. People read you over HTTPS/)).toBeDefined();
    expect(container.querySelector("pre")!.textContent).toBe(
      "cd /home/facet/nntp2/me &&\ngit remote set-url --push origin git@gitlab.com:a/b.git &&\n" +
        "git remote set-url origin <the HTTPS address>",
    );
  });

  test("another profile in the repository is a warning, with the commands that remove it", async () => {
    const { user, container } = draw({ otherProfiles: [BRIAN, PHIL] });
    const warning = screen.getByRole("status", { name: "More than one profile" });
    expect(warning.textContent).toContain("No one can add you as a connection");
    expect(screen.getByText(BRIAN)).toBeDefined();
    expect(screen.getByText(PHIL)).toBeDefined();
    expect(container.querySelector("pre")!.textContent).toBe(
      `cd /home/facet/nntp2/me &&\ngit rm -r ${BRIAN} ${PHIL} &&\n` +
        `git -c user.name=facetcounter-test -c user.email=${ME}@nntp2.invalid commit -m "Remove other profiles" &&\ngit push`,
    );

    await user.click(screen.getByRole("button", { name: "Copy the commands" }));
    expect(await screen.findByText(/^Copied\. Paste them/)).toBeDefined();
    expect(await navigator.clipboard.readText()).toBe(container.querySelector("pre")!.textContent);
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("not allowed"));
    await user.click(screen.getByRole("button", { name: "Copy the commands" }));
    expect(await screen.findByText(/did not allow the copy/)).toBeDefined();
  });

  test("with only your own profile there is no such warning", () => {
    draw();
    expect(screen.queryByRole("status", { name: "More than one profile" })).toBeNull();
  });
});
