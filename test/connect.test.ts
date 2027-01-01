/** Connecting an account, against stand-ins for the hosts: what is made, what is asked first, and what is left when it stops. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, test, type TestContext } from "node:test";
import { parseEnv } from "node:util";
// First: it stands in for the network.
import { FOUND, hosts, KEY, OTHER_KEY, reset, TOKEN } from "./connecthosts.ts";

const { handleApi } = await import("../app/api.ts");
const { patience } = await import("../src/connect/host.ts");
const { stepsOf } = await import("../src/connect/tries.ts");
const { howToSignIn } = await import("../src/destination.ts");
const { targetSettings } = await import("../src/own/target.ts");
const { publishProfile } = await import("../src/own/publish.ts");
const { updateOwnProfile } = await import("../src/own/profile.ts");
const { createKeyFile } = await import("../src/own/keyfile.ts");
const { repositoryConnect } = await import("../src/verbs/connect.ts");
const { repositoryMove } = await import("../src/verbs/repository.ts");
const { signInFind, signInSet } = await import("../src/verbs/signin.ts");
const { Refused } = await import("../src/verbs/verb.ts");
const { finishMove } = await import("../src/own/move.ts");
const { holdingLock } = await import("../src/own/lock.ts");
const { keyOf } = await import("../src/signins.ts");
const { git, setUpUser, tempDir } = await import("./helpers.ts");
type Paths = import("../src/verbs/verb.ts").Paths;

const home = { HOME: process.env["HOME"], USERPROFILE: process.env["USERPROFILE"] };
const clear = () => {
  for (const name of Object.keys(process.env).filter((n) => n.startsWith("NNTP2_"))) delete process.env[name];
};
beforeEach(() => {
  clear();
  reset();
  patience.waits = [1, 1];
  const mine = tempDir("home");
  Object.assign(process.env, { HOME: mine, USERPROFILE: mine });
});
afterEach(() => {
  clear();
  Object.assign(process.env, home);
});

/** Someone with nothing yet, or `me`, with the code in a directory of its own. */
function pathsFor(me?: { me: string; keyFile: string }, startEnv: NodeJS.ProcessEnv = {}) {
  const root = tempDir("code");
  const meDir = me?.me ?? path.join(tempDir("ws"), "me");
  const paths: Paths = {
    meDir,
    keyFile: me?.keyFile ?? path.join(meDir, "identity.key"),
    connectionsDir: tempDir("connections"),
    root,
    startEnv,
  };
  const file = path.join(root, ".env");
  const env = () => (fs.existsSync(file) ? { ...parseEnv(fs.readFileSync(file, "utf8")) } : {});
  return { paths, env };
}
const connect = async (paths: Paths, given: object) =>
  repositoryConnect.run(paths, repositoryConnect.input({ handle: "brianKantor", ...given }));
const AWS = { host: "aws", region: "eu-west-1", ...KEY };
const DO = { host: "digitalocean", region: "ams3", ...KEY };
const GCORE = { host: "gcore", region: "s-ed1", token: TOKEN };
const names = () => [...hosts.buckets.keys()];
/** Refused, with nothing secret in the message. */
const refused = (work: Promise<unknown>, message: RegExp) =>
  assert.rejects(work, (e: Error) => {
    assert.ok(e instanceof Refused, String(e.stack));
    assert.match(e.message, message);
    assert.doesNotMatch(e.message, FOUND);
    return true;
  });

function awsFiles(credentials: string, config?: string): void {
  const dir = path.join(process.env["HOME"]!, ".aws");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "credentials"), credentials);
  if (config !== undefined) fs.writeFileSync(path.join(dir, "config"), config);
}
const PROFILE = `aws_access_key_id = ${KEY.keyId}\naws_secret_access_key=${KEY.secret}\n`;

test("a sign-in of each kind is read, and one that is missing or cannot be used says why", async () => {
  await assert.rejects(keyOf("AWS", { NNTP2_AWS_KEY_ID: "x" }), /missing: NNTP2_AWS_SECRET\. /);
  assert.deepEqual(await keyOf("AWS", { NNTP2_AWS_KEY_ID: "x", NNTP2_AWS_SECRET: "y" }), { id: "x", secret: "y" });
  assert.match(howToSignIn({ name: "AWS" }), /--bucket AWS/);
  await assert.rejects(keyOf("aws-profile:default"), /profile default .* it is not in/);
  awsFiles(
    `# mine\n[default]\r\n${PROFILE}\n[short]\n${PROFILE}aws_session_token = Recognise-Me\n[half]\naws_access_key_id=Recognise-Me\n` +
      `[indented]\n  aws_access_key_id = ${KEY.keyId}\n  aws_secret_access_key = ${KEY.secret}\n  s3 =\n    aws_session_token = x\n` +
      "[program]\ncredential_process = Recognise-Me\n",
  );
  assert.deepEqual(await keyOf("aws-profile:indented"), { id: KEY.keyId, secret: KEY.secret });
  await assert.rejects(keyOf("aws-profile:program"), /asks another program/);
  assert.deepEqual(await keyOf("aws-profile:default"), { id: KEY.keyId, secret: KEY.secret });
  await assert.rejects(keyOf("aws-profile:short"), /for a short time only/);
  await assert.rejects(
    keyOf("aws-profile:half"),
    (e: Error) => /no key id and secret/.test(e.message) && !FOUND.test(e.message),
  );
});

test("looking gives the names of the profiles, and no value", async () => {
  const { paths } = pathsFor();
  assert.deepEqual(await signInFind.run(paths), { found: [] });
  awsFiles(
    `[default]\n${PROFILE}[my work]\n${PROFILE}`,
    "[default]\nregion = eu-west-1\n[profile sso]\nsso_session = Recognise-Me\n[profile role]\nrole_arn = Recognise-Me\n[sso-session x]\nsso_region = y\n",
  );
  const { found } = await signInFind.run(paths);
  assert.deepEqual(
    found.map((f) => [f.signIn, f.problem === undefined]),
    [
      ["aws-profile:default", true],
      ["aws-profile:my work", false],
      ["aws-profile:sso", false],
      ["aws-profile:role", false],
    ],
  );
  assert.match(found[2]!.problem!, /in the browser/);
  assert.doesNotMatch(JSON.stringify(found), FOUND);
});

test("on Amazon nothing is made or turned off before the yes, and then one bucket is made, opened, tested and set up", async () => {
  const { paths, env } = pathsFor();
  const asked = await connect(paths, AWS);
  assert.match(asked.question!, /Block public access.*Go on\?/);
  assert.equal(asked.signIn, "AWS");
  assert.deepEqual(hosts.asked, ["POST sts.eu-west-1.amazonaws.com/"]);
  assert.equal(fs.existsSync(paths.meDir), false);
  assert.deepEqual(env(), { NNTP2_AWS_KEY_ID: KEY.keyId, NNTP2_AWS_SECRET: KEY.secret });

  const done = await connect(paths, { host: "aws", region: "eu-west-1", signIn: "AWS", confirm: true });
  const [bucket] = names();
  assert.match(bucket!, /^nntp2-briankantor-[0-9a-f]{8}$/);
  assert.equal(names().length, 1);
  assert.equal(done.stage, "no-key");
  assert.equal(done.location, `files+https://${bucket}.s3.eu-west-1.amazonaws.com/`);
  assert.deepEqual(targetSettings(paths.meDir), {
    kind: "s3",
    endpoint: "https://s3.eu-west-1.amazonaws.com",
    region: "eu-west-1",
    bucket,
    prefix: "",
    signIn: "AWS",
    publicRead: false,
  });
  assert.equal(done.checks.length, 6);
  assert.deepEqual(stepsOf(paths.meDir).checks, done.checks);
  assert.equal(hosts.buckets.get(bucket!)!.files.size, 0, "the test file is gone");
  assert.equal(fs.existsSync(`${paths.meDir}.connecting`), false);
  assert.doesNotMatch(JSON.stringify([asked, done]), FOUND);
  assert.ok(
    !hosts.asked.some((line) => /s3-control|v20180820/.test(line)),
    "the switch of the account is never asked about",
  );
  await refused(connect(paths, AWS), /./);
});

test("in the first region of Amazon no region is named, and a profile is used and copied nowhere", async () => {
  awsFiles(`[default]\n${PROFILE}`);
  const { paths, env } = pathsFor();
  const done = await connect(paths, {
    host: "aws",
    region: "us-east-1",
    signIn: "aws-profile:default",
    confirm: true,
  });
  assert.equal(names().length, 1);
  assert.deepEqual(env(), {});
  assert.equal(done.destination!.signInOf, undefined);
  assert.match(done.destination!.signsInWith, /the profile default/);
  // Brian then publishes with it, and is read.
  const identity = await createKeyFile(paths.meDir, paths.keyFile);
  await updateOwnProfile(paths.meDir, identity, { handle: "brianKantor" });
  assert.deepEqual((await publishProfile(paths.meDir, paths.keyFile)).state.warnings, []);
  assert.ok(hosts.buckets.get(names()[0]!)!.files.has(`${identity.publicKey}/index.json`));
});

test("when the account of Amazon blocks it, the message says where, and connecting again makes no second bucket", async () => {
  const { paths } = pathsFor();
  hosts.accountBlocks = true;
  await refused(
    connect(paths, { ...AWS, confirm: true }),
    /AccessDenied.*Block Public Access settings for this account/,
  );
  assert.equal(fs.existsSync(paths.meDir), false);
  assert.deepEqual(
    stepsOf(paths.meDir).checks.map((c) => c.result),
    ["ok", "ok", "ok", "problem"],
  );
  assert.doesNotMatch(fs.readFileSync(`${paths.meDir}.connecting`, "utf8"), FOUND);
  const first = names();
  hosts.accountBlocks = false;
  await connect(paths, { ...AWS, confirm: true });
  assert.deepEqual(names(), first);
});

test("DigitalOcean makes each file public, and another region or account gets a bucket of its own", async () => {
  const { paths, env } = pathsFor();
  hosts.instead.push({ to: "nntp2-test.txt", status: 403, body: "<Error><Code>AccessDenied</Code></Error>" });
  hosts.instead.push({ to: "nntp2-test.txt", status: 403, body: "<Error><Code>AccessDenied</Code></Error>" });
  patience.waits = [];
  await refused(connect(paths, DO), /AccessDenied[^]*the key DIGITALOCEAN may list[^]*connect again/);
  hosts.instead.push({ to: "nntp2-test.txt", status: 403, body: "" });
  await assert.rejects(connect(paths, DO), (e: Error) => !/git config/.test(e.message));
  const [first] = names();
  const done = await connect(paths, { ...DO, ...OTHER_KEY, region: "nyc3" });
  assert.equal(names().length, 2);
  assert.deepEqual(done.unused, [first]);
  assert.equal(done.signIn, "DIGITALOCEAN2", "the key that is there stays");
  assert.equal(env()["NNTP2_DIGITALOCEAN_KEY_ID"], KEY.keyId);
  const settings = targetSettings(paths.meDir);
  assert.ok(settings.kind === "s3" && settings.publicRead);

  const again = pathsFor();
  hosts.instead.push({ to: "nntp2-test.txt", status: 403, body: "" });
  await refused(connect(again.paths, { ...DO, handle: "phil.Lapsley" }), /./);
  const theirs = names().at(-1)!;
  assert.match(theirs, /^nntp2-phil-lapsley-/);
  const other = await connect(again.paths, { ...DO, ...OTHER_KEY, handle: "phil.Lapsley" });
  assert.equal(names().length, 4, "the bucket of the other account is not taken");
  assert.deepEqual(other.unused, [theirs]);
});

test("Phil, who publishes in a git repository, connects Gcore with one token, and is in a move to it", async () => {
  const user = await setUpUser("philLapsley");
  const { paths, env } = pathsFor(user);
  await refused(connect({ ...paths, branch: "try" }, GCORE), /branch/);
  hosts.instead.push({
    to: "POST api.gcore.com/storage/v4/object_storages/1/buckets",
    status: 500,
    body: '{"message":"no"}',
  });
  await refused(connect(paths, GCORE), /make the bucket .*no \(500\)/);
  const done = await connect(paths, GCORE);
  assert.equal(hosts.storages.length, 1);
  assert.equal(hosts.keysMade, 1, "the key of the first try is used again");
  const [bucket] = names();
  assert.equal(names().length, 1);
  assert.equal(done.location, `files+https://${bucket}.s-ed1.storage.gcore.dev/`);
  assert.equal(done.moving!.from, user.url);
  assert.deepEqual(env(), { NNTP2_GCORE_KEY_ID: "Recognise-Me-made", NNTP2_GCORE_SECRET: "Recognise-Me/made" });
  assert.doesNotMatch(JSON.stringify(done), FOUND);
  assert.ok(!Object.values(process.env).includes(TOKEN));
  const { state } = await publishProfile(paths.meDir, paths.keyFile);
  assert.deepEqual(state.warnings, []);
  assert.ok(git(paths.meDir, "show", `HEAD:${user.identity.publicKey}/profile.txt`).includes(done.location));

  const asked = hosts.asked.length;
  await refused(connect(paths, { ...AWS, confirm: true }), /still moving/);
  assert.equal(hosts.asked.length, asked, "nothing is asked of a host during a move");
  const { left } = await repositoryMove.run(paths, { finish: true, confirm: true });
  assert.deepEqual(left!.signIn, []);
});

test("a key that the host refuses is not kept, and neither it nor the user's own is ever repeated or sent", async () => {
  const { paths, env } = pathsFor();
  for (const given of [
    { ...AWS, secret: "Recognise-Me-wrong" },
    { ...DO, secret: "Recognise-Me-wrong" },
    { ...GCORE, token: "Recognise-Me-wrong" },
  ]) {
    await refused(connect(paths, given), /sign in to .*Nothing was kept/);
  }
  assert.deepEqual([env(), names(), hosts.storages], [{}, [], []]);

  const user = await setUpUser("brianKantor");
  const own = fs.readFileSync(user.keyFile, "utf8").trim();
  hosts.asked.length = 0;
  await refused(connect(pathsFor(user).paths, { ...AWS, secret: own }), /your own private key/);
  await refused(connect(pathsFor(user).paths, { ...GCORE, token: own }), /your own private key/);
  assert.deepEqual(hosts.asked, []);
});

test("what cannot be right is refused before anything is asked", () => {
  const input = (given: object) => () => repositoryConnect.input(given);
  for (const [given, message] of [
    [{ ...AWS, host: "s3" }, /connects to aws, gcore, digitalocean/],
    [{ ...AWS, region: "" }, /region/],
    [{ ...AWS, region: "x.example/" }, /region/],
    [{ ...AWS, token: "x" }, /"token" is not a field/],
    [{ ...GCORE, keyId: "x" }, /"keyId" is not a field/],
    [{ host: "digitalocean", region: "ams3", signIn: "aws-profile:default" }, /"signIn" must be/],
    [{ ...AWS, secret: "a b" }, /The secret: there is a space/],
  ] as const) {
    assert.throws(input(given), message);
  }
});

/** Loaded before the command: Amazon says who is signed in, and refuses the rest. Nothing reaches a real host. */
const ONLY_STS =
  "data:text/javascript," +
  encodeURIComponent(`globalThis.fetch = async (url) => new URL(url).hostname.startsWith("sts.")
    ? new Response("<Account>1</Account><Arn>arn:aws:iam::1:user/phil</Arn>")
    : new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 });`);

/** The app's API for `paths`. */
async function api(t: TestContext, paths: Paths) {
  const app = { root: paths.root!, startedAt: "", restart: () => undefined };
  const server = http.createServer((req, res) => void handleApi(req, res, paths, app));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  return async (method: string, route: string, body?: unknown) => {
    const answer = await fetch(`http://127.0.0.1:${port}/api/${route}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: answer.status, text: await answer.text() };
  };
}

test("no route gives back what was pasted, also when the host refuses it and repeats it", async (t) => {
  const { paths } = pathsFor();
  const call = await api(t, paths);
  const said: string[] = [];
  const say = async (...given: Parameters<typeof call>) => {
    const { status, text } = await call(...given);
    said.push(text);
    return status;
  };
  const handle = "brianKantor";
  assert.equal(await say("POST", "repository/connect", { ...AWS, handle, secret: "Recognise-Me-wrong" }), 400);
  assert.equal(await say("POST", "repository/connect", { ...GCORE, handle, token: "Recognise-Me-wrong" }), 400);
  assert.equal(await say("POST", "repository/connect", { ...GCORE, handle }), 200);
  assert.equal(await say("GET", "repository/connecting"), 200);
  assert.equal(await say("GET", "sign-in/list"), 200);
  assert.equal(await say("GET", "sign-in/find"), 200);
  assert.match(said[3]!, /"There is a bucket for your posts"/);
  assert.doesNotMatch(said.join("\n"), FOUND);
});

test("the commands refuse what is wrong with 2, move only after a yes, and list profiles by name alone", async () => {
  awsFiles(`[default]\n${PROFILE}[role]\nrole_arn = Recognise-Me\n`);
  const user = await setUpUser("philLapsley");
  const nntp2 = (me: string, ...args: string[]) => {
    const env = { ...process.env, NNTP2_ME_DIR: me, NNTP2_KEY_FILE: path.join(me, "identity.key") };
    const cli = path.join(import.meta.dirname, "..", "src", "cli.ts");
    const { status, stdout, stderr } = spawnSync(process.execPath, ["--import", ONLY_STS, cli, ...args], {
      env,
      input: "",
      encoding: "utf8",
    });
    assert.doesNotMatch(stdout + stderr, FOUND);
    return { status, out: stdout, err: stderr };
  };
  const nowhere = path.join(tempDir("ws"), "me");
  const found = nntp2(nowhere, "sign-in", "find");
  assert.equal(
    found.out,
    "aws-profile:default\naws-profile:role  cannot be used for your own place: it signs in as a role\n",
  );
  const connecting = (me: string, ...args: string[]) => nntp2(me, "repository", "connect", ...args);
  for (const [args, message] of [
    [[], /host/],
    [["s3", "--region", "x"], /connects to aws, gcore, digitalocean/],
    [["aws"], /give the region of Amazon S3/],
    [["gcore", "--region", "s-ed1", "--sign-in", "S3"], /"signIn" is not a field|token/i],
    [["aws", "--region", "eu-west-1", "--handle", "brianKantor"], /nothing was given for: Key id/],
  ] as const) {
    const { status, err } = connecting(nowhere, ...args);
    assert.equal(status, 2, err);
    assert.match(err, message);
  }
  const WITH_PROFILE = ["--region", "eu-west-1", "--sign-in", "aws-profile:default"];
  const move = connecting(user.me, "aws", ...WITH_PROFILE);
  assert.equal(move.status, 2);
  assert.match(move.err, /Pass --yes to move/);
  // A yes to the move is none to what Amazon is asked, which nobody has read yet.
  const before = fs.readFileSync(path.join(user.me, ".git", "config"), "utf8");
  for (const more of [[], ["--json"]]) {
    const { status, err } = connecting(user.me, "aws", ...WITH_PROFILE, "--yes", ...more);
    assert.equal(status, 1, err);
    assert.match(err, /nothing was made there\. .*Block public access.*Pass --make-public/);
  }
  assert.equal(fs.readFileSync(path.join(user.me, ".git", "config"), "utf8"), before);
  const yes = connecting(user.me, "aws", ...WITH_PROFILE, "--yes", "--make-public");
  assert.match(yes.err, /could not make the bucket/, "both, and only then is one asked for");
});

const recordOf = (paths: Paths) =>
  JSON.parse(fs.readFileSync(`${paths.meDir}.connecting`, "utf8")) as { bucket: string; signIn?: string }[];
const xml = (code: string) => `<Error><Code>${code}</Code><Message>No.</Message></Error>`;

test("a key that something else kept in .env since nntp2 started is not replaced", async () => {
  const { paths, env } = pathsFor();
  const first = { NNTP2_AWS_KEY_ID: OTHER_KEY.keyId, NNTP2_AWS_SECRET: OTHER_KEY.secret };
  fs.writeFileSync(
    path.join(paths.root!, ".env"),
    Object.entries(first)
      .map(([line, value]) => `${line}='${value}'\n`)
      .join(""),
  );
  assert.equal((await connect(paths, AWS)).signIn, "AWS2");
  assert.deepEqual(env(), { ...first, NNTP2_AWS2_KEY_ID: KEY.keyId, NNTP2_AWS2_SECRET: KEY.secret });
  assert.equal((await connect(paths, AWS)).signIn, "AWS2", "the same key is not kept twice");
});

test("a key in the environment that nntp2 started with is used when it is the same, and never replaced", async () => {
  const start = { NNTP2_AWS_KEY_ID: OTHER_KEY.keyId, NNTP2_AWS_SECRET: OTHER_KEY.secret };
  Object.assign(process.env, start);
  const { paths, env } = pathsFor(undefined, start);
  assert.equal((await connect(paths, { ...AWS, ...OTHER_KEY })).signIn, "AWS");
  assert.deepEqual(env(), {}, "nothing is copied to .env");
  assert.equal((await connect(paths, AWS)).signIn, "AWS2");
  assert.deepEqual(env(), { NNTP2_AWS2_KEY_ID: KEY.keyId, NNTP2_AWS2_SECRET: KEY.secret });
  assert.equal(process.env["NNTP2_AWS_KEY_ID"], OTHER_KEY.keyId);
  // One line of the two, even an empty one, wins over the file too.
  const half = pathsFor(undefined, { NNTP2_AWS_SECRET: "" });
  assert.equal((await connect(half.paths, AWS)).signIn, "AWS2");
});

test("Gcore: a key that was there before is never taken for that of a storage whose answer was lost", async () => {
  const { paths, env } = pathsFor();
  await signInSet.run(paths, { name: "GCORE", ...OTHER_KEY });
  hosts.instead.push({ to: "POST api.gcore.com/storage/v4/object_storages", status: 502, body: "", after: true });
  await refused(connect(paths, GCORE), /\(502\).*connect again/);
  assert.equal(hosts.storages.length, 1);
  assert.equal(recordOf(paths)[0]!.signIn, undefined);
  const done = await connect(paths, GCORE);
  assert.equal(done.signIn, "GCORE2");
  assert.equal(hosts.storages.length, 1);
  assert.equal(env()["NNTP2_GCORE_KEY_ID"], OTHER_KEY.keyId);
});

test("only one connection runs at a time, here or in another program", async () => {
  const { paths } = pathsFor();
  const both = await Promise.allSettled([connect(paths, DO), connect(paths, DO)]);
  assert.deepEqual(both.map((one) => one.status).sort(), ["fulfilled", "rejected"]);
  assert.match(String(both.find((one) => one.status === "rejected")!.reason), /connecting an account already/);
  assert.equal(names().length, 1);
  const other = pathsFor().paths;
  // The lock is one of the file, so who holds it makes no difference.
  await holdingLock(`${other.meDir}.connecting.lock`, "", async () => {
    await assert.rejects(connect(other, DO), /connecting an account already/);
  });
  assert.equal(names().length, 1);
});

test("the name of the bucket is written down before the host is asked to make it", async () => {
  for (const [given, making] of [
    [{ ...AWS, confirm: true }, /^PUT s3\.[^/]*\/nntp2-[^/?]*$/],
    [DO, /^PUT ams3\.[^/]*\/nntp2-[^/?]*$/],
    [GCORE, /^POST api\.gcore\.com\/storage\/v4\/object_storages$/],
  ] as const) {
    const { paths } = pathsFor();
    let written: string | undefined;
    hosts.onAsk = (line) => {
      // Nothing may throw here: the stand-in would never answer.
      if (making.test(line))
        written ??= fs.existsSync(`${paths.meDir}.connecting`) ? recordOf(paths)[0]!.bucket : "none";
    };
    const done = await connect(paths, given);
    assert.ok(written !== undefined && done.location!.includes(`/${written}.`), String(making));
  }
});

test("a refusal at each step says what to do, and connecting again goes on with the same bucket", async () => {
  const no = "AccessDenied";
  const amazon = { ...AWS, confirm: true };
  for (const [given, to, status, body, message] of [
    [amazon, "PUT s3.", 403, xml(no), /make the bucket.*needs s3:CreateBucket.*README.*connect again/],
    [amazon, "PUT s3.", 400, xml("TooManyBuckets"), /TooManyBuckets.*connect again/],
    [amazon, "?publicAccessBlock", 403, xml(no), /turn off.*needs s3:PutBucketPublicAccessBlock.*connect again/],
    [amazon, "?policy", 400, xml("MalformedPolicy"), /let anyone read.*MalformedPolicy.*connect again/],
    [amazon, "sts.", 403, xml("InvalidClientTokenId"), /Check the key id and the secret.*Nothing was kept/],
    [DO, "PUT ams3.", 403, xml(no), /make the bucket.*needs full access.*connect again/],
    [DO, "GET ams3.", 403, xml(no), /Check the key id and the secret.*Nothing was kept/],
    [GCORE, "POST api.gcore.com/storage/v4/object_storages", 403, "{}", /make the storage.*may change your storage/],
    [GCORE, "PATCH", 500, '{"message":"no"}', /let anyone read.*no \(500\).*connect again/],
  ] as const) {
    reset();
    clear();
    const { paths } = pathsFor();
    hosts.instead.push({ to, status, body });
    await refused(connect(paths, given), message);
    const [before] = names();
    await connect(paths, given);
    assert.equal(names().length, 1, to);
    if (before !== undefined) assert.equal(names()[0], before);
  }
});

test("a storage at Gcore that is not ready in time is taken again later", async () => {
  const { paths } = pathsFor();
  hosts.neverReady = true;
  await refused(connect(paths, GCORE), /still making the storage.*connect again/);
  hosts.neverReady = false;
  await connect(paths, GCORE);
  assert.deepEqual([hosts.storages.length, hosts.keysMade], [1, 1]);
});

test("at Amazon a name that someone else has is changed for another", async () => {
  const { paths } = pathsFor();
  hosts.instead.push({ to: "PUT s3.", status: 409, body: xml("BucketAlreadyExists") });
  const done = await connect(paths, { ...AWS, confirm: true });
  const asked = hosts.asked.filter((line) => /^PUT [^/]*\/nntp2-[^/?]*$/.test(line));
  assert.equal(new Set(asked).size, 2);
  assert.equal(names().length, 1);
  assert.equal(done.unused, undefined, "that one was never the user's");
});

test("a token that Gcore repeats with a letter written as an escape is taken out too", async () => {
  const { paths } = pathsFor();
  for (const body of [
    '{"message":"bad Recognise-Me\\u0024token"}',
    '{"errors":[{"token":"\\u0052ecognise-Me$token"}]}',
  ]) {
    assert.ok(!body.includes(TOKEN));
    hosts.instead.push({ to: "/iam/clients/me", status: 401, body });
    await refused(connect(paths, GCORE), /\(401\)/);
  }
});

test("what is left of a connection that was finished does not stop the next one", async () => {
  const user = await setUpUser("philLapsley");
  const { paths } = pathsFor(user);
  const done = await connect(paths, DO);
  const left = [{ host: "digitalocean", region: "ams3", bucket: names()[0], signIn: done.signIn }];
  // As when nntp2 is stopped just before it takes the file away.
  const leave = () => fs.writeFileSync(`${paths.meDir}.connecting`, JSON.stringify(left));
  leave();
  await refused(connect(paths, DO), /still moving/);
  assert.equal(fs.existsSync(`${paths.meDir}.connecting`), false);
  await publishProfile(paths.meDir, paths.keyFile);
  await finishMove(paths.meDir, user.identity.publicKey);
  leave();
  const next = await connect(paths, DO);
  assert.equal(names().length, 2);
  assert.ok(next.location!.includes(`/${names()[1]}.`));
  assert.equal(next.unused, undefined);
});
