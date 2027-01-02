/**
 * Guests in a bucket at Backblaze B2. Each is an application key that is held
 * to one bucket and one beginning of a file name. It goes through Backblaze's
 * own API, because the one of S3 makes no keys. Node only.
 */
import { randomBytes } from "node:crypto";
import { atOnce } from "../atonce.ts";
import { ConnectError } from "../connect/host.ts";
import type { S3Key } from "../targets/s3.ts";
import { type GuestFile, type GuestHost, guestIn, type GuestKey, nameOf, under } from "./host.ts";
import { OWN_BUCKET } from "./hosts.ts";

const GUEST_PREFIX = /^guests\/([0-9a-f]{16})\/$/;

const START = "https://api.backblazeb2.com/b2api/v4/b2_authorize_account";

/** What a guest may do, in the one folder. */
const GUEST_MAY = ["listFiles", "readFiles", "writeFiles", "deleteFiles"];
/** What the one who shares has to be allowed. */
const NEEDS = ["writeKeys", "deleteKeys", "listKeys", "listBuckets", "listFiles", "deleteFiles"];

/** How long to wait before each time that a request is tried again, in milliseconds. */
const AGAIN = [500, 2000, 5000];

interface Session {
  readonly accountId: string;
  readonly token: string;
  readonly api: string;
  readonly download: string;
  readonly endpoint: string;
  readonly region: string;
  readonly may: readonly string[] | undefined;
  /** What the key is held to, when the host says. */
  readonly allowed: Fields | undefined;
}

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields => (typeof value === "object" && value !== null ? (value as Fields) : {});
const all = (value: unknown): readonly Fields[] => (Array.isArray(value) ? value.map(fields) : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Backblaze answered, and said no. */
class B2Refusal extends ConnectError {
  readonly status: number;
  /** What Backblaze calls the reason, or nothing when it gave none. */
  readonly code: string;
  /** What was asked and what Backblaze said, without what to do about it. */
  readonly said: string;
  constructor(said: string, status: number, code: string, todo = "") {
    super(said + todo);
    this.said = said;
    this.status = status;
    this.code = code;
  }
}

/** Backblaze refused the key, or does not let it do that now. A daily cap on the account gives this too. */
export class NotAllowed extends B2Refusal {}

/** Backblaze no longer takes the key at all, or never did. */
export class KeyRefused extends NotAllowed {}

/**
 * A sign-in with `key`, which is made at the first call. `region` is refused when the account is in another one. Without
 * it, the account says.
 */
function accountOf(key: S3Key, region?: string) {
  /** Sends one request. Gives what the host answers, as JSON. */
  async function send(what: string, url: string, authorization: string, body?: Fields, again = AGAIN): Promise<Fields> {
    /** A host can say what it was sent. */
    const bare = (said: string) =>
      [authorization, authorization.replace(/^Basic /, ""), key.secret, key.id].reduce(
        (left, part) => left.replaceAll(part, "…"),
        said,
      );
    for (let tries = 0; ; tries++) {
      let problem: string;
      let status: number | undefined;
      let code = "";
      try {
        const answer = await fetch(new URL(url), {
          method: body === undefined ? "GET" : "POST",
          headers: { authorization, ...(body === undefined ? {} : { "content-type": "application/json" }) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          // One would take the sign-in to another address.
          redirect: "manual",
          signal: AbortSignal.timeout(60_000),
        });
        status = answer.status;
        const given = await answer.text();
        let value: Fields = {};
        try {
          value = fields(JSON.parse(given));
        } catch {
          if (answer.ok) throw new ConnectError(`could not ${what}: that is not what Backblaze answers.`);
        }
        if (answer.ok) return value;
        code = bare(text(value["code"]));
        problem = bare([text(value["code"]), text(value["message"])].filter((part) => part !== "").join(": "));
        problem = `${problem === "" ? "Backblaze refused" : problem} (${status})`;
      } catch (e) {
        if (e instanceof ConnectError) throw e;
        status = undefined;
        problem = "this computer could not reach Backblaze";
      }
      const wait = status === undefined || status >= 500 || status === 429 ? again[tries] : undefined;
      if (wait === undefined) {
        const said = `could not ${what}: ${problem}.`;
        if (status === undefined) throw new ConnectError(said);
        if (status !== 401 && status !== 403) throw new B2Refusal(said, status, code);
        const Kind = status === 401 && url === START ? KeyRefused : NotAllowed;
        const todo = code.endsWith("cap_exceeded")
          ? ' A cap that is set on your account is reached. Raise it in Backblaze\'s pages, under "Caps & Alerts", or ' +
            "try again tomorrow if it is a daily one."
          : ` Check the key id and the key, and that the key may do this: ${NEEDS.join(", ")}.`;
        throw new Kind(said, status, code, todo);
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  async function signIn(): Promise<Session> {
    const basic = `Basic ${Buffer.from(`${key.id}:${key.secret}`).toString("base64")}`;
    const given = await send("sign in to Backblaze", START, basic);
    const api = fields(fields(given["apiInfo"])["storageApi"]);
    const may = fields(api["allowed"])["capabilities"] ?? api["capabilities"];
    const endpoint = text(api["s3ApiUrl"]);
    const its = /^https:\/\/s3\.([a-z0-9-]+)\.backblazeb2\.com$/.exec(endpoint)?.[1];
    const addresses = [text(api["apiUrl"]), text(api["downloadUrl"])];
    // The key goes to the first, and the second is in every code.
    const areRight = addresses.every((address) => /^https:\/\/[a-z0-9-]+\.backblazeb2\.com$/.test(address));
    if (its === undefined || !areRight || text(given["authorizationToken"]) === "" || text(given["accountId"]) === "") {
      throw new ConnectError("could not sign in to Backblaze: that is not what Backblaze answers.");
    }
    if (region !== undefined && region !== its) {
      throw new ConnectError(`that account at Backblaze is in the region ${its}, and not in the one that was given.`);
    }
    return {
      accountId: text(given["accountId"]),
      token: text(given["authorizationToken"]),
      api: addresses[0]!,
      download: addresses[1]!,
      endpoint,
      region: its,
      may: Array.isArray(may) ? may.map(text) : undefined,
      allowed: api["allowed"] ? fields(api["allowed"]) : undefined,
    };
  }
  let session: Promise<Session> | undefined;
  const signedIn = () => (session ??= signIn());

  async function call(what: string, name: string, body: Fields, again?: number[]): Promise<Fields> {
    const { api, token } = await signedIn();
    return send(what, `${api}/b2api/v4/${name}`, token, body, again);
  }

  async function who(): Promise<string> {
    const { accountId, may } = await signedIn();
    const missing = may === undefined ? [] : NEEDS.filter((one) => !may.includes(one));
    if (missing.length > 0) {
      throw new ConnectError(
        `that key at Backblaze may not do all that this needs: ${missing.join(", ")}. ` +
          "Set up hosting again with a master application key.",
      );
    }
    return `the Backblaze account ${accountId}`;
  }

  return { signedIn, call, who };
}

/** The account that `key` signs in to. */
type Account = ReturnType<typeof accountOf>;

/** Every key of the account, as Backblaze lists them. */
async function* keysOf({ signedIn, call }: Account): AsyncGenerator<Fields, void> {
  const { accountId } = await signedIn();
  let next: unknown;
  do {
    const from = next;
    const body = { accountId, maxKeyCount: 1000, ...(from ? { startApplicationKeyId: from } : {}) };
    const given = await call("list the keys of your account", "b2_list_keys", body);
    yield* all(given["keys"]);
    next = given["nextApplicationKeyId"];
    if (next && next === from) throw new ConnectError("the list of keys at Backblaze does not end.");
  } while (next);
}

/** The folder of the guest that the key `one` is for, and its buckets. Undefined for any other key. */
function guestOf(one: Fields): { folder: string; bucketIds: readonly unknown[] } | undefined {
  // By what the key may do, and not by its name: one that was made in Backblaze's pages can have any.
  const folder = GUEST_PREFIX.exec(text(one["namePrefix"]))?.[1];
  const bucketIds = one["bucketIds"];
  return folder === undefined || !Array.isArray(bucketIds) ? undefined : { folder, bucketIds };
}

/** A bucket where guests are, at the host. */
export interface HostingBucket {
  readonly name: string;
  readonly id: string;
  /** The address that people read it at. */
  readonly address: string;
  /** Whether it was private, and was made public. */
  readonly wasPrivate: boolean;
}

/** A key that nntp2 keeps, to look after guests with. */
export interface HostingKey extends S3Key {
  /** What it is called at Backblaze. */
  readonly name: string;
}

/** What `hosting create` and `hosting remove` ask of an account. */
export interface HostingAccount {
  /** The number of the account. Throws when nobody is signed in. */
  id(): Promise<string>;
  /** Throws `ConnectError` unless the key is a master application key, or may do as much as this needs. */
  checkMaster(): Promise<void>;
  /** The bucket that nntp2 made before, made public if it is not. Or else a new one. */
  bucket(): Promise<HostingBucket>;
  /** Makes a key for nntp2. Leaves none when it fails, or says which one may be left. */
  makeKey(): Promise<HostingKey>;
  /**
   * Deletes the key with this id. One that is gone already is no error, which the list of keys says. It can take minutes
   * to have a new key, so for one that `isNew` it says nothing, and any failure is an error.
   */
  deleteKey(id: string, isNew: boolean): Promise<void>;
  /** The names of the keys that nntp2 made for itself, but for those with these ids. */
  otherKeys(ids: readonly string[]): Promise<readonly string[]>;
}

/** What Backblaze is asked to clean up in a bucket by itself. It keeps the older versions of a file, and they are paid for. */
const LIFECYCLE = [
  { fileNamePrefix: "", daysFromHidingToDeleting: 1, daysFromStartingToCancelingUnfinishedLargeFiles: 1 },
];

/** What to do at Backblaze for a refusal that a new account can get. Each is documented, and only for another call. */
const TO_DO: Readonly<Record<string, string>> = {
  email_not_verified: 'Verify your email address in Backblaze\'s pages, under "My Settings"',
  no_payment_history:
    "Backblaze wants a payment before it allows a public bucket. Pay the small fee by card in Backblaze's pages, " +
    "which ask for it when you make a public bucket there",
};

/** Whether nobody knows if what was asked for was done: the answer was lost, or is none that Backblaze gives. */
const isUnclear = (e: unknown): boolean =>
  e instanceof ConnectError && !(e instanceof B2Refusal && e.status < 500 && e.status !== 429 && e.status !== 408);

/** What nntp2 calls a key of its own. */
const OWN_KEY = /^nntp2-hosting-[0-9a-f]{8}$/;

/** What someone who sets up hosting does, signed in with `key`. */
export function hostingAt(key: S3Key): HostingAccount {
  const account = accountOf(key);
  const { signedIn, call } = account;

  /** Adds what to do to a refusal for what a new account lacks. */
  async function advised<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (e) {
      const todo = e instanceof B2Refusal ? TO_DO[e.code] : undefined;
      if (todo === undefined) throw e;
      throw new ConnectError(`${(e as B2Refusal).said} ${todo}. Then set up hosting here again, with the same key.`, {
        cause: e,
      });
    }
  }

  async function ownBuckets(): Promise<readonly Fields[]> {
    const { accountId } = await signedIn();
    const given = await call("list your buckets", "b2_list_buckets", { accountId });
    return all(given["buckets"])
      .filter((one) => OWN_BUCKET.test(text(one["bucketName"])) && text(one["bucketId"]) !== "")
      .sort((a, b) => (text(a["bucketName"]) < text(b["bucketName"]) ? -1 : 1));
  }

  /** The one of several that has a guest. */
  async function withGuest(buckets: readonly Fields[]): Promise<Fields | undefined> {
    if (buckets.length < 2) return buckets[0];
    const used = new Set<unknown>();
    for await (const one of keysOf(account)) for (const id of guestOf(one)?.bucketIds ?? []) used.add(id);
    return buckets.find((one) => used.has(one["bucketId"])) ?? buckets[0];
  }

  async function makeBucket(): Promise<Fields> {
    const { accountId } = await signedIn();
    for (let tries = 1; ; tries++) {
      const bucketName = `nntp2-guests-${randomBytes(6).toString("hex")}`;
      const body = { accountId, bucketName, bucketType: "allPublic", lifecycleRules: LIFECYCLE };
      try {
        const made = await call("make the bucket", "b2_create_bucket", body, []);
        if (text(made["bucketId"]) === "") throw new ConnectError("Backblaze made a bucket and did not say which.");
        return { ...body, ...made };
      } catch (e) {
        const isLost = isUnclear(e);
        if (isLost) {
          const found = (await ownBuckets()).find((one) => one["bucketName"] === bucketName);
          if (found !== undefined) return found;
        }
        const isTaken = e instanceof B2Refusal && e.code === "duplicate_bucket_name";
        if (!(isTaken || isLost) || tries === 3) throw e;
      }
    }
  }

  async function deleteWhere(is: (one: Fields) => boolean): Promise<number> {
    const found: string[] = [];
    for await (const one of keysOf(account)) if (is(one)) found.push(text(one["applicationKeyId"]));
    for (const applicationKeyId of found) await call("delete the key", "b2_delete_key", { applicationKeyId });
    return found.length;
  }

  return {
    id: async () => (await signedIn()).accountId,
    async checkMaster() {
      const { may = [] } = await signedIn();
      if (["writeBuckets", ...NEEDS].every((one) => may.includes(one))) return;
      throw new ConnectError(
        "that is not a master application key: it may not do all that setting up hosting needs. In Backblaze's pages, " +
          'press "Generate New Master Application Key" under "Application Keys". Nothing was made.',
      );
    },
    async bucket() {
      const { accountId, download } = await signedIn();
      const there = await withGuest(await ownBuckets());
      const its = there ?? (await advised(makeBucket));
      const [name, id] = [text(its["bucketName"]), text(its["bucketId"])];
      const wasPrivate = its["bucketType"] !== "allPublic";
      if (wasPrivate) {
        const body = { accountId, bucketId: id, bucketType: "allPublic" };
        try {
          await advised(() => call(`make the bucket ${name} public`, "b2_update_bucket", body));
        } catch (e) {
          if (!isUnclear(e)) throw e;
          throw new ConnectError(`${(e as Error).message} The bucket ${name} may be public now.`, { cause: e });
        }
      }
      return { name, id, address: `${download}/file/${name}/`, wasPrivate };
    },
    async makeKey() {
      const { accountId } = await signedIn();
      const name = `nntp2-hosting-${randomBytes(4).toString("hex")}`;
      try {
        // Asked for once: the answer can be lost after the key was made.
        const made = await call("make the key", "b2_create_key", { accountId, keyName: name, capabilities: NEEDS }, []);
        const [id, secret] = [text(made["applicationKeyId"]), text(made["applicationKey"])];
        if (id === "" || secret === "") throw new ConnectError("Backblaze made a key and did not give it.");
        return { id, secret, name };
      } catch (e) {
        if (!(e instanceof Error)) throw e;
        const deleted = await deleteWhere((one) => one["keyName"] === name).catch(() => undefined);
        if (deleted === undefined) throw new ConnectError(`${e.message} ${mayBeLeft(name)}`, { cause: e });
        if (deleted > 0 || !isUnclear(e)) throw e;
        // One that Backblaze still makes, or does not list yet.
        throw new ConnectError(`${e.message} If a key called ${name} shows in Backblaze's pages, delete it there.`, {
          cause: e,
        });
      }
    },
    async deleteKey(applicationKeyId, isNew) {
      try {
        await call("delete the key", "b2_delete_key", { applicationKeyId });
      } catch (e) {
        // It says no for a key that is gone, too.
        if (isNew || !(e instanceof B2Refusal)) throw e;
        for await (const one of keysOf(account)) if (one["applicationKeyId"] === applicationKeyId) throw e;
      }
    },
    async otherKeys(ids) {
      const found: string[] = [];
      for await (const one of keysOf(account)) {
        const name = text(one["keyName"]);
        if (OWN_KEY.test(name) && !ids.includes(text(one["applicationKeyId"]))) found.push(name);
      }
      return found;
    },
  };
}

/** What to tell the user of a key of nntp2's that could not be deleted. It can do anything in the account. */
export const mayBeLeft = (name: string): string =>
  `The key ${name} may be left at Backblaze. Delete it yourself, in Backblaze's pages under "Application Keys".`;

/** `region` is refused when the account is in another one. Without it, the account says. */
export function backblazeGuests(key: S3Key, bucket: string, region?: string): GuestHost {
  const account = accountOf(key, region);
  const { signedIn, call, who } = account;

  async function findBucket(): Promise<Fields> {
    const { accountId } = await signedIn();
    const given = await call(`find the bucket ${bucket}`, "b2_list_buckets", { accountId, bucketName: bucket });
    const found = all(given["buckets"]).find((one) => one["bucketName"] === bucket);
    if (found === undefined)
      throw new ConnectError(`there is no bucket called ${bucket} in that account at Backblaze.`);
    return found;
  }
  let its: Promise<Fields> | undefined;
  const itself = () => (its ??= findBucket());
  const bucketId = async () => text((await itself())["bucketId"]);

  async function keys(folder?: string): Promise<(GuestKey & { id: string })[]> {
    const its = await bucketId();
    const found: (GuestKey & { id: string })[] = [];
    for await (const one of keysOf(account)) {
      const guest = guestOf(one);
      if (guest?.bucketIds.includes(its) !== true) continue;
      if (folder !== undefined && guest.folder !== folder) continue;
      const name = text(one["keyName"]);
      found.push({ folder: guest.folder, label: guestIn(name)?.label ?? name, id: text(one["applicationKeyId"]) });
    }
    return found;
  }

  async function stop(folder: string): Promise<void> {
    for (const { id: applicationKeyId } of await keys(folder)) {
      await call("delete the key", "b2_delete_key", { applicationKeyId });
    }
  }

  return {
    who,
    async place(folder) {
      const { download, endpoint, region: its } = await signedIn();
      const prefix = under(folder);
      return { address: `files+${download}/file/${bucket}/${prefix}`, endpoint, region: its, bucket, prefix };
    },
    async reach(folder) {
      const { allowed, may = [] } = await signedIn();
      if (allowed === undefined) return {};
      if (text(allowed["namePrefix"]) !== under(folder)) {
        return { problem: `it is not held to the file name prefix ${under(folder)}` };
      }
      const names = all(allowed["buckets"]).map((one) => one["name"]);
      if (names.length !== 1 || names[0] !== bucket) return { problem: `it is not held to the bucket ${bucket} alone` };
      const keys = may.filter((one) => /Keys$|^deleteBuckets$|^writeBuckets$/.test(one));
      if (keys.length > 0) return { problem: `it may also do this: ${keys.join(", ")}` };
      // Backblaze's pages may give these to every key that can write, so they are no reason to refuse it.
      const settings = may.filter((one) => one.startsWith("writeBucket"));
      if (settings.length === 0) return {};
      return { note: `That key may also change settings of the bucket: ${settings.join(", ")}.` };
    },
    isPublic: async () => (await itself())["bucketType"] === "allPublic",
    keys,
    async make(folder, label) {
      const [{ accountId }, its] = [await signedIn(), await bucketId()];
      const body = {
        accountId,
        keyName: nameOf(folder, label),
        capabilities: GUEST_MAY,
        bucketIds: [its],
        namePrefix: under(folder),
      };
      try {
        // Asked for once: the answer can be lost after the key was made.
        const made = await call("make the key", "b2_create_key", body, []);
        const [keyId, secret] = [text(made["applicationKeyId"]), text(made["applicationKey"])];
        if (keyId === "" || secret === "") throw new ConnectError("Backblaze made a key and did not give it.");
        return { id: keyId, secret };
      } catch (e) {
        const left = await stop(folder).then(
          () => false,
          () => true,
        );
        if (!left || !(e instanceof Error)) throw e;
        throw new ConnectError(`${e.message} The key ${body.keyName} may be left there. Delete it yourself.`, {
          cause: e,
        });
      }
    },
    stop,
    async *files(start, top = false) {
      const its = await bucketId();
      let from: Fields = {};
      do {
        // Every version: Backblaze keeps those of a file that was replaced or deleted, and they are paid for.
        const given = await call(`list what is in ${bucket}`, "b2_list_file_versions", {
          bucketId: its,
          maxFileCount: 1000,
          ...(start === "" ? {} : { prefix: start }),
          ...(top ? { delimiter: "/" } : {}),
          ...from,
        });
        yield all(given["files"]).map((one): GuestFile => ({
          name: text(one["fileName"]),
          bytes: Number(one["contentLength"] ?? 0),
          ...(typeof one["fileId"] === "string" ? { version: one["fileId"] } : {}),
          ...(one["action"] === "hide" ? { hidden: true } : {}),
        }));
        const next: Fields = given["nextFileName"]
          ? {
              startFileName: given["nextFileName"],
              ...(given["nextFileId"] ? { startFileId: given["nextFileId"] } : {}),
            }
          : {};
        if (next["startFileName"] && JSON.stringify(next) === JSON.stringify(from)) {
          throw new ConnectError("the list of files at Backblaze does not end.");
        }
        from = next;
      } while (from["startFileName"]);
    },
    remove: (files) =>
      atOnce(8, files, async ({ name, version }) => {
        await call("delete the files", "b2_delete_file_version", { fileName: name, fileId: version });
      }),
  };
}
