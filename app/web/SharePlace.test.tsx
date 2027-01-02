import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { Buckets, Destination, GuestCode, Guests, GuestView, MemoryView } from "../types.ts";
import { api } from "./api.ts";
import { BUCKET_NAME } from "../../src/guests/hosts.ts";
import { BUCKET_PATTERN } from "./BucketFields.tsx";
import { LABEL_PATTERN } from "./LabelBox.tsx";
import { mutationCache } from "./operations.ts";
import { Place } from "./Place.tsx";
import { useStatus } from "./queries.ts";
import { BRIAN, MONDAY, PHIL, serve, show, status } from "./testing.tsx";

vi.mock("./api.ts");

const SECRET = "Recognise-Me";
const CODE = "nntp2-place-1.Recognise-The-Code";
const FOLDER = "0123456789abcdef";
const OLD = "fedcba9876543210";
const ADDRESS = `files+https://phils.s3.eu-west-1.amazonaws.com/guests/${FOLDER}/`;
const AT = { host: "aws", bucket: "phils", region: "eu-west-1" } as const;
const PROFILE = { signIn: "aws-profile:work" };
const PASTED = { keyId: "id", secret: SECRET };
/** Phil, who publishes in a bucket of his own. */
const phil = (more: Partial<Destination> = {}) =>
  status({
    location: "files+https://phils.s3.eu-west-1.amazonaws.com/",
    destination: {
      name: "phils.s3.eu-west-1.amazonaws.com",
      publishesWith: "an upload",
      signIn: "key",
      signsInWith: "a key in .env",
      shareable: AT,
      ...more,
    },
  });
const guestsOf = (...guests: GuestView[]): Guests => ({ who: "the account 123456789012", bucket: "phils", guests });
const brian: GuestView = { folder: FOLDER, label: "brian", made: MONDAY, publicKeys: [BRIAN] };
const ended: GuestView = { folder: OLD, publicKeys: [PHIL] };
const made = (more: Partial<GuestCode> = {}): GuestCode => ({ folder: FOLDER, code: CODE, address: ADDRESS, ...more });

/** "Where you publish", as the profile page shows it. */
function Page() {
  const { data } = useStatus();
  return <main tabIndex={-1}>{data !== undefined && <Place status={data} />}</main>;
}
const press = (name: string | RegExp) => screen.getByRole("button", { name });
const remembers = (value: object): MemoryView => ({
  memory: { preferences: { "guest-bucket": JSON.stringify(value) } },
});
/** Opens the panel, by default on the bucket that is remembered. */
async function open(you = phil(), memory = remembers(AT)) {
  serve({ status: you, memory });
  const shown = show(<Page />);
  await shown.user.click(await screen.findByRole("button", { name: "Set up content hosting for guests" }));
  return shown;
}
/** Signs in with a key that is pasted, and finds `guests`. */
async function signedIn(...guests: GuestView[]) {
  vi.mocked(api.guests).mockResolvedValue(guestsOf(...guests));
  const shown = await open();
  await shown.user.type(screen.getByLabelText("Key id for Amazon S3"), "id");
  await shown.user.type(screen.getByLabelText("Secret for Amazon S3"), `${SECRET}{Enter}`);
  await screen.findByText("You are signed in to the account 123456789012.");
  return shown;
}
const kept = () =>
  JSON.stringify(mutationCache.getAll().map(({ state }) => [state.variables, state.data, state.error?.message]));

beforeEach(() => {
  vi.resetAllMocks();
  mutationCache.clear();
});

const EMPTY: MemoryView = { memory: {} };
const LIST: Buckets = {
  who: "the account 123456789012",
  buckets: [
    { bucket: "other", region: "sa-east-1" },
    { bucket: "phils", region: "eu-west-1" },
  ],
};
/** What the private memory has by now, as the page sent it. */
const memoryNow = async () => JSON.stringify(await api.memory());
const pasteKey = async (user: Awaited<ReturnType<typeof open>>["user"], host = "Amazon S3") => {
  await user.type(screen.getByLabelText(`Key id for ${host}`), "Recognise-Id");
  await user.type(screen.getByLabelText(`Secret for ${host}`), `${SECRET}{Enter}`);
};
const atGitHub = () => status();

test("someone at GitHub signs in, picks a bucket from the list, and the next time it opens on that bucket", async () => {
  vi.mocked(api.findSignIns).mockResolvedValue({ found: [{ ...PROFILE, name: "work" }] });
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(), bucket: "other" });
  const { user } = await open(atGitHub(), EMPTY);
  const where = within(screen.getByRole("group", { name: "Where is the bucket for your guests?" }));
  expect(where.getByRole<HTMLInputElement>("radio", { name: "Amazon S3" }).checked).toBe(true);
  await user.click(press("Look on this computer"));
  await user.click(await screen.findByRole("radio", { name: "The profile work" }));
  await user.click(press("Sign in"));
  const list = await screen.findByRole("combobox", { name: "Bucket for your guests" });
  expect(api.buckets).toHaveBeenCalledWith({ host: "aws", ...PROFILE });
  expect(screen.queryByRole("combobox", { name: "Region" }), "the host says it").toBeNull();
  expect((press("Use this bucket") as HTMLButtonElement).disabled, "none is chosen for them").toBe(true);
  await user.selectOptions(list, "other");
  await user.click(press("Use this bucket"));
  await screen.findByText("There are no guests.");
  const other = { host: "aws", bucket: "other", region: "sa-east-1" };
  expect(api.guests).toHaveBeenCalledWith({ ...other, ...PROFILE, sizes: false });
  await waitFor(() => expect(api.setMemory).toHaveBeenCalled());
  expect(api.setMemory).toHaveBeenCalledWith({
    part: "preferences",
    value: { "guest-bucket": JSON.stringify({ ...other, ...PROFILE }) },
  });
  await user.click(press("Close"));

  await user.click(press("Set up content hosting for guests"));
  expect(screen.getByText("other").parentElement!.textContent).toBe(
    "Your guests publish in the bucket other, at Amazon S3 in sa-east-1.",
  );
  // One press, with no look at this computer.
  await user.click(press("Sign in"));
  await screen.findByText("There are no guests.");
  expect(api.guests).toHaveBeenLastCalledWith({ ...other, ...PROFILE, sizes: false });
  expect(api.buckets).toHaveBeenCalledTimes(1);
});

test("the private memory and the page keep nothing of a key that was pasted", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.guests).mockResolvedValue(guestsOf());
  vi.mocked(api.createGuest).mockResolvedValue(made());
  const { user } = await open(atGitHub(), EMPTY);
  await pasteKey(user);
  await user.selectOptions(await screen.findByRole("combobox", { name: "Bucket for your guests" }), "phils");
  await user.click(press("Use this bucket"));
  await user.type(await screen.findByLabelText("Label for the guest"), "brian{Enter}");
  await screen.findByText(CODE);
  await waitFor(async () => expect(await memoryNow()).toContain("phils"));
  const sent = JSON.stringify(vi.mocked(api.setMemory).mock.calls);
  for (const text of [sent, await memoryNow(), kept(), JSON.stringify({ ...localStorage })]) {
    expect(text).not.toMatch(/Recognise/);
  }
});

test("the bucket where the user publishes comes first, and is chosen", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  const { user } = await open(phil(), EMPTY);
  await pasteKey(user);
  const list = await screen.findByRole<HTMLSelectElement>("combobox", { name: "Bucket for your guests" });
  expect(list.value).toBe("phils");
  expect([...list.options].map(({ text }) => text)).toEqual(["phils, where you publish", "other, in sa-east-1"]);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Content hosting for guests" }));
});

test("a sign-in that may not list buckets gets a box for the name, and at Amazon one for the region", async () => {
  vi.mocked(api.buckets).mockResolvedValue({ who: LIST.who });
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("there is no bucket called mine"));
  vi.mocked(api.guests).mockResolvedValue(guestsOf());
  const { user } = await open(atGitHub(), EMPTY);
  await pasteKey(user);
  await user.type(await screen.findByLabelText("Name of the bucket"), "mine");
  expect((press("Use this bucket") as HTMLButtonElement).disabled).toBe(true);
  await user.type(screen.getByRole("combobox", { name: "Region" }), "eu-west-1");
  await user.click(press("Use this bucket"));
  expect((await screen.findByRole("alert")).textContent).toContain("there is no bucket called mine");
  expect(api.setMemory, "one that the host does not have is not remembered").not.toHaveBeenCalled();
  await user.click(press("Use this bucket"));
  await screen.findByText("There are no guests.");
  expect(api.guests).toHaveBeenLastCalledWith({
    ...{ host: "aws", bucket: "mine", region: "eu-west-1" },
    ...{ keyId: "Recognise-Id", secret: SECRET, sizes: false },
  });
});

test("at Backblaze the box asks for no region, and an account with no bucket is told to make one", async () => {
  vi.mocked(api.buckets).mockResolvedValueOnce({ who: "an account" });
  vi.mocked(api.buckets).mockResolvedValueOnce({ who: "an account", buckets: [] });
  const { user } = await open(atGitHub(), EMPTY);
  await user.click(screen.getByRole("radio", { name: "Backblaze B2" }));
  await pasteKey(user, "Backblaze B2");
  await screen.findByLabelText("Name of the bucket");
  expect(screen.queryByRole("combobox", { name: "Region" })).toBeNull();
  await user.click(press("Use another sign-in"));
  await pasteKey(user, "Backblaze B2");
  await screen.findByText(/^There are no buckets in this account/);
});

test("another bucket can be used before the sign-in and after it, and what is done goes to the one that shows", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.stopGuest).mockResolvedValue(guestsOf());
  const { user } = await signedIn(brian);
  vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(brian), bucket: "other" });
  await user.click(press("Use another bucket"));
  await user.selectOptions(await screen.findByRole("combobox", { name: "Bucket for your guests" }), "other");
  expect(screen.queryByLabelText("Secret for Amazon S3"), "they are signed in").toBeNull();
  await user.click(press("Use this bucket"));
  await user.click(await screen.findByRole("button", { name: "Stop the code of brian" }));
  const other = { host: "aws", bucket: "other", region: "sa-east-1" };
  expect(api.stopGuest).toHaveBeenCalledWith({ ...other, ...PASTED, folder: FOLDER });
  await user.click(press("Use another sign-in"));
  expect(screen.getByText("other")).toBeDefined();
  await user.click(press("Use another bucket"));
  expect(screen.getByRole("group", { name: "Where is the bucket for your guests?" })).toBeDefined();
});

test("it says what the user takes on before it asks for anything, and a wrong sign-in is not held", async () => {
  vi.mocked(api.guests).mockRejectedValue(new Error("could not sign in to Amazon"));
  const { user } = await open();
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
  expect(screen.getByText(/^You pay for what your guests keep/)).toBeDefined();
  const [id, secret] = [screen.getByLabelText("Key id for Amazon S3"), screen.getByLabelText("Secret for Amazon S3")];
  for (const box of [id, secret]) expect(box.getAttribute("type")).toBe("password");
  await user.type(id, "id");
  await user.type(secret, SECRET);
  await user.click(press("Sign in"));
  expect((await screen.findByRole("alert")).textContent).toContain("could not sign in to Amazon");
  expect(api.guests).toHaveBeenCalledWith({ ...AT, ...PASTED, sizes: false });
  expect([id, secret].map((box) => (box as HTMLInputElement).value)).toEqual(["", ""]);
  expect(document.activeElement).toBe(id);
  expect(kept()).not.toContain(SECRET);
});

test("a profile that cannot be used for a place can be used here", async () => {
  vi.mocked(api.findSignIns).mockResolvedValue({
    found: [{ ...PROFILE, name: "work", problem: "it signs in through the browser" }],
  });
  vi.mocked(api.guests).mockResolvedValue(guestsOf());
  const { user } = await open();
  await user.click(press("Look on this computer"));
  await user.click(await screen.findByRole("radio", { name: "The profile work" }));
  expect(screen.queryByLabelText("Secret for Amazon S3")).toBeNull();
  await user.click(press("Sign in"));
  await screen.findByText("There are no guests.");
  expect(api.guests).toHaveBeenCalledWith({ ...AT, ...PROFILE, sizes: false });
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Content hosting for guests" }));
});

test("at Backblaze there is a key to paste, and nothing of Amazon's", async () => {
  await open(phil({ shareable: { host: "backblaze", bucket: "phils", region: "us-west-004" } }), EMPTY);
  expect(screen.getByLabelText("Key id for Backblaze B2")).toBeDefined();
  for (const name of ["Look on this computer", "Show me the commands instead"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
});

test("a code is shown once with a button that copies it, its guest is in the list, and the page keeps neither secret", async () => {
  vi.mocked(api.createGuest).mockResolvedValue(made({ note: "nobody could check it" }));
  const { user, container } = await signedIn();
  const write = vi.spyOn(navigator.clipboard, "writeText");
  expect((press("Make a code") as HTMLButtonElement).disabled).toBe(true);
  await user.type(screen.getByLabelText("Label for the guest"), " brian{Enter}");
  expect(api.createGuest, "the pattern takes no space").not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText("Label for the guest"));
  await user.type(screen.getByLabelText("Label for the guest"), "brian");
  await user.click(press("Make a code"));
  expect(await screen.findByText(CODE)).toBeDefined();
  expect(api.createGuest).toHaveBeenCalledWith({ ...AT, ...PASTED, label: "brian" });
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "The code for your guest" }));
  expect(screen.getByText("nobody could check it")).toBeDefined();
  expect(within(screen.getByRole("list", { name: "Guests" })).getByText("brian")).toBeDefined();
  await user.click(press("Copy the code"));
  expect(write).toHaveBeenCalledWith(CODE);
  await user.click(press("I have the code"));
  expect(container.textContent).not.toContain(CODE);
  expect(screen.getByLabelText("Label for the guest")).toBeDefined();
  for (const secret of [SECRET, CODE]) expect(kept()).not.toContain(secret);
});

test("stopping a code sends the sign-in again, drops a code that is shown for it, and leaves the files to remove", async () => {
  vi.mocked(api.createGuest).mockResolvedValue(made());
  vi.mocked(api.stopGuest).mockResolvedValue(guestsOf({ folder: FOLDER, publicKeys: [BRIAN] }));
  const { user } = await signedIn(ended);
  await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
  await screen.findByText(CODE);
  expect(screen.queryByRole("button", { name: `Remove files of the folder ${FOLDER}` }), "its code works").toBeNull();
  await user.click(press("Stop the code of brian"));
  await screen.findByRole("button", { name: `Remove files of the folder ${FOLDER}` });
  expect(api.stopGuest).toHaveBeenCalledWith({ ...AT, ...PASTED, folder: FOLDER });
  expect(screen.queryByText(CODE)).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Guests in phils" }));
});

test("removing files asks first, and a no removes nothing", async () => {
  vi.mocked(api.removeGuest).mockResolvedValueOnce({ question: "This deletes 2 files. Go on?" });
  vi.mocked(api.removeGuest).mockResolvedValueOnce({ question: "This deletes 2 files. Go on?" });
  vi.mocked(api.removeGuest).mockResolvedValueOnce(guestsOf(brian));
  const { user } = await signedIn(brian, ended);
  const remove = `Remove files of the folder ${OLD}`;
  await user.click(press(remove));
  const dialog = within(await screen.findByRole("dialog", { name: "Remove the files?" }));
  expect(dialog.getByText("This deletes 2 files. Go on?")).toBeDefined();
  expect(document.activeElement).toBe(dialog.getByRole("button", { name: "Cancel" }));
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(api.removeGuest).toHaveBeenCalledTimes(1);
  await user.click(press(remove));
  await user.click(await screen.findByRole("button", { name: "Remove the files" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: remove })).toBeNull());
  expect(vi.mocked(api.removeGuest).mock.calls.map(([sent]) => sent)).toEqual([
    { ...AT, ...PASTED, folder: OLD },
    { ...AT, ...PASTED, folder: OLD },
    { ...AT, ...PASTED, folder: OLD, confirm: true },
  ]);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Guests in phils" }));
});

test("with more than one public key in a folder, each has its own button, also while the code works", async () => {
  vi.mocked(api.removeGuest).mockResolvedValue({ question: "Go on?" });
  const { user } = await signedIn({ ...brian, publicKeys: [BRIAN, PHIL] });
  expect(screen.getByText(/^More than one person publishes there/)).toBeDefined();
  const buttons = screen.getAllByRole("button", { name: /^Remove files of cccccccc/ });
  expect(buttons).toHaveLength(1);
  await user.click(buttons[0]!);
  await screen.findByRole("dialog");
  expect(api.removeGuest).toHaveBeenCalledWith({ ...AT, ...PASTED, folder: FOLDER, key: PHIL });
});

test("a folder whose code has ended gets a new one", async () => {
  vi.mocked(api.createGuest).mockResolvedValue(made({ folder: OLD }));
  const { user } = await signedIn(ended);
  await user.click(press(`New code for the folder ${OLD}`));
  const box = screen.getByLabelText("Label for the guest");
  expect(document.activeElement).toBe(box);
  await user.type(box, "phil{Enter}");
  await screen.findByText(CODE);
  expect(api.createGuest).toHaveBeenCalledWith({ ...AT, ...PASTED, label: "phil", folder: OLD });
  const row = within(screen.getByRole("list", { name: "Guests" }));
  expect(row.getByText("phil")).toBeDefined();
  expect(row.getAllByText(/^cccccccc/), "what is there stays").toHaveLength(1);
  await user.click(press("I have the code"));
  expect(screen.getByRole("form", { name: "New guest" })).toBeDefined();
});

test("sizes are asked for only by a press, and an error leaves the list and the sign-in", async () => {
  const { user } = await signedIn(brian);
  expect(screen.queryByText(/KB/)).toBeNull();
  vi.mocked(api.guests).mockResolvedValueOnce(guestsOf({ ...brian, bytes: 12_000 }));
  await user.click(press("Show sizes"));
  await screen.findByText(/12 KB/);
  expect(api.guests).toHaveBeenLastCalledWith({ ...AT, ...PASTED, sizes: true });
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("The sign-in has ended."));
  await user.click(press("Look again"));
  expect((await screen.findByRole("alert")).textContent).toContain("The sign-in has ended.");
  expect(press("Stop the code of brian")).toBeDefined();
});

test("closing it forgets the sign-in, and so does asking for another", async () => {
  const { user } = await signedIn(brian);
  await user.click(press("Use another sign-in"));
  expect(screen.getByLabelText<HTMLInputElement>("Secret for Amazon S3").value).toBe("");
  await user.type(screen.getByLabelText("Key id for Amazon S3"), "id");
  await user.click(press("Close"));
  expect(document.activeElement).toBe(press("Set up content hosting for guests"));
  await user.click(press("Set up content hosting for guests"));
  expect(screen.getByLabelText<HTMLInputElement>("Key id for Amazon S3").value).toBe("");
  expect(screen.queryByText("brian")).toBeNull();
});

test("the commands for a new guest take no sign-in, and the key that they print makes the code", async () => {
  vi.mocked(api.createGuestLines).mockResolvedValue({
    folder: FOLDER,
    commands: ["# Makes a user.", "aws iam create-user"],
  });
  vi.mocked(api.guestCode).mockRejectedValueOnce(new Error("that key could not list it"));
  vi.mocked(api.guestCode).mockResolvedValueOnce(made());
  const { user } = await open();
  const write = vi.spyOn(navigator.clipboard, "writeText");
  await user.click(press("Show me the commands instead"));
  expect(screen.queryByRole("group", { name: "Where will you run them?" })).toBeNull();
  await user.type(screen.getByLabelText("Label for the guest"), "brian");
  await user.click(press("Show the commands"));
  await screen.findByText(/aws iam create-user/);
  expect(api.createGuestLines).toHaveBeenCalledWith({ ...AT, commands: true, label: "brian" });
  await user.click(press("Copy the commands"));
  expect(write).toHaveBeenCalledWith("# Makes a user.\naws iam create-user");
  const fill = async () => {
    await user.type(screen.getByLabelText("AccessKeyId"), "id");
    await user.type(screen.getByLabelText("SecretAccessKey"), SECRET);
    await user.click(press("Make the code"));
  };
  await fill();
  expect((await screen.findByRole("alert")).textContent).toContain("that key could not list it");
  expect(screen.getByLabelText<HTMLInputElement>("SecretAccessKey").value).toBe("");
  expect(screen.getByText(/aws iam create-user/), "the folder is still there").toBeDefined();
  await fill();
  await screen.findByText(CODE);
  expect(api.guestCode).toHaveBeenLastCalledWith({ ...AT, folder: FOLDER, ...PASTED });
  for (const secret of [SECRET, CODE]) expect(kept()).not.toContain(secret);
  expect(api.guests).not.toHaveBeenCalled();
  await user.click(press("I have the code"));
  expect(press("Show the commands")).toBeDefined();
});

test("the commands ask for the bucket, which is remembered, because nobody is asked for a list", async () => {
  vi.mocked(api.guestLines).mockResolvedValue({ commands: ["aws iam list-users"] });
  const { user } = await open(atGitHub(), EMPTY);
  await user.click(press("Show me the commands instead"));
  await user.type(screen.getByLabelText("Name of the bucket"), "phils");
  await user.type(screen.getByRole("combobox", { name: "Region" }), "eu-west-1");
  await user.click(screen.getByRole("radio", { name: "List the guests" }));
  await user.click(press("Show the commands"));
  await screen.findByText("aws iam list-users");
  expect(api.guestLines).toHaveBeenCalledWith({ ...AT, commands: true, sizes: false });
  await waitFor(async () => expect(await memoryNow()).toContain("phils"));
  expect(api.buckets).not.toHaveBeenCalled();
});

test("the commands that remove files show after a yes, and CloudShell can be chosen on Windows", async () => {
  vi.mocked(api.removeGuestLines).mockResolvedValueOnce({ question: "The commands delete every file. Go on?" });
  vi.mocked(api.removeGuestLines).mockResolvedValueOnce({ commands: ["aws s3 rm"] });
  const { user } = await open({ ...phil(), shell: "powershell" });
  await user.click(press("Show me the commands instead"));
  await user.click(screen.getByRole("radio", { name: "Remove files" }));
  await user.type(screen.getByLabelText("Folder"), FOLDER);
  await user.type(screen.getByLabelText(/^Public key/), BRIAN);
  await user.click(screen.getByRole("radio", { name: /^In CloudShell/ }));
  await user.click(press("Show the commands"));
  await user.click(await screen.findByRole("button", { name: "Show them" }));
  await screen.findByText("aws s3 rm");
  const asked = { ...AT, commands: true, shell: "sh", folder: FOLDER, key: BRIAN };
  expect(vi.mocked(api.removeGuestLines).mock.calls.map(([sent]) => sent)).toEqual([
    asked,
    { ...asked, confirm: true },
  ]);
  expect(screen.queryByLabelText("AccessKeyId"), "only a new guest has a key").toBeNull();
  await user.click(press("Other commands"));
  await user.click(press("Sign in instead"));
  expect(screen.getByLabelText("Key id for Amazon S3")).toBeDefined();
});

test("the label takes what the verb takes, in the spelling of a browser", () => {
  const pattern = new RegExp(`^(?:${LABEL_PATTERN})$`, "v");
  expect(["brian", "b-2", "B".repeat(32)].filter((label) => !pattern.test(label))).toEqual([]);
  expect(["", "-b", "b c", "b_c", "b".repeat(33)].filter((label) => pattern.test(label))).toEqual([]);
});

test("the box for a bucket takes what the verb takes", () => {
  const pattern = new RegExp(`^(?:${BUCKET_PATTERN})$`, "v");
  for (const name of ["phils", "a.b-c_d", "", "-a", "a/b", "a*", "a b"]) {
    expect(pattern.test(name), name).toBe(BUCKET_NAME.test(name));
  }
});
