/**
 * Gcore, for `repository connect`. One token of its API makes a storage, a
 * bucket in it and the key that publishes. The token goes to that API alone,
 * and is kept nowhere. Node only.
 */
import { sftpHost } from "../targets/target.ts";
import { ConnectError, type Connection, waitFor } from "./host.ts";

const API = "https://api.gcore.com";
const STORAGES = "/storage/v4/object_storages";

/** What Gcore says, as far as nntp2 reads it. */
interface Storage {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly address?: unknown;
  readonly provisioning_status?: unknown;
  readonly access_keys?: readonly AccessKey[];
}
interface AccessKey {
  readonly access_key?: unknown;
  readonly secret_key?: unknown;
}

export function gcore(token: string, region: string): Connection {
  /** `text` without what is secret: a host can say what it was sent. */
  const bare = (text: string) => text.replaceAll(token, "…");
  /** The storage that `make` found or made. */
  let storage: number | undefined;

  /** Asks the API. Gives what it answers, or undefined when that is not there. */
  async function api(what: string, method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<unknown> {
    let answer: Response;
    try {
      answer = await fetch(new URL(`${API}${path}`), {
        method,
        headers: {
          accept: "application/json",
          authorization: `APIKey ${token}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        // One would take the token to another address.
        redirect: "manual",
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new ConnectError(`could not ${what}: this computer could not reach Gcore. Connect again when it can.`);
    }
    if (answer.status === 404) return undefined;
    const text = await answer.text();
    if (!answer.ok) {
      const why =
        answer.status === 401 || answer.status === 403
          ? " Check that the token is right, has not ended, and may change your storage."
          : " Look at your storage in the portal of Gcore. Then connect again: it goes on with the same storage.";
      throw new ConnectError(`could not ${what}: ${saidIn(text, bare) ?? "Gcore refused"} (${answer.status}).${why}`);
    }
    try {
      return text === "" ? {} : (JSON.parse(text) as unknown);
    } catch {
      throw new ConnectError(`could not ${what}: that is not what Gcore answers.`);
    }
  }

  /** The storage called `name`, which this account has or not. */
  async function find(name: string): Promise<Storage | undefined> {
    const all = await api("list your storages", "GET", `${STORAGES}?name=${encodeURIComponent(name)}`);
    const results = (all as { results?: unknown } | undefined)?.results;
    return Array.isArray(results) ? (results as Storage[]).find((one) => one.name === name) : undefined;
  }

  return {
    async who() {
      const me = (await api("sign in to Gcore", "GET", "/iam/clients/me")) as { id?: unknown } | undefined;
      if (typeof me?.id !== "number") throw new ConnectError("Gcore did not say whose token it is.");
      return `the Gcore account ${me.id}`;
    },
    async make(name, keys) {
      const what = `make the storage ${name}`;
      const there = await find(name);
      const made =
        there ?? ((await api(what, "POST", STORAGES, { name, location_name: region })) as Storage | undefined);
      if (typeof made?.id !== "number") {
        throw new ConnectError(`could not ${what}: Gcore did not say that it is there. Check the region.`);
      }
      storage = made.id;
      const own = `${STORAGES}/${storage}`;
      const keyFrom = async (given: AccessKey | undefined) => {
        if (typeof given?.access_key !== "string" || typeof given.secret_key !== "string") return false;
        await keys.keep({ id: given.access_key, secret: given.secret_key });
        return true;
      };
      // Gcore shows the secret of a key only as it makes it, so it is kept before anything else can go wrong.
      let kept = there === undefined ? await keyFrom(made.access_keys?.[0]) : keys.hasKey;
      const ready = await waitFor(async () => {
        const now = (await api(`look at the storage ${name}`, "GET", own)) as Storage | undefined;
        return now?.provisioning_status === "active" ? now : undefined;
      });
      if (ready === undefined) {
        throw new ConnectError(`Gcore is still making the storage ${name}. Wait a few minutes, then connect again.`);
      }
      if (!kept) {
        kept = await keyFrom((await api(`make a key for ${name}`, "POST", `${own}/access_keys`, {})) as AccessKey);
        if (!kept)
          throw new ConnectError(
            `could not make a key for ${name}: Gcore gave none. Connect again, and it asks for one again.`,
          );
      }
      // The key signs in to this address from now on.
      const { address } = ready;
      if (typeof address !== "string" || !sftpHost(address)) {
        throw new ConnectError(
          `Gcore did not say where the storage ${name} is. Wait a few minutes, then connect again.`,
        );
      }
      if ((await api(`look for the bucket ${name}`, "GET", `${own}/buckets/${name}`)) === undefined) {
        const bucket = await api(`make the bucket ${name}`, "POST", `${own}/buckets`, { name });
        if (bucket === undefined)
          throw new ConnectError(
            `could not make the bucket ${name}: the storage is gone. Connect again, and it makes another.`,
          );
      }
      return {
        settings: { endpoint: `https://${address}`, region, bucket: name, publicRead: false },
        location: `files+https://${name}.${address}/`,
      };
    },
    async open(name) {
      const what = `let anyone read ${name}`;
      const path = `${STORAGES}/${storage}/buckets/${name}`;
      if ((await api(what, "PATCH", path, { policy: { is_public: true } })) === undefined) {
        throw new ConnectError(`could not ${what}: Gcore does not have that bucket. Connect again, and it makes it.`);
      }
    },
  };
}

/**
 * What an error of the API says, with each text in it through `bare`. That comes after reading the JSON, in which a
 * letter can be written as an escape. The documents give no one shape for an error.
 */
function saidIn(text: string, bare: (text: string) => string): string | undefined {
  try {
    const body = JSON.parse(text, (_, value: unknown) => (typeof value === "string" ? bare(value) : value)) as Record<
      string,
      unknown
    >;
    const said = ["message", "error", "detail", "errors"].map((name) => body[name]).find((one) => one !== undefined);
    return said === undefined
      ? undefined
      : (typeof said === "string" ? said : bare(JSON.stringify(said))).slice(0, 300);
  } catch {
    return undefined;
  }
}
