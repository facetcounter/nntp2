/** The S3 protocol, against the examples that AWS publishes and a small server on this computer. */
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { s3Target, signed } from "../src/targets/s3.ts";
import { BadTarget, type S3Settings, targetFrom } from "../src/targets/target.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

test("requests are signed as the examples of AWS say", () => {
  // "Signature Calculations for the Authorization Header" in the documents of Amazon S3. The key is the one there.
  const key = { id: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };
  const at = new Date("2013-05-24T00:00:00Z");
  const host = "https://examplebucket.s3.amazonaws.com";
  const signature = (method: string, path: string, headers: Record<string, string> = {}, body?: string) => {
    const url = new URL(`${host}${path}`);
    const request = { method, url, headers, ...(body === undefined ? {} : { body: bytes(body) }) };
    return /Signature=(\w+)$/.exec(signed(request, "us-east-1", key, at)["authorization"]!)?.[1];
  };
  assert.equal(
    signature("GET", "/test.txt", { range: "bytes=0-9" }),
    "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
  );
  assert.equal(
    signature(
      "PUT",
      "/test%24file.text",
      { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
      "Welcome to Amazon S3.",
    ),
    "98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd",
  );
  assert.equal(signature("GET", "/?lifecycle"), "fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543");
  assert.equal(
    signature("GET", "/?max-keys=2&prefix=J"),
    "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
  );
});

const KEY = { id: "the-key-id", secret: "the-secret" };

/**
 * A bucket called `posts`, which lists two files at a time. Checks each signature as the service would. Keeps each
 * file it gave by its whole address and gives that again, also when signed for, as Google Cloud Storage does.
 */
async function bucket(t: TestContext, more: Partial<S3Settings> = {}) {
  const held = new Map<string, { body: Buffer; headers: http.IncomingHttpHeaders }>();
  const cache = new Map<string, Buffer>();
  const asked: string[] = [];
  /** Answers to give in place of the right one, first to last. */
  const instead: { status: number; body?: string; headers?: Record<string, string> }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url!, `http://${req.headers.host}`);
      asked.push(`${req.method} ${url.pathname}`);
      const other = instead.shift();
      if (other !== undefined) {
        res.writeHead(other.status, other.headers).end(other.body);
        return;
      }
      const names = /SignedHeaders=([^,]+)/.exec(req.headers.authorization ?? "")?.[1]?.split(";") ?? [];
      const own = names.filter((n) => !["host", "x-amz-date", "x-amz-content-sha256"].includes(n));
      const headers = Object.fromEntries(own.map((n) => [n, String(req.headers[n])]));
      const time = String(req.headers["x-amz-date"]);
      const at = new Date(time.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z"));
      const request = { method: req.method!, url, headers, body: new Uint8Array(body) };
      if (signed(request, "auto", KEY, at)["authorization"] !== req.headers.authorization) {
        res.writeHead(403).end("<Error><Code>SignatureDoesNotMatch</Code></Error>");
        return;
      }
      const [, name, ...rest] = url.pathname.split("/").map(decodeURIComponent);
      if (name !== "posts") return void res.writeHead(404).end("<Error><Code>NoSuchBucket</Code></Error>");
      const file = rest.join("/");
      if (req.method === "PUT") held.set(file, { body, headers: req.headers });
      else if (req.method === "DELETE") return void res.writeHead(held.delete(file) ? 204 : 404).end();
      else if (file !== "") {
        const found = cache.get(req.url!) ?? held.get(file)?.body;
        if (found !== undefined) cache.set(req.url!, found);
        return void res.writeHead(found === undefined ? 404 : 200).end(found);
      } else return void res.end(list(url.searchParams));
      res.end();
    });
  });
  function list(query: URLSearchParams): string {
    const prefix = query.get("prefix") ?? "";
    const all = new Set<string>();
    for (const name of [...held.keys()].sort()) {
      if (!name.startsWith(prefix)) continue;
      const slash = query.has("delimiter") ? name.indexOf("/", prefix.length) : -1;
      all.add(slash < 0 ? name : name.slice(0, slash + 1));
    }
    const from = Number(query.get("continuation-token")?.split(" +/")[1] ?? 0);
    const xml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    const page = [...all]
      .slice(from, from + 2)
      .map((name) =>
        name.endsWith("/") && query.has("delimiter")
          ? `<CommonPrefixes><Prefix>${xml(name)}</Prefix></CommonPrefixes>`
          : `<Contents><Key>${xml(name)}</Key></Contents>`,
      );
    const next = from + 2 < all.size ? `<NextContinuationToken>a +/${from + 2}</NextContinuationToken>` : "";
    const cut = `<IsTruncated>${next !== ""}</IsTruncated>`;
    return `<?xml version="1.0"?><ListBucketResult><Prefix>${xml(prefix)}</Prefix>${cut}${next}${page.join("")}</ListBucketResult>`;
  }
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const settings = targetFrom({ endpoint, region: "auto", bucket: "posts" }) as S3Settings;
  return { held, asked, instead, target: s3Target({ ...settings, ...more }, KEY, [1, 1]) };
}

test("a bucket is listed, read, written and emptied, under its prefix alone", async (t) => {
  const { held, target } = await bucket(t, { prefix: "my posts (1)/" });
  held.set("other.html", { body: Buffer.from("not ours"), headers: {} });
  const files = ["aa/1.txt", "aa/files/x.png", "aa/index.json", "ab/a & b's.txt", "z.txt"];
  for (const file of files) await target.put(file, bytes(file));
  assert.deepEqual([...held.keys()].sort(), [...files.map((f) => `my posts (1)/${f}`), "other.html"]);
  assert.deepEqual((await target.top()).sort(), ["aa", "ab", "z.txt"]);
  assert.deepEqual(await target.list("aa"), files.slice(0, 3));
  assert.deepEqual(await target.list("ab"), ["ab/a & b's.txt"]);
  assert.deepEqual(await target.list("nothing"), []);
  assert.equal(new TextDecoder().decode(await target.get("ab/a & b's.txt")), "ab/a & b's.txt");
  assert.equal(await target.get("aa/2.txt"), undefined);
  await target.delete("aa/1.txt");
  await target.delete("aa/1.txt");
  assert.equal(held.has("my posts (1)/aa/1.txt"), false);
});

test("a file is read as it is now, from a host that keeps old copies", async (t) => {
  const { target } = await bucket(t);
  const read = async () => new TextDecoder().decode(await target.get("aa/index.json"));
  await target.put("aa/index.json", bytes("old"));
  assert.equal(await read(), "old");
  await target.put("aa/index.json", bytes("new"));
  assert.equal(await read(), "new");
  await target.delete("aa/index.json");
  assert.equal(await target.get("aa/index.json"), undefined);
});

test("an image is kept for long and the rest for a minute, and a file is public only when asked", async (t) => {
  const plain = await bucket(t);
  await plain.target.put("aa/files/x.png", bytes("x"));
  await plain.target.put("aa/index.json", bytes("{}"));
  const sent = (file: string) => plain.held.get(file)!.headers;
  assert.match(sent("aa/files/x.png")["cache-control"]!, /31536000, immutable/);
  assert.equal(sent("aa/files/x.png")["content-type"], "image/png");
  assert.equal(sent("aa/index.json")["cache-control"], "public, max-age=60");
  assert.equal(sent("aa/index.json")["x-amz-acl"], undefined);
  const open = await bucket(t, { publicRead: true });
  await open.target.put("aa/index.json", bytes("{}"));
  assert.equal(open.held.get("aa/index.json")!.headers["x-amz-acl"], "public-read");
});

test("a busy host is asked again, a refusal is not, and no error has the key", async (t) => {
  const { asked, instead, target } = await bucket(t);
  instead.push({ status: 503 }, { status: 500 });
  await target.put("a.txt", bytes("a"));
  assert.equal(asked.length, 3);
  instead.push({ status: 503 }, { status: 503 }, { status: 503 });
  await assert.rejects(target.put("a.txt", bytes("a")), /503/);

  asked.length = 0;
  const body = `<Error><Code>InvalidAccessKeyId</Code><Message>No key ${KEY.id} with ${KEY.secret}</Message></Error>`;
  instead.push({ status: 403, body });
  await assert.rejects(target.get("a.txt"), (e: Error) => {
    assert.match(e.message, /InvalidAccessKeyId/);
    assert.ok(!e.message.includes(KEY.id) && !e.message.includes(KEY.secret));
    return true;
  });
  instead.push({ status: 307, headers: { Location: "http://127.0.0.1:1/" } });
  await assert.rejects(target.get("a.txt"), /307/);
  assert.equal(asked.length, 2);
  instead.push({ status: 200, body: "<html>" });
  await assert.rejects(target.list("aa"), /not a list/);
});

test("a bucket that is not there is an error, and not an empty one", async (t) => {
  const { target } = await bucket(t, { bucket: "none" });
  await assert.rejects(target.top(), /no bucket called none/);
  await assert.rejects(target.put("a.txt", bytes("a")), /no bucket called none/);
});

test("the settings of a target are checked, and those that are missing are named", () => {
  const s3 = { endpoint: "https://s3.example.com/", region: "auto", bucket: "posts" };
  assert.deepEqual(targetFrom({ ...s3, prefix: "/a//b" }), {
    kind: "s3",
    ...s3,
    endpoint: "https://s3.example.com",
    prefix: "a/b/",
    signIn: "S3",
    publicRead: false,
  });
  assert.throws(
    () => targetFrom({}),
    /directory, for a bucket endpoint, region and bucket, or for a web server host, user and folder/,
  );
  assert.throws(() => targetFrom({ endpoint: s3.endpoint }), /missing: region, bucket/);
  for (const bad of [
    { directory: "public" },
    { ...s3, directory: "/srv/public" },
    { ...s3, endpoint: "http://s3.example.com" },
    { ...s3, endpoint: "https://a:b@s3.example.com" },
    { ...s3, endpoint: "https://s3.example.com/posts" },
    { ...s3, bucket: "a/b" },
    { ...s3, prefix: "a/../b" },
    { ...s3, signIn: "my key" },
  ]) {
    assert.throws(() => targetFrom(bad), BadTarget, JSON.stringify(bad));
  }
});

test("an endpoint with more than the service's address is refused, and the message gives the address alone", () => {
  const service = "https://abc.r2.cloudflarestorage.com";
  for (const endpoint of [
    `${service}/posts`,
    `${service}/posts/`,
    `${service}/?a=b`,
    `${service}/#a`,
    "https://id:secret@abc.r2.cloudflarestorage.com/posts",
  ]) {
    assert.throws(() => targetFrom({ endpoint, region: "auto", bucket: "posts" }), {
      message: `the endpoint is the service's address alone, with no bucket in it: ${service}`,
    });
  }
});
