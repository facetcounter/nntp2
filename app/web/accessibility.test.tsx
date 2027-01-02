/** Every screen, checked by axe. What only a person can check is in docs/accessibility.md. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { LinkView } from "../types.ts";
import { bucketsText, GUEST_BUCKETS } from "../../src/guests/remembered.ts";
import { writePlaceCode } from "../../src/placecode.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import {
  BRIAN,
  connection,
  connections,
  event,
  expectAccessible,
  feed,
  ghost,
  ghosts,
  group,
  item,
  jpeg,
  ME,
  offer,
  message,
  MONDAY,
  motion,
  newest,
  outdated,
  person,
  PHIL,
  photo,
  serve,
  server,
  show,
  status,
  thread,
  unpublished,
  unready,
} from "./testing.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Fold } from "./ui/Fold.tsx";
import { KeyValue, Pair } from "./ui/KeyValue.tsx";
import { Meta } from "./ui/Meta.tsx";
import { NewMark } from "./ui/NewMark.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Tabbed } from "./ui/Tabbed.tsx";
import { Table } from "./ui/Table.tsx";
import { Tag } from "./ui/Tag.tsx";
import { Time } from "./ui/Time.tsx";
import { openPicture } from "./photoDraw.ts";
import { SCROLL } from "./usePull.ts";
import { PAGES, photosPage, searchPage, tagPage } from "./usePage.ts";

vi.mock("./api.ts");
// The stand-in page has no canvas to draw a picture on.
vi.mock("./photoDraw.ts");
// The picker keeps its list in IndexedDB, which the stand-in page has not got. Its element stays an empty one here.
vi.mock("emoji-picker-element", () => ({}));

/** The whole app, with something of every kind in it. */
async function open(change: Parameters<typeof serve>[0] = {}) {
  const image = { name: "0".repeat(64) + ".png", alt: "A cat" };
  serve({
    connections: connections(
      [connection(BRIAN, "brian", { warnings: ["could not reach them"], unreachable: true }), connection(PHIL, "phil")],
      ["stray"],
    ),
    feed: feed(
      {
        ...thread(
          item(ME, "mine", { title: "Hello", text: `A cat: ![A cat](files/${image.name})`, files: [image.name] }),
          [thread(item(BRIAN, "answer"))],
          [{ emoji: "👍", count: 2, mine: true, names: ["brian"], people: [ME, BRIAN] }],
        ),
        // One to confirm, and one that is confirmed.
        acknowledgements: [
          { publicKey: BRIAN, name: "brian", mine: false, key: `${BRIAN}/ack/1`, version: 1 },
          { publicKey: PHIL, name: "phil", mine: false, key: `${PHIL}/ack/1`, version: 1, confirmed: true },
        ],
        trustmarks: [
          { publicKey: BRIAN, name: "brian", mine: false },
          { publicKey: PHIL, name: "phil", mine: false, otherText: true },
        ],
      },
      { missing: { ref: `${PHIL}/gone`, author: PHIL }, replies: [thread(item(ME, "reply"))], reactions: [] },
    ),
    publish: unpublished({
      changes: [
        { path: "items/1", kind: "new", what: "your post", private: false },
        { path: "items/2", kind: "new", what: "a private item", private: true },
      ],
      warnings: ["Large."],
    }),
    ...change,
  });
  const shown = show(<App />);
  await screen.findByRole("button", { name: "phil" });
  await screen.findByText("Hello");
  return shown;
}
const press = (name: string | RegExp, scope: HTMLElement = document.body) =>
  within(scope).getAllByRole("button", { name })[0]!;

test.each(["no-repo", "no-key", "wrong-key", "no-profile", "not-published"] as const)(
  "setting up, at %s",
  async (stage) => {
    serve({ status: unready(stage) });
    const { container } = show(<App />);
    await screen.findByRole("heading", { level: 2 });
    await expectAccessible(container);
  },
);

test("setting up, at no-key in a repository that holds an identity", async () => {
  serve({ status: { ...unready("no-key"), committedKey: BRIAN } });
  const { container } = show(<App />);
  await screen.findByRole("heading", { name: "Copy your key into place" });
  await expectAccessible(container);
});

test.each([undefined, PHIL])(
  "setting up, with an identity in the repository, and the key here: %s",
  async (keyHere) => {
    serve({ status: unready("no-repo") });
    const existing = { repository: "brian/brianKantor-nntp2", publicKey: BRIAN, ...(keyHere && { keyHere }) };
    vi.mocked(api.createRepository).mockResolvedValue({
      ...unready("no-repo"),
      created: false,
      host: "GitHub",
      question: "Continue as this identity?",
      existing,
    });
    const { user, container } = show(<App />);
    await user.type(await screen.findByRole("textbox", { name: "Handle" }), "brianKantor");
    await user.click(screen.getByRole("button", { name: "Make my repository" }));
    await screen.findByRole("heading", { name: "Choose an identity" });
    await expectAccessible(container);
  },
);

test.each(["A git repository you made yourself", "A bucket or a web server"])("setting up on: %s", async (name) => {
  serve({ status: unready("no-repo") });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("radio", { name }));
  await expectAccessible(container);
});

test("the form for a token, and what is there in its place once there is one", async () => {
  serve({ status: unready("no-repo") });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("radio", { name: "Codeberg" }));
  await screen.findByLabelText("Token for codeberg.org");
  await expectAccessible(container);
  const token = { host: "codeberg.org", lines: ["NNTP2_HOST_TOKENS"], from: ".env" as const };
  vi.mocked(api.signIns).mockResolvedValue({ signIns: [token] });
  vi.mocked(api.keepSignIn).mockResolvedValue({ signIns: [token] });
  await user.type(screen.getByLabelText("Token for codeberg.org"), "x{Enter}");
  await screen.findByText("Kept the token for codeberg.org.", { selector: "[role=status] *" });
  await expectAccessible(container);
});

test("connecting an account, with what was found, the steps that are done and the question", async () => {
  serve({ status: unready("no-repo") });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("radio", { name: "Amazon S3" }));
  vi.mocked(api.findSignIns).mockResolvedValue({
    found: [
      { signIn: "aws-profile:default", name: "default" },
      { signIn: "aws-profile:work", name: "work", problem: "it signs in as a role" },
    ],
  });
  await user.click(screen.getByRole("button", { name: "Look on this computer" }));
  await expectAccessible(container);
  await user.click(await screen.findByRole("radio", { name: "The profile default" }));
  await user.type(screen.getByRole("textbox", { name: "Handle" }), "brianKantor");
  await user.type(screen.getByRole("combobox", { name: "Region" }), "eu-west-1");
  const checks = [{ name: "The host knows the sign-in", result: "ok" as const, detail: "You are signed in." }];
  vi.mocked(api.connectSteps).mockResolvedValue({ checks });
  const asked = { ...unready("no-repo"), signIn: "aws-profile:default", checks, question: "Go on?" };
  vi.mocked(api.connectAccount).mockResolvedValue(asked);
  await user.click(screen.getByRole("button", { name: "Connect" }));
  await screen.findByRole("dialog", { name: "Make a public bucket?" });
  await screen.findByText("You are signed in.");
  await expectAccessible(container);
});

test("a code for a place, when setting up, and a new one with the question before a move", async () => {
  serve({ status: unready("no-repo") });
  const first = show(<App />);
  await first.user.click(await screen.findByRole("radio", { name: "I have a code from someone" }));
  await expectAccessible(first.container);
  first.unmount();

  history.replaceState(null, "", `/${PAGES.hosting}`);
  const destination = { name: "x", publishesWith: "an upload", signIn: "key", signsInWith: "a key" } as const;
  serve({ status: status({ destination: { ...destination, sharedBy: "" } }) });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("button", { name: "Give a new code" }));
  await expectAccessible(container);
  const address = "files+https://phils.example.com/guests/0123456789abcdef/";
  const bucket = { endpoint: "https://s3.example.com", region: "auto", bucket: "phils", prefix: "guests/x/" };
  const code = writePlaceCode({ address, ...bucket, keyId: "id", secret: "secret" });
  await user.type(screen.getByLabelText("New code for the place"), `${code}{Enter}`);
  await screen.findByRole("dialog", { name: "Move to another place?" });
  await expectAccessible(container);
});

test("hosting guests: the sign-in, the list of buckets, the boxes, a code, the guests, the questions and the commands", async () => {
  history.replaceState(null, "", `/${PAGES.hosting}`);
  const destination = { name: "x", publishesWith: "an upload", signIn: "key", signsInWith: "a key" } as const;
  const at = { host: "aws", bucket: "phils", region: "eu-west-1" } as const;
  serve({ status: status({ destination: { ...destination, shareable: at } }) });
  vi.mocked(api.buckets).mockResolvedValueOnce({ who: "an account" });
  vi.mocked(api.buckets).mockResolvedValue({ who: "an account", buckets: [{ bucket: "phils", region: "eu-west-1" }] });
  const folder = "0123456789abcdef";
  const two = { folder, label: "brian", made: MONDAY, publicKeys: [BRIAN, PHIL], bytes: 1000 };
  const guests = [two, { folder: "fedcba9876543210", publicKeys: [] }];
  vi.mocked(api.guests).mockResolvedValue({ who: "an account", bucket: "phils", guests });
  vi.mocked(api.createGuest).mockResolvedValue({
    folder,
    code: "nntp2-place-1.x",
    address: "files+https://x/",
    note: "x",
  });
  vi.mocked(api.removeGuest).mockResolvedValue({ question: "Go on?" });
  vi.mocked(api.createGuestLines).mockResolvedValue({ folder, commands: ["aws iam create-user"] });
  const { user, container, unmount } = show(<App />);
  await user.click(await screen.findByRole("tab", { name: "Content hosting for guests" }));
  await screen.findByText(/^This is for when you need to help your friends/);
  await expectAccessible(container);
  await user.click(press("Host guests at Amazon S3"));
  await expectAccessible(container);
  await user.click(press("Show me the commands instead"));
  await expectAccessible(container);
  await user.type(screen.getByLabelText("Label for the guest"), "brian");
  await user.click(press("Show the commands"));
  await screen.findByText("aws iam create-user");
  await expectAccessible(container);
  await user.click(press("Other commands"));
  await user.click(press("Back"));
  await user.click(press("Host guests at Amazon S3"));
  const signIn = async () => {
    await user.type(screen.getByLabelText("Key id for Amazon S3"), "id");
    await user.type(screen.getByLabelText("Secret for Amazon S3"), "secret{Enter}");
  };
  await signIn();
  await screen.findByLabelText("Name of the bucket");
  await expectAccessible(container);
  await user.click(press("Use another sign-in"));
  await signIn();
  await screen.findByRole("combobox", { name: "Bucket for your guests" });
  await expectAccessible(container);
  unmount();

  const asked = "2026-12-30T12:00:00Z";
  const buckets = [
    { at, asked, guests: [{ folder, label: "brian", made: MONDAY }, { folder: "a".repeat(16) }] },
    { at: { host: "backblaze", bucket: "phils" } as const, guests: [] },
  ];
  serve({
    status: status({ destination: { ...destination, shareable: at } }),
    memory: { memory: { preferences: { [GUEST_BUCKETS]: bucketsText(buckets) } } },
  });
  const second = show(<App />);
  await second.user.click(await screen.findByRole("tab", { name: "Content hosting for guests" }));
  await screen.findAllByTestId("guest-bucket");
  await second.user.click(press(/^phils Amazon/));
  await expectAccessible(second.container);
  await second.user.click(press("Forget this bucket: phils at Amazon S3"));
  await expectAccessible(second.container);
  await second.user.click(press("Cancel"));
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("no"));
  await second.user.click(press("Test the sign-in for phils at Amazon S3"));
  await expectAccessible(second.container);
  await signIn();
  await screen.findByRole("alert");
  await expectAccessible(second.container);
  await second.user.click(press("Use another key for phils at Amazon S3"));
  await signIn();
  await second.user.click(await screen.findByRole("button", { name: "New guest in phils at Amazon S3" }));
  await second.user.type(screen.getByLabelText("Label for the guest"), "phil");
  await expectAccessible(second.container);
  await second.user.click(press("Make a code"));
  await screen.findByText("nntp2-place-1.x");
  await expectAccessible(second.container);
  await second.user.click(screen.getAllByRole("button", { name: /^Remove files of/ })[0]!);
  await screen.findByRole("dialog", { name: "Remove the files?" });
  await expectAccessible(second.container);
});

test("hosting guests at Backblaze: the steps, an error, the guests, the questions and a bucket from before", async () => {
  history.replaceState(null, "", `/${PAGES.hosting}`);
  const setUp = {
    host: "backblaze",
    bucket: "nntp2-guests-0123456789ab",
    address: "https://f004.backblazeb2.com/file/nntp2-guests-0123456789ab/",
    keyName: "nntp2-hosting-01234567",
    file: "/home/phil/.nntp2/backblaze.json",
  } as const;
  const before = { at: { host: "backblaze", bucket: "phils" } as const, guests: [] };
  serve({ status: status(), memory: { memory: { preferences: { [GUEST_BUCKETS]: bucketsText([before]) } } } });
  vi.mocked(api.setUpHosting).mockRejectedValueOnce(new Error("no"));
  vi.mocked(api.setUpHosting).mockResolvedValueOnce({ setUp, note: "x" });
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("no"));
  const guests = [{ folder: "0123456789abcdef", label: "brian", publicKeys: [BRIAN, PHIL] }];
  vi.mocked(api.guests).mockResolvedValue({ who: "an account", bucket: setUp.bucket, guests });
  vi.mocked(api.endHosting).mockResolvedValue({ question: "Here alone?" });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("tab", { name: "Content hosting for guests" }));
  await user.click(await screen.findByRole("button", { name: "Host guests at Backblaze" }));
  await expectAccessible(container);
  await user.type(screen.getByLabelText("keyID"), "id");
  await user.type(screen.getByLabelText("applicationKey"), "secret{Enter}");
  await screen.findByRole("alert");
  await expectAccessible(container);
  await user.click(press("Set up"));
  await user.click(await screen.findByRole("button", { name: /^Ask again/ }));
  await screen.findByText("works as an account");
  await expectAccessible(container);
  await user.click(press(/^Take the sign-in away/));
  await expectAccessible(container);
  await user.click(press("Take it away"));
  await screen.findByText("Here alone?");
  await expectAccessible(container);
});

test("the feed and the connections, with an image, a placeholder and a warning", async () => {
  const { container } = await open();
  expect(container.querySelector(".markdown img"), "the image is shown").not.toBeNull();
  expect(screen.getByText("could not reach them")).toBeDefined();
  await expectAccessible(container);
});

test("the list of tags, with some and with none, and its link in the header", async () => {
  history.replaceState(null, "", `/${PAGES.tags}`);
  serve({ feed: feed(thread(item(BRIAN, "loaf", { name: "brian", tags: ["bread", "rye"] }))) });
  const { container, unmount } = show(<App />);
  const list = within(await screen.findByRole("list", { name: "Tags" }));
  expect(list.getAllByRole("listitem")).toHaveLength(2);
  expect(list.getByRole("link", { name: "#bread" }).getAttribute("href")).toBe(tagPage("bread"));
  const header = within(screen.getByRole("banner"));
  expect(header.getByRole("link", { name: "Tags" }).getAttribute("aria-current")).toBe("page");
  await expectAccessible(container);
  unmount();
  serve({ feed: feed() });
  const empty = show(<App />);
  await screen.findByText("Nothing you read has a tag.");
  await expectAccessible(empty.container);
});

test("the page of a tag, with a thread and with none", async () => {
  history.replaceState(null, "", `/${tagPage("bread")}`);
  const posts = [
    thread(item(BRIAN, "loaf", { name: "brian", text: "Proving #bread", tags: ["bread"] })),
    thread(item(PHIL, "other", { name: "phil", tags: ["rye"] })),
  ];
  const loaves = photo(BRIAN, "loaves", { item: item(BRIAN, "loaves", { name: "brian", tags: ["bread"] }) });
  serve({
    connections: connections([connection(BRIAN, "brian")]),
    feed: { ...feed(...posts), photos: [loaves] },
    groups: [group("1", [person(PHIL, "phil")], [message(PHIL, "more", { text: "more on #bread", tags: ["bread"] })])],
  });
  const { container } = show(<App />);
  await screen.findByRole("heading", { name: "#bread" });
  await screen.findByRole("link", { name: "more on #bread" });
  expect((await screen.findAllByRole("link", { name: "#bread" })).length).toBeGreaterThan(0);
  await expectAccessible(container);
  location.hash = tagPage("oat");
  await screen.findByText("Nothing you read has this tag.");
  await expectAccessible(container);
});

test("the page of a search, with a result of each kind, with none, and of an item that is not here", async () => {
  history.replaceState(null, "", `/${searchPage("text")}`);
  const to = [{ publicKey: ME, me: true }];
  serve({
    feed: feed(
      thread(item(BRIAN, "loaf", { name: "brian", title: "On bread", tags: ["bread"], private: { to, leftOut: [] } }), [
        thread(item(PHIL, "answer", { name: "phil" })),
      ]),
    ),
    groups: [group("1", [person(BRIAN, "brian")], [message(BRIAN, "soup")])],
  });
  const { container } = show(<App />);
  expect(within(await screen.findByRole("list", { name: "Results" })).getAllByRole("listitem")).toHaveLength(3);
  await expectAccessible(container);
  location.hash = searchPage("nowhere");
  await screen.findByText("Nothing found.");
  await expectAccessible(container);
  location.hash = `#/item/${PHIL}/${"9".repeat(32)}`;
  await screen.findByText(/^This is not here/);
  await expectAccessible(container);
});

test("an open edit, an open reply, the emoji to add, acknowledgements and a trust mark", async () => {
  const { user, container } = await open();
  expect(press("Confirm brian")).toBeDefined();
  await user.click(press("Acknowledge"));
  expect(screen.getByRole("dialog", { name: "Acknowledge this?" })).toBeDefined();
  await expectAccessible(container);
  await user.click(press("Cancel"));
  expect(screen.getByText("brian marked this as trustworthy")).toBeDefined();
  await user.click(press("Mark as trustworthy"));
  expect(screen.getByRole("dialog", { name: "Mark this as trustworthy?" })).toBeDefined();
  await expectAccessible(container);
  await user.click(press("Cancel"));
  await user.click(press("Edit"));
  await user.click(press("Reply"));
  await user.click(press("React"));
  await user.click(press("More emoji"));
  await expectAccessible(container);
});

test("votes: the line over the feed, a card to vote on, a broken one whose motion is gone, and the form", async () => {
  const question = item(PHIL, "vote", { name: "phil", title: "Tea or coffee?", type: "application/x-nntp2-motion" });
  delete (question as { text?: string }).text;
  const { user, container } = await open({
    feed: feed(
      { ...thread(item(ME, "mine", { title: "Hello" })) },
      { ...thread(question), motion: motion() },
      {
        missing: { ref: `${PHIL}/old`, author: PHIL, name: "phil" },
        replies: [],
        reactions: [],
        motion: motion({ key: `${PHIL}/old/1`, gone: true, todo: undefined, broken: ["phil voted twice."] }),
      },
    ),
  });
  // One in each home, and the one that shows.
  const waiting = () => within(screen.getAllByTestId("waiting").find((w) => w.closest("[hidden]") === null)!);
  expect(waiting().getByRole("link").getAttribute("href"), "from the posts").toBe("#/votes");
  await user.click(screen.getByRole("link", { name: "Votes" }));
  await waitFor(() => expect(screen.getAllByRole("group", { name: "Your vote" })).toHaveLength(1));
  expect(waiting().getByRole("button", { name: "Tea or coffee?" })).toBeDefined();
  await user.click(press("Start a vote"));
  await expectAccessible(container);
});

test("a private post being written, and one in the feed with its reply box open", async () => {
  const { user, container } = await open({
    feed: feed(
      thread(
        item(BRIAN, "secret", {
          title: "Hello",
          private: {
            to: [{ publicKey: ME, me: true }],
            leftOut: [{ publicKey: PHIL, name: "phil", me: false }],
          },
        }),
      ),
    ),
  });
  await user.click(screen.getByRole("radio", { name: "Private" }));
  await user.upload(container.querySelector<HTMLInputElement>("[data-testid=compose] input[type=file]")!, jpeg());
  await screen.findByText(/^In a private post, an image over 500 KB is made smaller/);
  await user.click(press("Reply"));
  expect(screen.getByRole("checkbox", { name: "brian" }).matches(":disabled")).toBe(true);
  await expectAccessible(container);
});

test("a group with a title, the list of groups, and the box to change the title", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const title = "Bike trip";
  const people = [person(BRIAN, "brian"), person(PHIL, "phil"), person("d".repeat(64), "tester")];
  const lines = [message(ME, "hello"), message(BRIAN, "change", { groupTitle: title, text: title })];
  serve({ groups: [group("1", people, lines, { title }), group("2", people.slice(1))] });
  history.replaceState(null, "", `/${PAGES.messages}/${"1".repeat(64)}`);
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("button", { name: title }));
  await expectAccessible(container);
  await user.type(screen.getByRole("textbox", { name: "Title of the group" }), "x".repeat(81));
  expect(screen.getByRole("alert")).toBeDefined();
  await expectAccessible(container);
  await user.keyboard("{Escape}");
  await expectAccessible(container);
});

test("the photos: a card with hearts, one of your own, the box with a picture chosen, and a tag", async () => {
  vi.mocked(openPicture).mockResolvedValue({ bitmap: {} as CanvasImageSource, width: 400, height: 200 });
  history.replaceState(null, "", `/${PAGES.photos}`);
  const hearts = { emoji: "❤️", count: 2, mine: true, names: ["brian"], people: [] };
  const loaves = photo(BRIAN, "loaves", {
    item: item(BRIAN, "loaves", { name: "brian", tags: ["bread"], files: [] }),
    alt: "two loaves",
    caption: "Proving overnight #bread",
    hearts,
  });
  serve({
    connections: connections([connection(BRIAN, "brian")]),
    feed: { ...feed(), photos: [loaves, photo(ME, "mine")] },
  });
  const { user, container } = show(<App />);
  await screen.findByRole("heading", { name: "Photo feed" });
  expect(await screen.findAllByTestId("photo")).toHaveLength(2);
  await expectAccessible(container);

  await user.upload(container.querySelector<HTMLInputElement>(".photos-page input[type=file]")!, jpeg());
  await screen.findByRole("slider", { name: "Position the photo" });
  await user.type(screen.getByRole("textbox", { name: "Caption" }), "a".repeat(3));
  await expectAccessible(container);

  await user.click(screen.getByRole("button", { name: "Remove" }));
  await screen.findByRole("dialog", { name: "Remove this photo?" });
  await expectAccessible(container);
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

  location.hash = photosPage("bread");
  await screen.findByText(/Photos tagged #bread/);
  await expectAccessible(container);
  history.replaceState(null, "", "/");
});

test("the events: one to come, one of your own with its edit open, one cancelled, one past, and the box", async () => {
  history.replaceState(null, "", `/${PAGES.events}`);
  const mine = event(ME, "3".repeat(32), { ends: "2999-01-09T12:00:00Z" });
  serve({
    feed: {
      ...feed(),
      events: [
        event(PHIL, "1".repeat(32), { readsYou: false }),
        mine,
        event(PHIL, "4".repeat(32), { state: "cancelled" }),
        event(PHIL, "5".repeat(32), { state: "past", when: MONDAY }),
      ],
    },
    connections: connections([connection(PHIL, "phil")]),
  });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("button", { name: "Show past" }));
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await user.type(screen.getAllByRole("textbox", { name: "Title" })[0]!, "x");
  await user.click(screen.getByRole("button", { name: "Publish event" }));
  expect(screen.getByRole("alert").textContent).toBe("Say when it starts.");
  // Private, with someone who cannot be invited.
  await user.click(within(screen.getByTestId("post-event")).getByRole("radio", { name: "Private" }));
  await screen.findByRole("group", { name: /^Who is invited/ });
  await expectAccessible(container);
});

test("the dates of an offer of your own: four of them, one cancelled, and the form for one more", async () => {
  history.replaceState(null, "", `/${PAGES.offers}`);
  const dates = [1, 2, 3, 4].map((n) =>
    event(ME, String(n).repeat(32), { when: `2999-01-0${n}T10:00:00Z`, state: n === 2 ? "cancelled" : "coming" }),
  );
  serve({ feed: { ...feed(), offers: [offer(ME, "7".repeat(32), { kind: "teach", dates })] } });
  const { user, container } = show(<App />);
  await user.click(await screen.findByRole("button", { name: "1 more date" }));
  await user.click(screen.getByRole("button", { name: "Add a date" }));
  await user.type(screen.getByRole("textbox", { name: "About the date" }), "x");
  await user.click(screen.getByRole("button", { name: "Publish date" }));
  expect(screen.getByRole("alert").textContent).toBe("Say when it starts.");
  await expectAccessible(container);
});

test("links to items: in a sentence, and a card in each of its states, with the question before a fetch", async () => {
  const id = (n: number) => `${BRIAN}/${String(n).repeat(32)}`;
  const link = (n: number) => ({ ref: id(n), author: BRIAN, name: "brian" });
  const words = [1, 2, 3, 4].map((n) => `[item ${n}](nntp2:${id(n)})`);
  const ghostly = { kind: "post", created: MONDAY, start: "Found.", ghost: true, foundOnly: true } as const;
  const links: LinkView[] = [
    { ...link(1), item: { kind: "post", created: MONDAY, title: "On bread", start: "Prove it." } },
    { ...link(2), private: true },
    { ...link(3), missing: { located: true } },
    { ...link(4), item: { ...ghostly, followed: { publicKey: PHIL, name: "phil", handle: "brianKantor" } } },
  ];
  const text = [`See ${words.join(", ")}.`, ...words].join("\n\n");
  serve({ feed: feed(thread(item(PHIL, "linking", { name: "phil", text, links }))) });
  const { user, container } = show(<App />);
  expect(await screen.findAllByTestId("item-card")).toHaveLength(4);
  await expectAccessible(container);
  await user.click(screen.getByRole("button", { name: "Try to fetch: the item by brian" }));
  expect(screen.getByRole("dialog", { name: "Fetch this item?" })).toBeDefined();
  await expectAccessible(container);
});

test("the finder of an item to link to, with results and with none", async () => {
  const { user, container } = await open();
  await user.click(press("Link to an item"));
  const field = screen.getByRole("combobox", { name: "Find an item to link to" });
  await expectAccessible(container);
  await user.type(field, "text");
  const list = within(screen.getByRole("listbox", { name: "Items" }));
  expect(list.getAllByRole("option", { selected: true })).toHaveLength(1);
  await expectAccessible(container);
});

test("a chat with a card, a private one and one that does not open, and the finder at its box", async () => {
  const to = (n: number) => ({ ref: `${BRIAN}/${String(n).repeat(32)}`, author: BRIAN, name: "brian" });
  const links: LinkView[] = [
    { ...to(1), item: { kind: "post", created: MONDAY, title: "On bread", start: "Prove it." } },
    { ...to(2), private: true, item: { kind: "message", created: MONDAY, start: "On Friday." } },
    { ...to(3), private: true },
  ];
  const text = links.map(({ ref }) => `[this](nntp2:${ref})`).join("\n\n");
  const chat = group("1", [person(PHIL, "phil")], [message(PHIL, "linking", { text, links })]);
  serve({ groups: [chat] });
  location.hash = `#/messages/${chat.id}`;
  const { user, container } = show(<App />);
  expect(await screen.findAllByTestId("item-card")).toHaveLength(3);
  await expectAccessible(container);
  await user.type(screen.getByRole("textbox", { name: "Message" }), "[[[[this");
  const list = within(screen.getByRole("listbox", { name: "Items" }));
  expect(list.getAllByRole("option")).toHaveLength(1);
  await expectAccessible(container);
});

test("an image that is chosen", async () => {
  const { user, container } = await open();
  const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
  await user.upload(input, new File([new Uint8Array([0xff, 0xd8, 0xff])], "cat.jpg", { type: "image/jpeg" }));
  await screen.findByRole("button", { name: "Remove image" });
  await expectAccessible(container);
});

test("someone who moved: the line over the feed, their row, their details and the question", async () => {
  const elsewhere = [{ publicKey: BRIAN, name: "brian", location: "https://example.com/other.git" }];
  const phil = connection(PHIL, "phil", { moved: "https://example.com/phil.git", elsewhere });
  const { user, container } = await open({ connections: connections([connection(BRIAN, "brian"), phil]) });
  expect(await screen.findByTestId("moved")).toBeDefined();
  await expectAccessible(container);

  await user.click(screen.getByRole("link", { name: "phil has moved: see what to do" }));
  await screen.findByTestId("follow");
  await user.click(press("Details of phil"));
  await user.click(screen.getByText("Their address changed"));
  await expectAccessible(container);
  await user.click(press("Close"));

  vi.mocked(api.moveConnection).mockResolvedValue({ ...connections([phil]), question: "Read them here anyway?" });
  await user.click(press(/^Try there/));
  await screen.findByRole("dialog");
  await expectAccessible(container);
});

test("moving your own repository: the form, the move that goes on, and a post about it", async () => {
  const { user, container, unmount } = await open();
  location.hash = PAGES.hosting;
  await user.click(await screen.findByText("Move to another place"));
  await expectAccessible(container);
  unmount();

  const moving = { from: "https://example.com/old.git", told: false, stillThere: [{ publicKey: PHIL, name: "phil" }] };
  const again = await open({ status: status({ moving }) });
  await again.user.click(await screen.findByRole("button", { name: "Tell everyone" }));
  await expectAccessible(again.container);
});

test("the profile, and the form that changes it", async () => {
  const { user, container } = await open({
    status: status({ otherProfiles: [BRIAN] }),
    publish: unpublished({ older: 3, upgrades: ["Titles can be longer."] }),
  });
  location.hash = "#/profile";
  await screen.findByRole("heading", { name: "facetcounter-test" });
  await expectAccessible(container);
  await user.click(press("Edit", screen.getByRole("main")));
  await expectAccessible(container);
});

test("ghosts: beside a name, in a thread, standing in for a reply, and the page of them with everything open", async () => {
  const followed = { publicKey: PHIL, name: "phil", handle: "brianKantor" };
  const post = item(PHIL, "post", { title: "Hello", name: "phil" });
  const { user, container } = await open({
    connections: connections([connection(PHIL, "phil")]),
    feed: {
      photos: [],
      offers: [],
      events: [],
      newest: newest(),
      threads: [
        thread(post, [
          thread(item(BRIAN, "found", { ghost: true, followed })),
          {
            missing: {
              ref: `${BRIAN}/standing`,
              author: BRIAN,
              ghost: { followed, located: true, earlier: true, problem: "It is not in their repository." },
            },
            replies: [thread(item(PHIL, "answer", { name: "phil" }))],
            reactions: [],
          },
          {
            missing: { ref: `${BRIAN}/nowhere`, author: BRIAN, ghost: { located: false, earlier: true } },
            replies: [thread(item(PHIL, "other", { name: "phil" }))],
            reactions: [],
          },
        ]),
      ],
      ghosts: { [PHIL]: { latest: 3 } },
      checks: { [`${PHIL}/post`]: { of: 2, failed: 1, replies: 1 } },
    },
    ghosts: ghosts(
      ghost(BRIAN, {
        line: { type: "pull", location: "https://example.com/a.git", handle: "brianKantor" },
        answered: { count: 1, first: MONDAY, latest: MONDAY },
        threads: [{ missing: { ref: `${BRIAN}/gone`, author: BRIAN }, replies: [thread(post)], reactions: [] }],
        problem: "Could not read it.",
      }),
      ghost(ME, { located: false }),
    ),
  });
  await expectAccessible(container);
  await user.click(press("Check for ghosts"));
  expect(screen.getByRole("dialog", { name: "Read people you do not follow?" })).toBeDefined();
  await expectAccessible(container);
  await user.click(press("Cancel"));

  vi.mocked(api.previewGhost).mockResolvedValue({
    publicKey: BRIAN,
    location: "https://example.com/a.git",
    posts: [item(BRIAN, "theirs", { ghost: true })],
  });
  location.hash = `#/ghosts/${PHIL}`;
  await user.click(await screen.findByRole("button", { name: "Show phil's answers" }));
  await user.click(press("Preview their posts"));
  await user.click(press("Read them"));
  await screen.findByText("The text of theirs");
  await expectAccessible(container);
});

test("messages: a new one, a group, its dialogs, and one that is not read", async () => {
  const address = "https://example.com/brian.git";
  const followed = { publicKey: PHIL, name: "phil", handle: "brianKantor" };
  const people = [person(PHIL, "phil"), person(BRIAN, undefined, { followed, location: address })];
  const { user, container } = await open({
    connections: connections([connection(PHIL, "phil")]),
    groups: [
      group(
        "1",
        people,
        [
          message(BRIAN, "one"),
          message(ME, "two", { unpublished: true }),
          message(BRIAN, "three", { partly: true }),
          message(ME, "big", { text: "👍🎉" }),
        ],
        { warnings: ["Gone."] },
      ),
      group("2", [person(PHIL, "phil")], [], { reading: false }),
    ],
  });
  location.hash = "#/messages";
  await screen.findByRole("checkbox", { name: "phil" });
  await expectAccessible(container);
  location.hash = `#/messages/${"1".repeat(64)}`;
  await screen.findByText("The text of one");
  expect(screen.getByText("Part of this message needs a newer nntp2.")).toBeDefined();
  await expectAccessible(container);
  const main = screen.getByRole("main");
  await user.click(press("Add an emoji to your message", main));
  await waitFor(() => expect(container.querySelector("emoji-picker")).not.toBeNull());
  await expectAccessible(container);
  await user.keyboard("{Escape}");
  await user.click(press("Stop reading", main));
  await expectAccessible(container);
  await user.click(press("Cancel"));
  await user.click(press(/^Add connection:/, main));
  await expectAccessible(container);
  await user.click(press("Cancel"));
  await user.click(press("Edit", main));
  await expectAccessible(container);
  location.hash = `#/messages/${"2".repeat(64)}`;
  await screen.findByRole("button", { name: "Read it again" });
  await expectAccessible(container);
});

test("the preferences, before and after setting up", async () => {
  const { container, unmount } = await open();
  location.hash = "#/preferences";
  await screen.findByRole("checkbox", { name: /^Ask before publishing something private/ });
  await expectAccessible(container);
  unmount();
  serve({ status: unready("no-repo") });
  const before = show(<App />);
  await screen.findByRole("radio", { name: "Match the system" });
  await expectAccessible(before.container);
});

test.each([
  ["Publish", "Publish"],
  ["Fetch and publish", "Fetch and publish"],
  ["Details of brian", "brian"],
  ["Remove", "Remove this post?"],
] as const)('the dialog that "%s" opens', async (name, title) => {
  const { user, container } = await open();
  await user.click(press(name));
  expect(screen.getByRole("dialog", { name: title })).toBeDefined();
  await expectAccessible(container);
});

test("the question that a pull at the top of the page opens", async () => {
  const { user, container } = await open();
  fireEvent.wheel(document.body, { deltaY: -SCROLL });
  expect(screen.getByRole("dialog", { name: "Fetch from your connections?" })).toBeDefined();
  await user.click(screen.getByRole("checkbox", { name: "Don't show this again" }));
  await expectAccessible(container);
});

test("the details of a connection, with what is known about them and how well the user knows them", async () => {
  const answers = { count: 2, first: "2026-05-03T10:00:00Z", latest: "2026-06-03T10:00:00Z" };
  const known = { since: answers.first, theirs: { follows: true, trust: 4 as const }, answered: answers, answers };
  const { user, container } = await open({ known });
  await user.click(press("Details of brian"));
  await screen.findByText("brian knows you well.");
  await user.selectOptions(screen.getByRole("combobox", { name: "How well you know them" }), "I know them solidly");
  await expectAccessible(container);
});

test("the question before a connection is removed", async () => {
  const { user, container } = await open();
  await user.click(press("Details of brian"));
  await user.click(press("Remove", screen.getByRole("dialog")));
  await expectAccessible(container);
});

test("the page of connections, with one that failed its test and an address that cannot be added", async () => {
  const { user, container } = await open();
  location.hash = PAGES.connections;
  await screen.findByRole("heading", { name: "Your connections" });
  await expectAccessible(container);
  const { location: address } = connection(BRIAN, "brian").connection;
  vi.mocked(api.troubleshoot).mockResolvedValue({
    location: address,
    checks: [{ name: "The network", result: "problem", detail: "No answer.", fix: "Connect to it." }],
  });
  await user.click(press("Test brian"));
  await screen.findByTestId("check");
  await expectAccessible(container);

  vi.mocked(api.find).mockResolvedValue({ found: [{ location: address, problem: "could not read it" }] });
  await user.type(screen.getByRole("textbox", { name: "Location" }), address);
  await user.click(press("Show their public key"));
  await user.click(await screen.findByRole("button", { name: "Troubleshoot" }));
  await waitFor(() => expect(screen.getAllByTestId("check")).toHaveLength(2));
  await expectAccessible(container);
  await user.type(screen.getByRole("textbox", { name: /^Their public key/ }), PHIL);
  await screen.findByTestId("key-to-check");
  await expectAccessible(container);
});

test.each([
  ["Update", {}],
  ["How to update", { blocked: "The new version needs other tools.", commands: ["cd /nntp2", "npm start"] }],
] as const)('the dialog that "%s" opens', async (name, change) => {
  const { user, container } = await open({ app: outdated(change) });
  await user.click(await screen.findByRole("button", { name }));
  expect(screen.getByRole("dialog", { name: `${name} nntp2` })).toBeDefined();
  await expectAccessible(container);
});

test.each([
  ["Restart", {}],
  ["How to restart", { blocked: { why: "The code needs other tools now.", commands: ["cd /nntp2", "npm start"] } }],
] as const)('the notice to start again, and the dialog that "%s" opens', async (name, change) => {
  const { user, container } = await open({ server: server({ stale: true, ...change }) });
  await user.click(await screen.findByRole("button", { name }));
  expect(screen.getByRole("dialog", { name: `${name} nntp2` })).toBeDefined();
  await expectAccessible(container);
});

test("a file that stops a publish, and the question before it is removed", async () => {
  const what = {
    problem: "a/1.txt: no signature line",
    kind: "item",
    ref: "a/1",
    path: "a/1.txt",
    sent: "no",
  } as const;
  const { user, container } = await open({ publish: unpublished({ problems: [what.problem], removable: [what] }) });
  await user.click(screen.getByTestId("publish-summary"));
  await expectAccessible(container);
  await user.click(press("Remove", screen.getByTestId("unpublished")));
  expect(screen.getByRole("dialog", { name: "Remove this file?" })).toBeDefined();
  await expectAccessible(container);
});

test("the question before everything is discarded", async () => {
  const of = { what: "your post", private: false, becomes: "deleted" } as const;
  const discards = [
    { ...of, path: "a/1.txt" },
    { ...of, path: "b/1.txt", unsure: true },
  ] as const;
  const changes = [{ path: "a/1.txt", kind: "new", what: "your post", private: false }] as const;
  const { user, container } = await open({ publish: unpublished({ changes, discards }) });
  await user.click(screen.getByTestId("publish-summary"));
  await user.click(press("Discard all", screen.getByTestId("unpublished")));
  expect(screen.getByRole("dialog", { name: "Discard all changes?" })).toBeDefined();
  await expectAccessible(container);
});

test("every piece that the pages are built from", async () => {
  const nothing = () => {};
  const { container } = show(
    <main>
      <h1>Pieces</h1>
      <Section label="Connections" actions={<Act>Add</Act>}>
        <Rows>
          <Row start="brian" end={<Act aria-pressed>Show</Act>}>
            <Meta>
              <PublicKey id={BRIAN} /> <Time at={MONDAY} /> <Tag>vote</Tag>
            </Meta>
          </Row>
        </Rows>
        <Actions>
          <Button>Post</Button>
          <Button danger>Remove</Button>
          <Act href="#/votes">
            Votes
            <NewMark />
          </Act>
        </Actions>
      </Section>
      <Fold open={false} onToggle={() => undefined} label="A bucket" under="2 guests" />
      <Tabbed label="Parts" tabs={[{ id: "a", name: "A part", panel: "What is in it" }]} open="a" onOpen={nothing} />
      <Status kind="waits" action={<Act>Publish</Act>}>
        Not published yet.
      </Status>
      <Notice kind="done">Published.</Notice>
      <ErrorText error={new Error("It broke.")} />
      <Field label="Location" hint="Where it is." error="That is no address.">
        {(control) => <input {...control} />}
      </Field>
      <Choices legend="Look" one>
        <Choice chosen onChange={nothing} note="As the system has it.">
          Match the system
        </Choice>
        <Choice chosen={false} onChange={nothing}>
          Dark
        </Choice>
      </Choices>
      <Choice chosen={false} onChange={nothing}>
        Ask again
      </Choice>
      <KeyValue>
        <Pair name="Handle">brianKantor</Pair>
      </KeyValue>
      <Table>
        <thead>
          <tr>
            <th scope="col">Name</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>brian</td>
          </tr>
        </tbody>
      </Table>
      <Dialog title="Sure?" onClose={nothing}>
        <Button>Yes</Button>
      </Dialog>
    </main>,
  );
  await expectAccessible(container);
});

test("the question before a private memory that does not open is replaced", async () => {
  const problem = "Your private memory cannot be used: it does not open with your key.";
  serve({ memory: { memory: {}, problem } });
  vi.mocked(api.setMemory).mockResolvedValue({ memory: {}, problem, question: "Replace it with a new one?" });
  location.hash = PAGES.preferences;
  const { user, baseElement } = show(<App />);
  await screen.findByText(problem);
  await user.click(screen.getByRole("radio", { name: "Light" }));
  await screen.findByRole("dialog", { name: "Replace your private memory?" });
  await expectAccessible(baseElement);
});

test("the menus of the header, each open, and the page of hosting under the link that closes it", async () => {
  const { user, container } = await open();
  await user.click(screen.getByRole("button", { name: /^facetcounter-test/ }));
  await screen.findByRole("button", { name: "Copy connection string" });
  await expectAccessible(container);
  await user.click(screen.getByRole("button", { name: "Profile, hosting and settings" }));
  await expectAccessible(container);
  await user.click(await screen.findByRole("link", { name: "Publishing and hosting" }));
  await screen.findByRole("link", { name: "Close publishing and hosting" });
  await screen.findByRole("tab", { name: "Where you publish" });
  await expectAccessible(container);
});
