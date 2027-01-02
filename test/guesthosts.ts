/**
 * Stand-ins for the parts of Amazon and Backblaze B2 that the verbs of `guest` use: users, keys, and the files of a
 * bucket, which a key can reach only as its policy or its prefix allows. Nothing reaches a real one: `fetch` comes here,
 * and `fetchFile`, which reads as anybody does, reads what they hold. What each answers is from the documents of the
 * hosts, and not from trying them. Import it before anything in `src/`.
 */
import { createHash } from "node:crypto";
import { mock } from "node:test";
import * as real from "../src/fetchfile.ts";

export const REGION = "eu-west-1";
/** The region at Amazon that answers for the whole account. */
const HOME = "us-east-1";
export const B2_REGION = "us-west-004";
/** What the one who shares signs in with. */
export const ADMIN = { keyId: "Recognise-Me-admin", secret: "Recognise-Me/admin+1" };
/** One for a short time, as Amazon's tool gives it. */
export const SHORT = { keyId: "Recognise-Me-short", secret: "Recognise-Me/short", token: "Recognise-Me/token=" };
/** Says that something is one of the three above. The keys of guests have another name: a code has one. */
export const FOUND = /recognise-me/i;

interface Version {
  readonly id: string;
  readonly body: Uint8Array;
  readonly hidden?: true;
}
interface User {
  readonly path: string;
  readonly boundary: string | null;
  policy?: string;
}
interface Key {
  readonly secret: string;
  readonly token?: string;
  /** The user at Amazon. Absent for one that may do anything. */
  readonly user?: string;
}
interface B2Key {
  readonly applicationKeyId: string;
  readonly keyName: string;
  readonly capabilities: readonly string[];
  readonly bucketIds: readonly string[] | null;
  readonly namePrefix: string | null;
}

const newState = () => ({
  /** The versions of each file in a bucket, the newest first. */
  buckets: new Map<string, { isPublic: boolean; files: Map<string, Version[]>; region?: string }>(),
  users: new Map<string, User>(),
  keys: new Map<string, Key>([
    [ADMIN.keyId, { secret: ADMIN.secret }],
    [SHORT.keyId, { secret: SHORT.secret, token: SHORT.token }],
  ]),
  b2Keys: [] as B2Key[],
  /** Each request but those of a guest: what it asks for, and with what. */
  asked: [] as { what: string; given: Record<string, unknown> }[],
  /** Actions that are refused, such as `iam:CreateUser`, with what the host says. */
  refuses: new Map<string, { status: number; code: string }>(),
  /** Actions that are done, and whose answer is lost. */
  lost: new Set<string>(),
  /** Files that Amazon does not delete, and says so in an answer of 200. */
  keeps: new Set<string>(),
  /** Files that nobody can read without a sign-in, in a bucket that is public. */
  unread: new Set<string>(),
  /** What the secret of the next key is, when it is not one that a code can hold. */
  secret: undefined as string | undefined,
  /** What Backblaze says at a sign-in, in place of the right thing. */
  says: {} as Record<string, unknown>,
  /** How many things a list gives at a time. */
  page: 1000,
  made: 0,
});
export const hosts = newState();
export const reset = (): void => void Object.assign(hosts, newState());

const bytes = (text: string) => new TextEncoder().encode(text);
export const put = (bucket: string, name: string, text = "x"): void => {
  const { files } = hosts.buckets.get(bucket)!;
  files.set(name, [{ id: `v${hosts.made++}`, body: bytes(text) }, ...(files.get(name) ?? [])]);
};
export const namesIn = (bucket: string): string[] => [...hosts.buckets.get(bucket)!.files.keys()].sort();

const fetchFile: real.FetchFile = (address) =>
  Promise.resolve().then(() => {
    const url = new URL(address);
    const amazon = /^([a-z0-9-]+)\.s3\.eu-west-1\.amazonaws\.com$/.exec(url.hostname)?.[1];
    const [, b2, rest] = /^\/file\/([^/]+)\/(.*)$/.exec(url.pathname) ?? [];
    const isB2 = url.hostname === "f004.backblazeb2.com";
    const bucket = hosts.buckets.get(amazon ?? (isB2 ? (b2 ?? "") : ""));
    const name = decodeURIComponent(isB2 ? rest! : url.pathname.slice(1));
    const file = hosts.unread.has(name) ? undefined : bucket?.files.get(name)?.[0];
    if (bucket?.isPublic !== true || file === undefined || file.hidden) {
      throw new real.NotServed("the host has no such file (403)");
    }
    return new Uint8Array(file.body);
  });
mock.module(new URL("../src/fetchfile.ts", import.meta.url).href, { exports: { ...real, fetchFile } });
const { signed } = await import("../src/targets/s3.ts");

const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const no = (status: number, code: string) =>
  new Response(`<ErrorResponse><Error><Code>${code}</Code><Message>No.</Message></Error></ErrorResponse>`, { status });

interface Asked {
  readonly method: string;
  readonly url: URL;
  readonly headers: Record<string, string>;
  readonly body: Uint8Array<ArrayBuffer>;
}

/** The id of the key that signed the request, checked as the host would. */
function signer({ method, url, headers, body }: Asked, region: string, service: string): string | undefined {
  const given = headers["authorization"] ?? "";
  const id = /Credential=([^/]+)\//.exec(given)?.[1] ?? "";
  const key = hosts.keys.get(id);
  if (key === undefined || headers["x-amz-security-token"] !== key.token) return undefined;
  const own = Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) => !/^(authorization|x-amz-(date|content-sha256|security-token))$/.test(name),
    ),
  );
  const at = headers["x-amz-date"]!.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z");
  const right = signed({ method, url, headers: own, body }, region, { id, ...key }, new Date(at), service);
  return right["authorization"] === given ? id : undefined;
}

interface Statement {
  Action: string | string[];
  Resource: string;
  Condition?: { StringLike: { "s3:prefix": string } };
}
const like = (pattern: string, text: string) =>
  new RegExp(`^${pattern.split("*").map(RegExp.escape).join("[^]*")}$`).test(text);

/** Whether the key may do `action` on `name` of the bucket, or for a list on what starts with it. */
function may(id: string, action: string, bucket: string, name: string | null): boolean {
  const { user } = hosts.keys.get(id)!;
  const b2 = hosts.b2Keys.find((key) => key.applicationKeyId === id);
  if (b2 !== undefined) return name?.startsWith(b2.namePrefix ?? "") === true;
  if (user === undefined) return true;
  const { Statement: all } = JSON.parse(hosts.users.get(user)?.policy ?? '{"Statement":[]}') as {
    Statement: Statement[];
  };
  const isList = action === "s3:ListBucket";
  const resource = `arn:aws:s3:::${bucket}${isList ? "" : `/${name}`}`;
  return all.some(
    (rule) =>
      [rule.Action].flat().includes(action) &&
      like(rule.Resource, resource) &&
      (rule.Condition === undefined || (name !== null && like(rule.Condition.StringLike["s3:prefix"], name))),
  );
}

/** Notes the request. Gives a refusal when a test wants one. */
function note(what: string, given: Record<string, unknown>): Response | undefined {
  hosts.asked.push({ what, given });
  const refusal = hosts.refuses.get(what);
  return refusal === undefined ? undefined : no(refusal.status, refusal.code);
}

/** One page of `all` from the place that `from` names, and where the next one starts. */
function paged<T>(all: readonly T[], from: string | null | undefined): { page: readonly T[]; next?: string } {
  const at = Number(from ?? 0);
  const end = at + hosts.page;
  return { page: all.slice(at, end), ...(end < all.length ? { next: String(end) } : {}) };
}

/** The names that start with `prefix`. With a delimiter, what is deeper is given as directories. */
function inside(bucket: string, prefix: string, delimiter: boolean): { files: string[]; directories: string[] } {
  const all = namesIn(bucket).filter((name) => name.startsWith(prefix));
  const isDeep = (name: string) => delimiter && name.slice(prefix.length).includes("/");
  const directories = new Set(all.filter(isDeep).map((n) => n.slice(0, n.indexOf("/", prefix.length) + 1)));
  return { files: all.filter((name) => !isDeep(name)), directories: [...directories] };
}

function s3(asked: Asked, region: string): Response {
  const { method, url, body } = asked;
  const id = signer(asked, region, "s3");
  if (id === undefined) return no(403, "InvalidAccessKeyId");
  const [bucket = "", ...rest] = url.pathname.slice(1).split("/").map(decodeURIComponent);
  const name = rest.join("/");
  const held = hosts.buckets.get(bucket);
  const isGuest = hosts.keys.get(id)!.user !== undefined || hosts.b2Keys.some((key) => key.applicationKeyId === id);
  const isList = method === "GET" && name === "";
  const isDelete = url.search === "?delete";
  const prefix = url.searchParams.get("prefix");
  const action = isList ? "s3:ListBucket" : isDelete ? "s3:DeleteObject" : `s3:${{ GET: "Get", PUT: "Put", DELETE: "Delete" }[method]}Object`; // prettier-ignore
  if (!isGuest) {
    const refusal = note(action, isList ? { prefix, delimiter: url.searchParams.get("delimiter") } : {});
    if (refusal !== undefined) return refusal;
  }
  if (held === undefined) return no(404, "NoSuchBucket");
  if (!may(id, action, bucket, isList ? prefix : name)) return no(403, "AccessDenied");
  if (isList) {
    const { files, directories } = inside(bucket, prefix ?? "", url.searchParams.has("delimiter"));
    const all = [
      ...files.map((file) => `<Contents><Key>${escaped(file)}</Key><Size>${held.files.get(file)![0]!.body.length}</Size></Contents>`),
      ...directories.map((directory) => `<CommonPrefixes><Prefix>${escaped(directory)}</Prefix></CommonPrefixes>`),
    ]; // prettier-ignore
    const { page, next } = paged(all, url.searchParams.get("continuation-token"));
    const more = `<IsTruncated>${next !== undefined}</IsTruncated><NextContinuationToken>${next}</NextContinuationToken>`;
    return new Response(`<ListBucketResult>${more}${page.join("")}</ListBucketResult>`);
  }
  if (isDelete) {
    if (asked.headers["content-md5"] !== createHash("md5").update(body).digest("base64")) return no(400, "BadDigest");
    // XML has no way to hold these.
    if (/&#([0-8]|1[124-9]|2\d|3[01]);/.test(new TextDecoder().decode(body))) return no(400, "MalformedXML");
    const kept: string[] = [];
    for (const [, key] of new TextDecoder().decode(body).matchAll(/<Key>([^<]*)<\/Key>/g)) {
      const file = key!.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
      if (hosts.keeps.has(file)) kept.push(`<Error><Key>${escaped(file)}</Key><Code>InternalError</Code></Error>`);
      else held.files.delete(file);
    }
    return new Response(`<DeleteResult>${kept.join("")}</DeleteResult>`);
  }
  if (method === "PUT") put(bucket, name, new TextDecoder("latin1").decode(body));
  if (method === "PUT") held.files.get(name)![0] = { id: `v${hosts.made++}`, body };
  if (method === "DELETE") held.files.delete(name);
  if (method !== "GET") return new Response();
  const file = held.files.get(name)?.[0];
  return file === undefined ? no(404, "NoSuchKey") : new Response(new Uint8Array(file.body));
}

/** The buckets of the account, with the region of each only when the request has a parameter, as Amazon does it. */
function listBuckets(asked: Asked): Response {
  const id = signer(asked, HOME, "s3");
  if (id === undefined) return no(403, "InvalidAccessKeyId");
  const given = Object.fromEntries(asked.url.searchParams);
  const refusal = note("s3:ListAllMyBuckets", given);
  if (refusal !== undefined) return refusal;
  if (hosts.keys.get(id)!.user !== undefined) return no(403, "AccessDenied");
  const { page, next } = paged([...hosts.buckets], given["continuation-token"]);
  const its = page.map(([name, { region = REGION }]) => {
    const where = Object.keys(given).length === 0 ? "" : `<BucketRegion>${region}</BucketRegion>`;
    return `<Bucket><Name>${name}</Name>${where}</Bucket>`;
  });
  const more = next === undefined ? "" : `<ContinuationToken>${next}</ContinuationToken>`;
  return new Response(
    `<ListAllMyBucketsResult xmlns="x"><Owner><ID>1</ID></Owner><Buckets>${its.join("")}</Buckets>${more}</ListAllMyBucketsResult>`,
  );
}

/** What `iam` and `sts` answer. */
function query(asked: Asked, service: "iam" | "sts", region = HOME): Response {
  const id = signer(asked, region, service);
  if (id === undefined) return no(403, "InvalidClientTokenId");
  const { Action: action, Version: version, ...given } = Object.fromEntries(new URLSearchParams(new TextDecoder().decode(asked.body))); // prettier-ignore
  if (version !== { iam: "2010-05-08", sts: "2011-06-15" }[service]) return no(400, "NoSuchVersion");
  const refusal = note(`${service}:${action}`, given);
  if (refusal !== undefined) return refusal;
  if (hosts.keys.get(id)!.user !== undefined && service === "iam") return no(403, "AccessDenied");
  const { UserName: name = "", PathPrefix: prefix = "/" } = given;
  const user = hosts.users.get(name);
  const keys = [...hosts.keys].filter(([, key]) => key.user === name && name !== "").map(([its]) => its);
  switch (action) {
    case "GetCallerIdentity":
      return new Response("<Arn>arn:aws:iam::123456789012:user/phil</Arn><Account>123456789012</Account>");
    case "CreateUser":
      if (user !== undefined) return no(409, "EntityAlreadyExists");
      hosts.users.set(name, { path: given["Path"]!, boundary: given["PermissionsBoundary"] ?? null });
      return new Response("<User></User>");
    case "ListUsers": {
      const all = [...hosts.users].filter(([, { path }]) => path.startsWith(prefix));
      const { page, next } = paged(all, given["Marker"]);
      const members = page.map(([its]) => `<member><UserName>${its}</UserName><CreateDate>2026-12-31T10:00:00Z</CreateDate></member>`); // prettier-ignore
      const more = next === undefined ? "<IsTruncated>false</IsTruncated>" : `<IsTruncated>true</IsTruncated><Marker>${next}</Marker>`; // prettier-ignore
      return new Response(`<Users>${members.join("")}</Users>${more}`);
    }
  }
  if (user === undefined) return no(404, "NoSuchEntity");
  switch (action) {
    case "PutUserPolicy":
      user.policy = given["PolicyDocument"]!;
      return new Response("<Ok></Ok>");
    case "CreateAccessKey": {
      const made = { id: `GUEST${++hosts.made}`, secret: hosts.secret ?? `guest/secret+${hosts.made}` };
      hosts.keys.set(made.id, { secret: made.secret, user: name });
      return new Response(`<AccessKey><AccessKeyId>${made.id}</AccessKeyId><SecretAccessKey>${made.secret}</SecretAccessKey></AccessKey>`); // prettier-ignore
    }
    case "ListAccessKeys":
      return new Response(keys.map((its) => `<member><AccessKeyId>${its}</AccessKeyId></member>`).join(""));
    case "DeleteAccessKey":
      return hosts.keys.delete(given["AccessKeyId"]!) ? new Response() : no(404, "NoSuchEntity");
    case "DeleteUserPolicy":
      delete user.policy;
      return new Response();
    case "DeleteUser":
      if (user.policy !== undefined || keys.length > 0) return no(409, "DeleteConflict");
      hosts.users.delete(name);
      return new Response();
  }
  return no(400, "InvalidAction");
}

/** Backblaze's own API. */
function b2({ url, headers, body }: Asked): Response {
  const refused = (status: number, code: string) => Response.json({ status, code, message: "No." }, { status });
  const action = url.pathname.replace("/b2api/v4/", "");
  const given = (body.length === 0 ? {} : JSON.parse(new TextDecoder().decode(body))) as Record<string, unknown>;
  const note = () => hosts.asked.push({ what: action, given });
  if (action === "b2_authorize_account") {
    const [id = "", secret] = Buffer.from(headers["authorization"]!.slice(6), "base64").toString().split(":");
    // As a host that repeats what it was sent.
    if (hosts.keys.get(id)?.secret !== secret) {
      return Response.json({ code: "unauthorized", message: `${id} ${secret}` }, { status: 401 });
    }
    const key = hosts.b2Keys.find((one) => one.applicationKeyId === id);
    const capabilities = key?.capabilities ?? ["writeKeys", "deleteKeys", "listKeys", "listBuckets", "listFiles", "deleteFiles"]; // prettier-ignore
    note();
    return Response.json({
      accountId: "acc1",
      authorizationToken: `token-of-${id}`,
      apiInfo: {
        storageApi: {
          apiUrl: "https://api004.backblazeb2.com",
          downloadUrl: "https://f004.backblazeb2.com",
          s3ApiUrl: `https://s3.${B2_REGION}.backblazeb2.com`,
          allowed: {
            capabilities,
            buckets: key?.bucketIds?.map((id) => ({ id, name: id.slice(3) })) ?? null,
            namePrefix: key?.namePrefix ?? null,
          },
          ...hosts.says,
        },
      },
    });
  }
  note();
  if (headers["authorization"] !== `token-of-${ADMIN.keyId}` || given["accountId"] === "other")
    return refused(401, "bad");
  const refusal = hosts.refuses.get(action);
  if (refusal !== undefined) return refused(refusal.status, refusal.code);
  const bucket = String((given["bucketId"] as string | undefined) ?? "").slice(3);
  switch (action) {
    case "b2_list_buckets": {
      if (given["bucketName"] === undefined) {
        const all = [...hosts.buckets.keys()].map((bucketName) => ({ bucketId: `id-${bucketName}`, bucketName }));
        return Response.json({ buckets: all });
      }
      const name = given["bucketName"] as string;
      return Response.json({ buckets: hosts.buckets.has(name) ? [{ bucketId: `id-${name}`, bucketName: name }] : [] });
    }
    case "b2_create_key": {
      const applicationKeyId = `GUEST${++hosts.made}`;
      const secret = hosts.secret ?? `guest/secret+${hosts.made}`;
      hosts.keys.set(applicationKeyId, { secret });
      const key = { ...given, applicationKeyId } as unknown as B2Key;
      hosts.b2Keys.push(key);
      if (hosts.lost.has(action)) return refused(500, "internal_error");
      return Response.json({ ...key, applicationKey: secret });
    }
    case "b2_list_keys": {
      const { page, next } = paged(hosts.b2Keys, given["startApplicationKeyId"] as string | undefined);
      return Response.json({ keys: page, nextApplicationKeyId: next ?? null });
    }
    case "b2_delete_key":
      hosts.keys.delete(String(given["applicationKeyId"]));
      hosts.b2Keys = hosts.b2Keys.filter((key) => key.applicationKeyId !== given["applicationKeyId"]);
      return Response.json({});
    case "b2_list_file_versions": {
      const { files, directories } = inside(
        bucket,
        String((given["prefix"] as string | undefined) ?? ""),
        given["delimiter"] === "/",
      );
      const held = hosts.buckets.get(bucket)!.files;
      const all = [
        ...files.flatMap((fileName) =>
          held.get(fileName)!.map(({ id, body: its, hidden }) => ({
            fileName,
            fileId: id,
            contentLength: its.length,
            action: hidden ? "hide" : "upload",
          })),
        ),
        ...directories.map((fileName) => ({ fileName, fileId: null, contentLength: 0, action: "folder" })),
      ];
      const { page, next } = paged(all, given["startFileName"] as string | undefined);
      return Response.json({ files: page, nextFileName: next ?? null, nextFileId: null });
    }
    case "b2_delete_file_version": {
      const held = hosts.buckets.get("phils")!.files;
      const name = String(given["fileName"]);
      const left = (held.get(name) ?? []).filter(({ id }) => id !== given["fileId"]);
      if (left.length === 0) held.delete(name);
      else held.set(name, left);
      return Response.json({});
    }
  }
  return refused(400, "bad_request");
}

mock.method(globalThis, "fetch", async (to: URL | string, init: RequestInit = {}) => {
  const url = new URL(to);
  // Following one would take a sign-in to another address.
  if (init.redirect !== "manual") throw new Error(`a redirect of ${url.hostname} would be followed`);
  const body = init.body === undefined ? new Uint8Array() : new Uint8Array(await new Response(init.body).arrayBuffer());
  const asked = { method: init.method ?? "GET", url, headers: init.headers as Record<string, string>, body };
  if (url.hostname === `s3.${REGION}.amazonaws.com`) return s3(asked, REGION);
  if (url.hostname === `s3.${B2_REGION}.backblazeb2.com`) return s3(asked, B2_REGION);
  if (url.hostname === "iam.amazonaws.com") return query(asked, "iam");
  if (url.hostname === `s3.${HOME}.amazonaws.com` && url.pathname === "/") return listBuckets(asked);
  if (url.hostname === `sts.${REGION}.amazonaws.com`) return query(asked, "sts", REGION);
  if (url.hostname === `sts.${HOME}.amazonaws.com`) return query(asked, "sts");
  if (/^api(004)?\.backblazeb2\.com$/.test(url.hostname)) return b2(asked);
  throw new Error(`no stand-in for ${url.hostname}`);
});
