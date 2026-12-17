import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { emptyRepo, notOnWindows, tempDir } from "./helpers.ts";

test(
  "a simulated user acts with their own key and no branch, whatever is set for you",
  notOnWindows("sim.sh is a bash script"),
  async () => {
    const sim = tempDir("sim");
    const brian = path.join(sim, "brianKantor");
    fs.mkdirSync(path.join(brian, "connections"), { recursive: true });
    fs.renameSync(emptyRepo(), path.join(brian, "me"));
    const { publicKey } = await createKeyFile(path.join(brian, "me"), path.join(brian, "me", "identity.key"));
    const mine = path.join(tempDir("key"), "mine.key");
    await createKeyFile(path.join(brian, "me"), mine);

    // The committed settings, and a local.json beside them.
    const config = tempDir("config");
    for (const name of ["default.json", "custom-environment-variables.json"]) {
      fs.copyFileSync(path.join(root, "config", name), path.join(config, name));
    }
    fs.writeFileSync(path.join(config, "local.json"), JSON.stringify({ identity: { keyFile: mine }, branch: "try" }));

    const port = 40000 + Math.floor(Math.random() * 20000);
    // In a process group of its own, because the script stops its whole group when it ends.
    const child = spawn(path.join(root, "scripts/sim.sh"), ["--no-open", "brianKantor"], {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_CONFIG_DIR: config, NNTP2_SIM_DIR: sim, PORT: String(port) },
    });
    let out = "";
    for (const from of [child.stdout, child.stderr]) from.on("data", (d: Buffer) => (out += d.toString()));
    const ended = new Promise((resolve) => child.on("close", resolve));
    try {
      let shown: Record<string, unknown> | undefined;
      for (let i = 0; shown === undefined && i < 240; i++) {
        assert.equal(child.exitCode, null, out);
        await new Promise((resolve) => setTimeout(resolve, 250));
        shown = await fetch(`http://127.0.0.1:${port + 1}/api/identity/show`).then(
          (r) => r.json() as Promise<Record<string, unknown>>,
          () => undefined,
        );
      }
      assert.ok(shown, out);
      assert.match(JSON.stringify(shown), new RegExp(publicKey));
      assert.equal(shown["branch"], undefined);
    } finally {
      process.kill(-child.pid!, "SIGTERM");
      await ended;
    }
  },
);
