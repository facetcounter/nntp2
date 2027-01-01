/**
 * Small stand-ins for Amazon S3, DigitalOcean Spaces and Gcore, behind one server on this computer. Nothing reaches a
 * real one: `fetch` goes there, and `fetchFile`, which reads as anybody does, reads what they hold. What each answers is
 * from the documents of the hosts, and not from trying them. Import it before anything in `src/`.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { mock } from "node:test";
import * as real from "../src/fetchfile.ts";

interface Bucket {
  readonly host: string;
  readonly owner: string;
  readonly files: Map<string, { body: Uint8Array; acl: string | undefined }>;
  /** Whether "Block public access" stops a policy. */
  blocked: boolean;
  isPublic: boolean;
}

/** The accounts, by the id of their key. */
const KEYS: Record<
  string,
  { secret: string; account: string; /** The one folder that it works in. */ folder?: string }
> = {
  "Recognise-Me-id": { secret: "Recognise-Me/secret+1", account: "brian" },
  "Recognise-Me-other": { secret: "Recognise-Me/secret+2", account: "other" },
  "Recognise-Me-guest": { secret: "Recognise-Me/guest", account: "phil", folder: "phils/guests/0123456789abcdef/" },
  "Recognise-Me-guest2": { secret: "Recognise-Me/guest2", account: "phil", folder: "phils/guests/0123456789abcdef/" },
  "Recognise-Me-made": { secret: "Recognise-Me/made", account: "phil" },
};
export const KEY = { keyId: "Recognise-Me-id", secret: "Recognise-Me/secret+1" };
export const OTHER_KEY = { keyId: "Recognise-Me-other", secret: "Recognise-Me/secret+2" };
/** Two keys for one folder of a bucket of Phil's called `phils`, as a code has them. */
export const GUEST = { keyId: "Recognise-Me-guest", secret: "Recognise-Me/guest" };
export const GUEST2 = { keyId: "Recognise-Me-guest2", secret: "Recognise-Me/guest2" };
export const TOKEN = "Recognise-Me$token";
export const FOUND = /recognise-me/i;

export const hosts = {
  buckets: new Map<string, Bucket>(),
  /** Each request, as `<method> <host><path>`. */
  asked: [] as string[],
  /** Answers to give in place of the right one, to the first request that has the text. */
  instead: [] as { to: string; status: number; body: string; /** Does what was asked first. */ after?: boolean }[],
  /** Called before each request is answered. */
  onAsk: undefined as ((line: string) => void) | undefined,
  /** Whether a storage at Gcore never gets ready. */
  neverReady: false,
  /** Whether "Block public access" is on for the whole of the account. */
  accountBlocks: false,
  /** The ids of keys that their account deleted. */
  ended: new Set<string>(),
  storages: [] as { id: number; name: string; location: string; status: string }[],
  keysMade: 0,
};
export function reset(): void {
  hosts.buckets.clear();
  hosts.asked.length = 0;
  hosts.instead.length = 0;
  hosts.onAsk = undefined;
  hosts.neverReady = false;
  hosts.accountBlocks = false;
  hosts.ended.clear();
  hosts.storages.length = 0;
  hosts.keysMade = 0;
}

const AWS = /^(s3|sts)\.([a-z0-9-]+)\.amazonaws\.com$/;
const DO = /^([a-z0-9]+)\.digitaloceanspaces\.com$/;
const GCORE = /^([a-z0-9-]+)\.storage\.gcore\.dev$/;

const read = (address: string) => {
  const url = new URL(address);
  const [name = "", ...rest] = url.hostname.split(".");
  const bucket = hosts.buckets.get(name);
  const file = bucket?.files.get(decodeURIComponent(url.pathname.slice(1)));
  const open =
    bucket !== undefined && rest.join(".") === bucket.host && (bucket.isPublic || file?.acl === "public-read");
  if (!open || file === undefined) throw new real.NotServed("the host has no such file (403)");
  return new Uint8Array(file.body);
};
const fetchFile: real.FetchFile = (address) => Promise.resolve(address).then(read);
mock.module(new URL("../src/fetchfile.ts", import.meta.url).href, { exports: { ...real, fetchFile } });
const { signed } = await import("../src/targets/s3.ts");

interface Asked {
  readonly method: string;
  readonly url: URL;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: Buffer;
}
type Answer = readonly [status: number, body?: string | Uint8Array];
const refusal = (status: number, code: string, message = ""): Answer => [
  status,
  `<Error><Code>${code}</Code><Message>${message}</Message></Error>`,
];

/** The key that signed the request, checked as the host would. */
function signer({ method, url, headers, body }: Asked, region: string, service: string) {
  const authorization = headers.authorization ?? "";
  const id = /Credential=([^/]+)\//.exec(authorization)?.[1] ?? "";
  const known = KEYS[id];
  if (known === undefined) return undefined;
  const names = /SignedHeaders=([^,]+)/.exec(authorization)?.[1]?.split(";") ?? [];
  const own = names.filter((n) => !["host", "x-amz-date", "x-amz-content-sha256"].includes(n));
  const time = String(headers["x-amz-date"]);
  const at = new Date(time.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z"));
  const sent = Object.fromEntries(own.map((n) => [n, String(headers[n])]));
  const right = signed(
    { method, url, headers: sent, body: new Uint8Array(body) },
    region,
    { id, secret: known.secret },
    at,
    service,
  );
  return right["authorization"] === authorization ? { id, ...known } : undefined;
}

function s3(asked: Asked, region: string, service: string): Answer {
  const { method, url, headers, body } = asked;
  const key = signer(asked, region, service);
  const account = key?.account;
  if (key !== undefined && hosts.ended.has(key.id)) return refusal(403, "InvalidAccessKeyId", `No key ${key.id}`);
  // As a host that repeats what it was sent.
  if (account === undefined) return refusal(403, "SignatureDoesNotMatch", `No key ${headers.authorization}`);
  if (service === "sts") {
    return [200, `<GetCallerIdentityResult><Arn>arn:aws:iam::123456789012:user/${account}</Arn><Account>123456789012</Account></GetCallerIdentityResult>`]; // prettier-ignore
  }
  const [name = "", ...rest] = url.pathname.slice(1).split("/").map(decodeURIComponent);
  if (name === "") {
    return [200, `<ListAllMyBucketsResult><Owner><ID>1</ID><DisplayName>${account}</DisplayName></Owner></ListAllMyBucketsResult>`]; // prettier-ignore
  }
  const bucket = hosts.buckets.get(name);
  const file = rest.join("/");
  if (method === "PUT" && file === "" && url.search === "") {
    if (bucket !== undefined) {
      return refusal(409, bucket.owner === account ? "BucketAlreadyOwnedByYou" : "BucketAlreadyExists");
    }
    const place = /<LocationConstraint>(.*)<\/LocationConstraint>/.exec(body.toString())?.[1];
    const isAws = AWS.test(url.hostname);
    if (isAws && place !== (region === "us-east-1" ? undefined : region)) {
      return refusal(400, "IllegalLocationConstraintException");
    }
    const host = isAws ? `s3.${region}.amazonaws.com` : url.hostname;
    hosts.buckets.set(name, { host, owner: account, files: new Map(), blocked: isAws, isPublic: false });
    return [200];
  }
  if (bucket === undefined) return refusal(404, "NoSuchBucket");
  if (bucket.owner !== account) return refusal(403, "AccessDenied");
  if (key?.folder !== undefined) {
    const at = `${name}/${file === "" ? (url.searchParams.get("prefix") ?? "") : file}`;
    // Amazon says "no" for a file that is not there to a key that may not list the whole bucket.
    const isMissing = method === "GET" && file !== "" && !bucket.files.has(file);
    if (!at.startsWith(key.folder) || isMissing) return refusal(403, "AccessDenied");
  }
  if (url.search === "?publicAccessBlock") {
    bucket.blocked = body.toString().includes("<BlockPublicPolicy>true");
    return [200];
  }
  if (url.search === "?policy") {
    if (bucket.blocked || hosts.accountBlocks) return refusal(403, "AccessDenied", "public policies are blocked");
    const [rule] = (JSON.parse(body.toString()) as { Statement: { Action: string; Resource: string }[] }).Statement;
    bucket.isPublic = rule?.Action === "s3:GetObject" && rule.Resource === `arn:aws:s3:::${name}/*`;
    return [204];
  }
  if (method === "PUT") {
    bucket.files.set(file, { body: new Uint8Array(body), acl: headers["x-amz-acl"] as string | undefined });
    return [200];
  }
  if (method === "DELETE") return bucket.files.delete(file) ? [204] : [404];
  if (file !== "") return bucket.files.has(file) ? [200, bucket.files.get(file)!.body] : [404];
  const prefix = url.searchParams.get("prefix") ?? "";
  const inside = [...bucket.files.keys()].filter((k) => k.startsWith(prefix));
  // With a delimiter, what is deeper is given as directories.
  const deeper = (k: string) => url.searchParams.has("delimiter") && k.slice(prefix.length).includes("/");
  const directories = new Set(inside.filter(deeper).map((k) => k.slice(0, k.indexOf("/", prefix.length) + 1)));
  const keys = inside.filter((k) => !deeper(k)).map((k) => `<Contents><Key>${k}</Key></Contents>`);
  const tops = [...directories].map((d) => `<CommonPrefixes><Prefix>${d}</Prefix></CommonPrefixes>`);
  return [200, `<ListBucketResult><IsTruncated>false</IsTruncated>${[...keys, ...tops].join("")}</ListBucketResult>`];
}

function gcoreApi({ method, url, headers, body }: Asked): Answer {
  const json = (status: number, value: unknown): Answer => [status, JSON.stringify(value)];
  if (headers.authorization !== `APIKey ${TOKEN}`) return json(401, { message: `bad ${headers.authorization}` });
  const given = (body.length === 0 ? {} : JSON.parse(body.toString())) as Record<string, unknown>;
  const view = (s: (typeof hosts.storages)[number]) => ({
    id: s.id,
    name: s.name,
    address: `${s.location}.storage.gcore.dev`,
    provisioning_status: s.status,
  });
  const made = { access_key: "Recognise-Me-made", secret_key: "Recognise-Me/made" };
  if (url.pathname === "/iam/clients/me") return json(200, { id: 77 });
  if (url.pathname === "/storage/v4/object_storages") {
    if (method === "GET") {
      const results = hosts.storages.filter((s) => s.name === url.searchParams.get("name")).map(view);
      return json(200, { count: results.length, results });
    }
    const [name, location] = [String(given["name"]), String(given["location_name"])];
    const storage = { id: hosts.storages.length + 1, name, location, status: "creating" };
    hosts.storages.push(storage);
    hosts.keysMade++;
    return json(201, { ...view(storage), access_keys: [made] });
  }
  const [, id, what, name] =
    /^\/storage\/v4\/object_storages\/(\d+)(?:\/(\w+)(?:\/([\w-]+))?)?$/.exec(url.pathname) ?? [];
  const storage = hosts.storages.find((s) => String(s.id) === id);
  if (storage === undefined) return json(404, {});
  if (what === undefined) {
    const now = view(storage);
    if (!hosts.neverReady) storage.status = "active";
    return json(200, now);
  }
  if (what === "access_keys") {
    hosts.keysMade++;
    return json(201, made);
  }
  if (method === "POST") {
    const host = `${storage.location}.storage.gcore.dev`;
    hosts.buckets.set(String(given["name"]), {
      host,
      owner: "phil",
      files: new Map(),
      blocked: false,
      isPublic: false,
    });
    return json(201, {});
  }
  const bucket = hosts.buckets.get(name ?? "");
  if (bucket === undefined) return json(404, {});
  if (method === "PATCH") bucket.isPublic = (given["policy"] as { is_public: boolean }).is_public;
  return json(200, {});
}

function answerTo(asked: Asked): Answer {
  const line = `${asked.method} ${asked.url.hostname}${asked.url.pathname}${asked.url.search}`;
  hosts.asked.push(line);
  hosts.onAsk?.(line);
  const at = hosts.instead.findIndex(({ to }) => line.includes(to));
  if (at === -1) return rightAnswer(asked);
  const [{ status, body, after }] = hosts.instead.splice(at, 1) as [(typeof hosts.instead)[number]];
  if (after === true) rightAnswer(asked);
  return [status, body];
}

function rightAnswer(asked: Asked): Answer {
  const { hostname } = asked.url;
  const amazon = AWS.exec(hostname);
  if (amazon !== null) return s3(asked, amazon[2]!, amazon[1]!);
  const region = (DO.exec(hostname) ?? GCORE.exec(hostname))?.[1];
  if (region !== undefined) return s3(asked, region, "s3");
  if (hostname === "api.gcore.com") return gcoreApi(asked);
  return [500, "no such host"];
}

const server = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => chunks.push(chunk));
  req.on("end", () => {
    const url = new URL(String(req.headers["x-for"]));
    const [status, body] = answerTo({ method: req.method!, url, headers: req.headers, body: Buffer.concat(chunks) });
    res.writeHead(status).end(body);
  });
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
server.unref();
const { port } = server.address() as AddressInfo;
const own = globalThis.fetch;
mock.method(globalThis, "fetch", (given: URL | string, init: RequestInit = {}) => {
  const url = new URL(given);
  if (url.hostname === "127.0.0.1") return own(url, init);
  const headers = { ...(init.headers as Record<string, string>), "x-for": url.href };
  return own(`http://127.0.0.1:${port}/`, { ...init, headers });
});
