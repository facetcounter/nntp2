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
import { backblazeGuests } from "../guests/backblaze.ts";
import {
  FOLDER,
  GUEST_HOSTS,
  type GuestFile,
  type GuestHost,
  type GuestHostName,
  type GuestPlace,
  GUESTS,
  isGuestHost,
  LABEL,
  under,
} from "../guests/host.ts";
import { INDEX } from "../indexfile.ts";
import { PUBLIC_KEY } from "../keys.ts";
import { targetSettings } from "../own/target.ts";
import { BadCode, writePlaceCode } from "../placecode.ts";
import type { Shell } from "../shell.ts";
import { keyFromTool } from "../signins.ts";
import { filesAt, isStatic } from "../staticaddress.ts";
import { MOST } from "../staticcopy.ts";
import { encoded, HostRefusal, listed, type S3Key, sender } from "../targets/s3.ts";
import { BadTarget, profileOf } from "../targets/target.ts";
import type { GuestCode, GuestCommands, GuestQuestion, Guests, GuestView } from "../views.ts";
import { field, flagField, onlyFields, trimmedField } from "./input.ts";
import { refuseOwnKey, valueField } from "./signin.ts";
import { defineVerb, NotFound, type Paths, Refused, refusing, statusOf } from "./verb.ts";

/** How the one who shares signs in: with a profile of Amazon's tool or what they pasted. Or not at all, for lines to copy. */
type Given = { readonly signIn: string } | { readonly key: S3Key } | { readonly shell: Shell };

interface Request {
  readonly host: GuestHostName;
  readonly bucket: string | undefined;
  readonly region: string | undefined;
  readonly given: Given;
}

const NAMES: Readonly<Record<GuestHostName, string>> = { aws: "Amazon S3", backblaze: "Backblaze B2" };

/** The host and the bucket, which every one of these takes. */
function bucketFields(input: unknown): Pick<Request, "host" | "bucket" | "region"> {
  const host = trimmedField(input, "host") ?? "";
  if (!isGuestHost(host)) throw new Refused(`a place can be shared at ${GUEST_HOSTS.join(" and ")}, and nowhere else`);
  const [bucket, region] = [trimmedField(input, "bucket"), trimmedField(input, "region")];
  if (bucket !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(bucket)) {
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
  const signIn = trimmedField(input, "signIn");
  const isPasted = field(input, "keyId") !== undefined || field(input, "secret") !== undefined;
  if (flagField(input, "commands")) {
    if (where.host !== "aws") throw new Refused(`there are commands to copy for aws alone, and not for ${where.host}`);
    if (signIn !== undefined || isPasted) throw new Refused("the commands to copy take no sign-in. Give none.");
    const shell = trimmedField(input, "shell") ?? shellHere();
    if (shell !== "sh" && shell !== "powershell") throw new Refused('"shell" must be sh or powershell');
    return { ...where, given: { shell } };
  }
  if (field(input, "shell") !== undefined) throw new Refused('"shell" is for the commands to copy alone');
  if (signIn === undefined) return { ...where, given: { key: keyFields(input) } };
  if (isPasted) throw new Refused("give a profile or a key, and not both");
  // Not repeated in the message: it can be a secret in the wrong place.
  if (where.host !== "aws" || profileOf(signIn) === undefined) {
    throw new Refused(
      '"signIn" must be aws-profile:<profile>, a profile of Amazon\'s command-line tool, and is for aws alone. ' +
        "Or give a key, which is used once and not kept.",
    );
  }
  return { ...where, given: { signIn } };
}

/** The folder, as `guest list` gives it, or as it is in the bucket. */
function folderField(input: unknown): string {
  const folder = (trimmedField(input, "folder") ?? "").replace(/^guests\//, "").replace(/\/$/, "");
  if (!FOLDER.test(folder)) throw new Refused('"folder" must be 16 characters from 0 to 9 and a to f, as in the list');
  return folder;
}

/** The bucket that a request is about: the one it names, or that of the user's own place. */
async function bucketOf(paths: Paths, { host, bucket, region }: Omit<Request, "given">) {
  if (bucket !== undefined) return { bucket, region };
  const { location } = await statusOf(paths);
  const settings = location !== undefined && isStatic(location) ? targetSettings(paths.meDir) : undefined;
  const ending = host === "aws" ? ".amazonaws.com" : ".backblazeb2.com";
  if (settings?.kind !== "s3" || !new URL(settings.endpoint).hostname.endsWith(ending)) {
    throw new Refused(`you do not publish in a bucket at ${NAMES[host]}. Name the bucket that you want to share.`);
  }
  if (settings.sharedBy !== undefined) {
    throw new Refused("you publish in a place that someone else shares, which is not yours to share. Name a bucket.");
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

/** Signs in to the host, and gives it with who that is. Goes no further with a wrong sign-in. */
async function signedIn(
  paths: Paths,
  host: GuestHostName,
  given: Exclude<Given, { shell: Shell }>,
  at: { bucket: string; region: string | undefined },
  boundary?: string,
): Promise<{ there: GuestHost; who: string }> {
  if ("key" in given) await refuseOwnKey(paths, [given.key.id, given.key.secret], ["The key id", "The secret"]);
  const key = "key" in given ? given.key : await keyFromTool(given.signIn);
  const there = host === "aws" ? awsGuests(key, awsBucket(at, boundary)) : backblazeGuests(key, at.bucket, at.region);
  return { there, who: await there.who() };
}

/** Runs `work`, and turns what a host refuses into something that the user can read. */
const asking = <T>(work: Promise<T>): Promise<T> => refusing(work, ConnectError, HostRefusal, BadTarget, BadCode);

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
    return { folder, commands };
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
  return { folder, code, address: place.address, ...(note === undefined ? {} : { note }) };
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
  changes: false,
  network: true,
  input: (input) => ({ ...requestFrom(input, "sizes"), sizes: flagField(input, "sizes") }),
  run: (paths, request) => asking(list(paths, request)),
});

async function list(paths: Paths, request: Request & { readonly sizes: boolean }): Promise<Guests | GuestCommands> {
  const { host, given, sizes } = request;
  const at = await bucketOf(paths, request);
  if ("shell" in given) return { commands: listLines(awsBucket(at), sizes, given.shell) };
  const { there, who } = await signedIn(paths, host, given, at);
  return { who, bucket: at.bucket, guests: await guestsAt(there, sizes) };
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
  if ("shell" in given) return { commands: stopLines(awsBucket(at), folder, given.shell) };
  const { there, who } = await signedIn(paths, host, given, at);
  if ((await there.keys(folder)).length === 0) throw new NotFound(`${under(folder)} has no key in ${at.bucket}`);
  await there.stop(folder);
  const after = await guestsAfter(there, who, at.bucket, `The code for ${under(folder)} has ended.`);
  // A host can list a key for a moment after it is gone.
  const guests = after.guests.flatMap((guest) => {
    if (guest.folder !== folder) return [guest];
    return guest.publicKeys.length === 0 ? [] : [{ folder, publicKeys: guest.publicKeys }];
  });
  return { ...after, guests };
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
    `Whoever has the code can publish there again. To prevent that, first run "nntp2 guest stop ${host} ${folder}", ` +
    `and make a new code with "nntp2 guest create" and --folder ${folder}.`;
  if ("shell" in given) {
    if (confirm) return { commands: removeLines(awsBucket(at), folder, start, key === undefined, given.shell) };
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
  return guestsAfter(there, who, at.bucket, `The files under ${start} are deleted.`);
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
  await refuseOwnKey(paths, [key.id, key.secret], ["The key id", "The secret"]);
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
