import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseEnv } from "node:util";
import { root } from "../src/config.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { emptyRepo, notOnWindows, ownCode, setUpUser, tempDir } from "./helpers.ts";

/**
 * Runs `scripts/sim.sh` of the checkout `code`, and `use` with the address of
 * the first simulated user's app once it answers. Stops it all afterwards.
 */
async function withSim(
  code: string,
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  use: (url: string) => Promise<void>,
): Promise<void> {
  const port = 40000 + Math.floor(Math.random() * 20000);
  // In a process group of its own, because the script stops its whole group when it ends.
  const child = spawn(path.join(code, "scripts/sim.sh"), ["--no-open", ...args], {
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...env, PORT: String(port) },
  });
  let out = "";
  for (const from of [child.stdout, child.stderr]) from.on("data", (d: Buffer) => (out += d.toString()));
  const ended = new Promise((resolve) => child.on("close", resolve));
  try {
    const url = `http://127.0.0.1:${port + 1}`;
    let answers = false;
    for (let i = 0; !answers && i < 240; i++) {
      assert.equal(child.exitCode, null, out);
      await new Promise((resolve) => setTimeout(resolve, 250));
      answers = await fetch(`${url}/api/identity/show`).then(
        (r) => r.ok,
        () => false,
      );
    }
    assert.ok(answers, out);
    await use(url);
  } finally {
    if (child.exitCode === null) process.kill(-child.pid!, "SIGTERM");
    await ended;
  }
}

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

    await withSim(root, ["brianKantor"], { NODE_CONFIG_DIR: config, NNTP2_SIM_DIR: sim }, async (url) => {
      const shown = (await (await fetch(`${url}/api/identity/show`)).json()) as Record<string, unknown>;
      assert.match(JSON.stringify(shown), new RegExp(publicKey));
      assert.equal(shown["branch"], undefined);
    });
  },
);

test(
  "a trial of a newer format changes and keeps sign-ins in the .env of the checkout it was started from",
  notOnWindows("sim.sh is a bash script"),
  async () => {
    const code = ownCode().root;
    fs.cpSync(path.join(root, "scripts"), path.join(code, "scripts"), { recursive: true });
    const file = path.join(code, ".env");

    const sim = tempDir("sim");
    const brian = path.join(sim, "brianKantor");
    fs.mkdirSync(path.join(brian, "connections"), { recursive: true });
    fs.renameSync((await setUpUser("brianKantor")).me, path.join(brian, "me"));

    const env = {
      NNTP2_SIM_DIR: sim,
      NNTP2_EXPERIMENTS_DIR: tempDir("experiments"),
      // mise refuses the mise.toml of a checkout it has not seen.
      MISE_TRUSTED_CONFIG_PATHS: code,
      // Nothing from the environment of the tests: it would win over .env.
      ...Object.fromEntries(
        Object.keys(process.env).flatMap((n) => (/^NNTP2_.*(TOKEN|KEY|SECRET)/.test(n) ? [[n, undefined]] : [])),
      ),
    };
    const args = ["--branch", "try-1", "--newer", "brianKantor", "brianKantor"];
    const set = async (url: string, given: Record<string, string>) => {
      const r = await fetch(`${url}/api/sign-in/set`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(given),
      });
      assert.equal(r.status, 200, await r.text());
    };

    const kept = () => ({ ...parseEnv(fs.readFileSync(file, "utf8")) });

    fs.writeFileSync(file, "NNTP2_GITHUB_TOKEN=first\n");
    await withSim(code, args, env, async (url) => {
      await set(url, { host: "github.com", token: "second" });
      await set(url, { name: "S3", keyId: "id", secret: "hidden" });
    });
    // Also after the script deleted its copy of the code.
    assert.deepEqual(kept(), { NNTP2_GITHUB_TOKEN: "second", NNTP2_S3_KEY_ID: "id", NNTP2_S3_SECRET: "hidden" });

    // Without a .env, one is made in the checkout.
    fs.rmSync(file);
    await withSim(code, args, env, (url) => set(url, { host: "github.com", token: "third" }));
    assert.deepEqual(kept(), { NNTP2_GITHUB_TOKEN: "third" });
  },
);
