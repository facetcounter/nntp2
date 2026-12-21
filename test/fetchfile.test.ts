import assert from "node:assert/strict";
import type { IncomingHttpHeaders, RequestListener } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { fetchFile, fileFetcher, isPublic, NotServed } from "../src/fetchfile.ts";
import { cert, key } from "./localhost.ts";

/** A server over HTTPS on this computer. Returns its address, with no `/` at the end. */
async function serve(t: TestContext, answer: RequestListener): Promise<string> {
  const server = https.createServer({ cert, key }, answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `https://localhost:${(server.address() as AddressInfo).port}`;
}

/** Reads from this computer, which `fetchFile` never does. */
const here = fileFetcher({ allowed: () => true, ca: cert, silence: 200 });

test("only addresses on the public internet are public", () => {
  for (const address of ["1.1.1.1", "172.15.0.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "2001:4860::8888"]) {
    assert.equal(isPublic(address), true, address);
  }
  // NAT64 and mapped forms of a public IPv4 address.
  for (const address of ["64:ff9b::101:101", "::ffff:1.1.1.1"]) assert.equal(isPublic(address), true, address);
  for (const address of [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "127.9.9.9",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:c0a8:101",
    "::7f00:1",
    "64:ff9b::7f00:1",
    "64:ff9b:1::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%en0",
    "ff02::1",
    "2001::1",
    "2001:db8::1",
    "2002:7f00:1::",
    "localhost",
    "",
  ]) {
    assert.equal(isPublic(address), false, address);
  }
});

test("a private address is refused, as a number and as a name that leads to one", async (t) => {
  let asked = 0;
  const base = await serve(t, (_, res) => {
    asked++;
    res.end("secret");
  });
  const { port } = new URL(base);
  for (const host of ["localhost", "127.0.0.1", "127.1", "2130706433", "0x7f.1", "[::1]", "[::ffff:127.0.0.1]"]) {
    await assert.rejects(fetchFile(`https://${host}:${port}/`, 100), /only public addresses are read/, host);
  }
  assert.equal(asked, 0);
});

test("a file is fetched over HTTPS alone, and says nothing about who reads", async (t) => {
  let headers: IncomingHttpHeaders = {};
  const base = await serve(t, (req, res) => {
    headers = req.headers;
    res.setHeader("Set-Cookie", "who=phil");
    res.end(req.url);
  });
  assert.equal(new TextDecoder().decode(await here(`${base}/a/b.txt`, 100)), "/a/b.txt");
  await here(`${base}/again`, 100);
  assert.deepEqual(Object.keys(headers).sort(), ["accept", "accept-encoding", "connection", "host", "user-agent"]);
  assert.equal(headers["user-agent"], "nntp2");
  await assert.rejects(here(base.replace("https:", "http:"), 100), /only an HTTPS address/);
  // The certificate is one that nobody trusts.
  await assert.rejects(fileFetcher({ allowed: () => true })(base, 100), /certificate/);
});

test("a redirect is refused, and an answer that is no file", async (t) => {
  let asked = 0;
  const base = await serve(t, (req, res) => {
    asked++;
    res.statusCode = Number(req.url!.slice(1));
    if (res.statusCode < 400) res.setHeader("Location", "/200");
    res.end();
  });
  for (const code of [301, 302, 307, 308]) {
    await assert.rejects(here(`${base}/${code}`, 100), (e) => e instanceof NotServed && /not followed/.test(e.message));
  }
  assert.equal(asked, 4);
  await assert.rejects(here(`${base}/404`, 100), (e) => e instanceof NotServed && /no such file/.test(e.message));
  await assert.rejects(here(`${base}/503`, 100), (e) => e instanceof NotServed && /503/.test(e.message));
});

test("bytes are counted as they arrive", async (t) => {
  // In pieces, so the host says no length.
  const base = await serve(t, (_, res) => {
    res.write("x".repeat(60));
    setTimeout(() => res.end("x".repeat(60)), 20);
  });
  assert.equal((await here(base, 120)).length, 120);
  await assert.rejects(here(base, 119), (e) => e instanceof NotServed && /larger/.test(e.message));
});

test("a host that falls silent, hangs up or is stopped fails, and is not an answer", async (t) => {
  const base = await serve(t, (req, res) => {
    if (req.url === "/never") return;
    res.setHeader("Content-Length", "100");
    res.write("half");
    if (req.url === "/hangs-up") setTimeout(() => res.destroy(), 20);
  });
  const fails = async (path: string, why: RegExp, signal?: AbortSignal) =>
    assert.rejects(
      here(`${base}${path}`, 1000, signal),
      (e: Error) => !(e instanceof NotServed) && why.test(e.message),
    );
  await fails("/never", /timed out/);
  await fails("/half", /timed out/);
  await fails("/hangs-up", /aborted|closed|reset/i);
  await fails("/never", /abort|time/i, AbortSignal.timeout(20));
});
