import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test } from "node:test";
import { push } from "../src/git.ts";
import { git, newUser, serveGit } from "./helpers.ts";

/** Serves the bare repository at `dir` over HTTP, and refuses a request sent in chunks, as some servers do. */
function refusesChunks(dir: string): http.Server {
  return http.createServer((req, res) => {
    if (req.headers["transfer-encoding"] !== undefined) {
      req.resume();
      res.writeHead(400).end();
      return;
    }
    serveGit(dir, req, res);
  });
}

test("a push with images in it reaches a server that refuses a request sent in chunks", async (t) => {
  const user = await newUser("philLapsley");
  git(user.url, "config", "http.receivepack", "true");
  const server = refusesChunks(user.url);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  git(user.me, "remote", "set-url", "origin", `http://127.0.0.1:${(server.address() as AddressInfo).port}/`);

  // Random, so that git cannot make it smaller. More than one image may take.
  fs.writeFileSync(path.join(user.me, "large"), randomBytes(6_000_000));
  git(user.me, "add", "large");
  git(user.me, "commit", "-qm", "large");
  await push(user.me, git(user.me, "rev-parse", "HEAD").trim());
  assert.equal(git(user.url, "rev-parse", "main"), git(user.me, "rev-parse", "HEAD"));
});
