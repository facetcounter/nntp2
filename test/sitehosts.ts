/**
 * A stand-in for Firebase Hosting, for the tests: it keeps versions and answers `fetch`, as far as nntp2 asks it, from
 * what its documents say. Nothing reaches a network. Import it before anything in `src/`, which would otherwise have
 * the real `fetchFile`.
 */
import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mock } from "node:test";
import { gunzipSync } from "node:zlib";
import * as real from "../src/fetchfile.ts";

const TOKEN = "Recognise-Me-1";
export const PROJECT = "brian-project";
export const EMAIL = "recognise-me@brian-project.iam.gserviceaccount.com";

interface Kept {
  readonly id: string;
  readonly files: Map<string, string>;
  /** What says who made it. */
  readonly labels?: unknown;
  done: boolean;
}
interface Site {
  readonly host: string;
  readonly versions: Map<string, Kept>;
  shown: string | undefined;
}
export interface Asked {
  readonly method: string;
  readonly url: string;
  readonly authorization: string;
  readonly body: Buffer;
}

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const newSite = (): Site => ({ host: `${PROJECT}.web.app`, versions: new Map(), shown: undefined });

/** The host, which a test changes. `reset` makes it new. */
export const google = {
  /** The default site of the project. */
  site: newSite(),
  /** The bytes that it has, by the hash it goes by. */
  blobs: new Map<string, Buffer>(),
  asked: [] as Asked[],
  /** Called before each request. A `Response` is given in place of the answer. */
  before: (() => undefined) as (asked: Asked) => Response | undefined,
  /** What people get in place of the bytes that were published. */
  changed: ((_file, bytes) => bytes) as (file: string, bytes: Uint8Array) => Uint8Array | undefined,
  hasDefault: true,
  /** Whether a finished version stays one that nobody gets. */
  locked: false,
  count: 0,
};

export function reset(): void {
  google.site = newSite();
  google.blobs.clear();
  google.asked = [];
  google.before = () => undefined;
  google.changed = (_file, bytes) => bytes;
  google.hasDefault = true;
  google.locked = false;
}

/** The files that people get, by path. */
export const filesShown = (): Map<string, string> =>
  google.site.versions.get(google.site.shown ?? "")?.files ?? new Map<string, string>();
/** What was asked for, as `PUT files/profile.txt`, without what only reads. */
export const writes = () => google.asked.filter(({ method }) => method !== "GET");

const json = (value: unknown, status = 200) => Response.json(value, { status });
const lacks = (kept: Kept) => [...new Set(kept.files.values())].filter((hash) => !google.blobs.has(hash));

function firebase({ method, url, authorization, body }: Asked): Response {
  if (authorization !== `Bearer ${TOKEN}`) return json({ error: { code: 401, message: authorization } }, 401);
  const { pathname, searchParams, hostname } = new URL(url);
  const { site } = google;
  if (hostname === "upload-firebasehosting.googleapis.com") {
    const hash = pathname.split("/").at(-1)!;
    assert.equal(sha(body), hash, "the hash is that of the gzip");
    gunzipSync(body);
    google.blobs.set(hash, body);
    return new Response("");
  }
  const at = pathname.replace("/v1beta1/", "");
  if (at === `projects/${PROJECT}/sites`) {
    const named = { name: `projects/${PROJECT}/sites/${PROJECT}`, defaultUrl: `https://${site.host}` };
    return json({ sites: google.hasDefault ? [{ ...named, type: "DEFAULT_SITE" }] : [] });
  }
  const own = `sites/${PROJECT}`;
  if (at === `${own}/channels/live`) {
    return json(site.shown === undefined ? {} : { release: { version: { name: site.shown } } });
  }
  if (at === `${own}/versions` && method === "POST") {
    const { labels } = JSON.parse(body.toString()) as { labels?: unknown };
    const kept: Kept = { id: `${own}/versions/${++google.count}`, files: new Map(), labels, done: false };
    site.versions.set(kept.id, kept);
    return json({ name: kept.id, status: "CREATED" });
  }
  if (at === `${own}/versions`)
    return json({ versions: [...site.versions.values()].map((v) => ({ name: v.id, labels: v.labels })) });
  if (at === `${own}/releases`) {
    const name = searchParams.get("versionName")!;
    assert.equal(site.versions.get(name)?.done, true, "only a finished version is released");
    if (!google.locked) site.shown = name;
    return json({});
  }
  const kept = site.versions.get(at.replace(/(:populateFiles|\/files)$/, ""));
  if (kept === undefined) return json({ error: { code: 404, message: "not found" } }, 404);
  if (at.endsWith("/files")) return json({ files: [...kept.files.keys()].map((file) => ({ path: file })) });
  if (at.endsWith(":populateFiles")) {
    const { files } = JSON.parse(body.toString()) as { files: Record<string, string> };
    assert.ok(Object.keys(files).length <= 1000);
    for (const [file, hash] of Object.entries(files)) kept.files.set(file, hash);
    const uploadUrl = `https://upload-firebasehosting.googleapis.com/upload/${kept.id}/files`;
    return json({ ...(lacks(kept).length === 0 ? {} : { uploadRequiredHashes: lacks(kept) }), uploadUrl });
  }
  if (method === "DELETE") {
    assert.notEqual(site.shown, kept.id, "the version that people get is never deleted");
    site.versions.delete(kept.id);
    return json({});
  }
  assert.deepEqual(lacks(kept), [], "a version is finished when every file is there");
  kept.done = true;
  return json({});
}

const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
export const PEM = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();

/** Writes Brian's key file, and gives its path. */
export function keyFileIn(dir: string, change: object = {}): string {
  const file = path.join(dir, "Brian's key.json".replace("'", ""));
  const token_uri = "https://elsewhere.example/token";
  const account = { type: "service_account", project_id: PROJECT, client_email: EMAIL, private_key: PEM, token_uri };
  fs.writeFileSync(file, JSON.stringify({ ...account, ...change }));
  return file;
}

function token({ body }: Asked): Response {
  const [head, claims, signature] = new URLSearchParams(body.toString()).get("assertion")!.split(".");
  const isGood = verify(
    "RSA-SHA256",
    Buffer.from(`${head}.${claims}`),
    createPublicKey(pair.publicKey.export({ type: "spki", format: "pem" })),
    Buffer.from(signature!, "base64url"),
  );
  const { iss, aud, exp, iat } = JSON.parse(Buffer.from(claims!, "base64url").toString()) as Record<string, unknown>;
  assert.deepEqual([iss, aud, Number(exp) - Number(iat)], [EMAIL, "https://oauth2.googleapis.com/token", 3600]);
  return isGood
    ? json({ access_token: TOKEN, expires_in: 3599 })
    : json({ error: "invalid_grant", error_description: `Invalid signature for ${EMAIL}` }, 400);
}

mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit = {}) => {
  const request = new Request(url, init);
  assert.equal(init.redirect, "manual");
  const asked: Asked = {
    method: request.method,
    url: request.url,
    authorization: request.headers.get("authorization") ?? "",
    body: Buffer.from(await request.arrayBuffer()),
  };
  google.asked.push(asked);
  const early = google.before(asked);
  if (early !== undefined) return early;
  const { hostname } = new URL(asked.url);
  if (hostname === "oauth2.googleapis.com") return token(asked);
  if (hostname.endsWith("firebasehosting.googleapis.com")) return firebase(asked);
  throw new TypeError(`fetch failed: ${hostname}`);
});

/** What people get, with no sign-in. */
const fetchFile: real.FetchFile = (url, most) => {
  const { host, pathname } = new URL(url);
  const hash = host === google.site.host ? filesShown().get(pathname) : undefined;
  const bytes = hash === undefined ? undefined : google.blobs.get(hash);
  const plain = bytes === undefined ? undefined : gunzipSync(bytes);
  const got = plain === undefined ? undefined : google.changed(pathname, plain);
  if (got === undefined) return Promise.reject(new real.NotServed("the host has no such file (404)"));
  if (got.length > most) return Promise.reject(new real.NotServed(`it is larger than ${most} bytes`));
  return Promise.resolve(new Uint8Array(got));
};
mock.module(new URL("../src/fetchfile.ts", import.meta.url).href, { exports: { ...real, fetchFile } });
