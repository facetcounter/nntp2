/** `repository test` for a static host. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { brian, computer, host, inFolder, LOCATION } from "./statichost.ts";

const { checkTarget, TEST_FILE } = await import("../src/own/targettest.ts");
const { keepTarget } = await import("../src/own/target.ts");
const { updateOwnProfile } = await import("../src/own/profile.ts");
const { repositoryTest } = await import("../src/verbs/repository.ts");
const { tempDir } = await import("./helpers.ts");

const results = async (paths: object) =>
  (await repositoryTest.run(paths as never)).checks.map((c) => `${c.name}: ${c.result}`);

test("the test of a folder passes before the first publish and after it, and leaves no file behind", async () => {
  const { me, keyFile, key, identity } = await brian();
  const published = host.folder;
  host.folder = tempDir("public");
  const fresh = await computer();
  const before = await repositoryTest.run({ meDir: fresh.me, keyFile: fresh.keyFile } as never);
  assert.equal(before.location, LOCATION);
  assert.deepEqual(
    before.checks.map((c) => c.result),
    ["ok", "ok", "ok"],
    JSON.stringify(before.checks),
  );
  assert.match(before.checks[0]!.detail, new RegExp(`${TEST_FILE} can be read`));
  assert.deepEqual(fs.readdirSync(host.folder), [], "the test file is gone");
  host.folder = published;

  const { publishProfile } = await import("../src/own/publish.ts");
  await publishProfile(me, keyFile);
  await updateOwnProfile(me, identity, { bio: "New" });
  const paths = { meDir: me, keyFile };
  assert.deepEqual(await results(paths), [
    "Anyone can read it: ok",
    "You can publish to it: ok",
    "Nothing there is newer: ok",
    "Not everything is published: note",
  ]);
  assert.deepEqual(inFolder(key), ["index.json", "private-memory.txt", "profile.txt"]);

  // The index is read through the public address.
  host.served = path.join(host.folder, "nothing");
  assert.equal((await results(paths))[0], "Anyone can read it: problem");
  host.served = undefined;

  host.before = (step) => {
    if (step.startsWith("put")) throw new Error("the disk is full");
  };
  assert.deepEqual((await results(paths)).slice(0, 3), [
    "Anyone can read it: ok",
    "You can publish to it: problem",
    "Nothing there is newer: ok",
  ]);
  host.before = (step) => {
    if (step.startsWith("delete")) throw new Error("not allowed");
  };
  const tested = await repositoryTest.run(paths as never);
  assert.match(tested.checks[1]!.detail, /could not delete it: not allowed/);
  assert.match(tested.checks[1]!.fix!, /A publish deletes it too/);
  host.before = () => undefined;
  await publishProfile(me, keyFile);
  assert.deepEqual(
    inFolder(key),
    ["index.json", "private-memory.txt", "profile.txt"],
    "the publish deleted what the test left",
  );
});

test("the test names settings that are missing, and a computer that is behind", async () => {
  const user = await brian();
  const other = await computer(user.keyFile);
  await updateOwnProfile(user.me, user.identity, { bio: "New" });
  const { publishProfile } = await import("../src/own/publish.ts");
  await publishProfile(user.me, user.keyFile);
  const behind = await repositoryTest.run({ meDir: other.me, keyFile: other.keyFile } as never);
  assert.equal(behind.checks[2]!.result, "problem");
  assert.match(behind.checks[2]!.detail, /published from another computer since/);

  const { git } = await import("./helpers.ts");
  git(other.me, "config", "--unset", "remote.origin.nntp2-directory");
  const missing = await repositoryTest.run({ meDir: other.me, keyFile: other.keyFile } as never);
  assert.deepEqual(
    missing.checks.map((c) => c.result),
    ["ok", "problem"],
    "what was published can still be read",
  );
  assert.match(missing.checks[1]!.fix!, /git config --get-regexp nntp2/);
});

test("the advice for a bucket names the key that it uses, and no other", async (t) => {
  const { me } = await brian();
  const bucket = { endpoint: "https://s3.example.com", region: "auto", bucket: "b", prefix: "", publicRead: false };
  await keepTarget(me, { kind: "s3", ...bucket, signIn: "WORK" });
  process.env["NNTP2_WORK_KEY_ID"] = "id";
  process.env["NNTP2_WORK_SECRET"] = "x";
  t.after(() => {
    delete process.env["NNTP2_WORK_KEY_ID"];
    delete process.env["NNTP2_WORK_SECRET"];
  });
  t.mock.method(globalThis, "fetch", () => Promise.resolve(new Response("", { status: 403 })));
  const checks = await checkTarget(me, LOCATION, undefined);
  const { result, fix } = checks.find((c) => c.name === "You can publish to it")!;
  assert.equal(result, "problem");
  assert.match(fix!, /nntp2 sign-in set --bucket WORK"/);
  assert.doesNotMatch(checks.map((c) => c.fix).join("\n"), /--bucket"|S3/);
});

test("on a static host the key is ignored with no file that would wait to be published", async () => {
  const user = await brian();
  const other = await computer(user.keyFile);
  const { publishState } = await import("../src/own/publish.ts");
  for (const { me, keyFile } of [user, other]) {
    assert.equal(fs.existsSync(path.join(me, ".gitignore")), false);
    assert.equal((await publishState(me, keyFile)).changes.length, 0);
  }
});
