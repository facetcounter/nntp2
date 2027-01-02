import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { MovingView, Status } from "../types.ts";
import { api } from "./api.ts";
import { Place } from "./Place.tsx";
import { PublishBar } from "./Publish.tsx";
import { useStatus } from "./queries.ts";
import { PAGES, TEST_PLACE } from "./usePage.ts";
import {
  BRIAN,
  connection,
  connections,
  feed,
  ME,
  PHIL,
  profileOf,
  serve,
  show,
  signed,
  status,
  unpublished,
} from "./testing.tsx";

vi.mock("./api.ts");

const OLD = status().location!;
const NEW = "https://codeberg.org/facetcounter-test/nntp2.git";
const still = { publicKey: PHIL, name: "phil" };
const at = (moving: Partial<MovingView> = {}): Status =>
  status({ location: NEW, moving: { from: OLD, told: true, stillThere: [], ...moving } });

function Here() {
  const { data } = useStatus();
  return data === undefined ? null : <Place status={data} />;
}
const open = (now: Status, list = connections()) => {
  serve({ status: now, connections: list });
  return show(<Here />);
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

test("a move takes both addresses, publishes the profile, and then shows both places", async () => {
  const { user } = open(status());
  await user.click(await screen.findByText("Move to another place"));
  await user.type(screen.getByRole("textbox", { name: "New address" }), NEW);
  await user.type(screen.getByRole("textbox", { name: /^Address to push to/ }), "git@codeberg.org:f/nntp2.git");
  vi.mocked(api.moveRepository).mockRejectedValueOnce(new Error("nobody could read you there"));
  await user.click(button("Move and publish"));
  expect((await screen.findByRole("alert")).textContent).toBe("nobody could read you there");
  expect(api.publishProfile).not.toHaveBeenCalled();

  vi.mocked(api.moveRepository).mockResolvedValue(at());
  vi.mocked(api.status).mockResolvedValue(at());
  await user.click(button("Move and publish"));
  expect(api.moveRepository).toHaveBeenLastCalledWith({ location: NEW, push: "git@codeberg.org:f/nntp2.git" });
  await screen.findByText(OLD);
  expect(screen.getByText(NEW)).toBeDefined();
  await waitFor(() => expect(api.publishProfile).toHaveBeenCalledOnce());
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Where you publish" }));
});

test('"Remind them" writes a private post to those on the list who can be reached, and posts nothing by itself', async () => {
  const list = connections([
    connection(PHIL, "phil", { profile: profileOf(PHIL) }),
    connection(BRIAN, "brian", { profile: profileOf(BRIAN, [ME], false) }),
  ]);
  const { user } = open(at({ stillThere: [still, { publicKey: BRIAN, name: "brian" }] }), list);
  await user.click(await screen.findByRole("button", { name: "Remind them" }));
  const box = within(screen.getByRole("group", { name: "Remind them" }));
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Remind them" }));
  expect(box.getByText(/too old: brian$/)).toBeDefined();
  const text = box.getByRole<HTMLTextAreaElement>("textbox", { name: "Post" });
  for (const part of [NEW, OLD, `nntp2 connection move ${ME}`]) expect(text.value).toContain(part);
  expect(box.getByRole<HTMLInputElement>("checkbox", { name: "phil" }).checked).toBe(true);
  expect(box.getByRole<HTMLInputElement>("checkbox", { name: "brian" }).checked).toBe(false);
  expect(api.post).not.toHaveBeenCalled();

  vi.mocked(api.post).mockResolvedValue(signed(...feed().threads));
  await user.click(box.getByRole("button", { name: "Post" }));
  expect(vi.mocked(api.post).mock.lastCall![0]).toMatchObject({ private: true, to: [PHIL] });
  await waitFor(() => expect(document.activeElement).toBe(button("Remind them")));
  expect(api.publish).not.toHaveBeenCalled();
});

test('"Tell everyone" writes a public post, and can be closed with nothing posted', async () => {
  const { user } = open(at());
  await user.click(await screen.findByRole("button", { name: "Tell everyone" }));
  expect(screen.queryByRole("button", { name: "Remind them" })).toBeNull();
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "Public" }).checked).toBe(true);
  await user.click(button("Close without posting"));
  expect(document.activeElement).toBe(button("Tell everyone"));
  expect(api.post).not.toHaveBeenCalled();
});

test("ending the move asks when someone is still there, and says to leave the old repository", async () => {
  const { user } = open(at({ stillThere: [still] }));
  const stop = await screen.findByRole("button", { name: "Stop publishing to the old place" });
  const question = "Of your connections, these still read you there: phil. Stop publishing there anyway?";
  vi.mocked(api.finishMove).mockResolvedValueOnce({ ...at({ stillThere: [still] }), question });
  await user.click(stop);
  expect(api.finishMove).toHaveBeenLastCalledWith(false);
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(question)).toBeDefined();

  vi.mocked(api.finishMove).mockResolvedValueOnce(status({ location: NEW }));
  vi.mocked(api.status).mockResolvedValue(status({ location: NEW }));
  await user.click(dialog.getByRole("button", { name: "Stop publishing there" }));
  expect(api.finishMove).toHaveBeenLastCalledWith(true);
  expect(await screen.findByText(/^Leave the old place as it is/)).toBeDefined();
  expect(screen.getByText("Move to another place")).toBeDefined();
  expect(api.publishProfile).not.toHaveBeenCalled();
});

test("a move asks where the posts should be kept, with the answers of the first step but the one you are at", async () => {
  const { user } = open(status());
  await user.click(await screen.findByText("Move to another place"));
  const question = within(screen.getByRole("group", { name: "Where should your posts be kept?" }));
  const answers = question.getAllByRole("radio").map((r) => r.closest("label")?.textContent);
  expect(answers).toEqual([
    "A git repository you made yourself",
    "A bucket or a web server",
    "A web server, with SFTP",
    "Firebase Hosting",
    "Amazon S3",
    "Gcore",
    "DigitalOcean Spaces",
    "I have a code from someone",
  ]);
  await user.click(question.getByRole("radio", { name: "A bucket or a web server" }));
  await user.type(
    screen.getByRole("textbox", { name: "Address people read you at" }),
    "files+https://pub.example.com/",
  );
  await user.click(screen.getByRole("radio", { name: "A folder on this computer" }));
  await user.type(screen.getByRole("textbox", { name: "Folder" }), "/srv/www/nntp2");
  vi.mocked(api.moveRepository).mockRejectedValueOnce(new Error("no"));
  await user.click(button("Move and publish"));
  expect(api.moveRepository).toHaveBeenLastCalledWith({
    location: "files+https://pub.example.com/",
    directory: "/srv/www/nntp2",
  });
});

test("a move to a web server with SFTP sends its host, user and folder, and no password", async () => {
  const { user } = open(status());
  await user.click(await screen.findByText("Move to another place"));
  await user.click(screen.getByRole("radio", { name: "A web server, with SFTP" }));
  expect(screen.queryByLabelText(/password/i)).toBeNull();
  const type = (label: string, text: string) => user.type(screen.getByRole("textbox", { name: label }), text);
  await type("Address people read you at", "files+https://brian.example.com/nntp2/");
  await type("Host", "ssh.example.com");
  await type("User", "brianKantor");
  await type("Folder on the server", "brian.example.com/nntp2");
  await user.click(button("Move and publish"));
  expect(api.moveRepository).toHaveBeenLastCalledWith({
    location: "files+https://brian.example.com/nntp2/",
    host: "ssh.example.com",
    user: "brianKantor",
    folder: "brian.example.com/nntp2",
  });
});

test("from a bucket, GitHub is an answer, and makes the repository named after the handle", async () => {
  const { user } = open(status({ location: "files+https://pub.example.com/" }));
  await user.click(await screen.findByText("Move to another place"));
  const question = within(screen.getByRole("group", { name: "Where should your posts be kept?" }));
  expect(question.getAllByRole("radio")).toHaveLength(9);
  const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Name of the repository" });
  expect(name.value).toMatch(/-nntp2$/);
  vi.mocked(api.moveRepository).mockRejectedValueOnce(new Error("no"));
  await user.click(button("Move and publish"));
  expect(api.moveRepository).toHaveBeenLastCalledWith({ name: name.value });
});

test("ending a move away from a bucket says that it may cost money, and which lines of .env nothing uses", async () => {
  const { user } = open(at());
  vi.mocked(api.finishMove).mockResolvedValueOnce({
    ...status({ location: NEW }),
    left: { costs: true, signIn: ["NNTP2_S3_KEY_ID", "NNTP2_S3_SECRET"] },
  });
  vi.mocked(api.status).mockResolvedValue(status({ location: NEW }));
  await user.click(await screen.findByRole("button", { name: "Stop publishing to the old place" }));
  expect(await screen.findByText(/may cost money.*the lines NNTP2_S3_KEY_ID and NNTP2_S3_SECRET.$/)).toBeDefined();
});

test("on a branch there is no way to move", async () => {
  open(status({ branch: "try-1" }));
  expect(await screen.findByText(/only from the default branch/)).toBeDefined();
  expect(screen.queryByText("Move to another place")).toBeNull();
});

test("the card says how you publish, and its test shows each check", async () => {
  const destination = {
    name: "pub.example.com",
    readAt: "files+https://pub.example.com/",
    publishesWith: "an upload, to the bucket posts at s3.example.com",
    signIn: "key" as const,
    signsInWith: "a key in .env",
  };
  const { user } = open(status({ location: destination.readAt, destination }));
  expect(
    await screen.findByText(
      "You publish with an upload, to the bucket posts at s3.example.com. It signs in with a key in .env.",
    ),
  ).toBeDefined();
  expect(screen.getByText("pub.example.com")).toBeDefined();
  expect(api.testPlace, "nothing is tested until asked").not.toHaveBeenCalled();
  expect(screen.getByText("Move to another place"), "a static host can be moved from").toBeDefined();

  const check = (name: string, result: "ok" | "note" | "problem", fix?: string) => ({
    name,
    result,
    detail: `${name}, in detail`,
    ...(fix === undefined ? {} : { fix }),
  });
  vi.mocked(api.testPlace).mockResolvedValue({
    location: destination.readAt,
    checks: [check("Anyone can read it", "problem", "Make it public."), check("Not everything is published", "note")],
  });
  await user.click(screen.getByText("Test"));
  const panel = await screen.findByRole("group", { name: "Test of where you publish" });
  expect(await within(panel).findByText(/Something stops a publish/)).toBeDefined();
  const [read, waits] = within(panel).getAllByTestId("check");
  expect(read!.textContent).toContain("Make it public.");
  expect(waits!.textContent).toContain("not yet");
  expect(api.testPlace).toHaveBeenCalledOnce();
});

const GIT = {
  name: "GitHub",
  readAt: OLD,
  publishesWith: "git push over SSH, to github.com/facetcounter-test/facetcounter-test-nntp2.git",
  signIn: "ssh" as const,
  signsInWith: "an SSH key",
};

test("a place that someone shares says whose it is, and what they can do", async () => {
  const by = `connection: key=${PHIL} type=pull location=https://github.com/philLapsley/nntp2.git handle=philLapsley`;
  const destination = {
    name: "s3.example.com",
    publishesWith: "an upload",
    signIn: "key",
    signsInWith: "a key",
  } as const;
  open(status({ destination: { ...destination, sharedBy: by } }));
  await screen.findByText(
    "A place that philLapsley shares. They pay for it, can see who fetches your files, and can remove them.",
  );
});

test("the link beside a publish that failed runs the test once, and again when it is pressed again", async () => {
  vi.mocked(api.testPlace).mockResolvedValue({ location: OLD, checks: [] });
  history.replaceState(null, "", `/${TEST_PLACE}`);
  const { user } = open(status({ destination: GIT }));
  expect(await screen.findByText("GitHub")).toBeDefined();
  expect(await screen.findByText("Nothing stops a publish now.")).toBeDefined();
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Test of where you publish" }));
  expect(api.testPlace).toHaveBeenCalledOnce();
  expect(location.hash).toBe(PAGES.hosting);

  await user.click(button("Test again"));
  expect(api.testPlace).toHaveBeenCalledTimes(2);
  act(() => {
    location.hash = TEST_PLACE;
  });
  await waitFor(() => expect(api.testPlace).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(location.hash).toBe(PAGES.hosting));
  await user.click(button("Close"));
  expect(document.activeElement, "it stays closed").toBe(button("Test"));
});

test("a place that does not say where people read you can still be tested, and has nothing to move", async () => {
  const { stage, publishes, privateImageBytes, meDir, keyFile, shell } = status();
  const { publishesWith, signIn, signsInWith } = GIT;
  const destination = { name: "gitlab.com", publishesWith, signIn, signsInWith };
  open({
    stage,
    publishes,
    privateImageBytes,
    meDir,
    keyFile,
    shell,
    unreadableOrigin: "git@gitlab.com:a/b.git",
    destination,
  });
  expect(await screen.findByText("gitlab.com")).toBeDefined();
  expect(button("Test")).toBeDefined();
  expect(screen.queryByText(/^People read you at/)).toBeNull();
  expect(screen.queryByText("Move to another place")).toBeNull();
});

test("older copies of a site that are left can be deleted by a publish of nothing else", async () => {
  serve({
    publish: unpublished({ olderCopies: true, warnings: ["Older copies of your site are still at the host."] }),
  });
  vi.mocked(api.publish).mockResolvedValue(unpublished());
  const { user } = show(<PublishBar />);
  expect(await screen.findByText(/^Older copies of your site are still there/)).toBeDefined();
  await user.click(button("Publish"));
  expect(api.publish).toHaveBeenCalledOnce();
});

test("what the old place lacks can be published with nothing else, and the question names both places", async () => {
  const moving = { from: OLD, to: NEW, behind: true };
  serve({ publish: unpublished({ moving }) });
  const first = show(<PublishBar />);
  expect(await screen.findByText(/^Your old place is behind/)).toBeDefined();
  vi.mocked(api.publish).mockResolvedValue(unpublished());
  await first.user.click(button("Publish"));
  expect(api.publish).toHaveBeenCalledOnce();
  first.unmount();

  const changes = [{ path: "a", kind: "new", what: "your post", private: false }] as const;
  serve({ publish: unpublished({ changes, moving }) });
  const { user } = show(<PublishBar />);
  await screen.findByText(/^1 change not published/);
  await user.click(button("Publish"));
  expect(screen.getByRole("dialog").textContent).toContain(`it goes to both places: ${NEW} and ${OLD}`);
});
