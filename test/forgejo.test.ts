/** A Forgejo server, such as Codeberg, through its API, against a small server here. Nothing reaches the real one. */
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { forgejo, httpsOnly } from "../src/hosts/forgejo.ts";
import { HostError } from "../src/hosts/host.ts";

const TOKEN = "good-token";
const HOST = "codeberg.org";

interface Request {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: string;
}

/**
 * A Forgejo server with the account `philLapsley`, which has the
 * repositories in `repositories`, by name and whether each is private. It
 * answers at `https://codeberg.org`, as far as `fetch` can tell.
 */
async function server(t: TestContext, repositories: Record<string, boolean> = {}) {
  const requests: Request[] = [];
  const there = new Map(Object.entries(repositories));
  const repo = (name: string) => ({
    name,
    private: there.get(name),
    clone_url: `https://${HOST}/philLapsley/${name}.git`,
    ssh_url: `ssh://git@${HOST}/philLapsley/${name}.git`,
  });
  const answer = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    req.on("end", () => {
      const path = req.url ?? "";
      requests.push({ method: req.method ?? "", path, authorization: req.headers.authorization, body });
      const json = (status: number, value: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(value));
      };
      if (path === "/api/v1/repos/philLapsley/moved") {
        res.writeHead(302, { location: "https://elsewhere.example/api/v1/repos/philLapsley/moved" });
        return res.end();
      }
      if (req.headers.authorization !== `token ${TOKEN}`) return json(401, { message: "user does not exist" });
      if (path === "/api/v1/user") return json(200, { login: "philLapsley" });
      const found = /^\/api\/v1\/repos\/philLapsley\/([^/]+)$/.exec(path);
      if (req.method === "GET" && found !== null) {
        return there.has(found[1]!) ? json(200, repo(found[1]!)) : json(404, { message: "not found" });
      }
      if (req.method === "POST" && path === "/api/v1/user/repos") {
        const { name, private: hidden } = JSON.parse(body) as { name: string; private: boolean };
        if (there.has(name)) return json(409, { message: "The repository with the same name already exists." });
        there.set(name, hidden);
        return json(201, repo(name));
      }
      json(404, { message: "not found" });
    });
  });
  await new Promise<void>((resolve) => answer.listen(0, "127.0.0.1", resolve));
  const { port } = answer.address() as AddressInfo;
  t.after(() => answer.close());
  const real = globalThis.fetch;
  const sent: string[] = [];
  t.mock.method(globalThis, "fetch", (url: URL | string, init?: RequestInit) => {
    sent.push(String(url));
    const local = String(url).replace(`https://${HOST}/`, `http://127.0.0.1:${port}/`);
    if (local === String(url)) return Promise.reject(new TypeError("fetch failed"));
    return real(local, init);
  });
  return { requests, sent };
}

test("a repository is made public and empty in the token's account, and is then found", async (t) => {
  const { requests } = await server(t);
  const host = forgejo(HOST, "Codeberg", TOKEN);
  assert.equal(host.name, "Codeberg");
  const account = await host.account();
  assert.equal(account, "philLapsley");
  const fullName = `${account}/philLapsley-nntp2`;
  assert.equal(await host.find(fullName), undefined);
  await host.create(fullName);
  const made = requests.find((r) => r.method === "POST")!;
  assert.equal(made.path, "/api/v1/user/repos");
  assert.deepEqual(
    { ...(JSON.parse(made.body) as object), description: undefined },
    { name: "philLapsley-nntp2", private: false, auto_init: false, description: undefined },
  );
  // People read the HTTPS address, also when the push goes over SSH.
  assert.deepEqual(await host.find(fullName), {
    location: "https://codeberg.org/philLapsley/philLapsley-nntp2.git",
    push: "ssh://git@codeberg.org/philLapsley/philLapsley-nntp2.git",
    isPublic: true,
  });
  assert.ok(requests.every((r) => r.authorization === `token ${TOKEN}`));
});

test("one that is there is found, and a private one is found as private", async (t) => {
  await server(t, { "philLapsley-nntp2": false, hidden: true });
  const host = forgejo(HOST, "Codeberg", TOKEN);
  assert.equal((await host.find("philLapsley/philLapsley-nntp2"))?.isPublic, true);
  assert.equal((await host.find("philLapsley/hidden"))?.isPublic, false);
});

test("a wrong token, no token and a redirect each say what to do", async (t) => {
  const { requests, sent } = await server(t);
  await assert.rejects(forgejo(HOST, "Codeberg", "wrong").account(), (e) => {
    return (
      e instanceof HostError && /refused the token/.test(e.message) && /user\/settings\/applications/.test(e.message)
    );
  });
  const before = requests.length;
  await assert.rejects(forgejo(HOST, "Codeberg", undefined).account(), (e) => {
    return (
      e instanceof HostError &&
      e.message.includes("https://codeberg.org/user/settings/applications") &&
      e.message.includes("NNTP2_HOST_TOKENS=codeberg.org=<token>")
    );
  });
  assert.equal(requests.length, before, "nothing is sent without a token");
  await assert.rejects(forgejo(HOST, "Codeberg", TOKEN).find("philLapsley/moved"), (e) => {
    return e instanceof HostError && /elsewhere\.example/.test(e.message) && !e.message.includes(TOKEN);
  });
  assert.ok(
    sent.every((url) => url.startsWith("https://codeberg.org/")),
    "the redirect is not followed",
  );
});

test("a request goes over HTTPS only, with no user name or password in its address", () => {
  assert.equal(httpsOnly("https://codeberg.org/api/v1/user").host, "codeberg.org");
  for (const address of [
    "http://codeberg.org/api/v1/user",
    "https://phil:secret@codeberg.org/api/v1/user",
    "https://phil@codeberg.org/api/v1/user",
    "ftp://codeberg.org/",
  ]) {
    assert.throws(() => httpsOnly(address), HostError, address);
  }
});
