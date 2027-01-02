/**
 * Guests in a bucket at Backblaze B2. Each is an application key that is held
 * to one bucket and one beginning of a file name. It goes through Backblaze's
 * own API, because the one of S3 makes no keys. Node only.
 */
import { atOnce } from "../atonce.ts";
import { ConnectError } from "../connect/host.ts";
import type { S3Key } from "../targets/s3.ts";
import { type GuestAccount, type GuestFile, type GuestHost, guestIn, type GuestKey, nameOf, under } from "./host.ts";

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

/** Backblaze refused the key, or does not let it do that. */
export class NotAllowed extends ConnectError {}

/**
 * A sign-in with `key`, which is made at the first call. `region` is refused when the account is in another one. Without
 * it, the account says.
 */
function accountOf(key: S3Key, region?: string) {
  /** Sends one request. Gives what the host answers, as JSON. */
  async function send(what: string, url: string, authorization: string, body?: Fields, again = AGAIN): Promise<Fields> {
    /** A host can say what it was sent. */
    const bare = (said: string) =>
      [authorization, key.secret, key.id].reduce((left, part) => left.replaceAll(part, "…"), said);
    for (let tries = 0; ; tries++) {
      let problem: string;
      let status: number | undefined;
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
        if (status !== 401 && status !== 403) throw new ConnectError(said);
        throw new NotAllowed(
          `${said} Check the key id and the key, and that the key may do this: ${NEEDS.join(", ")}.`,
        );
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
        `that key at Backblaze may not do all that this needs: ${missing.join(", ")}. The master key may, ` +
          'and so may a key that is made as the README says under "Hosting content for guests".',
      );
    }
    return `the Backblaze account ${accountId}`;
  }

  return { signedIn, call, who };
}

/** The account that `key` signs in to, before a bucket of it is chosen. */
export function backblazeAccount(key: S3Key): GuestAccount {
  const { signedIn, call, who } = accountOf(key);
  return {
    who,
    async buckets() {
      const { accountId, region, allowed } = await signedIn();
      const named = (names: readonly string[]) =>
        names.filter((name) => name !== "").map((bucket) => ({ bucket, region }));
      // A key that is held to some of them may not ask for all.
      const held = allowed?.["buckets"];
      if (Array.isArray(held)) return named(all(held).map((one) => text(one["name"])));
      try {
        const given = await call("list your buckets", "b2_list_buckets", { accountId });
        return named(all(given["buckets"]).map((one) => text(one["bucketName"])));
      } catch (e) {
        if (e instanceof NotAllowed) return undefined;
        throw e;
      }
    },
  };
}

/** `region` is refused when the account is in another one. Without it, the account says. */
export function backblazeGuests(key: S3Key, bucket: string, region?: string): GuestHost {
  const { signedIn, call, who } = accountOf(key, region);

  async function findBucket(): Promise<string> {
    const { accountId } = await signedIn();
    const given = await call(`find the bucket ${bucket}`, "b2_list_buckets", { accountId, bucketName: bucket });
    const found = all(given["buckets"]).find((one) => one["bucketName"] === bucket);
    if (found === undefined)
      throw new ConnectError(`there is no bucket called ${bucket} in that account at Backblaze.`);
    return text(found["bucketId"]);
  }
  let id: Promise<string> | undefined;
  const bucketId = () => (id ??= findBucket());

  async function keys(folder?: string): Promise<(GuestKey & { id: string })[]> {
    const [{ accountId }, its] = [await signedIn(), await bucketId()];
    const found: (GuestKey & { id: string })[] = [];
    let next: unknown;
    do {
      const from = next;
      const body = { accountId, maxKeyCount: 1000, ...(from ? { startApplicationKeyId: from } : {}) };
      const given = await call("list the keys of your account", "b2_list_keys", body);
      for (const one of all(given["keys"])) {
        const name = text(one["keyName"]);
        const buckets = one["bucketIds"];
        // By what the key may do, and not by its name: one that was made in Backblaze's pages can have any.
        const of = GUEST_PREFIX.exec(text(one["namePrefix"]))?.[1];
        if (of === undefined || !(Array.isArray(buckets) && buckets.includes(its))) continue;
        if (folder !== undefined && of !== folder) continue;
        found.push({ folder: of, label: guestIn(name)?.label ?? name, id: text(one["applicationKeyId"]) });
      }
      next = given["nextApplicationKeyId"];
      if (next && next === from) throw new ConnectError("the list of keys at Backblaze does not end.");
    } while (next);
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
