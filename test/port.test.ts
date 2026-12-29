import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { test } from "node:test";
import { choosePort, isFree, startOn } from "../app/port.ts";
import { root } from "../src/config.ts";
import { emptyRepo, tempDir } from "./helpers.ts";

const except =
  (...taken: number[]) =>
  (port: number) =>
    Promise.resolve(!taken.includes(port));

/** What is chosen when 5000 and 5001 are taken and the user gives `answer`. */
async function answered(answer: string | undefined) {
  const asked: string[] = [];
  const ask = (question: string) => {
    asked.push(question);
    return Promise.resolve(answer);
  };
  const chosen = await choosePort(5000, ask, except(5000, 5001));
  assert.deepEqual(asked, ["Port 5000 is already in use. Press Enter to start on port 5002, or type a port: "]);
  return chosen;
}

test("a free port is used without asking", async () => {
  const ask = () => assert.fail("asked");
  assert.deepEqual(await choosePort(5000, ask, except()), { port: 5000 });
});

test("when the port is in use, the user takes the next free one or types another", async () => {
  assert.deepEqual(await answered(""), { port: 5002 });
  assert.deepEqual(await answered(" 6000 "), { port: 6000 });
});

test("an answer that gives no usable port says why", async () => {
  assert.deepEqual(await answered("5001"), { problem: "Port 5001 cannot be used." });
  for (const bad of ["abc", "0", "65536", "40.5", "-1"])
    assert.deepEqual(await answered(bad), { problem: "A port is a number from 1 to 65535." }, bad);
  assert.deepEqual(await answered(undefined), { problem: "No port was chosen." });
});

test("the command to start on a port is one the user's shell can run", () => {
  assert.equal(startOn(12345, "sh"), "PORT=12345 npm start");
  assert.equal(startOn(12345, "powershell"), "$env:PORT=12345; .\\start.cmd");
});

test("a port that another program has is not free, and with no terminal the app stops and gives the command", async () => {
  const server = net.createServer();
  // On every address, beside which macOS would let the app listen.
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  const { port } = server.address() as net.AddressInfo;
  try {
    assert.equal(await isFree(port), false);
    const env = {
      ...process.env,
      PORT: String(port),
      NNTP2_ME_DIR: emptyRepo(),
      NNTP2_CONNECTIONS_DIR: tempDir("connections"),
    };
    const run = spawnSync(process.execPath, [path.join(root, "app/server.ts")], { env, encoding: "utf8" });
    assert.equal(run.status, 1, run.stderr);
    assert.ok(run.stderr.includes(`Port ${port} is already in use.`), run.stderr);
    assert.ok(run.stderr.includes(startOn(12345)), run.stderr);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  assert.equal(await isFree(port), true);
});
