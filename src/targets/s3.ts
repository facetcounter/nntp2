/**
 * A target that is a bucket, at any service that speaks the S3 protocol. Signs
 * its own requests, with AWS Signature Version 4. Node only.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { S3Settings, Target } from "./target.ts";

/** What signs in. Neither is ever in a message. */
export interface S3Key {
  readonly id: string;
  readonly secret: string;
  /** Goes with a key that lasts a short time. Only the verbs of `guest` have one. */
  readonly token?: string;
}

export interface Request {
  readonly method: string;
  /** Its path is encoded already, and nothing in it is changed. */
  readonly url: URL;
  /** With names in lower case, and without `host`. All are signed. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: Uint8Array<ArrayBuffer>;
}

const sha256 = (data: string | Uint8Array): string => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string): Buffer => createHmac("sha256", key).update(data).digest();

/** As `encodeURIComponent`, with what S3 wants encoded too. */
export const encoded = (text: string): string =>
  encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The headers to send `request` with: its own, and those that sign it. `at` is the time it is made. `service` is the one of AWS that is asked. */
export function signed(request: Request, region: string, key: S3Key, at: Date, service = "s3"): Record<string, string> {
  const { method, url, body } = request;
  const time = at.toISOString().replace(/[-:]|\.\d+/g, "");
  const day = time.slice(0, 8);
  const hash = sha256(body ?? "");
  const sent: Record<string, string> = {
    ...request.headers,
    "x-amz-content-sha256": hash,
    "x-amz-date": time,
    ...(key.token === undefined ? {} : { "x-amz-security-token": key.token }),
  };
  const all = Object.entries({ ...sent, host: url.host }).sort(([a], [b]) => (a < b ? -1 : 1));
  const names = all.map(([name]) => name).join(";");
  const query = [...url.searchParams]
    .map(([name, value]) => `${encoded(name)}=${encoded(value)}`)
    .sort()
    .join("&");
  const lines = all.map(([name, value]) => `${name}:${value.trim()}\n`).join("");
  const canonical = [method, url.pathname, query, lines, names, hash].join("\n");
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", time, scope, sha256(canonical)].join("\n");
  const signing = [region, service, "aws4_request"].reduce(hmac, hmac(`AWS4${key.secret}`, day));
  const signature = hmac(signing, toSign).toString("hex");
  return {
    ...sent,
    authorization: `AWS4-HMAC-SHA256 Credential=${key.id}/${scope},SignedHeaders=${names},Signature=${signature}`,
  };
}

/** How long one request may take, in milliseconds. A file is 8 MB at most, and several go at once. */
const LONGEST = 10 * 60_000;
/** How long to wait before each time that a request is tried again, in milliseconds. */
const AGAIN = [500, 2000, 5000];

const KINDS: Readonly<Record<string, string>> = {
  txt: "text/plain; charset=utf-8",
  json: "application/json",
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

/** Sends a request to do `what`, and gives the answer, also one of 404. */
export type Send = (what: string, request: Request) => Promise<Response>;

/**
 * What sends requests signed with `key`, again when the host is busy or cannot be reached. Throws `HostRefusal` when
 * the host says no or stays away, and no error has the key in it.
 */
export function sender(region: string, key: S3Key, again: readonly number[] = AGAIN, service?: string): Send {
  /** `text` without the key: a host can say what it was sent. */
  const bare = (text: string) =>
    [key.token, key.secret, key.id].reduce<string>((left, part) => (part ? left.replaceAll(part, "…") : left), text);
  return async (what, request) => {
    for (let tries = 0; ; tries++) {
      let problem: string;
      try {
        const answer = await fetch(request.url, {
          method: request.method,
          headers: signed(request, region, key, new Date(), service),
          ...(request.body === undefined ? {} : { body: request.body }),
          // One would take the signature, which is good for a while, to another host.
          redirect: "manual",
          signal: AbortSignal.timeout(LONGEST),
        });
        if (answer.ok || answer.status === 404) return answer;
        const text = await answer.text();
        const said = [inXml(text, "Code"), inXml(text, "Message")].flat().join(": ");
        problem = said === "" ? `the host answered ${answer.status}` : `${said} (${answer.status})`;
        if (answer.status < 500 && answer.status !== 429) {
          throw new HostRefusal(`could not ${what}: ${bare(problem)}`, inXml(text, "Code")[0], answer.status);
        }
      } catch (e) {
        if (e instanceof HostRefusal) throw e;
        problem = reasonOf(e);
      }
      const wait = again[tries];
      if (wait === undefined) throw new HostRefusal(`could not ${what}: ${bare(problem)}`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  };
}

type Bucket = Pick<S3Settings, "endpoint" | "bucket">;

/** The bucket is not there, when what was asked cannot be missing. */
function mustBeThere(answer: Response, what: string, { endpoint, bucket }: Bucket): void {
  if (answer.status === 404)
    throw new HostRefusal(`could not ${what}: there is no bucket called ${bucket} at ${endpoint}`, "NoSuchBucket", 404);
}

/** A file in a bucket, or with a `/` at the end a directory, which has no size. */
export interface Listed {
  /** Its whole name in the bucket. */
  readonly name: string;
  readonly bytes: number;
}

/**
 * Lists the files in `bucket` whose names start with `start`, with their sizes, one page of up to a thousand for each
 * request. With `top`, goes no deeper than the next `/`, and gives the directories there.
 */
export async function* listed(send: Send, bucket: Bucket, start: string, top = false): AsyncGenerator<Listed[], void> {
  const what = `list what is in ${bucket.bucket}`;
  let more: string | undefined;
  do {
    const query = {
      "list-type": "2",
      ...(start === "" ? {} : { prefix: start }),
      ...(top ? { delimiter: "/" } : {}),
      ...(more === undefined ? {} : { "continuation-token": more }),
    };
    const url = new URL(`${bucket.endpoint}/${encoded(bucket.bucket)}`);
    // Not with `searchParams`, which writes a space as "+": the signature is of "%20".
    url.search = Object.entries(query)
      .map(([name, value]) => `${name}=${encoded(value)}`)
      .join("&");
    const answer = await send(what, { method: "GET", url, headers: {} });
    mustBeThere(answer, what, bucket);
    const text = await answer.text();
    if (!/<ListBucketResult[\s>]/.test(text)) throw new HostRefusal(`could not ${what}: that is not a list from S3`);
    yield [
      ...blocks(text, "Contents").flatMap((file) =>
        inXml(file, "Key").map((name) => ({ name, bytes: Number(inXml(file, "Size")[0] ?? 0) })),
      ),
      ...blocks(text, "CommonPrefixes").flatMap((d) => inXml(d, "Prefix").map((name) => ({ name, bytes: 0 }))),
    ];
    const next = inXml(text, "IsTruncated")[0] === "true" ? inXml(text, "NextContinuationToken")[0] : undefined;
    if (next !== undefined && next === more) throw new HostRefusal(`could not ${what}: the list does not end`);
    more = next;
  } while (more !== undefined);
}

/** The bucket that `settings` names. */
export function s3Target(settings: S3Settings, key: S3Key, again: readonly number[] = AGAIN): Target {
  const { endpoint, region, bucket, prefix, publicRead } = settings;
  const at = (file: string) =>
    new URL(`${endpoint}/${encoded(bucket)}/${`${prefix}${file}`.split("/").map(encoded).join("/")}`);
  const send = sender(region, key, again);

  /** Lists what starts with `start`, without it. With `top`, goes no deeper than the next `/`. */
  async function names(start: string, top: boolean): Promise<string[]> {
    const found: string[] = [];
    for await (const page of listed(send, settings, start, top)) found.push(...page.map(({ name }) => name));
    // Some tools make an empty file for a directory, with the name of the directory.
    return found.filter((name) => name.startsWith(start) && name !== start).map((name) => name.slice(start.length));
  }

  return {
    top: async () => [...new Set((await names(prefix, true)).map((name) => name.replace(/\/$/, "")))],
    list: async (under) => (await names(`${prefix}${under}/`, false)).map((name) => `${under}/${name}`),
    async get(file) {
      const url = at(file);
      // Google keeps a public file for as long as its `cache-control` says, and gives that copy to its owner too. An
      // address that is new each time has no copy. S3 ignores a name that starts with "x-".
      url.search = `x-fresh=${randomUUID()}`;
      const answer = await send(`read ${file}`, { method: "GET", url, headers: {} });
      if (answer.status !== 404) return new Uint8Array(await answer.arrayBuffer());
      await answer.body?.cancel();
      return undefined;
    },
    async put(file, bytes) {
      const what = `put ${file} in ${bucket}`;
      // An image is named by its bytes, so what is at that name never changes.
      const image = /\/files\/[^/]+$/.test(`/${file}`);
      const headers = {
        "cache-control": image ? "public, max-age=31536000, immutable" : "public, max-age=60",
        "content-type": KINDS[file.slice(file.lastIndexOf(".") + 1)] ?? "application/octet-stream",
        ...(publicRead ? { "x-amz-acl": "public-read" } : {}),
      };
      const answer = await send(what, { method: "PUT", url: at(file), headers, body: bytes });
      mustBeThere(answer, what, settings);
      await answer.body?.cancel();
    },
    async delete(file) {
      const answer = await send(`delete ${file}`, { method: "DELETE", url: at(file), headers: {} });
      await answer.body?.cancel();
    },
  };
}

/** The host said no, or could not be reached however often it was asked. */
export class HostRefusal extends Error {
  /** What the host calls the reason, such as `AccessDenied`. */
  readonly code: string | undefined;
  /** The status of the answer. None when there was no answer, or the host was only busy. */
  readonly status: number | undefined;
  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Why a request did not get through. `fetch` puts it in the cause, and says only that it failed. */
function reasonOf(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = e.cause instanceof Error ? e.cause : e;
  return cause.message || ("code" in cause ? String(cause.code) : e.message);
}

/** The text of each element `name` in `xml`. */
export function inXml(xml: string, name: string): string[] {
  const named: Readonly<Record<string, string>> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
  return [...xml.matchAll(new RegExp(`<${name}>([^<]*)</${name}>`, "g"))].map((match) =>
    match[1]!.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, word?: string) => {
      if (hex !== undefined) return String.fromCodePoint(parseInt(hex, 16));
      if (dec !== undefined) return String.fromCodePoint(Number(dec));
      return named[word!] ?? all;
    }),
  );
}

/** What is inside each element `name` in `xml`, as it is there. */
export const blocks = (xml: string, name: string): string[] =>
  [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "g"))].map((match) => match[1]!);
