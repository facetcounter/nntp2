/**
 * Guests in a bucket at Amazon S3. Each is a user of the account with one
 * policy and one access key. Each request is described once, and that gives
 * both what nntp2 sends and the line for Amazon's own tool that does the same.
 * Node only.
 */
import { createHash } from "node:crypto";
import { atOnce } from "../atonce.ts";
import { accountIn } from "../connect/aws.ts";
import { advised, ConnectError, waitFor } from "../connect/host.ts";
import { type Shell, shellWord } from "../shell.ts";
import { blocks, encoded, HostRefusal, inXml, listed, type S3Key, sender } from "../targets/s3.ts";
import type { BucketView } from "../views.ts";
import {
  type GuestAccount,
  type GuestFile,
  type GuestHost,
  guestIn,
  type GuestKey,
  type GuestPlace,
  GUESTS,
  nameOf,
  under,
} from "./host.ts";

export interface AwsBucket {
  readonly bucket: string;
  readonly region: string;
  /** The ARN of the policy that each new guest is held to. */
  readonly boundary?: string | undefined;
}

/** What an earlier line found, in a line to copy. */
interface Earlier {
  readonly earlier: string;
}
type Value = string | Earlier;

/** One request to `sts` or `iam`. */
interface Query {
  readonly service: "sts" | "iam";
  readonly action: string;
  readonly given: Readonly<Record<string, Value>>;
  /** What it does, in letters, digits, spaces, `.` and `,` alone: see `comment`. */
  readonly does: string;
}

/** The name of the one policy that a guest has. */
const POLICY = "nntp2-guest";
const VERSIONS = { sts: "2011-06-15", iam: "2010-05-08" };

const WHO: Query = { service: "sts", action: "GetCallerIdentity", given: {}, does: "Shows which account is signed in" };

/** What a guest may do: this, in one folder of one bucket, and nothing else. */
export function policyFor(bucket: string, folder: string): string {
  const all = `${under(folder)}*`;
  return JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: "s3:ListBucket",
        Resource: `arn:aws:s3:::${bucket}`,
        Condition: { StringLike: { "s3:prefix": all } },
      },
      {
        Effect: "Allow",
        Action: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
        Resource: `arn:aws:s3:::${bucket}/${all}`,
      },
    ],
  });
}

/** The path that the users of a bucket are under. With a folder, the one user of it is. */
const pathOf = (bucket: string, folder?: string): string =>
  `/nntp2-guests/${bucket}/${folder === undefined ? "" : `${folder}/`}`;

const iam = (action: string, does: string, given: Query["given"]): Query => ({ service: "iam", action, given, does });

const find = (bucket: string, folder?: string, does = "Lists the guests of the bucket who have a key"): Query =>
  iam("ListUsers", does, { PathPrefix: pathOf(bucket, folder) });

/** Makes a guest, in this order. The last one gives the key. */
function making({ bucket, boundary }: AwsBucket, folder: string, label: string): readonly [Query, Query, Query] {
  const UserName = nameOf(folder, label);
  return [
    iam("CreateUser", "Makes a user for the guest, who may do nothing yet", {
      Path: pathOf(bucket, folder),
      UserName,
      ...(boundary === undefined ? {} : { PermissionsBoundary: boundary }),
    }),
    iam("PutUserPolicy", "Lets that user list, read, write and delete in the one folder", {
      UserName,
      PolicyName: POLICY,
      PolicyDocument: policyFor(bucket, folder),
    }),
    iam("CreateAccessKey", "Makes the key. It prints the key id and the secret that nntp2 guest code asks for", {
      UserName,
    }),
  ];
}

/** Ends a guest. The key goes first, so that one that is cut short has ended the code. */
const keysOf = (UserName: Value) => iam("ListAccessKeys", "Finds the key of that user", { UserName });
const endKey = (UserName: Value, AccessKeyId: Value) =>
  iam("DeleteAccessKey", "Deletes the key, which ends the code", { UserName, AccessKeyId });
const dropping = (UserName: Value): readonly Query[] => [
  iam("DeleteUserPolicy", "Deletes the policy of that user", { UserName, PolicyName: POLICY }),
  iam("DeleteUser", "Deletes the user", { UserName }),
];

/** What sends a `Query` with `key`. `sts` is asked in `region`. */
function asker(key: S3Key, region: string) {
  const ask = {
    // The users of an account are in no region, and their one address signs as the first.
    iam: { url: new URL("https://iam.amazonaws.com/"), region: "us-east-1" },
    sts: { url: new URL(`https://sts.${region}.amazonaws.com/`), region },
  };

  /** Sends `query`. Gives the answer, or undefined when what it names is not there. */
  return async function send({ service, action, given }: Query): Promise<string | undefined> {
    const { url, region: its } = ask[service];
    const form = { Action: action, Version: VERSIONS[service], ...(given as Record<string, string>) };
    const body = new TextEncoder().encode(
      Object.entries(form)
        .map(([name, value]) => `${name}=${encoded(value)}`)
        .join("&"),
    );
    const headers = { "content-type": "application/x-www-form-urlencoded; charset=utf-8" };
    // Something that is made is asked for once: the answer can be lost after it was made.
    const again = action.startsWith("Create") ? [] : undefined;
    const answer = await advised(
      () =>
        sender(
          its,
          key,
          again,
          service,
        )(service === "sts" ? "sign in to Amazon" : `do ${service}:${action}`, {
          method: "POST",
          url,
          headers,
          body,
        }),
      adviceFor(`${service}:${action}`),
    );
    const text = await answer.text();
    return answer.status === 404 ? undefined : text;
  };
}

/** Lists the buckets of every region. */
const HOME = "us-east-1";

/** The account that `key` signs in to, before a bucket of it is chosen. */
export function awsAccount(key: S3Key): GuestAccount {
  const send = asker(key, HOME);
  const s3 = sender(HOME, key);
  const what = "list your buckets";
  return {
    who: async () => accountIn((await send(WHO)) ?? ""),
    async buckets() {
      const found: BucketView[] = [];
      let more: string | undefined;
      do {
        // Amazon says the region of each only when the request has a parameter.
        const query = `${more === undefined ? "" : `continuation-token=${encoded(more)}&`}max-buckets=1000`;
        const url = new URL(`https://s3.${HOME}.amazonaws.com/?${query}`);
        let text: string;
        try {
          text = await (await s3(what, { method: "GET", url, headers: {} })).text();
        } catch (e) {
          if (e instanceof HostRefusal && e.code === "AccessDenied") return undefined;
          return await advised(() => Promise.reject(e as Error), adviceFor("s3:ListAllMyBuckets"));
        }
        if (!/<ListAllMyBucketsResult[\s>]/.test(text)) {
          throw new ConnectError(`could not ${what}: that is not a list from Amazon.`);
        }
        for (const one of blocks(text, "Bucket")) {
          const [[bucket], [region]] = [inXml(one, "Name"), inXml(one, "BucketRegion")];
          if (bucket !== undefined) found.push({ bucket, ...(region === undefined ? {} : { region }) });
        }
        const next = inXml(text, "ContinuationToken")[0] || undefined;
        if (next !== undefined && next === more) throw new ConnectError("the list of buckets at Amazon does not end");
        more = next;
      } while (more !== undefined);
      return found;
    },
  };
}

export function awsGuests(key: S3Key, at: AwsBucket): GuestHost {
  const { bucket, region } = at;
  const endpoint = `https://s3.${region}.amazonaws.com`;
  const s3 = sender(region, key);
  const send = asker(key, region);

  /** Sends `query` about a user who was just made, whom Amazon may not know everywhere yet. */
  async function soon(query: Query): Promise<string> {
    const text = await waitFor(() => send(query));
    if (text === undefined) throw new ConnectError("Amazon does not know the user that it just made. Try again.");
    return text;
  }

  async function users(folder?: string): Promise<(GuestKey & { user: string })[]> {
    const found: (GuestKey & { user: string })[] = [];
    let more: string | undefined;
    do {
      const query = find(bucket, folder);
      const given = { ...query.given, ...(more === undefined ? {} : { Marker: more }) };
      const text = (await send({ ...query, given })) ?? "";
      for (const one of blocks(text, "member")) {
        const [user] = inXml(one, "UserName");
        const guest = user === undefined ? undefined : guestIn(user);
        if (guest === undefined || (folder !== undefined && guest.folder !== folder)) continue;
        const [made] = inXml(one, "CreateDate");
        found.push({ ...guest, user: user!, ...(made === undefined ? {} : { made }) });
      }
      const next = inXml(text, "IsTruncated")[0] === "true" ? inXml(text, "Marker")[0] : undefined;
      if (next !== undefined && next === more) throw new ConnectError("the list of users at Amazon does not end");
      more = next;
    } while (more !== undefined);
    return found;
  }

  async function drop(user: string): Promise<void> {
    for (const id of inXml((await send(keysOf(user))) ?? "", "AccessKeyId")) await send(endKey(user, id));
    for (const query of dropping(user)) await send(query);
  }

  return {
    who: async () => accountIn((await send(WHO)) ?? ""),
    place: (folder) => Promise.resolve(placeAt(at, folder)),
    // Amazon does not say what a key may do.
    reach: () => Promise.resolve({}),
    keys: async (folder) => users(folder),
    async make(folder, label) {
      const [user, policy, its] = making(at, folder, label);
      let isMade = false;
      try {
        await send(user);
        isMade = true;
        await soon(policy);
        const text = await soon(its);
        const [id, secret] = [inXml(text, "AccessKeyId")[0], inXml(text, "SecretAccessKey")[0]];
        if (id === undefined || secret === undefined) throw new ConnectError("Amazon made a key and did not give it");
        return { id, secret };
      } catch (e) {
        // Amazon said no, so there is none. One of that name would be someone else's work.
        if (!isMade && e instanceof Error && e.cause instanceof HostRefusal && e.cause.status !== undefined) throw e;
        const name = nameOf(folder, label);
        // A user that was made before the failure would be a guest whom nobody has a code for.
        const left = await drop(name).then(
          () => false,
          () => true,
        );
        if (!left || !(e instanceof Error)) throw e;
        throw new ConnectError(`${e.message} The user ${name} may be left there. Delete it yourself.`, { cause: e });
      }
    },
    async stop(folder) {
      for (const { user } of await users(folder)) await drop(user);
    },
    async *files(start, top) {
      const pages = listed(s3, { endpoint, bucket }, start, top);
      for (;;) {
        const { value, done } = await advised(() => pages.next(), adviceFor("s3:ListBucket"));
        if (done === true) return;
        yield value;
      }
    },
    async remove(files) {
      const what = "delete the files";
      // By their names in the body. In an address, one with ".." in it would name another file, and a guest chooses them.
      const inBody = files.filter(({ name }) => !NOT_IN_XML.test(name));
      const byAddress = files.filter(({ name }) => NOT_IN_XML.test(name));
      const isSafe = ({ name }: GuestFile) => !name.split("/").some((part) => part === "." || part === "..");
      // Each goes on with the rest, so that one file never keeps the others there.
      let failure: string | undefined;
      for (let n = 0; n < inBody.length; n += 1000) {
        const objects = inBody.slice(n, n + 1000).map(({ name }) => `<Object><Key>${inText(name)}</Key></Object>`);
        const body = new TextEncoder().encode(
          `<Delete xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Quiet>true</Quiet>${objects.join("")}</Delete>`,
        );
        const headers = {
          "content-type": "application/xml",
          "content-md5": createHash("md5").update(body).digest("base64"),
        };
        const url = new URL(`${endpoint}/${encoded(bucket)}?delete`);
        const answer = await advised(() => s3(what, { method: "POST", url, headers, body }), adviceFor(DELETE));
        const text = await answer.text();
        if (answer.status === 404) throw new ConnectError(`could not ${what}: there is no bucket called ${bucket}`);
        // Amazon answers 200 also when it deleted only some.
        const failed = blocks(text, "Error");
        if (failed.length === 0) continue;
        const code = inXml(failed[0]!, "Code")[0];
        failure ??= `${code ?? "Amazon refused"}. ${adviceFor(DELETE)(code)}`;
      }
      await atOnce(8, byAddress.filter(isSafe), async ({ name }) => {
        const url = new URL(`${endpoint}/${encoded(bucket)}/${name.split("/").map(encoded).join("/")}`);
        const answer = await advised(() => s3(what, { method: "DELETE", url, headers: {} }), adviceFor(DELETE));
        await answer.body?.cancel();
      });
      if (failure !== undefined) throw new ConnectError(`could not delete all of the files: ${failure}`);
      const left = byAddress.filter((file) => !isSafe(file)).length;
      if (left > 0) {
        throw new ConnectError(
          `could not delete ${left} of the files, because nntp2 cannot send their names to Amazon. The others are ` +
            "deleted. Delete the folder in the pages of Amazon S3, which shows them.",
        );
      }
    },
  };
}

/** What XML cannot hold in any spelling. Amazon refuses the whole of a request that has one. */

const NOT_IN_XML = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/;
const DELETE = "s3:DeleteObject";

/** Where a folder of a bucket at Amazon is. */
function placeAt({ bucket, region }: AwsBucket, folder: string): GuestPlace {
  return {
    address: `files+https://${bucket}.s3.${region}.amazonaws.com/${under(folder)}`,
    endpoint: `https://s3.${region}.amazonaws.com`,
    region,
    bucket,
    prefix: under(folder),
  };
}

/** `text` in XML. A character that controls something goes as its number. */
const inText = (text: string): string => text.replace(/[&<>\p{Cc}]/gu, (c) => `&#${c.charCodeAt(0)};`);

/** What to do when Amazon refuses something that takes the permission `needs`. */
const adviceFor = (needs: string) => (code: string | undefined) => {
  if (code === "AccessDenied") {
    return `The sign-in may not do that. It needs ${needs}, as the README says under "Hosting content for guests".`;
  }
  if (code === "ExpiredToken") return "The sign-in has ended. Sign in again, and then try again.";
  if (needs === "sts:GetCallerIdentity") return "Check the key id and the secret, and the region.";
  return "Put that right in your account there, and then try again.";
};

// The lines to copy.

/** What a line finds for the lines after it. Both shells read them as `$name`. */
const USERS: Earlier = { earlier: "nntp2_users" };
const USER: Earlier = { earlier: "nntp2_user" };
const KEY: Earlier = { earlier: "nntp2_key" };

const word = (value: Value, shell: Shell) =>
  typeof value === "string" ? shellWord(value, shell) : `"$${value.earlier}"`;

/** `CreateUser` as `create-user`. */
const dashed = (name: string) => name.replace(/(?!^)[A-Z]/g, "-$&").toLowerCase();

/**
 * A line of comment. It has no quote, bracket or sign in it: zsh, the shell of a Mac, runs a comment that is pasted as
 * a command, which then only is not found.
 */
const comment = (text: string) => `# ${text}.`;

/** `query` as a line. With `into`, the line keeps what `of` finds in the answer. */
function lineOf({ service, action, given }: Query, shell: Shell, into?: { name: Earlier; of: string }): string {
  const words = Object.entries(given).map(([name, value]) => `--${dashed(name)} ${word(value, shell)}`);
  const line = ["aws", service, dashed(action), ...words].join(" ");
  if (into === undefined) return line;
  const found = `${line} --query ${shellWord(into.of, shell)} --output text`;
  return shell === "sh" ? `${into.name.earlier}=$(${found})` : `$${into.name.earlier} = ${found}`;
}

const said = (query: Query, shell: Shell, does = query.does): string[] => [comment(does), lineOf(query, shell)];

/**
 * `lines`, which run only when the folder has no user. Pasted lines all run, so a look at a list before them stops
 * nothing. When Amazon cannot be asked, they do not run either.
 */
function unlessHeld({ bucket }: AwsBucket, folder: string, lines: readonly string[], shell: Shell): string[] {
  const query = find(bucket, folder, "Counts the users of the folder. What follows runs only when there are none");
  const held = shellWord("Nothing was done: the folder still has a key, or Amazon did not say. Stop it first.", shell);
  return [
    comment(query.does),
    lineOf(query, shell, { name: USERS, of: "length(Users)" }),
    ...(shell === "sh"
      ? [`if [ "$${USERS.earlier}" = 0 ]; then`, ...lines, `else echo ${held}; fi`]
      : [`if ("$${USERS.earlier}" -eq '0') {`, ...lines, `} else { ${held} }`]),
  ];
}

/** `lines` for each of what `query` finds, which `name` then is. */
function forEach(name: Earlier, query: Query, of: string, lines: readonly string[], shell: Shell): string[] {
  const found = `${lineOf(query, shell)} --query ${shellWord(of, shell)} --output text`;
  return [
    comment(query.does),
    ...(shell === "sh"
      ? [`for ${name.earlier} in $(${found}); do`, ...lines, "done"]
      : [`foreach ($${name.earlier} in -split "$(${found})") {`, ...lines, "}"]),
  ];
}

/** What `guest create` does, as lines for Amazon's tool. `isNew` is false for a folder that is there. */
export function createLines(at: AwsBucket, folder: string, label: string, isNew: boolean, shell: Shell): string[] {
  const lines = making(at, folder, label).flatMap((query) => said(query, shell));
  return [
    ...(shell === "powershell" ? [comment(NO_QUOTES)] : []),
    ...said(WHO, shell),
    ...(isNew ? lines : unlessHeld(at, folder, lines, shell)),
  ];
}
const NO_QUOTES =
  "Windows PowerShell can take the quotes out of the policy. If Amazon says that the policy is malformed, " +
  "ask nntp2 for these lines with --shell sh, and paste them in CloudShell in the pages of Amazon";

/** What `guest list` does. */
export function listLines({ bucket, region }: AwsBucket, sizes: boolean, shell: Shell): string[] {
  const list = (start: string, top: boolean) =>
    `aws s3api list-objects-v2 --bucket ${shellWord(bucket, shell)} --prefix ${shellWord(start, shell)}` +
    `${top ? " --delimiter /" : ""} --region ${shellWord(region, shell)}`;
  return [
    ...said(WHO, shell),
    ...said(find(bucket), shell),
    ...(sizes
      ? [comment("Lists every file of every guest, with its size"), list(GUESTS, false)]
      : [
          comment("Lists the folders of the guests"),
          list(GUESTS, true),
          comment("Lists the public keys in one folder. Put its name in place of FOLDER"),
          list(under("FOLDER"), true),
        ]),
  ];
}

/** What `guest stop` does: it ends every user of the folder, and lists them again. */
export function stopLines({ bucket }: AwsBucket, folder: string, shell: Shell): string[] {
  const keys = forEach(KEY, keysOf(USER), "AccessKeyMetadata[].AccessKeyId", said(endKey(USER, KEY), shell), shell);
  const users = find(bucket, folder, "Finds each user of the folder");
  const ending = [...keys, ...dropping(USER).flatMap((query) => said(query, shell))];
  return [
    ...said(WHO, shell),
    ...forEach(USER, users, "Users[].UserName", ending, shell),
    ...said(find(bucket, folder, "Lists the users of the folder again. The code has ended when there are none"), shell),
  ];
}

/** What `guest remove` does, for what is under `start`. With `all`, that is the whole folder. */
export function removeLines(at: AwsBucket, folder: string, start: string, all: boolean, shell: Shell): string[] {
  const lines = [
    comment("Deletes every file there"),
    `aws s3 rm ${shellWord(`s3://${at.bucket}/${start}`, shell)} --recursive --region ${shellWord(at.region, shell)}`,
  ];
  const does =
    "Shows whether the folder still has a key. If it lists a user, whoever has the code can publish there again";
  return [
    ...said(WHO, shell),
    ...(all ? unlessHeld(at, folder, lines, shell) : [...said(find(at.bucket, folder, does), shell), ...lines]),
  ];
}
