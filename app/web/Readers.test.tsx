import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { Status } from "../types.ts";
import { api } from "./api.ts";
import { Compose } from "./Compose.tsx";
import { Encryption } from "./Encryption.tsx";
import { Feed } from "./Feed.tsx";
import {
  BRIAN,
  connection,
  connections,
  feed,
  item,
  jpeg,
  ME,
  PHIL,
  profileOf,
  serve,
  show,
  signed,
  status,
  thread,
  filterOf,
} from "./testing.tsx";

vi.mock("./api.ts");

const STRANGER = "d".repeat(64);
const LIST = connections([
  connection(BRIAN, "brian", { profile: profileOf(BRIAN) }),
  connection(PHIL, "phil", { profile: profileOf(PHIL, []) }),
  connection(STRANGER, "old", { profile: profileOf(STRANGER, [ME], false) }),
]);
const WARNING = /^Only the people you chose can open this\..*An image in it is encrypted too\./;
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });

describe("writing a post", () => {
  async function write() {
    serve({ connections: LIST });
    vi.mocked(api.post).mockResolvedValue(signed());
    const { user } = show(<Compose onPosted={() => undefined} />);
    await user.type(screen.getByRole("textbox", { name: "Post" }), "Hello");
    return user;
  }

  test("it is public until the user says otherwise", async () => {
    const user = await write();
    expect(radio("Public").checked).toBe(true);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledExactlyOnceWith({ text: "Hello", images: [] }));
  });

  test("a private one is for those who are ticked, and the next one is public again", async () => {
    const user = await write();
    await user.click(radio("Private"));
    expect(screen.getByText(WARNING)).toBeDefined();
    expect(await screen.findByText("Only you can read this.")).toBeDefined();
    await user.click(box("brian"));
    expect(screen.queryByText("Only you can read this.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledExactlyOnceWith({ text: "Hello", images: [], private: true, to: [BRIAN] }),
    );
    await waitFor(() => expect(radio("Public").checked).toBe(true));
    await user.click(radio("Private"));
    expect(box("brian").checked).toBe(false);
  });

  test("with nobody ticked it is sent as private, and never as public", async () => {
    const user = await write();
    await user.click(radio("Private"));
    await user.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledExactlyOnceWith({ text: "Hello", images: [], private: true, to: [] }),
    );
  });

  test("it says who will not see it yet, and who cannot be chosen", async () => {
    const user = await write();
    await user.click(radio("Private"));
    await screen.findByRole("checkbox", { name: "brian" });
    expect(box("brian").getAttribute("aria-describedby")).toBeNull();
    const about = (name: string) => document.getElementById(box(name).getAttribute("aria-describedby")!)!.textContent;
    expect(about("phil")).toMatch(/^Does not have you as a connection/);
    expect(box("phil").disabled).toBe(false);
    expect(about("old")).toMatch(/^Cannot be chosen yet/);
    expect(box("old").disabled).toBe(true);
  });
});

test("a private post can have images, and says over which size they are made smaller", async () => {
  serve({ connections: LIST, status: status({ privateImageBytes: 2_000_000 }) });
  vi.mocked(api.post).mockResolvedValue(signed());
  const { user, container } = show(<Compose onPosted={() => undefined} />);
  const hint = () => screen.queryByText(/^In a private post, an image over 2 MB is made smaller/);
  const upload = () => user.upload(container.querySelector<HTMLInputElement>("input[type=file]")!, jpeg());
  await upload();
  expect(await screen.findAllByTestId("chosen-image")).toHaveLength(1);
  expect(hint(), "a public one is kept as it is").toBeNull();
  await user.click(radio("Private"));
  await waitFor(() => expect(hint()).not.toBeNull());
  expect(screen.getByRole("button", { name: "Add image" })).toBeDefined();
  await upload();
  await waitFor(() => expect(screen.getAllByTestId("chosen-image")).toHaveLength(2));
  await user.click(await screen.findByRole("checkbox", { name: "brian" }));
  await user.click(screen.getByRole("button", { name: "Post" }));
  const image = { data: expect.any(String) as string, alt: "" };
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledExactlyOnceWith({ text: "", images: [image, image], private: true, to: [BRIAN] }),
  );
});

test("a private post with no image says nothing of their size", async () => {
  serve({ connections: LIST });
  const { user, container } = show(
    <main tabIndex={-1}>
      <Compose onPosted={() => undefined} />
    </main>,
  );
  const hint = () => screen.queryByText(/^In a private post, an image over/);
  await user.click(radio("Private"));
  await user.upload(container.querySelector<HTMLInputElement>("input[type=file]")!, jpeg());
  await waitFor(() => expect(hint()).not.toBeNull());
  // The size is known by now, so only the image that is gone can take the words away.
  await user.click(screen.getByRole("button", { name: "Remove image" }));
  expect(radio("Private").checked).toBe(true);
  expect(hint()).toBeNull();
});

describe("in the feed", () => {
  const me = { publicKey: ME, name: "facetcounter-test", me: true };
  const brian = { publicKey: BRIAN, name: "brian", me: false };
  const phil = { publicKey: PHIL, name: "phil", me: false };

  test("an image of a private post is asked for with the version that is shown", async () => {
    const name = `${"0".repeat(64)}.sealed`;
    const change = { text: `![A cat](files/${name})`, files: [name], private: { to: [me], leftOut: [] } };
    const shown = item(BRIAN, "x", change);
    serve({ feed: feed(thread(shown)) });
    show(<Feed filter={filterOf()} kind="posts" />);
    const image = await screen.findByRole("img", { name: "A cat" });
    const version = shown.key.slice(`${BRIAN}/`.length);
    expect(image.getAttribute("src")).toBe(`/api/file/get/${BRIAN}/${name}/${version}`);
  });

  test.each([
    [item(BRIAN, "x", { name: "brian", private: { to: [me], leftOut: [] } }), "brian says this is for you."],
    [
      item(BRIAN, "x", { name: "brian", private: { to: [phil, me], leftOut: [] } }),
      "brian says this is for you and phil.",
    ],
    [item(ME, "x", { private: { to: [brian, phil], leftOut: [] } }), "You sent this to brian and phil."],
    [item(ME, "x", { private: { to: [], leftOut: [] } }), "Only you can read this."],
  ])("a private post says who can read it: %#", async (shown, words) => {
    serve({ feed: feed(thread(shown)) });
    show(<Feed filter={filterOf()} kind="posts" />);
    expect((await screen.findByText("Private.")).closest("p")!.textContent).toContain(`Private. ${words}`);
  });

  test("a public post says nothing of it, and nor does its reply box", async () => {
    serve({ feed: feed(thread(item(BRIAN, "x"))) });
    const { user } = show(<Feed filter={filterOf()} kind="posts" />);
    await user.click(await screen.findByRole("button", { name: "Reply" }));
    expect(screen.queryByText(/private/i)).toBeNull();
  });

  test("a reply and an edit say who they leave out before they are sent, and the edit sends that yes", async () => {
    const secret = item(ME, "x", { private: { to: [brian, phil], leftOut: [phil] } });
    serve({ feed: feed(thread(secret)) });
    vi.mocked(api.edit).mockResolvedValue(signed(thread(secret)));
    const { user } = show(<Feed filter={filterOf()} kind="posts" />);
    await user.click(await screen.findByRole("button", { name: "Reply" }));
    expect(screen.getByText("Your reply is private, for the same people.")).toBeDefined();
    expect(screen.getByText(/so this leaves out: phil\.$/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByText("It stays private, for the same people.")).toBeDefined();
    expect(screen.getByText(/so this leaves out: phil\.$/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.edit).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.edit).mock.calls[0]![0]).toMatchObject({ leaveOut: true });
  });
});

describe("a profile from before private posts", () => {
  const old: NonNullable<Status["profile"]> = { ...status().profile!, bio: "I count." };
  delete (old as { encryptKey?: string }).encryptKey;

  test("is signed again with one press, and nothing else in it changes", async () => {
    vi.mocked(api.profile).mockResolvedValue(status());
    const { user } = show(<Encryption status={status({ profile: old })} />);
    expect(screen.getByRole("heading", { name: "No one can write to you privately yet" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Sign and publish my profile" }));
    expect(api.profile).toHaveBeenCalledExactlyOnceWith({ bio: "I count." });
  });

  test("is mentioned where a private post is written, and one with a key is not", async () => {
    serve({ status: status({ profile: old }) });
    const { user, unmount } = show(<Compose onPosted={() => undefined} />);
    await user.click(radio("Private"));
    expect(await screen.findByRole("link", { name: "sign your profile again" })).toBeDefined();
    unmount();
    serve();
    const { container } = show(<Encryption status={status()} />);
    expect(container.textContent).toBe("");
  });
});
