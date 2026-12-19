/** What happens in `me/` while `repository init` is still cloning: nothing made there is ever deleted. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { TestContext } from "node:test";
import { identityCreate, identitySet, identityShow } from "../src/verbs/identity.ts";
import { repositoryInit } from "../src/verbs/repository.ts";
import { Refused } from "../src/verbs/verb.ts";
import { git, tempDir, testsNotOnWindows } from "./helpers.ts";

const test = testsNotOnWindows("the stand-in for an SSH host is a bash script");

/**
 * A user with no `me/` yet, and an empty repository whose first clone stops
 * until `finish`, and then works or fails. Clones after the first do not wait.
 */
function slowRemote(t: TestContext, outcome: "works" | "fails") {
  const remote = tempDir("remote");
  git(remote, "init", "-q", "--bare", "-b", "main");
  const bin = tempDir("bin");
  const [hold, held, go] = ["hold", "held", "go"].map((n) => path.join(bin, n)) as [string, string, string];
  fs.writeFileSync(hold, "");
  const end = outcome === "works" ? `eval "\${@: -1}"` : `echo "the connection was lost" >&2; exit 255`;
  // Only one run can rename the file, and that is the one that waits.
  const script = `#!/bin/bash
if mv '${hold}' '${held}' 2>/dev/null; then
  while [ ! -e '${go}' ]; do sleep 0.02; done
  ${end}
else
  eval "\${@: -1}"
fi
`;
  fs.writeFileSync(path.join(bin, "ssh-stand-in"), script, { mode: 0o755 });
  const set = { GIT_SSH_COMMAND: path.join(bin, "ssh-stand-in"), GIT_SSH_VARIANT: "ssh" };
  const before = Object.keys(set).map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, set);
  const finish = () => fs.writeFileSync(go, "");
  t.after(() => {
    finish();
    for (const [k, v] of before) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const workspace = tempDir("ws");
  const meDir = path.join(workspace, "me");
  return {
    workspace,
    paths: { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") },
    location: `ssh://stand-in${remote}`,
    finish,
    /** Waits until the first clone has reached the remote. */
    started: async () => {
      for (let i = 0; i < 500 && !fs.existsSync(held); i++) await new Promise((resolve) => setTimeout(resolve, 20));
      assert.ok(fs.existsSync(held), "the clone never started");
    },
  };
}

for (const there of ["missing", "empty"] as const) {
  test(`a clone that fails keeps a key made while it ran, when me/ was ${there}`, async (t) => {
    const { workspace, paths, location, started, finish } = slowRemote(t, "fails");
    if (there === "empty") fs.mkdirSync(paths.meDir);
    const init = assert.rejects(repositoryInit.run(paths, { location }), /the connection was lost/);
    await started();
    // As a user who does not wait, and makes the repository by hand.
    git(workspace, "init", "-q", "me");
    await identityCreate.run(paths, undefined);
    await identitySet.run(paths, { handle: "brianKantor" });
    const key = fs.readFileSync(paths.keyFile, "utf8");

    finish();
    await init;
    assert.equal(fs.readFileSync(paths.keyFile, "utf8"), key);
    assert.equal((await identityShow.run(paths, undefined)).stage, "not-published");
    assert.deepEqual(fs.readdirSync(workspace), ["me"], "nothing is left of the clone");
  });
}

test("a clone that works does not replace what was made in me/ while it ran", async (t) => {
  const { workspace, paths, location, started, finish } = slowRemote(t, "works");
  const init = assert.rejects(repositoryInit.run(paths, { location }), (e) => {
    assert.ok(e instanceof Refused);
    assert.match(e.message, /already a git repository with no origin\. Not touching it/);
    return true;
  });
  await started();
  git(workspace, "init", "-q", "me");
  await identityCreate.run(paths, undefined);
  const key = fs.readFileSync(paths.keyFile, "utf8");

  finish();
  await init;
  assert.equal(fs.readFileSync(paths.keyFile, "utf8"), key);
  assert.deepEqual(fs.readdirSync(workspace), ["me"]);
});

test("there is no repository to make a key in until the whole clone is there", async (t) => {
  const { workspace, paths, location, started, finish } = slowRemote(t, "works");
  const init = repositoryInit.run(paths, { location });
  await started();
  assert.equal((await identityShow.run(paths, undefined)).stage, "no-repo");
  await assert.rejects(identityCreate.run(paths, undefined), Refused);

  finish();
  assert.equal((await init).stage, "no-key");
  assert.deepEqual(fs.readdirSync(workspace), ["me"]);
});

for (const outcome of ["works", "fails"] as const) {
  test(`of two clones at once, the one that ends first stays when the other ${outcome}`, async (t) => {
    const { workspace, paths, location, started, finish } = slowRemote(t, outcome);
    const slow = repositoryInit.run(paths, { location }).then(
      (status) => status.stage,
      (e: unknown) => String(e),
    );
    await started();
    assert.equal((await repositoryInit.run(paths, { location })).stage, "no-key");
    await identityCreate.run(paths, undefined);
    const key = fs.readFileSync(paths.keyFile, "utf8");

    finish();
    if (outcome === "works") assert.equal(await slow, "no-profile", "it is the same repository, so it is done");
    else assert.match(await slow, /the connection was lost/);
    assert.equal(fs.readFileSync(paths.keyFile, "utf8"), key);
    assert.deepEqual(fs.readdirSync(workspace), ["me"]);
  });
}
