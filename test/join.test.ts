/** Publishing with a code for a place that someone shares, against a stand-in for the bucket. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { parseEnv } from "node:util";
// First: it stands in for the network.
import { FOUND, GUEST, GUEST2, hosts, KEY, reset } from "./connecthosts.ts";

const { patience } = await import("../src/connect/host.ts");
const { stepsOf } = await import("../src/connect/tries.ts");
const { writePlaceCode } = await import("../src/placecode.ts");
const { targetSettings } = await import("../src/own/target.ts");
const { publish, publishProfile } = await import("../src/own/publish.ts");
const { initRepository } = await import("../src/own/repository.ts");
const { targetFrom } = await import("../src/targets/target.ts");
const { connectionCreate } = await import("../src/verbs/connection.ts");
const { feedShow } = await import("../src/verbs/feed.ts");
const { identityCreate, identitySet, identityShow } = await import("../src/verbs/identity.ts");
const { repositoryJoin } = await import("../src/verbs/join.ts");
const { postCreate } = await import("../src/verbs/post.ts");
const { repositoryMove, repositoryTest } = await import("../src/verbs/repository.ts");
const { Refused } = await import("../src/verbs/verb.ts");
const { git, setUpUser, tempDir } = await import("./helpers.ts");
type Paths = import("../src/verbs/verb.ts").Paths;

const FOLDER = "guests/0123456789abcdef/";
const PLACE = {
  address: `files+https://phils.s3.eu-west-1.amazonaws.com/${FOLDER}`,
  endpoint: "https://s3.eu-west-1.amazonaws.com",
  region: "eu-west-1",
  bucket: "phils",
  prefix: FOLDER,
};
const BY = `connection: key=${"a".repeat(64)} type=pull location=https://github.com/philLapsley/nntp2.git handle=philLapsley`;
const CODE = writePlaceCode({ ...PLACE, ...GUEST, by: BY });
const NEW_CODE = writePlaceCode({ ...PLACE, ...GUEST2, by: BY });
const REFUSED =
  /philLapsley's place no longer takes your code\. Ask them for a new one, or move to a place of your own\./;

const clear = () => {
  for (const name of Object.keys(process.env).filter((n) => n.startsWith("NNTP2_"))) delete process.env[name];
};
beforeEach(() => {
  clear();
  reset();
  patience.waits = [];
  // Phil's bucket, with something of his own in it.
  const files = new Map([["his.txt", { body: new Uint8Array([1]), acl: undefined }]]);
  hosts.buckets.set("phils", {
    host: "s3.eu-west-1.amazonaws.com",
    owner: "phil",
    files,
    blocked: false,
    isPublic: true,
  });
});
afterEach(clear);

function pathsFor(me?: { me: string; keyFile: string }) {
  const root = tempDir("code");
  const meDir = me?.me ?? path.join(tempDir("ws"), "me");
  const paths: Paths = {
    meDir,
    keyFile: me?.keyFile ?? path.join(meDir, "identity.key"),
    connectionsDir: tempDir("connections"),
    root,
    startEnv: {},
  };
  const file = path.join(root, ".env");
  const env = () => (fs.existsSync(file) ? { ...parseEnv(fs.readFileSync(file, "utf8")) } : {});
  return { paths, env };
}
const join = async (paths: Paths, code = CODE) => repositoryJoin.run(paths, repositoryJoin.input({ code }));
const refused = (work: Promise<unknown>, message: RegExp) =>
  assert.rejects(work, (e: Error) => {
    assert.ok(e instanceof Refused, String(e.stack));
    assert.match(e.message, message);
    assert.doesNotMatch(e.message, FOUND);
    return true;
  });
const inBucket = () => [...hosts.buckets.get("phils")!.files.keys()].sort();

const settings = (signIn: string) => {
  const { endpoint, region, bucket, prefix } = PLACE;
  return { kind: "s3", endpoint, region, bucket, prefix, signIn, publicRead: false, sharedBy: BY };
};
/** Brian, who joined with the code and published his profile. */
async function guest() {
  const { paths, env } = pathsFor();
  const joined = await join(paths);
  await identityCreate.run(paths);
  await identitySet.run(paths, identitySet.input({ handle: "brianKantor" }));
  const { state } = await publishProfile(paths.meDir, paths.keyFile);
  assert.deepEqual(state.warnings, []);
  return { paths, env, joined, key: (await identityShow.run(paths)).publicKey! };
}
const filesIn = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).map((f) => path.join(dir, f));

test("Brian joins with a code, publishes, and is read at its address, and the code is in no file or result", async () => {
  const { paths, env, joined, key } = await guest();
  assert.equal(joined.stage, "no-key");
  assert.deepEqual([joined.signIn, joined.by, joined.renewed], ["SHARED", BY, undefined]);
  assert.equal(joined.destination!.sharedBy, BY);
  assert.deepEqual(
    joined.checks.map((c) => c.result),
    ["ok", "ok", "ok"],
  );
  assert.deepEqual(stepsOf(paths.meDir).checks, joined.checks);
  assert.deepEqual(targetSettings(paths.meDir), settings("SHARED"));
  assert.deepEqual(env(), { NNTP2_SHARED_KEY_ID: GUEST.keyId, NNTP2_SHARED_SECRET: GUEST.secret });
  assert.doesNotMatch(JSON.stringify([joined, await identityShow.run(paths)]), FOUND);
  const secret = CODE.slice("nntp2-place-1.".length);
  for (const file of filesIn(path.dirname(paths.meDir)).filter((f) => fs.statSync(f).isFile())) {
    const text = fs.readFileSync(file, "latin1");
    assert.ok(!text.includes(secret) && !FOUND.test(text), file);
  }

  await postCreate.run(paths, postCreate.input({ text: "From a shared place" }));
  await publish(paths.meDir, paths.keyFile);
  assert.ok(inBucket().every((file) => file === "his.txt" || file.startsWith(`${FOLDER}${key}/`)));

  const phil = pathsFor(await setUpUser("philLapsley")).paths;
  await connectionCreate.run(phil, connectionCreate.input({ location: PLACE.address, key }));
  assert.match(JSON.stringify(await feedShow.run(phil, feedShow.input({}))), /From a shared place/);

  // Another computer of his takes the same code, and gets what is there.
  const other = await join(pathsFor().paths);
  assert.equal(other.committedKey, key);
});

test("without the one who shares, the place is still a shared one", async () => {
  const { paths } = pathsFor();
  const joined = await join(paths, writePlaceCode({ ...PLACE, ...GUEST }));
  assert.equal(joined.destination!.sharedBy, "");
  assert.equal(joined.by, undefined);
  hosts.ended.add(GUEST.keyId);
  assert.match((await repositoryTest.run(paths)).checks[1]!.detail, /^Someone's place no longer takes your code/);
});

test("nothing is kept of a code that fails its test: for a first place, a move and a renewal", async () => {
  const kept = () => Object.keys(process.env).filter((name) => name.startsWith("NNTP2_"));
  const first = pathsFor();
  const move = pathsFor(await setUpUser("brianKantor"));
  hosts.ended.add(GUEST2.keyId);
  for (const { paths, env } of [first, move]) {
    await refused(join(paths, NEW_CODE), REFUSED);
    assert.deepEqual([env(), kept()], [{}, []]);
  }
  assert.equal(fs.existsSync(first.paths.meDir), false);

  // The good key is SHARED. It is neither used for the test of the other nor changed by it.
  const { paths, env } = await guest();
  const [before, names] = [env(), kept()];
  await refused(join(paths, NEW_CODE), REFUSED);
  assert.deepEqual([env(), kept()], [before, names]);
  assert.deepEqual(targetSettings(paths.meDir), settings("SHARED"));
  await publish(paths.meDir, paths.keyFile);

  // Also when the key works, and nobody can read the place.
  const other = pathsFor();
  hosts.buckets.get("phils")!.isPublic = false;
  await refused(join(other.paths), /Nobody can read/);
  assert.deepEqual(other.env(), {});
});

test("a code that was ended is refused by name when joining, and nothing is set up", async () => {
  const { paths } = pathsFor();
  hosts.ended.add(GUEST.keyId);
  await refused(join(paths), REFUSED);
  assert.equal(fs.existsSync(paths.meDir), false);
  assert.equal(stepsOf(paths.meDir).checks.at(-1)!.result, "problem");
});

test("a publish that the host refuses names who shares, and a new code changes only the sign-in", async () => {
  const { paths, env } = await guest();
  await postCreate.run(paths, postCreate.input({ text: "x" }));
  hosts.ended.add(GUEST.keyId);
  await assert.rejects(
    publish(paths.meDir, paths.keyFile),
    (e: Error) => REFUSED.test(e.message) && !FOUND.test(e.message),
  );
  // The next one asks the host first what it has.
  await assert.rejects(publish(paths.meDir, paths.keyFile), REFUSED);
  const { checks } = await repositoryTest.run(paths);
  assert.match(checks[1]!.detail, REFUSED);
  assert.ok(checks.some((c) => c.fix?.includes("nntp2 repository join")));

  const config = () => git(paths.meDir, "config", "--local", "--list").split("\n");
  const before = config();
  // Its settings are not taken: another code for this address cannot send the files elsewhere.
  const code = writePlaceCode({ ...PLACE, bucket: "other", ...GUEST2 });
  const joined = await join(paths, code);
  assert.deepEqual([joined.renewed, joined.signIn, joined.moving], [true, "SHARED2", undefined]);
  assert.deepEqual(
    config(),
    before.map((line) => line.replace(/nntp2-sign-in=SHARED$/, "nntp2-sign-in=SHARED2")),
  );
  assert.notDeepEqual(config(), before);
  assert.equal(env()["NNTP2_SHARED2_KEY_ID"], GUEST2.keyId);
  await publish(paths.meDir, paths.keyFile);
});

test("with a place already it is a move, and leaving is one too, in which the old place can get a new code", async () => {
  const user = await setUpUser("brianKantor");
  const { paths } = pathsFor(user);
  await refused(join({ ...paths, branch: "try" }), /branch/);
  const joined = await join(paths);
  assert.equal(joined.moving!.from, user.url);
  assert.equal(joined.renewed, undefined);
  await publishProfile(paths.meDir, paths.keyFile);
  await repositoryMove.run(paths, { finish: true, confirm: true });

  const home = tempDir("remote");
  git(home, "init", "--bare", "-b", "main");
  await repositoryMove.run(paths, repositoryMove.input({ location: home }));
  hosts.ended.add(GUEST.keyId);
  const { state } = await publishProfile(paths.meDir, paths.keyFile);
  assert.match(state.warnings.join("\n"), REFUSED);
  assert.equal(state.moving!.behind, true);
  const other = writePlaceCode({ ...PLACE, address: PLACE.address.replace("guests", "others"), ...GUEST2 });
  await refused(join(paths, other), /still moving/);
  assert.equal((await join(paths, NEW_CODE)).renewed, true);
  assert.deepEqual(targetSettings(paths.meDir, "nntp2-before-move"), settings("SHARED2"));
  const after = await publishProfile(paths.meDir, paths.keyFile);
  assert.deepEqual([after.state.warnings, after.state.moving!.behind], [[], false]);
  const { left } = await repositoryMove.run(paths, { finish: true, confirm: true });
  assert.deepEqual(left!.signIn, ["NNTP2_SHARED2_KEY_ID", "NNTP2_SHARED2_SECRET"]);
});

test("the user's own private key is refused in a code, and nothing is asked or kept", async () => {
  const user = await setUpUser("brianKantor");
  const { paths, env } = pathsFor(user);
  const own = fs.readFileSync(user.keyFile, "utf8").trim();
  hosts.asked.length = 0;
  await refused(join(paths, writePlaceCode({ ...PLACE, keyId: "x", secret: own })), /your own private key/);
  assert.deepEqual([hosts.asked, env()], [[], {}]);
});

test("a code changes nothing for a place at that address that is no bucket", async () => {
  const { paths } = pathsFor();
  const target = targetFrom({ directory: tempDir("public") });
  await initRepository(paths.meDir, paths.keyFile, { location: PLACE.address }, undefined, target);
  await refused(join(paths), /not to a bucket/);
  assert.deepEqual(targetSettings(paths.meDir), target);
});

test("a clock that is wrong is not taken for a code that was ended", async () => {
  const { paths } = pathsFor();
  const body = "<Error><Code>RequestTimeTooSkewed</Code><Message>No.</Message></Error>";
  hosts.instead.push({ to: "nntp2-test.txt", status: 403, body });
  await assert.rejects(join(paths), (e: Error) => /RequestTimeTooSkewed/.test(e.message) && !REFUSED.test(e.message));
});

test("what is no code is refused before anything is done", () => {
  for (const given of [{}, { code: " " }, { code: "Recognise-Me" }, { code: CODE, handle: "x" }, { code: 1 }]) {
    assert.throws(
      () => repositoryJoin.input(given),
      (e: Error) => e instanceof Refused && !FOUND.test(e.message),
    );
  }
});

/** Loaded before the command: every host refuses. Nothing reaches a real one. */
const REFUSES =
  "data:text/javascript," +
  encodeURIComponent(`globalThis.fetch = async () =>
    new Response("<Error><Code>InvalidAccessKeyId</Code></Error>", { status: 403 });
  const { setTimeout: wait } = globalThis; globalThis.setTimeout = (f, _, ...a) => wait(f, 0, ...a);`);

test("the command takes the code from standard input alone, moves only after a yes, and never prints it", async () => {
  const user = await setUpUser("brianKantor");
  // A key that is there already, so that no .env of this checkout is written.
  const env = { NNTP2_SHARED_KEY_ID: KEY.keyId, NNTP2_SHARED_SECRET: KEY.secret };
  const code = writePlaceCode({ ...PLACE, ...KEY, by: BY });
  const run = (input: string, me: string, ...args: string[]) => {
    const cli = path.join(import.meta.dirname, "..", "src", "cli.ts");
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ["--import", REFUSES, cli, "repository", "join", ...args],
      {
        env: { ...process.env, ...env, NNTP2_ME_DIR: me, NNTP2_KEY_FILE: path.join(me, "identity.key") },
        input,
        encoding: "utf8",
      },
    );
    assert.doesNotMatch(stdout + stderr, FOUND);
    assert.ok(!(stdout + stderr).includes(code.slice(20)));
    return { status, err: stderr };
  };
  const nowhere = path.join(tempDir("ws"), "me");
  for (const [input, me, args, status, message] of [
    ["", nowhere, [], 2, /nothing was given for: Code/],
    ["Recognise-Me\n", nowhere, [], 2, /no code for a place/],
    [`${code}\n`, user.me, ["--json"], 2, /Pass --yes to move/],
    [`${code}\n`, user.me, ["--yes"], 1, REFUSED],
    [`${code}\n`, nowhere, [], 1, REFUSED],
  ] as const) {
    const done = run(input, me, ...args);
    assert.equal(done.status, status, done.err);
    assert.match(done.err, message);
  }
  assert.notEqual(run("", nowhere, code).status, 0, "a code is no argument");
});
