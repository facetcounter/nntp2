import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { Buckets, Destination, GuestCode, Guests, GuestView, Hosting, MemoryView } from "../types.ts";
import { api } from "./api.ts";
import { BUCKET_NAME } from "../../src/guests/hosts.ts";
import { bucketsIn, bucketsText, type RememberedBucket, withBucket } from "../../src/guests/remembered.ts";
import { BUCKET_PATTERN } from "./BucketFields.tsx";
import { LABEL_PATTERN } from "./LabelBox.tsx";
import { mutationCache } from "./operations.ts";
import { SharePlace } from "./SharePlace.tsx";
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

/** The tab "Content hosting for guests". */
function Page() {
  const { data } = useStatus();
  return (
    <main tabIndex={-1}>
      {data !== undefined && <SharePlace own={data.destination?.shareable} shell={data.shell} canMove isOpen />}
    </main>
  );
}
const press = (name: string | RegExp) => screen.getByRole("button", { name });
const button = (name: string | RegExp) => press(name) as HTMLButtonElement;
const DECEMBER = "2026-12-30T12:00:00Z";
const remembers = (...buckets: RememberedBucket[]): MemoryView => ({
  memory: { preferences: { "guest-buckets": bucketsText(buckets) } },
});
/** The bucket `phils`, which takes a pasted key. */
const PHILS: RememberedBucket = { at: AT, asked: DECEMBER, guests: [] };
/** By default with one bucket that is remembered. With none, opens the form for Amazon. */
async function open(you = phil(), memory = remembers(PHILS), hosting: Hosting = {}) {
  serve({ status: you, memory, hosting });
  const shown = show(<Page />);
  await screen.findByRole("group", { name: "Content hosting for guests" });
  if (screen.queryAllByTestId("guest-bucket").length === 0) await shown.user.click(press("Host guests at Amazon S3"));
  return shown;
}
/** Leaves the page, and opens it again. What the browser remembers stays. */
async function openAgain({ unmount }: Awaited<ReturnType<typeof open>>) {
  unmount();
  const shown = show(<Page />);
  await screen.findAllByTestId("guest-bucket");
  return shown;
}
type User = Awaited<ReturnType<typeof open>>["user"];
/** What the user sees of one bucket. */
const row = (bucket: string) =>
  within(screen.getAllByTestId("guest-bucket").find((one) => one.querySelector("strong")?.textContent === bucket)!);
/** Tests `phils` with a key that is pasted. */
async function testWithKey(user: User) {
  await user.click(press("Test the sign-in for phils at Amazon S3"));
  await user.type(screen.getByLabelText("Key id for Amazon S3"), "id");
  await user.type(screen.getByLabelText("Secret for Amazon S3"), `${SECRET}{Enter}`);
}
/** Signs in to `phils`, and finds `guests`. */
async function signedIn(...guests: GuestView[]) {
  vi.mocked(api.guests).mockResolvedValue(guestsOf(...guests));
  const shown = await open();
  await testWithKey(shown.user);
  await screen.findByText("works as the account 123456789012");
  return shown;
}
/** Signed in, with the form for a new guest open. */
async function addsGuest(...guests: GuestView[]) {
  const shown = await signedIn(...guests);
  await shown.user.click(press("New guest in phils at Amazon S3"));
  return shown;
}
/** As the verbs of `guest` do: puts what the host lists in the memory. */
function hostLists(found: (bucket: string) => Guests) {
  vi.mocked(api.guests).mockImplementation(async (request) => {
    if (!("bucket" in request)) throw new Error("Backblaze has its own test");
    const listed = found(request.bucket);
    const { memory } = await api.memory();
    const preferences = memory["preferences"] as Record<string, string>;
    const { host, bucket, region } = request;
    const at = { host, bucket, ...(region === undefined ? {} : { region }) };
    const entry = { at, ...("signIn" in request ? { signIn: request.signIn } : {}), asked: MONDAY, guests: listed.guests }; // prettier-ignore
    const buckets = withBucket(bucketsIn(preferences["guest-buckets"]), entry);
    await api.setMemory({ part: "preferences", value: { ...preferences, "guest-buckets": bucketsText(buckets) } });
    return listed;
  });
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
const pasteKey = async (user: User, host = "Amazon S3") => {
  await user.type(screen.getByLabelText(`Key id for ${host}`), "Recognise-Id");
  await user.type(screen.getByLabelText(`Secret for ${host}`), `${SECRET}{Enter}`);
};
const atGitHub = () => status();

const WORK: RememberedBucket = {
  at: { host: "aws", bucket: "club", region: "us-east-1" },
  signIn: PROFILE.signIn,
  asked: DECEMBER,
  guests: [{ folder: FOLDER, label: "brian", made: MONDAY }, { folder: OLD }],
};
const HOME: RememberedBucket = {
  ...WORK,
  at: AT,
  signIn: "aws-profile:home",
  guests: [{ folder: OLD, label: "facet" }],
};
const B2: RememberedBucket = {
  at: { host: "backblaze", bucket: "tapes", region: "us-west-004" },
  asked: DECEMBER,
  guests: [],
};
const nobodyAsked = () => {
  for (const call of [api.guests, api.buckets, api.stopGuest, api.removeGuest, api.createGuest]) {
    expect(call).not.toHaveBeenCalled();
  }
};

test("every bucket shows with its guests before any host is asked, and nothing can be done to a guest", async () => {
  const { user } = await open(atGitHub(), remembers(WORK, HOME, B2));
  const names = screen.getAllByTestId("guest-bucket").map((one) => one.querySelector("button")!.textContent);
  expect(names).toEqual([
    "▸club Amazon S3, us-east-1, profile work, 2 guests",
    "▸phils Amazon S3, eu-west-1, profile home, 1 guest",
    "▸tapes Backblaze B2, us-west-004, 0 guests",
  ]);
  for (const bucket of ["club", "phils"]) expect(row(bucket).getByText("not tested")).toBeDefined();
  await user.click(press(/^club/));
  expect(press(/^club/).getAttribute("aria-expanded")).toBe("true");
  const guests = within(screen.getByRole("list", { name: "Guests in club at Amazon S3" }));
  expect(guests.getByText("brian")).toBeDefined();
  expect(guests.getByText(new RegExp(`^folder ${FOLDER}, since`))).toBeDefined();
  expect(guests.getByText("The code has ended")).toBeDefined();
  expect(guests.queryAllByRole("button")).toEqual([]);
  expect(row("club").getByText(/^Guests as remembered on December 30, 2026\. Test the sign-in/)).toBeDefined();
  for (const name of [/^New guest/, /^Ask for sizes/, /^Show me the commands/, "Forget every sign-in"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  nobodyAsked();
});

test("one press tests a bucket with a profile, and what can be done appears on that one alone", async () => {
  vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(brian, ended), bucket: "club" });
  const { user } = await open(atGitHub(), remembers(WORK, HOME, B2));
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await row("club").findByText("works as the account 123456789012");
  expect(api.guests).toHaveBeenCalledExactlyOnceWith({ ...WORK.at, ...PROFILE, sizes: false });
  expect(document.activeElement, "the button went").toBe(press(/^club/));
  for (const name of [
    /^Forget the sign-in/,
    /^New guest/,
    /^Ask for sizes/,
    /^Show me the commands/,
    /^Stop the code of brian/,
    /^New code/,
    /^Remove files/,
  ]) {
    // prettier-ignore
    expect(row("club").getByRole("button", { name })).toBeDefined();
  }
  expect(row("club").queryByText(/since December/), "nothing changed").toBeNull();
  await user.click(press(/^phils/));
  expect(row("phils").getByText("not tested")).toBeDefined();
  expect(row("phils").queryByRole("button", { name: /^(Stop|New|Ask|Show)/ })).toBeNull();
  await user.click(press("Forget the sign-in for club at Amazon S3"));
  expect(row("club").getByText("not tested")).toBeDefined();
  expect(row("club").queryByRole("button", { name: /^Stop/ })).toBeNull();
});

test("without a profile a test opens the boxes for a key, and only one pair is open at a time", async () => {
  const club: RememberedBucket = { at: WORK.at, asked: DECEMBER, guests: [] };
  const { user } = await open(atGitHub(), remembers(PHILS, club));
  await user.click(press("Test the sign-in for phils at Amazon S3"));
  expect(row("phils").getByText("needs a key")).toBeDefined();
  expect(document.activeElement).toBe(screen.getByLabelText("Key id for Amazon S3"));
  expect(button("Test the sign-in").disabled).toBe(true);
  await user.click(press("Test the sign-in for club at Amazon S3"));
  expect(screen.getAllByLabelText("Key id for Amazon S3")).toHaveLength(1);
  expect(document.activeElement).toBe(row("club").getByLabelText("Key id for Amazon S3"));
  await user.click(press("Host guests at Amazon S3"));
  expect(screen.queryByRole("button", { name: "Test the sign-in" }), "one filled button").toBeNull();
  await user.click(press("Cancel"));
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await user.click(press("Cancel"));
  expect(document.activeElement).toBe(press(/^club/));
  nobodyAsked();
});

test("a test that fails says why, can be tried again or with another key, and gives no control on a guest", async () => {
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("The sign-in has ended."));
  vi.mocked(api.guests).mockResolvedValueOnce({ ...guestsOf(brian), bucket: "club" });
  const { user } = await open(atGitHub(), remembers(WORK, HOME));
  await user.click(press(/^club/));
  await user.click(press("Test the sign-in for club at Amazon S3"));
  expect((await row("club").findByRole("alert")).textContent).toContain("The sign-in has ended.");
  expect(row("club").queryByText("not tested")).toBeNull();
  expect(row("club").queryByRole("button", { name: /^Stop/ })).toBeNull();
  expect(row("club").getByRole("button", { name: /^Test/ })).toBeDefined();
  expect(row("phils").queryByRole("alert")).toBeNull();
  await user.click(press("Use another key for club at Amazon S3"));
  await pasteKey(user);
  await row("club").findByText("works as the account 123456789012");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(row("club").getByText(/a pasted key/)).toBeDefined();
});

test("what the host lists in place of what was remembered is said in one line, and is then what is remembered", async () => {
  hostLists(() => ({ ...guestsOf(brian, { folder: "a".repeat(16), label: "new", publicKeys: [] }), bucket: "club" }));
  const shown = await open(atGitHub(), remembers(WORK, HOME));
  const { user } = shown;
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await row("club").findByText("1 guest is new since December 30, 2026, and 1 is gone.");
  await waitFor(async () => {
    const preferences = (await api.memory()).memory["preferences"] as Record<string, string>;
    const [club, phils] = bucketsIn(preferences["guest-buckets"]);
    expect(club!.guests.map(({ label }) => label)).toEqual(["brian", "new"]);
    expect(phils).toEqual(HOME);
  });
  expect(row("club").getByText(/and 1 is gone/), "it stays while the page is open").toBeDefined();
  await user.click(press("Forget the sign-in for club at Amazon S3"));
  expect(await row("club").findByText("new"), "the page read the memory again").toBeDefined();
  expect(row("club").queryByText("The code has ended")).toBeNull();
  const line = /and 1 is gone/;
  expect(row("club").getByText(line), "without the sign-in too").toBeDefined();
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await row("club").findByText("works as the account 123456789012");
  expect(row("club").getByText(line), "a test that finds no difference leaves it").toBeDefined();
  await user.click(press("Forget every sign-in"));
  expect(row("club").getByText(line)).toBeDefined();
  await openAgain(shown);
  expect(row("club").queryByText(line)).toBeNull();
});

test("forgetting a bucket that is signed in leaves what a command remembered since the page read the memory", async () => {
  hostLists(() => ({ ...guestsOf(brian), bucket: "club" }));
  const { user } = await open(atGitHub(), remembers(WORK, HOME));
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await row("club").findByText("works as the account 123456789012");
  await row("club").findByText("1 guest is gone since December 30, 2026.");
  const more = { ...HOME, guests: [...HOME.guests, { folder: FOLDER, label: "brian" }] };
  await api.setMemory({ part: "preferences", value: { look: "dark", "guest-buckets": bucketsText([WORK, more, B2]) } });
  await user.click(press("Forget this bucket: club at Amazon S3"));
  await user.click(press("Forget the bucket"));
  await waitFor(() => expect(screen.getAllByTestId("guest-bucket")).toHaveLength(2));
  await waitFor(async () => {
    const preferences = (await api.memory()).memory["preferences"] as Record<string, string>;
    expect(bucketsIn(preferences["guest-buckets"])).toEqual([more, B2]);
    expect(preferences["look"]).toBe("dark");
  });
  expect(row("tapes")).toBeDefined();
  expect(screen.queryByRole("button", { name: /^club/ }), "its sign-in went too").toBeNull();
});

test("a press goes to the bucket that was tested, also when what is remembered says another region since", async () => {
  vi.mocked(api.stopGuest).mockResolvedValue(guestsOf());
  const { user } = await signedIn(brian);
  const moved = { ...PHILS, at: { ...AT, region: "sa-east-1" } };
  await api.setMemory({ part: "preferences", value: { "guest-buckets": bucketsText([moved]) } });
  await user.click(press("Ask for sizes in phils at Amazon S3"));
  await screen.findByRole("button", { name: /^phils Amazon S3, sa-east-1/ });
  await user.click(press("Stop the code of brian"));
  await screen.findByText("There are no guests.");
  expect(api.stopGuest).toHaveBeenCalledExactlyOnceWith({ ...AT, ...PASTED, folder: FOLDER });
});

test("while a code is made, and while it shows, nothing that would lose it can be pressed", async () => {
  const making = Promise.withResolvers<GuestCode>();
  vi.mocked(api.createGuest).mockReturnValue(making.promise);
  const { user } = await addsGuest();
  const [signOut, forget] = ["Forget every sign-in", "Forget this bucket: phils at Amazon S3"];
  const disabled = () => [signOut, forget].map((name) => button(name).disabled);
  expect(disabled()).toEqual([false, false]);
  await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
  expect(disabled()).toEqual([true, true]);
  making.resolve(made());
  await screen.findByText(CODE);
  expect(disabled(), "the sign-in is not needed to read it").toEqual([false, true]);
  await user.click(press("I have the code"));
  expect(disabled()).toEqual([false, false]);
});

test("a test that ends leaves the form that was opened since for another bucket", async () => {
  const testing = Promise.withResolvers<Guests>();
  vi.mocked(api.guests).mockReturnValue(testing.promise);
  const { user } = await open(atGitHub(), remembers(WORK, PHILS));
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await user.click(press("Test the sign-in for phils at Amazon S3"));
  await user.type(screen.getByLabelText("Key id for Amazon S3"), "id");
  testing.resolve({ ...guestsOf(brian), bucket: "club" });
  await row("club").findByText("works as the account 123456789012");
  expect(screen.getByLabelText<HTMLInputElement>("Key id for Amazon S3").value).toBe("id");
});

test("what failed with one sign-in is not said again after the next", async () => {
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("The test failed."));
  vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(brian), bucket: "club" });
  vi.mocked(api.stopGuest).mockRejectedValue(new Error("The stop failed."));
  const { user } = await open(atGitHub(), remembers(WORK));
  const tries = async () => {
    await user.click(press("Test the sign-in for club at Amazon S3"));
    await waitFor(() => expect(row("club").queryByText("Testing…")).toBeNull());
  };
  await tries();
  expect((await screen.findByRole("alert")).textContent).toContain("The test failed.");
  await tries();
  await user.click(await screen.findByRole("button", { name: "Stop the code of brian" }));
  expect((await screen.findByRole("alert")).textContent).toContain("The stop failed.");
  await user.click(press("Forget the sign-in for club at Amazon S3"));
  expect(screen.queryByRole("alert")).toBeNull();
  await tries();
  await row("club").findByText("works as the account 123456789012");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a test that failed is not said again once the bucket was signed in to as another one", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("The test failed."));
  vi.mocked(api.guests).mockResolvedValue(guestsOf(brian));
  const { user } = await open(atGitHub(), remembers(HOME));
  await user.click(press("Test the sign-in for phils at Amazon S3"));
  await screen.findByRole("alert");
  await user.click(press("Host guests at Amazon S3"));
  await pasteKey(user);
  await user.selectOptions(await screen.findByRole("combobox", { name: "Bucket for your guests" }), "phils");
  await user.click(press("Use this bucket"));
  await row("phils").findByText("works as the account 123456789012");
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(press("Forget the sign-in for phils at Amazon S3"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("forgetting a bucket asks first, asks no host, and takes it out of the memory", async () => {
  const { user } = await open(atGitHub(), remembers(WORK, HOME));
  await user.click(press(/^club/));
  await user.click(press("Forget this bucket: club at Amazon S3"));
  const dialog = within(screen.getByRole("dialog", { name: "Forget this bucket?" }));
  expect(dialog.getByText(/Nothing changes at the host/)).toBeDefined();
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(api.setMemory).not.toHaveBeenCalled();
  await user.click(press("Forget this bucket: club at Amazon S3"));
  await user.click(press("Forget the bucket"));
  await waitFor(() => expect(screen.getAllByTestId("guest-bucket")).toHaveLength(1));
  await waitFor(async () => expect(await memoryNow()).not.toContain("club"));
  expect(await memoryNow()).toContain("phils");
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
  nobodyAsked();
});

test("with two buckets signed in each stops its own guest, and every sign-in can be forgotten at once", async () => {
  hostLists((bucket) => ({ ...guestsOf(bucket === "club" ? brian : { ...brian, label: "facet" }), bucket }));
  vi.mocked(api.stopGuest).mockImplementation((request) =>
    Promise.resolve({ ...guestsOf(), bucket: "bucket" in request ? request.bucket : "" }),
  );
  const { user } = await open(atGitHub(), remembers(WORK, HOME));
  await user.click(press("Test the sign-in for club at Amazon S3"));
  await user.click(press("Test the sign-in for phils at Amazon S3"));
  await user.click(await screen.findByRole("button", { name: "Stop the code of facet" }));
  await row("phils").findByText("There are no guests.");
  expect(api.stopGuest).toHaveBeenLastCalledWith({ ...AT, signIn: "aws-profile:home", folder: FOLDER });
  await user.click(press("Stop the code of brian"));
  await row("club").findByText("There are no guests.");
  expect(api.stopGuest).toHaveBeenLastCalledWith({ ...WORK.at, ...PROFILE, folder: FOLDER });
  await user.click(press("Forget every sign-in"));
  for (const bucket of ["club", "phils"]) expect(row(bucket).getByText("not tested")).toBeDefined();
  expect(document.activeElement).not.toBe(document.body);
});

test("the one bucket that was remembered before shows, and forgetting it takes the older preference out", async () => {
  const older = { memory: { preferences: { "guest-bucket": JSON.stringify({ ...AT, ...PROFILE }) } } };
  const { user } = await open(atGitHub(), older);
  await user.click(press("phils Amazon S3, eu-west-1, profile work, guests not known yet"));
  expect(screen.getByText(/^nntp2 has not asked the host/)).toBeDefined();
  await user.click(press("Forget this bucket: phils at Amazon S3"));
  await user.click(press("Forget the bucket"));
  await waitFor(async () => expect(await memoryNow()).not.toContain("phils"));
  expect(
    screen.getByText(/^This is for when you need to help your friends/),
    "as with nothing remembered",
  ).toBeDefined();
});

test("someone at GitHub signs in, picks a bucket, and the next time it is in the list", async () => {
  vi.mocked(api.findSignIns).mockResolvedValue({ found: [{ ...PROFILE, name: "work" }] });
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  const shown = await open(atGitHub(), { memory: { preferences: {} } });
  const { user } = shown;
  hostLists(() => ({ ...guestsOf(), bucket: "other" }));
  await user.click(press("Look on this computer"));
  await user.click(await screen.findByRole("radio", { name: "The profile work" }));
  await user.click(press("Sign in"));
  const list = await screen.findByRole("combobox", { name: "Bucket for your guests" });
  expect(api.buckets).toHaveBeenCalledWith({ host: "aws", ...PROFILE });
  expect(screen.queryByRole("combobox", { name: "Region" }), "the host says it").toBeNull();
  expect(button("Use this bucket").disabled, "none is chosen for them").toBe(true);
  await user.selectOptions(list, "other");
  await user.click(press("Use this bucket"));
  await screen.findByText("There are no guests.");
  const other = { host: "aws", bucket: "other", region: "sa-east-1" };
  expect(api.guests).toHaveBeenCalledWith({ ...other, ...PROFILE, sizes: false });
  await waitFor(async () => expect(await memoryNow()).toContain("other"));

  await openAgain(shown);
  expect(row("other").getByText("not tested")).toBeDefined();
  // One press, with no look at this computer.
  await user.click(press("Test the sign-in for other at Amazon S3"));
  await screen.findByText("There are no guests.");
  expect(api.guests).toHaveBeenLastCalledWith({ ...other, ...PROFILE, sizes: false });
  expect(api.buckets).toHaveBeenCalledTimes(1);
});

test("the private memory and the page keep nothing of a key that was pasted", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.createGuest).mockResolvedValue(made());
  const { user } = await open(atGitHub(), { memory: { preferences: {} } });
  hostLists(() => guestsOf());
  await pasteKey(user);
  await user.selectOptions(await screen.findByRole("combobox", { name: "Bucket for your guests" }), "phils");
  await user.click(press("Use this bucket"));
  await user.click(await screen.findByRole("button", { name: "New guest in phils at Amazon S3" }));
  await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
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
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
});

test("a sign-in that may not list buckets gets a box for the name and one for the region", async () => {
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

test("an account with no bucket is told to make one", async () => {
  vi.mocked(api.buckets).mockResolvedValueOnce({ who: "an account", buckets: [] });
  const { user } = await open(atGitHub(), EMPTY);
  await pasteKey(user);
  await screen.findByText(/^There are no buckets in this account/);
});

test("another bucket is added under the list, which keeps the sign-in of the first", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.stopGuest).mockResolvedValue({ ...guestsOf(), bucket: "other" });
  const { user } = await signedIn({ ...brian, label: "facet" });
  vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(brian), bucket: "other" });
  await user.click(press("Host guests at Amazon S3"));
  await pasteKey(user);
  await user.selectOptions(await screen.findByRole("combobox", { name: "Bucket for your guests" }), "other");
  await user.click(press("Use this bucket"));
  await user.click(await screen.findByRole("button", { name: "Stop the code of brian" }));
  const other = { host: "aws", bucket: "other", region: "sa-east-1" };
  expect(api.stopGuest).toHaveBeenCalledWith({ ...other, keyId: "Recognise-Id", secret: SECRET, folder: FOLDER });
  expect(press("Stop the code of facet")).toBeDefined();
  expect(screen.queryByRole("group", { name: "Another bucket" })).toBeNull();
});

test("with nothing remembered it says what the user takes on, and a wrong key is not held", async () => {
  vi.mocked(api.buckets).mockRejectedValue(new Error("could not sign in to Amazon"));
  const { user } = await open(phil(), EMPTY);
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
  expect(screen.getByText(/^You pay for what your guests keep/)).toBeDefined();
  const [id, secret] = [screen.getByLabelText("Key id for Amazon S3"), screen.getByLabelText("Secret for Amazon S3")];
  for (const box of [id, secret]) expect(box.getAttribute("type")).toBe("password");
  await pasteKey(user);
  expect((await screen.findByRole("alert")).textContent).toContain("could not sign in to Amazon");
  expect([id, secret].map((box) => (box as HTMLInputElement).value)).toEqual(["", ""]);
  expect(document.activeElement).toBe(id);
  expect(kept()).not.toContain(SECRET);
});

test("a profile that cannot be used for a place can be used here", async () => {
  vi.mocked(api.findSignIns).mockResolvedValue({
    found: [{ ...PROFILE, name: "work", problem: "it signs in through the browser" }],
  });
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  const { user } = await open(phil(), EMPTY);
  await user.click(press("Look on this computer"));
  await user.click(await screen.findByRole("radio", { name: "The profile work" }));
  expect(screen.queryByLabelText("Secret for Amazon S3")).toBeNull();
  await user.click(press("Sign in"));
  await screen.findByRole("combobox", { name: "Bucket for your guests" });
  expect(api.buckets).toHaveBeenCalledWith({ host: "aws", ...PROFILE });
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
});

test("a code is shown once with a button that copies it, its guest is in the list, and the page keeps neither secret", async () => {
  vi.mocked(api.createGuest).mockResolvedValue(made({ note: "nobody could check it" }));
  const { user, container } = await addsGuest();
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
  expect(within(screen.getByRole("list", { name: "Guests in phils at Amazon S3" })).getByText("brian")).toBeDefined();
  await user.click(press("Copy the code"));
  expect(write).toHaveBeenCalledWith(CODE);
  await user.click(press("I have the code"));
  expect(container.textContent).not.toContain(CODE);
  expect(button("New guest in phils at Amazon S3").disabled).toBe(false);
  for (const secret of [SECRET, CODE]) expect(kept()).not.toContain(secret);
});

test("stopping a code sends the sign-in again, drops a code that is shown for it, and leaves the files to remove", async () => {
  vi.mocked(api.createGuest).mockResolvedValue(made());
  vi.mocked(api.stopGuest).mockResolvedValue(guestsOf({ folder: FOLDER, publicKeys: [BRIAN] }));
  const { user } = await addsGuest(ended);
  await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
  await screen.findByText(CODE);
  expect(screen.queryByRole("button", { name: `Remove files of the folder ${FOLDER}` }), "its code works").toBeNull();
  await user.click(press("Stop the code of brian"));
  await screen.findByRole("button", { name: `Remove files of the folder ${FOLDER}` });
  expect(api.stopGuest).toHaveBeenCalledWith({ ...AT, ...PASTED, folder: FOLDER });
  expect(screen.queryByText(CODE)).toBeNull();
  expect(document.activeElement).toBe(press(/^phils/));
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
  expect(document.activeElement).toBe(press(/^phils/));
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
  const row = within(screen.getByRole("list", { name: "Guests in phils at Amazon S3" }));
  expect(row.getByText("phil")).toBeDefined();
  expect(row.getAllByText(/^cccccccc/), "what is there stays").toHaveLength(1);
  await user.click(press("I have the code"));
  expect(screen.queryByRole("form")).toBeNull();
});

test("sizes are asked for only by a press, and an error leaves the list and the sign-in", async () => {
  const { user } = await signedIn(brian);
  expect(screen.queryByText(/KB/)).toBeNull();
  vi.mocked(api.guests).mockResolvedValueOnce(guestsOf({ ...brian, bytes: 12_000 }));
  await user.click(press("Ask for sizes in phils at Amazon S3"));
  await screen.findByText(/12 KB/);
  expect(api.guests).toHaveBeenLastCalledWith({ ...AT, ...PASTED, sizes: true });
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("The sign-in has ended."));
  await user.click(press("Ask for sizes in phils at Amazon S3"));
  expect((await screen.findByRole("alert")).textContent).toContain("The sign-in has ended.");
  expect(press("Stop the code of brian")).toBeDefined();
});

test("leaving the page forgets every sign-in", async () => {
  await openAgain(await signedIn(brian));
  expect(screen.getByText("not tested")).toBeDefined();
  expect(screen.queryByText("brian")).toBeNull();
});

test("someone who never hosted a guest reads that they need not, and the form opens and closes again", async () => {
  serve({ status: atGitHub(), memory: EMPTY });
  const { user } = show(<Page />);
  const intro = () => screen.queryByText(/^This is for when you need to help your friends/);
  await screen.findByText(/^This is for when you need to help your friends/);
  expect(screen.queryByText(/^You pay for what your guests keep/)).toBeNull();
  expect(screen.queryByRole("form")).toBeNull();
  await user.click(press("Host guests at Amazon S3"));
  expect(intro()).toBeNull();
  expect(screen.getByText(/^You pay for what your guests keep/)).toBeDefined();
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
  await user.click(press("Cancel"));
  expect(intro()).not.toBeNull();
  expect(document.activeElement).toBe(press("Host guests at Amazon S3"));
  nobodyAsked();
});

test("with a bucket that is remembered the text for those who never hosted a guest does not show", async () => {
  await open();
  expect(screen.queryByText(/^This is for when you need to help your friends/)).toBeNull();
});

test("the bucket of the commands is in the list after them, with no form open under it", async () => {
  vi.mocked(api.guestLines).mockResolvedValue({ commands: ["aws iam list-users"] });
  const { user } = await open(atGitHub(), EMPTY);
  await user.click(press("Show me the commands instead"));
  await user.click(press("Back"));
  expect(screen.getByRole("form", { name: "Sign in to Amazon S3" }), "nothing was added").toBeDefined();
  await user.click(press("Show me the commands instead"));
  // The memory is read again only after "Back".
  const again = Promise.withResolvers<MemoryView>();
  vi.mocked(api.memory).mockReturnValue(again.promise);
  await user.type(screen.getByLabelText("Name of the bucket"), "phils");
  await user.type(screen.getByRole("combobox", { name: "Region" }), "eu-west-1");
  await user.click(screen.getByRole("radio", { name: "List the guests" }));
  await user.click(press("Show the commands"));
  await screen.findByText("aws iam list-users");
  await user.click(press("Other commands"));
  await user.click(press("Back"));
  again.resolve(remembers(PHILS));
  await screen.findByTestId("guest-bucket");
  expect(screen.queryByRole("form", { name: "Sign in to Amazon S3" })).toBeNull();
  expect(press("Host guests at Amazon S3")).toBeDefined();
});

test.each(["Forget every sign-in", "Forget the sign-in for phils at Amazon S3"])(
  "a code that shows stays after %s, also in a bucket that could not be remembered",
  async (forgets) => {
    vi.mocked(api.buckets).mockResolvedValue(LIST);
    vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(), memoryProblem: "Your private memory cannot be used." });
    vi.mocked(api.createGuest).mockResolvedValue(made());
    const { user } = await open(phil(), EMPTY);
    await pasteKey(user);
    await user.click(await screen.findByRole("button", { name: "Use this bucket" }));
    await user.click(await screen.findByRole("button", { name: "New guest in phils at Amazon S3" }));
    await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
    await screen.findByText(CODE);
    await user.click(press(forgets));
    expect(screen.getByText(CODE)).toBeDefined();
    expect(row("phils").getByText("not tested"), "the sign-in is gone").toBeDefined();
    await user.click(press("I have the code"));
    expect(screen.queryByText(CODE)).toBeNull();
    expect(screen.queryByTestId("guest-bucket"), "nothing holds it any more").toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
  },
);

test("what could not be remembered is said beside the bucket, which shows while someone is signed in", async () => {
  vi.mocked(api.buckets).mockResolvedValue(LIST);
  vi.mocked(api.guests).mockResolvedValue({ ...guestsOf(brian), memoryProblem: "Your private memory cannot be used." });
  const { user } = await open(phil(), EMPTY);
  await pasteKey(user);
  await user.click(await screen.findByRole("button", { name: "Use this bucket" }));
  await row("phils").findByText("Your private memory cannot be used.");
  expect(press("Stop the code of brian")).toBeDefined();
});

test("the commands for a new guest take no sign-in, and the key that they print makes the code", async () => {
  vi.mocked(api.createGuestLines).mockResolvedValue({
    folder: FOLDER,
    commands: ["# Makes a user.", "aws iam create-user"],
  });
  vi.mocked(api.guestCode).mockRejectedValueOnce(new Error("that key could not list it"));
  vi.mocked(api.guestCode).mockResolvedValueOnce(made());
  const { user } = await signedIn();
  vi.mocked(api.guests).mockClear();
  const write = vi.spyOn(navigator.clipboard, "writeText");
  await user.click(press("Show me the commands instead for phils at Amazon S3"));
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Content hosting for guests" }));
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

test("the commands ask for the bucket, because nobody is asked for a list", async () => {
  vi.mocked(api.guestLines).mockResolvedValue({ commands: ["aws iam list-users"] });
  const { user } = await open(atGitHub(), EMPTY);
  await user.click(press("Show me the commands instead"));
  await user.type(screen.getByLabelText("Name of the bucket"), "phils");
  await user.type(screen.getByRole("combobox", { name: "Region" }), "eu-west-1");
  await user.click(screen.getByRole("radio", { name: "List the guests" }));
  await user.click(press("Show the commands"));
  await screen.findByText("aws iam list-users");
  expect(api.guestLines).toHaveBeenCalledWith({ ...AT, commands: true, sizes: false });
  expect(api.buckets).not.toHaveBeenCalled();
});

test("the commands that remove files show after a yes, and CloudShell can be chosen on Windows", async () => {
  vi.mocked(api.removeGuestLines).mockResolvedValueOnce({ question: "The commands delete every file. Go on?" });
  vi.mocked(api.removeGuestLines).mockResolvedValueOnce({ commands: ["aws s3 rm"] });
  const { user } = await open({ ...phil(), shell: "powershell" }, EMPTY);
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
  await user.click(press("Back"));
  expect(press("Host guests at Amazon S3"), "the form they were opened from is done").toBeDefined();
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

const OWN = "nntp2-guests-0123456789ab";
const AT_B2 = { host: "backblaze" } as const;
const SET_UP: Hosting = {
  setUp: {
    host: "backblaze",
    bucket: OWN,
    address: `https://f004.backblazeb2.com/file/${OWN}/`,
    keyName: "nntp2-hosting-01234567",
    file: "/home/phil/.nntp2/backblaze.json",
  },
};
const OWN_ROW: RememberedBucket = {
  at: { host: "backblaze", bucket: OWN },
  asked: DECEMBER,
  guests: [{ folder: FOLDER, label: "brian" }],
};
const onB2 = (...guests: GuestView[]): Guests => ({ who: "the Backblaze account acc1", bucket: OWN, guests });
const pasteMaster = async (user: User) => {
  await user.type(screen.getByLabelText("keyID"), "Recognise-Id");
  await user.type(screen.getByLabelText("applicationKey"), `${SECRET}{Enter}`);
};
const typedMaster = () =>
  ["keyID", "applicationKey"].map((label) => screen.getByLabelText<HTMLInputElement>(label).value);

test("at Backblaze the three steps and the warning come before the boxes, and a try that worked lists the guests", async () => {
  vi.mocked(api.setUpHosting).mockResolvedValue({ ...SET_UP, note: "The bucket was private." });
  vi.mocked(api.guests).mockResolvedValue(onB2());
  serve({ status: atGitHub(), memory: EMPTY });
  const { user } = show(<Page />);
  const names = (await screen.findAllByRole("button")).map((one) => one.textContent);
  expect(names).toEqual(["Host guests at Backblaze", "Host guests at Amazon S3"]);
  await user.click(press("Host guests at Backblaze"));
  const form = screen.getByRole("form", { name: "Host guests at Backblaze" });
  expect(within(form).getAllByRole("listitem")).toHaveLength(3);
  const warning = within(form).getByText(/^This key can do anything in this Backblaze account\./);
  const box = screen.getByLabelText("keyID");
  for (const before of [within(form).getByRole("list"), warning]) {
    expect(before.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  const links = within(form).getAllByRole("link");
  expect(links.map((one) => one.getAttribute("href"))).toEqual([
    "https://www.backblaze.com/sign-up/cloud-storage",
    "https://secure.backblaze.com/app_keys.htm",
    "https://github.com/facetcounter/nntp2#by-hand",
  ]);
  for (const label of ["keyID", "applicationKey"]) {
    expect(screen.getByLabelText(label).getAttribute("type")).toBe("password");
  }
  expect(button("Set up").disabled).toBe(true);
  await pasteMaster(user);
  await row(OWN).findByText("works as the Backblaze account acc1");
  expect(api.setUpHosting).toHaveBeenCalledExactlyOnceWith({ ...AT_B2, keyId: "Recognise-Id", secret: SECRET });
  expect(screen.getByText("The bucket was private.")).toBeDefined();
  expect(screen.queryByRole("form")).toBeNull();
  expect(screen.queryByRole("button", { name: "Host guests at Backblaze" }), "it is set up").toBeNull();
  expect(document.activeElement).not.toBe(document.body);
  const sent = JSON.stringify(vi.mocked(api.setMemory).mock.calls);
  for (const text of [sent, await memoryNow(), kept(), JSON.stringify([{ ...localStorage }, { ...sessionStorage }])]) {
    expect(text).not.toMatch(/Recognise/);
  }
});

test("a try at Backblaze that failed keeps what was typed, and Cancel and leaving do not", async () => {
  vi.mocked(api.setUpHosting).mockRejectedValue(new Error("Verify your email address"));
  serve({ status: atGitHub(), memory: EMPTY });
  const shown = show(<Page />);
  const { user } = shown;
  await user.click(await screen.findByRole("button", { name: "Host guests at Backblaze" }));
  await pasteMaster(user);
  expect((await screen.findByRole("alert")).textContent).toContain("Verify your email address");
  expect(typedMaster()).toEqual(["Recognise-Id", SECRET]);
  expect(kept()).not.toMatch(/Recognise/);
  await user.click(press("Set up"));
  await waitFor(() => expect(api.setUpHosting).toHaveBeenCalledTimes(2));
  await user.click(press("Cancel"));
  expect(document.activeElement).toBe(press("Host guests at Backblaze"));
  await user.click(press("Host guests at Backblaze"));
  expect(typedMaster()).toEqual(["", ""]);
  expect(screen.queryByRole("alert")).toBeNull();
  await user.type(screen.getByLabelText("keyID"), "Recognise-Id");
  shown.unmount();
  const again = show(<Page />);
  await again.user.click(await screen.findByRole("button", { name: "Host guests at Backblaze" }));
  expect(typedMaster()).toEqual(["", ""]);
});

test("the guests at Backblaze are listed with no press, and a name and one press give a code", async () => {
  vi.mocked(api.guests).mockResolvedValue(onB2({ folder: OLD, label: "facet", publicKeys: [] }));
  vi.mocked(api.createGuest).mockResolvedValue(made());
  const { user } = await open(atGitHub(), remembers(OWN_ROW, WORK), SET_UP);
  await row(OWN).findByText("works as the Backblaze account acc1");
  expect(api.guests).toHaveBeenCalledExactlyOnceWith({ ...AT_B2, sizes: false });
  expect(row("club").getByText("not tested"), "Amazon is asked by a press").toBeDefined();
  expect(row(OWN).getByText(/set up on this computer/)).toBeDefined();
  expect(row(OWN).getByText("facet")).toBeDefined();
  for (const name of [/^Test/, /^Forget/, /^Use another key/, /^Show me the commands/, /^Set up again/]) {
    expect(row(OWN).queryByRole("button", { name })).toBeNull();
  }
  expect(screen.queryByRole("button", { name: "Forget every sign-in" })).toBeNull();
  await user.click(press(`New guest in ${OWN} at Backblaze B2`));
  await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
  await screen.findByText(CODE);
  expect(api.createGuest).toHaveBeenCalledExactlyOnceWith({ ...AT_B2, label: "brian" });
  expect(press("Copy the code")).toBeDefined();
});

test("in a tab that is not open yet Backblaze is not asked", async () => {
  vi.mocked(api.guests).mockResolvedValue(onB2());
  serve({ status: atGitHub(), memory: remembers(OWN_ROW), hosting: SET_UP });
  const { rerender } = show(<SharePlace own={undefined} shell="sh" canMove isOpen={false} />);
  await screen.findByTestId("guest-bucket");
  expect(api.guests).not.toHaveBeenCalled();
  rerender(<SharePlace own={undefined} shell="sh" canMove isOpen />);
  await row(OWN).findByText("works as the Backblaze account acc1");
  expect(api.guests).toHaveBeenCalledOnce();
});

test("at Backblaze stopping a code and removing files are one press each, with New code where Stop was", async () => {
  const publicKeys = [BRIAN];
  vi.mocked(api.guests).mockResolvedValue(onB2({ folder: FOLDER, label: "brian", publicKeys }));
  vi.mocked(api.stopGuest).mockResolvedValue(onB2({ folder: FOLDER, publicKeys }));
  vi.mocked(api.removeGuest).mockResolvedValue(onB2());
  const { user } = await open(atGitHub(), remembers(OWN_ROW), SET_UP);
  const stop = await screen.findByRole("button", { name: "Stop the code of brian" });
  expect(screen.queryByRole("button", { name: /^Remove files/ }), "its code works").toBeNull();
  // The buttons are at the right edge of the row, so what is last is where "Stop" was.
  expect(stop.parentElement!.lastElementChild).toBe(stop);
  await user.click(stop);
  const remove = await screen.findByRole("button", { name: `Remove files of the folder ${FOLDER}` });
  const renew = press(`New code for the folder ${FOLDER}`);
  expect(renew.parentElement!.lastElementChild).toBe(renew);
  expect(api.stopGuest).toHaveBeenCalledExactlyOnceWith({ ...AT_B2, folder: FOLDER });
  await user.click(remove);
  await row(OWN).findByText("Removed");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.removeGuest).toHaveBeenCalledExactlyOnceWith({ ...AT_B2, folder: FOLDER, confirm: true });
});

test("at Backblaze a guest who went keeps the row until the list is asked for again, so that no other moves up", async () => {
  const [first, second] = ["1".repeat(16), "2".repeat(16)];
  const three = [BRIAN, PHIL, "d".repeat(64)];
  const all = [
    { folder: first, publicKeys: [BRIAN] },
    { folder: second, publicKeys: three },
    { folder: "3".repeat(16), label: "facet", publicKeys: [] },
  ];
  vi.mocked(api.guests).mockResolvedValue(onB2(...all));
  const { user } = await open(atGitHub(), remembers(OWN_ROW), SET_UP);
  await screen.findByRole("button", { name: `Remove files of the folder ${first}` });
  const rows = () => [...screen.getByRole("list", { name: /^Guests in/ }).children].map((one) => one.textContent);
  vi.mocked(api.removeGuest).mockResolvedValue(onB2(...all.slice(1)));
  await user.click(press(`Remove files of the folder ${first}`));
  await row(OWN).findByText("Removed");
  expect(rows()).toHaveLength(3);
  expect(rows()[0]).toContain(first);
  expect(screen.queryByRole("button", { name: new RegExp(`folder ${first}`) })).toBeNull();
  expect(press(`Remove files of the folder ${second}`)).toBeDefined();
  expect(row(OWN).getByText(/, 2 guests$/)).toBeDefined();

  // One public key of several keeps its line, and a code that was never used its row.
  const fewer = { folder: second, publicKeys: [PHIL, three[2]!] };
  vi.mocked(api.removeGuest).mockResolvedValue(onB2(fewer, all[2]!));
  const lines = () => screen.getAllByRole("list", { name: "Public keys with files there" })[1]!.children;
  await user.click(within(lines()[0] as HTMLElement).getByRole("button", { name: /^Remove files of/ }));
  await waitFor(() => expect(lines()[0]!.textContent).toContain("Removed"));
  expect(lines()).toHaveLength(3);
  vi.mocked(api.stopGuest).mockResolvedValue(onB2(fewer));
  await user.click(press("Stop the code of facet"));
  await waitFor(() => expect(rows()[2]).toContain("Removed"));
  expect(rows()).toHaveLength(3);

  vi.mocked(api.guests).mockResolvedValue(onB2(fewer));
  await user.click(press(`Ask for sizes in ${OWN} at Backblaze B2`));
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(screen.queryByText("Removed")).toBeNull();
});

test("setting up again after a try that failed opens a form with no error", async () => {
  vi.mocked(api.guests).mockRejectedValue(new Error("Backblaze no longer takes the key"));
  vi.mocked(api.setUpHosting).mockRejectedValue(new Error("Verify your email address"));
  const { user } = await open(atGitHub(), remembers(OWN_ROW), SET_UP);
  const again = `Set up again for ${OWN} at Backblaze B2`;
  await user.click(await screen.findByRole("button", { name: again }));
  await pasteMaster(user);
  await screen.findByText(/Verify your email address/);
  await user.click(press("Cancel"));
  await user.click(press(again));
  expect(typedMaster()).toEqual(["", ""]);
  expect(screen.queryByText(/Verify your email address/)).toBeNull();
});

test("someone with a bucket at Amazon reads what they take on at Backblaze, and everyone reads of the cap", async () => {
  const { user } = await open(atGitHub(), remembers(WORK));
  await user.click(press("Host guests at Backblaze"));
  expect(screen.getAllByText(/^You pay for what your guests keep/)).toHaveLength(1);
  expect(screen.getByText(/Set a daily cap in Backblaze/)).toBeDefined();
  expect(screen.getByText(/is made public again if it is private/)).toBeDefined();
});

test("when Backblaze cannot be asked the remembered guests show with the error, and it can be asked again or set up again", async () => {
  vi.mocked(api.guests).mockRejectedValueOnce(new Error("Backblaze no longer takes the key"));
  vi.mocked(api.guests).mockResolvedValue(onB2());
  const { user } = await open(atGitHub(), remembers(OWN_ROW), SET_UP);
  expect((await row(OWN).findByRole("alert")).textContent).toContain("Backblaze no longer takes the key");
  expect(row(OWN).getByText("brian")).toBeDefined();
  expect(row(OWN).getByText(/^Guests as remembered on December 30, 2026/)).toBeDefined();
  await user.click(press(`Set up again for ${OWN} at Backblaze B2`));
  expect(screen.getByLabelText("keyID")).toBeDefined();
  await user.click(press("Cancel"));
  await user.click(press(`Ask again for ${OWN} at Backblaze B2`));
  await row(OWN).findByText("works as the Backblaze account acc1");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("taking the sign-in away says what it ends and what stays, asks again when it must, and the row stays", async () => {
  vi.mocked(api.guests).mockResolvedValue(onB2({ folder: FOLDER, label: "brian", publicKeys: [] }));
  vi.mocked(api.endHosting).mockResolvedValueOnce({ question: "The key could not be deleted. Here alone?" });
  vi.mocked(api.endHosting).mockResolvedValueOnce({ question: "The key could not be deleted. Here alone?" });
  vi.mocked(api.endHosting).mockResolvedValueOnce({ note: "The sign-in is gone." });
  const { user } = await open(atGitHub(), remembers(OWN_ROW), SET_UP);
  await row(OWN).findByText("works as the Backblaze account acc1");
  const away = `Take the sign-in away for ${OWN} at Backblaze B2`;
  await user.click(press(away));
  const dialog = within(screen.getByRole("dialog", { name: "Take the sign-in away?" }));
  expect(dialog.getByText(/deletes its key nntp2-hosting-01234567 .*stay at Backblaze.*go on paying/)).toBeDefined();
  expect(document.activeElement).toBe(dialog.getByRole("button", { name: "Cancel" }));
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(api.endHosting).not.toHaveBeenCalled();

  await user.click(press(away));
  await user.click(press("Take it away"));
  await screen.findByText("The key could not be deleted. Here alone?");
  await user.click(press("Cancel"));
  expect(press(away), "a no changes nothing").toBeDefined();
  await user.click(press(away));
  await user.click(press("Take it away"));
  await user.click(await screen.findByRole("button", { name: "Take it away here" }));
  await screen.findByText("The sign-in is gone.");
  expect(vi.mocked(api.endHosting).mock.calls.map(([sent]) => sent)).toEqual([
    AT_B2,
    AT_B2,
    { ...AT_B2, confirm: true },
  ]);
  expect(row(OWN).getByText(/, not set up on this computer, 1 guest$/)).toBeDefined();
  expect(row(OWN).queryByRole("button", { name: /^(New guest|Take|Stop)/ })).toBeNull();
  expect(press("Host guests at Backblaze")).toBeDefined();
  expect(document.activeElement).not.toBe(document.body);
});

test("a code that shows stays when the sign-in is taken away", async () => {
  vi.mocked(api.guests).mockResolvedValue(onB2());
  vi.mocked(api.createGuest).mockResolvedValue(made());
  vi.mocked(api.endHosting).mockResolvedValue({ note: "The sign-in is gone." });
  const { user } = await open(atGitHub(), EMPTY, SET_UP);
  await row(OWN).findByText("works as the Backblaze account acc1");
  await user.click(press(`New guest in ${OWN} at Backblaze B2`));
  await user.type(screen.getByLabelText("Label for the guest"), "brian{Enter}");
  await screen.findByText(CODE);
  await user.click(press(`Take the sign-in away for ${OWN} at Backblaze B2`));
  await user.click(press("Take it away"));
  await screen.findByText("The sign-in is gone.");
  expect(screen.getByText(CODE)).toBeDefined();
});

test("a bucket at Backblaze from before keeps its guests and has one button, also beside the one that is set up", async () => {
  vi.mocked(api.guests).mockResolvedValue(onB2());
  const before = { ...B2, guests: [{ folder: OLD, label: "facet" }] };
  const other = { ...OWN_ROW, at: { ...AT_B2, bucket: "nntp2-guests-ffffffffffff" } };
  const { user } = await open(atGitHub(), remembers(before, other), SET_UP);
  await row(OWN).findByText("works as the Backblaze account acc1");
  await user.click(press(/^tapes/));
  expect(row("tapes").getByText("facet")).toBeDefined();
  expect(row("tapes").getByText(/^nntp2 no longer looks after guests in this bucket\./)).toBeDefined();
  const names = row("tapes").getAllByRole("button").map((one) => one.textContent); // prettier-ignore
  expect(names.slice(1)).toEqual(["Forget this bucket"]);
  expect(row(other.at.bucket).getByText(new RegExp(`looks after the guests in ${OWN}`))).toBeDefined();
  expect(api.guests).toHaveBeenCalledOnce();
});
