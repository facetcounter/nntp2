/**
 * The guests of someone who has a bucket: the people who publish in a folder
 * of it with a code. The host is the only record of them. The sign-in that
 * these take is used for the one call, and kept nowhere.
 */
import { randomBytes } from "node:crypto";
import { formatConnectionLine } from "../connectionline.ts";
import { ConnectError, waitFor } from "../connect/host.ts";
import { REGION } from "../connect/hosts.ts";
import { atOnce } from "../atonce.ts";
import { fetchFile, NotServed } from "../fetchfile.ts";
import { shellHere } from "../files.ts";
import { type AwsBucket, awsGuests, createLines, listLines, removeLines, stopLines } from "../guests/aws.ts";
import { backblazeGuests, NotAllowed } from "../guests/backblaze.ts";
import { type GuestFile, type GuestHost, type GuestPlace, GUESTS, LABEL, under } from "../guests/host.ts";
import {
  AWS_KEY_ID,
  BUCKET_NAME,
  FOLDER,
  GUEST_HOST_NAMES,
  GUEST_HOSTS,
  type GuestBucket,
  guestHostAt,
  type GuestHostName,
  isGuestHost,
} from "../guests/hosts.ts";
import {
  bucketAt,
  bucketsIn,
  bucketsText,
  GUEST_BUCKET,
  GUEST_BUCKETS,
  type RememberedBucket,
  withBucket,
} from "../guests/remembered.ts";
import { isRepository } from "../git.ts";
import { INDEX } from "../indexfile.ts";
import { type Identity, PUBLIC_KEY } from "../keys.ts";
import { type Parts, preferenceIn, withPreferences } from "../memory.ts";
import { changeOwnMemory, readOwnMemory } from "../own/memory.ts";
import { targetSettings } from "../own/target.ts";
import { BadCode, writePlaceCode } from "../placecode.ts";
import { encryptionOf } from "../seal.ts";
import type { Shell } from "../shell.ts";
import { keyFromTool } from "../signins.ts";
import { filesAt, isStatic } from "../staticaddress.ts";
import { MOST } from "../staticcopy.ts";
import { encoded, HostRefusal, listed, type S3Key, sender } from "../targets/s3.ts";
import { BadTarget, profileOf } from "../targets/target.ts";
import type { GuestCode, GuestCommands, GuestQuestion, Guests, GuestView } from "../views.ts";
import { field, flagField, onlyFields, trimmedField } from "./input.ts";
import { refuseOwnKey, valueField } from "./signin.ts";
import { defineVerb, identityOf, NotFound, type Paths, Refused, refusing, statusOf } from "./verb.ts";

/** How the one who shares signs in: with a profile of Amazon's tool or what they pasted. Or not at all, for lines to copy. */
type Given = SignedIn | { readonly shell: Shell };
export type SignedIn = { readonly signIn: string } | { readonly key: S3Key };

interface Request {
  readonly host: GuestHostName;
  readonly bucket: string | undefined;
  readonly region: string | undefined;
  readonly given: Given;
}

/** The host, which each of these takes, and `bucket list` too. */
export function hostField(input: unknown): GuestHostName {
  const host = trimmedField(input, "host") ?? "";
  if (!isGuestHost(host)) throw new Refused(`guests can be hosted at ${GUEST_HOSTS.join(" and ")}, and nowhere else`);
  return host;
}

/** The host and the bucket, which every one of these takes. */
function bucketFields(input: unknown): Pick<Request, "host" | "bucket" | "region"> {
  const host = hostField(input);
  const [bucket, region] = [trimmedField(input, "bucket"), trimmedField(input, "region")];
  if (bucket !== undefined && !BUCKET_NAME.test(bucket)) {
    throw new Refused("that is not the name of a bucket");
  }
  // It goes in the address that the sign-in is sent to.
  if (region !== undefined && !REGION.test(region)) throw new Refused("that is not the name of a region");
  if (bucket === undefined && region !== undefined) throw new Refused("give the bucket too, or neither");
  if (host === "aws" && bucket !== undefined && region === undefined) {
    throw new Refused("give the region of the bucket too, such as eu-west-1");
  }
  return { host, bucket, region };
}

const keyFields = (input: unknown): S3Key => ({
  id: valueField(input, "keyId", "The key id"),
  secret: valueField(input, "secret", "The secret"),
});

/** All that a verb of the one who shares takes, which is `own` and what each of them takes. */
function requestFrom(input: unknown, ...own: string[]): Request {
  onlyFields(input, "host", "bucket", "region", "signIn", "keyId", "secret", "commands", "shell", ...own);
  const where = bucketFields(input);
  if (flagField(input, "commands")) {
    if (where.host !== "aws") throw new Refused(`there are commands to copy for aws alone, and not for ${where.host}`);
    if (["signIn", "keyId", "secret"].some((name) => field(input, name) !== undefined))
      throw new Refused("the commands to copy take no sign-in. Give none.");
    const shell = trimmedField(input, "shell") ?? shellHere();
    if (shell !== "sh" && shell !== "powershell") throw new Refused('"shell" must be sh or powershell');
    return { ...where, given: { shell } };
  }
  if (field(input, "shell") !== undefined) throw new Refused('"shell" is for the commands to copy alone');
  return { ...where, given: signInFields(input) };
}

/** The sign-in: a profile of Amazon's tool, which can hold a key for either host, or a key. */
export function signInFields(input: unknown): SignedIn {
  const signIn = trimmedField(input, "signIn");
  if (signIn === undefined) return { key: keyFields(input) };
  if (field(input, "keyId") !== undefined || field(input, "secret") !== undefined)
    throw new Refused("give a profile or a key, and not both");
  // Not repeated in the message: it can be a secret in the wrong place.
  if (profileOf(signIn) === undefined) {
    throw new Refused(
      '"signIn" must be aws-profile:<profile>, a profile of Amazon\'s command-line tool. ' +
        "Or give a key, which is used once and not kept.",
    );
  }
  return { signIn };
}

/** The folder, as `guest list` gives it, or as it is in the bucket. */
function folderField(input: unknown): string {
  const folder = (trimmedField(input, "folder") ?? "").replace(/^guests\//, "").replace(/\/$/, "");
  if (!FOLDER.test(folder)) throw new Refused('"folder" must be 16 characters from 0 to 9 and a to f, as in the list');
  return folder;
}

/** The user's identity, or undefined while they have none. */
async function identityIn(paths: Paths): Promise<Identity | undefined> {
  try {
    return await identityOf(paths);
  } catch (e) {
    if (e instanceof Refused) return undefined;
    throw e;
  }
}

const bucketsOf = (parts: Parts): readonly RememberedBucket[] =>
  bucketsIn(preferenceIn(parts, GUEST_BUCKETS), preferenceIn(parts, GUEST_BUCKET));

/** The buckets at `host` in the user's private memory. */
async function allRememberedAt(paths: Paths, host: GuestHostName): Promise<readonly RememberedBucket[]> {
  const identity = await identityIn(paths);
  if (identity === undefined) return [];
  const { parts } = await readOwnMemory(paths.meDir, identity.publicKey, await encryptionOf(identity));
  return bucketsOf(parts).filter(({ at }) => at.host === host);
}

/** The one bucket at `host` in the user's private memory. Refuses when there are several. */
async function rememberedAt(paths: Paths, host: GuestHostName): Promise<GuestBucket | undefined> {
  const there = await allRememberedAt(paths, host);
  if (there.length > 1) {
    const names = there.map(({ at }) => `${at.bucket}${at.region === undefined ? "" : ` in ${at.region}`}`);
    throw new Refused(
      `you host guests in ${there.length} buckets at ${GUEST_HOST_NAMES[host]}: ${names.join(", ")}. Name the one you mean.`,
    );
  }
  return there[0]?.at;
}

type At = { readonly bucket: string; readonly region: string | undefined };
/** What to tell the user when something could not be remembered. */
type Noted = { readonly memoryProblem?: string };

/**
 * Changes what the private memory has of a bucket to what `change` gives, which
 * gets what it has. The host has done its part by then, and a code that was made
 * is shown once, so this is never why a verb fails. Does nothing for someone who
 * has no memory.
 */
async function remember(
  paths: Paths,
  host: GuestHostName,
  { bucket, region }: At,
  change: (at: GuestBucket, before: RememberedBucket | undefined) => RememberedBucket,
): Promise<Noted> {
  const at: GuestBucket = { host, bucket, ...(region === undefined ? {} : { region }) };
  try {
    const identity = await identityIn(paths);
    if (identity === undefined || !isRepository(paths.meDir)) return {};
    const { problem } = await changeOwnMemory(paths.meDir, identity, (parts) => {
      const buckets = bucketsOf(parts);
      const text = bucketsText(withBucket(buckets, change(at, bucketAt(buckets, at))));
      return withPreferences(parts, { [GUEST_BUCKETS]: text, [GUEST_BUCKET]: null });
    });
    return problem === undefined ? {} : { memoryProblem: problem.text };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return { memoryProblem: `The bucket and its guests could not be kept in your private memory: ${why}` };
  }
}

const profileIn = (given: SignedIn) => ("signIn" in given ? { signIn: given.signIn } : {});

/** Remembers what the host lists now, and gives it with what to tell the user. */
const rememberList = async (paths: Paths, host: GuestHostName, given: SignedIn, at: At, found: Guests) => ({
  ...found,
  ...(await remember(paths, host, at, (its) => ({
    at: its,
    ...profileIn(given),
    asked: new Date().toISOString(),
    guests: found.guests,
  }))),
});

/** Remembers the bucket that lines to copy are for. Nobody was asked who the guests are, so what is known of them stays. */
const rememberLines = async (paths: Paths, host: GuestHostName, at: At, lines: GuestCommands) => ({
  ...lines,
  ...(await remember(paths, host, at, (its, before) => before ?? { at: its, guests: [] })),
});

/** Why `bucket` is not taken as the name of a new one, or undefined. Does not repeat it: it can be a key in the wrong place. */
function wrongForNew(host: GuestHostName, bucket: string): string | undefined {
  if (AWS_KEY_ID.test(bucket)) return "that looks like a key id of Amazon, and not like the name of a bucket";
  if (host === "aws" && /[A-Z]/.test(bucket)) {
    return "the name of a bucket at Amazon has no capitals. If that was a key, it is in the wrong place";
  }
  return undefined;
}

/**
 * The bucket that a request is about: the one it names, or that of the user's own place, or else the one that is
 * remembered. Asks no host. One that is named and looks wrong is taken only when it is the user's own or remembered.
 */
async function bucketOf(paths: Paths, { host, bucket, region }: Omit<Request, "given">): Promise<At> {
  const wrong = bucket === undefined ? undefined : wrongForNew(host, bucket);
  if (bucket !== undefined && wrong === undefined) return { bucket, region };
  const { location } = await statusOf(paths);
  const settings = location !== undefined && isStatic(location) ? targetSettings(paths.meDir) : undefined;
  const isThere = settings?.kind === "s3" && guestHostAt(settings.endpoint) === host;
  if (bucket !== undefined) {
    const isOwn = isThere && settings.sharedBy === undefined && settings.bucket === bucket;
    if (!isOwn && !(await allRememberedAt(paths, host)).some(({ at }) => at.bucket === bucket)) {
      throw new Refused(wrong);
    }
    return { bucket, region };
  }
  if (!isThere || settings.sharedBy !== undefined) {
    const at = await rememberedAt(paths, host);
    if (at !== undefined) return { bucket: at.bucket, region: at.region };
  }
  if (!isThere) {
    throw new Refused(`you do not publish in a bucket at ${GUEST_HOST_NAMES[host]}. Name the bucket for your guests.`);
  }
  if (settings.sharedBy !== undefined) {
    throw new Refused(
      "you publish in a place that someone else shares, and cannot host guests there. Name a bucket of your own.",
    );
  }
  if (host === "aws" && !REGION.test(settings.region)) throw new Refused("name the bucket and its region");
  return { bucket: settings.bucket, region: settings.region };
}

const awsBucket = (at: { bucket: string; region: string | undefined }, boundary?: string): AwsBucket => ({
  bucket: at.bucket,
  // `bucketFields` and `bucketOf` see to it.
  region: at.region!,
  boundary,
});

/**
 * Refuses a key that is not one for Backblaze, when that is `host`. It is not sent there to find out. `its` and `use` are
 * the start of the message and what to do.
 */
function refuseForBackblaze(host: GuestHostName, key: S3Key, its: string, use: string): void {
  if (host !== "backblaze") return;
  const after = `Nothing was sent to Backblaze. ${use}`;
  if (AWS_KEY_ID.test(key.id)) throw new Refused(`${its} for Amazon, and not for Backblaze B2. ${after}`);
  if (key.token !== undefined) {
    throw new Refused(`${its} for a short time, and Backblaze B2 needs one that lasts. ${after}`);
  }
}

/** Refuses a pasted key that is the user's own private key, or one of Amazon at Backblaze. */
async function refusePasted(paths: Paths, host: GuestHostName, key: S3Key): Promise<void> {
  await refuseOwnKey(paths, [key.id, key.secret], ["The key id", "The secret"]);
  refuseForBackblaze(host, key, "that is a key", "Paste the key id and the key that Backblaze gave you.");
}

/** The key that signs in at `host`, for the one call. Refuses one that should not be sent there. */
export async function keyFor(paths: Paths, host: GuestHostName, given: SignedIn): Promise<S3Key> {
  if ("key" in given) {
    await refusePasted(paths, host, given.key);
    return given.key;
  }
  const key = await keyFromTool(given.signIn, host);
  refuseForBackblaze(
    host,
    key,
    `the profile ${profileOf(given.signIn)} of Amazon's command-line tool has a key`,
    'Use a profile that has a Backblaze key id and key, which "aws configure --profile <name>" makes, or paste them.',
  );
  return key;
}

/** Whether the host answered, and would not take the key. */
const isRefusal = (e: unknown): e is ConnectError =>
  e instanceof NotAllowed ||
  (e instanceof ConnectError && e.cause instanceof HostRefusal && e.cause.status !== undefined);

/**
 * Asks `there`, at `host`, who is signed in. A profile does not say which host its key is for, so when the host refuses
 * one whose key id is not like those of Amazon, the message says that it can be for another host.
 */
export async function whoIs(
  there: Pick<GuestHost, "who">,
  host: GuestHostName,
  given: SignedIn,
  key: S3Key,
): Promise<string> {
  try {
    return await there.who();
  } catch (e) {
    if (!("signIn" in given) || AWS_KEY_ID.test(key.id) || !isRefusal(e)) throw e;
    const other = GUEST_HOST_NAMES[host === "aws" ? "backblaze" : "aws"];
    throw new ConnectError(
      `${e.message} The profile ${profileOf(given.signIn)} of Amazon's command-line tool does not say which host its ` +
        `key is for. It can be one for another host, such as ${other}, and not for ${GUEST_HOST_NAMES[host]}.`,
      { cause: e },
    );
  }
}

/** Signs in to the host, and gives it with who that is. Goes no further with a wrong sign-in. */
async function signedIn(
  paths: Paths,
  host: GuestHostName,
  given: SignedIn,
  at: { bucket: string; region: string | undefined },
  boundary?: string,
): Promise<{ there: GuestHost; who: string }> {
  const key = await keyFor(paths, host, given);
  const there = host === "aws" ? awsGuests(key, awsBucket(at, boundary)) : backblazeGuests(key, at.bucket, at.region);
  return { there, who: await whoIs(there, host, given, key) };
}

/** Runs `work`, and turns what a host refuses into something that the user can read. */
export const asking = <T>(work: Promise<T>): Promise<T> =>
  refusing(work, ConnectError, HostRefusal, BadTarget, BadCode);

/** The user's own `connection` line, for whoever gets a code. Undefined until they have a published profile. */
async function ownLine(paths: Paths): Promise<string | undefined> {
  const { stage, profile, location } = await statusOf(paths);
  if (stage !== "ready" || profile === undefined || location === undefined) return undefined;
  const { publicKey, handle } = profile;
  const called = handle === undefined ? {} : { handle };
  return formatConnectionLine({ publicKey, type: "pull", location, ...called, others: [] });
}

const UNREAD =
  "There was no file in that bucket to read, so nntp2 could not check that people can read what is in it. The guest's " +
  "computer checks it before it keeps the code.";

/**
 * Reads the files `names` of the bucket of `place` as anyone would, until one can be read. Refuses when none can: one
 * alone says little, because a guest can put a file that nobody can read. Gives a note when there is none to read.
 */
async function refuseUnread(place: GuestPlace, names: readonly string[]): Promise<string | undefined> {
  // The address of the folder, without the folder.
  const base = filesAt(place.address)!.slice(0, -place.prefix.length);
  let first: Refused | undefined;
  for (const name of names) {
    const url = `${base}${name.split("/").map(encoded).join("/")}`;
    try {
      await fetchFile(url, MOST);
      return undefined;
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      const fix =
        e instanceof NotServed
          ? 'Make the bucket public first, as the README says under "Setting up a bucket".'
          : "Try again when this computer can reach it.";
      first ??= new Refused(`nobody could read ${url}: ${e.message}. ${fix} There is no code.`, { cause: e });
    }
  }
  if (first !== undefined) throw first;
  return UNREAD;
}

/** Files to read as anyone would: two small ones, whose names are the same in an address. */
function readable(page: readonly GuestFile[]): string[] {
  const gone = new Set(page.filter((f) => f.hidden).map((f) => f.name));
  const files = page.filter(
    ({ name, bytes }) =>
      bytes > 0 && bytes <= MOST && !gone.has(name) && !name.split("/").some((part) => /^(\.{0,2})$/.test(part)),
  );
  return files
    .sort((a, b) => a.bytes - b.bytes)
    .slice(0, 2)
    .map(({ name }) => name);
}

const firstPage = async (pages: AsyncGenerator<readonly GuestFile[], void>): Promise<readonly GuestFile[]> =>
  (await pages.next()).value ?? [];

interface CreateRequest extends Request {
  readonly label: string;
  /** One that is there, which gets a new key. */
  readonly folder: string | undefined;
  readonly boundary: string | undefined;
}

/** Makes a key for a folder of the bucket, and gives the code for it, once. */
export const guestCreate = defineVerb<CreateRequest, GuestCode | GuestCommands>({
  thing: "guest",
  action: "create",
  changes: true,
  publishes: "nothing",
  input(input) {
    const request = requestFrom(input, "label", "folder", "boundary");
    const label = trimmedField(input, "label") ?? "";
    if (!LABEL.test(label)) {
      throw new Refused('give a label for the guest: at most 32 letters, digits and "-"');
    }
    if (AWS_KEY_ID.test(label)) {
      throw new Refused("that looks like a key id of Amazon, and not like a label. Give a name that you know them by.");
    }
    const boundary = trimmedField(input, "boundary");
    if (boundary !== undefined) {
      if (request.host !== "aws") throw new Refused('"boundary" is for aws alone');
      if (!/^arn:aws:iam::(\d{12}|aws):policy\/[\w+=,.@/-]+$/.test(boundary)) {
        throw new Refused('"boundary" must be the ARN of a policy, such as arn:aws:iam::<account>:policy/<name>');
      }
    }
    const folder = field(input, "folder") === undefined ? undefined : folderField(input);
    return { ...request, label, folder, boundary };
  },
  run: (paths, request) => asking(create(paths, request)),
});

async function create(paths: Paths, request: CreateRequest): Promise<GuestCode | GuestCommands> {
  const { host, given, label, boundary } = request;
  const at = await bucketOf(paths, request);
  const folder = request.folder ?? randomBytes(8).toString("hex");
  if ("shell" in given) {
    const commands = createLines(awsBucket(at, boundary), folder, label, request.folder === undefined, given.shell);
    return rememberLines(paths, host, at, { folder, commands });
  }
  const { there } = await signedIn(paths, host, given, at, boundary);
  if (request.folder !== undefined) {
    if ((await there.keys(folder)).length > 0) {
      throw new Refused(`${under(folder)} still has a key. End it first, with "nntp2 guest stop ${host} ${folder}".`);
    }
    if ((await firstPage(there.files(under(folder), true))).length === 0) {
      throw new NotFound(`there is nothing in ${under(folder)}. Make a new folder: leave "folder" out.`);
    }
  }
  const place = await there.place(folder);
  const page = await firstPage(there.files(""));
  const isGuests = ({ name }: GuestFile) => name.startsWith(GUESTS);
  // The user's own come first: what a guest put there says nothing of the bucket.
  const note = await refuseUnread(place, [
    ...(await ownFile(paths, place)),
    ...readable(page.filter((file) => !isGuests(file))),
    ...readable(page.filter(isGuests)),
  ]);
  const by = await ownLine(paths);
  const codeWith = ({ id: keyId, secret }: S3Key) =>
    writePlaceCode({ ...place, keyId, secret, ...(by === undefined ? {} : { by }) });
  // What is wrong with the rest is found before there is a key.
  codeWith({ id: "x", secret: "x" });
  const key = await there.make(folder, label);
  let code: string;
  try {
    code = codeWith(key);
  } catch (e) {
    await there.stop(folder);
    throw e;
  }
  // The host can take a moment to list a new key, so what is known of the other guests stays.
  const noted = await remember(paths, host, at, (its, before) => ({
    ...before,
    at: its,
    ...profileIn(given),
    guests: [...(before?.guests ?? []).filter((guest) => guest.folder !== folder), { folder, label }].sort((a, b) =>
      a.folder < b.folder ? -1 : 1,
    ),
  }));
  return { folder, code, address: place.address, ...(note === undefined ? {} : { note }), ...noted };
}

/** What the bucket has of each guest, from the keys and the files at the host. */
async function guestsAt(there: GuestHost, sizes = false): Promise<GuestView[]> {
  const found = new Map<string, { publicKeys: Set<string>; bytes: number }>();
  const note = (name: string, bytes = 0) => {
    const [folder = "", key = ""] = name.slice(GUESTS.length).split("/");
    if (!FOLDER.test(folder)) return;
    const one = found.get(folder) ?? { publicKeys: new Set(), bytes: 0 };
    found.set(folder, one);
    one.bytes += bytes;
    if (PUBLIC_KEY.test(key)) one.publicKeys.add(key);
  };
  const noteAll = async (start: string, top: boolean) => {
    for await (const page of there.files(start, top)) for (const { name, bytes } of page) note(name, bytes);
  };
  const keys = await there.keys();
  await noteAll(GUESTS, !sizes);
  if (!sizes) await atOnce(8, [...found.keys()], (folder) => noteAll(under(folder), true));
  for (const { folder } of keys) note(`${under(folder)}`);
  const keyOf = (folder: string) => {
    const key = keys.find((one) => one.folder === folder);
    return key === undefined ? {} : { label: key.label, ...(key.made === undefined ? {} : { made: key.made }) };
  };
  return [...found]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([folder, { publicKeys, bytes }]) => ({
      folder,
      ...keyOf(folder),
      publicKeys: [...publicKeys].sort(),
      ...(sizes ? { bytes } : {}),
    }));
}

/** The list after something was done. That it was done is said also when the list cannot be read. */
async function guestsAfter(there: GuestHost, who: string, bucket: string, done: string): Promise<Guests> {
  try {
    return { who, bucket, guests: await guestsAt(there) };
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    throw new Refused(`${done} After that the list of guests could not be read: ${e.message}`, { cause: e });
  }
}

/** Who may publish in the bucket, and who has files there. */
export const guestList = defineVerb<Request & { readonly sizes: boolean }, Guests | GuestCommands>({
  thing: "guest",
  action: "list",
  // What the host lists goes in the private memory.
  changes: true,
  publishes: "nothing",
  input: (input) => ({ ...requestFrom(input, "sizes"), sizes: flagField(input, "sizes") }),
  run: (paths, request) => asking(list(paths, request)),
});

async function list(paths: Paths, request: Request & { readonly sizes: boolean }): Promise<Guests | GuestCommands> {
  const { host, given, sizes } = request;
  const at = await bucketOf(paths, request);
  if ("shell" in given)
    return rememberLines(paths, host, at, { commands: listLines(awsBucket(at), sizes, given.shell) });
  const { there, who } = await signedIn(paths, host, given, at);
  return rememberList(paths, host, given, at, { who, bucket: at.bucket, guests: await guestsAt(there, sizes) });
}

/** Ends a code. The files stay, and people go on reading them. */
export const guestStop = defineVerb<Request & { readonly folder: string }, Guests | GuestCommands>({
  thing: "guest",
  action: "stop",
  changes: true,
  publishes: "nothing",
  input: (input) => ({ ...requestFrom(input, "folder"), folder: folderField(input) }),
  run: (paths, request) => asking(stop(paths, request)),
});

async function stop(paths: Paths, request: Request & { readonly folder: string }): Promise<Guests | GuestCommands> {
  const { host, given, folder } = request;
  const at = await bucketOf(paths, request);
  if ("shell" in given)
    return rememberLines(paths, host, at, { commands: stopLines(awsBucket(at), folder, given.shell) });
  const { there, who } = await signedIn(paths, host, given, at);
  if ((await there.keys(folder)).length === 0) throw new NotFound(`${under(folder)} has no key in ${at.bucket}`);
  await there.stop(folder);
  const after = await guestsAfter(there, who, at.bucket, `The code for ${under(folder)} has ended.`);
  // A host can list a key for a moment after it is gone.
  const guests = after.guests.flatMap((guest) => {
    if (guest.folder !== folder) return [guest];
    return guest.publicKeys.length === 0 ? [] : [{ folder, publicKeys: guest.publicKeys }];
  });
  return rememberList(paths, host, given, at, { ...after, guests });
}

interface RemoveRequest extends Request {
  readonly folder: string;
  /** The one public key whose files go. */
  readonly key: string | undefined;
  readonly confirm: boolean;
}

/** Deletes what a guest left, or the files of one public key in their folder. */
export const guestRemove = defineVerb<RemoveRequest, Guests | GuestCommands | GuestQuestion>({
  thing: "guest",
  action: "remove",
  changes: true,
  publishes: "nothing",
  input(input) {
    const request = requestFrom(input, "folder", "key", "confirm");
    const key = trimmedField(input, "key");
    // An empty one must never stand for the whole folder.
    if (field(input, "key") !== undefined && (key === undefined || !PUBLIC_KEY.test(key))) {
      throw new Refused('"key" must be a public key: 64 characters from 0 to 9 and a to f');
    }
    return { ...request, folder: folderField(input), key, confirm: flagField(input, "confirm") };
  },
  run: (paths, request) => asking(remove(paths, request)),
});

async function remove(paths: Paths, request: RemoveRequest): Promise<Guests | GuestCommands | GuestQuestion> {
  const { host, given, folder, key, confirm } = request;
  const at = await bucketOf(paths, request);
  const start = `${under(folder)}${key === undefined ? "" : `${key}/`}`;
  const gone = "People can no longer read them there, and nothing brings them back.";
  const again =
    `Whoever has the code can publish there again. To prevent that, end the code first, with "Stop" in the app or ` +
    `"nntp2 guest stop ${host} ${folder}". Then make a new one, with "New code" in the app or "nntp2 guest create" ` +
    `and --folder ${folder}.`;
  if ("shell" in given) {
    if (confirm) {
      const commands = removeLines(awsBucket(at), folder, start, key === undefined, given.shell);
      return rememberLines(paths, host, at, { commands });
    }
    const still =
      key === undefined
        ? " If the folder still has a key, they delete nothing and say so."
        : ` If the folder still has a key: ${again}`;
    return { question: `The commands delete every file under ${start} in ${at.bucket}. ${gone}${still} Go on?` };
  }
  const { there, who } = await signedIn(paths, host, given, at);
  const hasKey = (await there.keys(folder)).length > 0;
  if (hasKey && key === undefined) {
    throw new Refused(`${under(folder)} still has a key. End it first, with "nntp2 guest stop ${host} ${folder}".`);
  }
  const files: GuestFile[] = [];
  for await (const page of there.files(start)) files.push(...page);
  if (files.length === 0) {
    throw new NotFound(
      key === undefined ? `there is nothing in ${start}` : `that public key has no files in ${under(folder)}`,
    );
  }
  if (!confirm) {
    const count = new Set(files.map(({ name }) => name)).size;
    const keys = new Set(files.map(({ name }) => name.slice(under(folder).length).split("/")[0]!));
    const whose = [...keys].filter((one) => PUBLIC_KEY.test(one)).sort();
    const of = whose.length === 0 ? "" : `, of ${whose.join(" and ")}`;
    return {
      question:
        `This deletes ${count} ${count === 1 ? "file" : "files"} under ${start} in ${at.bucket}${of}. ${gone}` +
        `${hasKey ? ` ${again}` : ""} Go on?`,
    };
  }
  await there.remove(files);
  const after = await guestsAfter(there, who, at.bucket, `The files under ${start} are deleted.`);
  return rememberList(paths, host, given, at, after);
}

/** Makes the code from a key that the user made at the host themselves. */
export const guestCode = defineVerb<Omit<Request, "given"> & { folder: string; key: S3Key }, GuestCode>({
  thing: "guest",
  action: "code",
  changes: false,
  network: true,
  input(input) {
    onlyFields(input, "host", "bucket", "region", "folder", "keyId", "secret");
    return { ...bucketFields(input), folder: folderField(input), key: keyFields(input) };
  },
  run: (paths, request) => asking(code(paths, request)),
});

async function code(
  paths: Paths,
  request: Omit<Request, "given"> & { readonly folder: string; readonly key: S3Key },
): Promise<GuestCode> {
  const { host, folder, key } = request;
  const at = await bucketOf(paths, request);
  await refusePasted(paths, host, key);
  const there = host === "aws" ? awsGuests(key, awsBucket(at)) : backblazeGuests(key, at.bucket, at.region);
  const place = await there.place(folder);
  // As the guest will use it.
  const send = sender(place.region, key);
  const first = async (start: string, top?: boolean) => firstPage(listed(send, place, start, top));
  let refusal: HostRefusal | undefined;
  // A new key can take a moment to work.
  const page = await waitFor(async () => {
    try {
      return await first(place.prefix);
    } catch (e) {
      if (!(e instanceof HostRefusal) || e.status !== 403) throw e;
      refusal = e;
      return undefined;
    }
  });
  if (page === undefined) {
    throw new Refused(`that key could not list ${place.prefix}: ${refusal!.message}. There is no code.`, {
      cause: refusal,
    });
  }
  // Whoever gets the code can do all that the key can, and the key of the account is pasted as easily.
  const lists = (start: string) =>
    first(start, true).then(
      () => true,
      (e: unknown) => {
        if (e instanceof HostRefusal && (e.status === 401 || e.status === 403)) return false;
        throw e;
      },
    );
  const { problem, note } = await there.reach(folder);
  const wide =
    problem ??
    ((await lists("")) ? "it can list the whole bucket" : undefined) ??
    ((await lists(GUESTS)) ? "it can list the folders of every guest" : undefined);
  if (wide !== undefined) {
    throw new Refused(
      `that key may do more than publish in ${place.prefix}: ${wide}. Give a key that was made for the folder alone. ` +
        "There is no code.",
    );
  }
  const unread = await refuseUnread(place, [...(await ownFile(paths, place)), ...readable(page)]);
  const notes = [note, unread].filter((one) => one !== undefined).join(" ");
  const by = await ownLine(paths);
  const text = writePlaceCode({ ...place, keyId: key.id, secret: key.secret, ...(by === undefined ? {} : { by }) });
  return { folder, code: text, address: place.address, ...(notes === "" ? {} : { note: notes }) };
}

/** The user's own index, when they publish in the bucket of `place`. */
async function ownFile(paths: Paths, { endpoint, bucket }: GuestPlace): Promise<string[]> {
  const { stage, publicKey, location } = await statusOf(paths);
  if (stage !== "ready" || location === undefined || !isStatic(location)) return [];
  const own = targetSettings(paths.meDir);
  const isThere = own.kind === "s3" && own.endpoint === endpoint && own.bucket === bucket;
  return isThere ? [`${own.prefix}${publicKey}/${INDEX}`] : [];
}
