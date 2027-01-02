/** Sharing a bucket with guests, against stand-ins for Amazon S3 and Backblaze B2. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, mock, test } from "node:test";
// First: it stands in for the network.
import { ADMIN, B2_REGION, FOUND, hosts, namesIn, put, REGION, reset, SHORT } from "./guesthosts.ts";

const { patience } = await import("../src/connect/host.ts");
const { policyFor } = await import("../src/guests/aws.ts");
const { publish, publishProfile } = await import("../src/own/publish.ts");
const { readPlaceCode } = await import("../src/placecode.ts");
const { initRepository } = await import("../src/own/repository.ts");
const { targetFrom } = await import("../src/targets/target.ts");
const { bucketList } = await import("../src/verbs/bucket.ts");
const { memorySet, memoryShow } = await import("../src/verbs/memory.ts");
const { bucketsIn, bucketsText, GUEST_BUCKET, GUEST_BUCKETS, guestChanges } =
  await import("../src/guests/remembered.ts");
const { connectionCreate } = await import("../src/verbs/connection.ts");
const { repositoryConnect } = await import("../src/verbs/connect.ts");
const { feedShow } = await import("../src/verbs/feed.ts");
const { guestCode, guestCreate, guestList, guestRemove, guestStop } = await import("../src/verbs/guest.ts");
const { identityCreate, identitySet, identityShow } = await import("../src/verbs/identity.ts");
const { repositoryJoin } = await import("../src/verbs/join.ts");
const { postCreate } = await import("../src/verbs/post.ts");
const { NotFound, Refused } = await import("../src/verbs/verb.ts");
const { notOnWindows, paste, setUpUser, tempDir } = await import("./helpers.ts");
type Paths = import("../src/verbs/verb.ts").Paths;
type Verb<I, R> = import("../src/verbs/verb.ts").Verb<I, R>;
type GuestCode = import("../src/views.ts").GuestCode;
type Guests = import("../src/views.ts").Guests;
type GuestCommands = import("../src/views.ts").GuestCommands;

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);
const FOLDER = "0123456789abcdef";
const BUCKET = "phils";
const AWS = { host: "aws", bucket: BUCKET, region: REGION, ...ADMIN };
const B2 = { host: "backblaze", bucket: BUCKET, ...ADMIN };
const LINES = { host: "aws", bucket: BUCKET, region: REGION, commands: true, shell: "sh" };

const clear = () => {
  for (const name of Object.keys(process.env).filter((n) => n.startsWith("NNTP2_"))) delete process.env[name];
};
const PATH = process.env["PATH"];
beforeEach(() => {
  clear();
  reset();
  patience.waits = [];
  hosts.buckets.set(BUCKET, { isPublic: true, files: new Map() });
  put(BUCKET, "his.txt", "his own");
});
afterEach(() => {
  clear();
  process.env["PATH"] = PATH;
});

function pathsFor(me?: { me: string; keyFile: string }): Paths {
  const meDir = me?.me ?? path.join(tempDir("ws"), "me");
  return {
    meDir,
    keyFile: me?.keyFile ?? path.join(meDir, "identity.key"),
    connectionsDir: tempDir("connections"),
    root: tempDir("code"),
    startEnv: {},
  };
}
const nobody = pathsFor();
const run = async <I, R>(verb: Verb<I, R>, given: object, paths = nobody): Promise<R> =>
  verb.run(paths, verb.input(given));
const create = async (given: object, paths = nobody) => (await run(guestCreate, given, paths)) as GuestCode;
const list = async (given: object) => ((await run(guestList, given)) as Guests).guests;
const lines = async (verb: unknown, given: object) =>
  ((await run(verb as Verb<unknown, unknown>, { ...LINES, ...given })) as GuestCommands).commands;
/** Refused, with nothing secret in the message. */
const refused = (work: Promise<unknown>, message: RegExp) =>
  assert.rejects(work, (e: Error) => {
    assert.ok(e instanceof Refused, String(e.stack));
    assert.match(e.message, message);
    assert.doesNotMatch(e.message, /recognise-me|guest\/secret/i);
    return true;
  });
const asked = () => hosts.asked.map(({ what }) => what);
const filesIn = (dir: string) =>
  (fs.readdirSync(dir, { recursive: true }) as string[]).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile()); // prettier-ignore

/** Brian, on a computer of his own, who joins with the code and publishes a post. */
async function brianWith(code: string) {
  const paths = pathsFor();
  const joined = await run(repositoryJoin, { code }, paths);
  await identityCreate.run(paths);
  await run(identitySet, { handle: "brianKantor" }, paths);
  await publishProfile(paths.meDir, paths.keyFile);
  await run(postCreate, { text: "From a shared place" }, paths);
  const { state } = await publish(paths.meDir, paths.keyFile);
  assert.deepEqual(state.warnings, []);
  return { paths, joined, key: (await identityShow.run(paths)).publicKey! };
}

for (const [name, GIVEN] of [
  ["Amazon", AWS],
  ["Backblaze", B2],
] as const) {
  // prettier-ignore
  test(`at ${name}, Phil makes a code, Brian publishes with it and is read, and Phil ends it and removes the files`, async () => {
    const { folder, code, address, note } = await create({ ...GIVEN, label: "brian" });
    assert.equal(note, undefined);
    assert.match(folder, /^[0-9a-f]{16}$/);
    const place = readPlaceCode(code);
    assert.deepEqual([place.address, place.prefix, place.by], [address, `guests/${folder}/`, undefined]);

    const brian = await brianWith(code);
    assert.ok(namesIn(BUCKET).every((f) => f === "his.txt" || f.startsWith(`guests/${folder}/${brian.key}/`)));
    const phil = pathsFor(await setUpUser("philLapsley"));
    await run(connectionCreate, { location: address, key: brian.key }, phil);
    assert.match(JSON.stringify(await run(feedShow, {}, phil)), /From a shared place/);

    const made = name === "Amazon" ? { made: "2026-12-31T10:00:00Z" } : {};
    assert.deepEqual(await list(GIVEN), [{ folder, label: "brian", ...made, publicKeys: [brian.key] }]);
    await refused(run(guestRemove, { ...GIVEN, folder, confirm: true }), /still has a key/);
    await refused(create({ ...GIVEN, label: "brian", folder }), /still has a key/);

    const stopped = (await run(guestStop, { ...GIVEN, folder })) as Guests;
    assert.deepEqual(stopped.guests, [{ folder, publicKeys: [brian.key] }]);
    await run(postCreate, { text: "too late" }, brian.paths);
    await assert.rejects(publish(brian.paths.meDir, brian.paths.keyFile), /no longer takes your code/);
    await refused(run(guestStop, { ...GIVEN, folder }), /has no key/);

    // Another code for the same folder changes only his sign-in.
    const again = await create({ ...GIVEN, label: "brian-2", folder });
    assert.equal(again.address, address);
    assert.equal((await run(repositoryJoin, { code: again.code }, brian.paths)).renewed, true);
    await publish(brian.paths.meDir, brian.paths.keyFile);

    await run(guestStop, { ...GIVEN, folder });
    const question = await run(guestRemove, { ...GIVEN, folder });
    assert.ok("question" in question);
    assert.match(question.question, new RegExp(`deletes \\d+ files under guests/${folder}/ in phils, of ${brian.key}\\.`));
    assert.ok(namesIn(BUCKET).length > 1);
    assert.deepEqual(((await run(guestRemove, { ...GIVEN, folder, confirm: true })) as Guests).guests, []);
    assert.deepEqual(namesIn(BUCKET), ["his.txt"]);
    await refused(run(guestRemove, { ...GIVEN, folder }), /there is nothing in/);
    for (const file of filesIn(nobody.root!)) assert.doesNotMatch(fs.readFileSync(file, "latin1"), FOUND);
  });

  test(`at ${name}, no key is made with a wrong sign-in, or for a bucket that is not there or that people cannot read`, async () => {
    await refused(create({ ...GIVEN, label: "brian", secret: "Recognise-Me/wrong" }), /could not sign in to/);
    assert.deepEqual(asked(), []);
    await refused(create({ ...GIVEN, label: "brian", bucket: "nope" }), /there is no bucket called nope/);
    hosts.buckets.get(BUCKET)!.isPublic = false;
    await refused(create({ ...GIVEN, label: "brian" }), /nobody could read .*his\.txt.*There is no code/);
    await refused(create({ ...GIVEN, label: "brian", folder: FOLDER }), /there is nothing in/);
    assert.deepEqual([hosts.users.size, hosts.b2Keys.length], [0, 0]);
    hosts.buckets.get(BUCKET)!.files.clear();
    assert.match((await create({ ...GIVEN, label: "brian" })).note!, /could not check that people can read/);
  });

  test(`at ${name}, the list shows each folder in a few pages, and one public key of two is removed while the code works`, async () => {
    const { folder } = await create({ ...GIVEN, label: "brian" });
    for (const key of [KEY_A, KEY_B]) for (const file of ["profile.txt", "index.json"]) put(BUCKET, `guests/${folder}/${key}/${file}`, "12345"); // prettier-ignore
    put(BUCKET, `guests/${FOLDER}/${KEY_A}/index.json`, "123");
    put(BUCKET, "guests/other/x.txt");
    hosts.page = 1;
    const both = [
      { folder: FOLDER, publicKeys: [KEY_A] },
      { folder, label: "brian", publicKeys: [KEY_A, KEY_B] },
    ].sort((a, b) => (a.folder < b.folder ? -1 : 1));
    const without = (guests: Guests["guests"]) =>
      guests.map((guest) => JSON.parse(JSON.stringify({ ...guest, made: undefined })) as object);
    assert.deepEqual(without(await list(GIVEN)), both);
    assert.deepEqual(
      without(await list({ ...GIVEN, sizes: true })),
      both.map((guest) => ({ ...guest, bytes: guest.folder === folder ? 20 : 3 })),
    );

    await refused(run(guestRemove, { ...GIVEN, folder, key: "c".repeat(64) }), /that public key has no files/);
    for (const key of ["", " ", "x", KEY_A.toUpperCase(), `${KEY_A}/..`, 1]) {
      assert.throws(() => guestRemove.input({ ...GIVEN, folder, key, confirm: true }), Refused, String(key));
    }
    const asks = await run(guestRemove, { ...GIVEN, folder, key: KEY_B });
    assert.match(
      (asks as { question: string }).question,
      /2 files .* Whoever has the code can publish there again\..*guest stop.*--folder/,
    );
    const after = (await run(guestRemove, { ...GIVEN, folder, key: KEY_B, confirm: true })) as Guests;
    assert.deepEqual(after.guests.find((g) => g.folder === folder)!.publicKeys, [KEY_A]);
    assert.deepEqual(
      namesIn(BUCKET).filter((f) => f.includes(KEY_B)),
      [],
    );
    assert.ok(namesIn(BUCKET).includes(`guests/${folder}/${KEY_A}/index.json`));
  });

  test(`at ${name}, a file with a name that leads out of the folder takes nothing else with it`, async () => {
    const wild = [
      `guests/${FOLDER}/../../his.txt`,
      `guests/${FOLDER}/a&b<c>\t +%2e`,
      `guests/${FOLDER}/\u0001/a&b %2e`,
    ];
    for (const file of wild) put(BUCKET, file);
    await run(guestRemove, { ...GIVEN, folder: FOLDER, confirm: true });
    assert.deepEqual(namesIn(BUCKET), ["his.txt"]);
  });
}

test("at Amazon a guest gets a user with one policy for one folder, and a boundary only when it is asked for", async () => {
  const { folder } = await create({ ...AWS, label: "brian" });
  const UserName = `nntp2-guest-${folder}-brian`;
  const isMaking = ({ what }: { what: string }) => /^iam:(Create|Put)/.test(what);
  assert.deepEqual(hosts.asked.filter(isMaking), [
    { what: "iam:CreateUser", given: { Path: `/nntp2-guests/phils/${folder}/`, UserName } },
    {
      what: "iam:PutUserPolicy",
      given: { UserName, PolicyName: "nntp2-guest", PolicyDocument: policyFor(BUCKET, folder) },
    },
    { what: "iam:CreateAccessKey", given: { UserName } },
  ]);
  const all = `guests/${folder}/*`;
  assert.deepEqual(JSON.parse(policyFor(BUCKET, folder)), {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: "s3:ListBucket",
        Resource: "arn:aws:s3:::phils",
        Condition: { StringLike: { "s3:prefix": all } },
      },
      {
        Effect: "Allow",
        Action: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
        Resource: `arn:aws:s3:::phils/${all}`,
      },
    ],
  });
  const boundary = "arn:aws:iam::123456789012:policy/nntp2-guest-boundary";
  const held = await create({ ...AWS, label: "phil", boundary });
  assert.equal(hosts.users.get(`nntp2-guest-${held.folder}-phil`)!.boundary, boundary);
});

test("at Backblaze a guest gets a key for one folder of one bucket, and every version of a file is removed", async () => {
  const { folder } = await create({ ...B2, label: "brian" });
  assert.deepEqual(hosts.asked.find(({ what }) => what === "b2_create_key")!.given, {
    accountId: "acc1",
    keyName: `nntp2-guest-${folder}-brian`,
    capabilities: ["listFiles", "readFiles", "writeFiles", "deleteFiles"],
    bucketIds: ["id-phils"],
    namePrefix: `guests/${folder}/`,
  });
  await refused(create({ ...B2, label: "brian", region: "eu-central-003" }), /is in the region us-west-004/);

  const file = `guests/${FOLDER}/${KEY_A}/index.json`;
  put(BUCKET, file, "older");
  hosts.buckets.get(BUCKET)!.files.get(file)!.unshift({ id: "gone", body: new Uint8Array(), hidden: true });
  const asks = (await run(guestRemove, { ...B2, folder: FOLDER })) as { question: string };
  assert.match(asks.question, /deletes 1 file under/);
  await run(guestRemove, { ...B2, folder: FOLDER, confirm: true });
  assert.ok(!namesIn(BUCKET).includes(file));

  // One that was made in Backblaze's own pages has any name.
  hosts.b2Keys.push({ applicationKeyId: "x", keyName: "mine", capabilities: [], bucketIds: ["id-phils"], namePrefix: `guests/${FOLDER}/` }); // prettier-ignore
  assert.equal((await list(B2)).find((g) => g.folder === FOLDER)!.label, "mine");
  hosts.b2Keys[0] = { ...hosts.b2Keys[0]!, bucketIds: ["id-another"] };
  assert.deepEqual((await list(B2)).map((g) => g.folder), [FOLDER]); // prettier-ignore
});

test("what Amazon refuses is named, and a guest who was half made is taken out again", async () => {
  for (const needs of ["iam:CreateUser", "iam:PutUserPolicy", "iam:CreateAccessKey", "s3:ListBucket"]) {
    hosts.refuses = new Map([[needs, { status: 403, code: "AccessDenied" }]]);
    await refused(create({ ...AWS, label: "brian" }), new RegExp(`It needs ${needs}, as the README says`));
    assert.equal(hosts.users.size, 0, needs);
  }
  // The answer to what makes something can be lost. It is not asked for again.
  hosts.refuses = new Map([["iam:CreateAccessKey", { status: 500, code: "InternalFailure" }]]);
  hosts.asked.length = 0;
  await refused(create({ ...AWS, label: "brian" }), /InternalFailure/);
  assert.equal(asked().filter((what) => what === "iam:CreateAccessKey").length, 1);
  assert.equal(hosts.users.size, 0);
  hosts.refuses.set("iam:DeleteUser", { status: 403, code: "AccessDenied" });
  await refused(create({ ...AWS, label: "brian" }), /The user nntp2-guest-[0-9a-f]+-brian may be left there/);
  hosts.refuses = new Map([["sts:GetCallerIdentity", { status: 403, code: "ExpiredToken" }]]);
  await refused(run(guestList, AWS), /The sign-in has ended\. Sign in again/);

  hosts.refuses = new Map();
  const { folder } = await create({ ...AWS, label: "brian" });
  hosts.refuses = new Map([["s3:ListBucket", { status: 403, code: "AccessDenied" }]]);
  await refused(run(guestStop, { ...AWS, folder }), /^The code for .* has ended\. After that the list/);
  assert.ok(![...hosts.keys.values()].some((key) => key.user?.includes(folder)));
});

/** Puts a stand-in for Amazon's tool first on the path, which notes how it was called. */
function tool(script: string): () => string {
  const bin = tempDir("bin");
  const log = path.join(bin, "log");
  fs.writeFileSync(path.join(bin, "aws"), `#!/bin/sh\nfor a; do echo "[$a]"; done >> '${log}'\n${script}\n`, {
    mode: 0o755,
  });
  process.env["PATH"] = `${bin}:${PATH}`;
  return () => fs.readFileSync(log, "utf8");
}

test(
  "a profile that signs in through the browser works for a guest with its token, and not for a place",
  notOnWindows("the stand-in for the tool is a shell script"),
  async () => {
    // prettier-ignore
    const { keyId, secret, token } = SHORT;
    const given = { host: "aws", bucket: BUCKET, region: REGION, signIn: "aws-profile:phil", label: "brian" };
    process.env["NNTP2_S3_SECRET"] = "x";
    const printed = JSON.stringify({ Version: 1, AccessKeyId: keyId, SecretAccessKey: secret, SessionToken: token });
    const log = tool(`[ -z "$NNTP2_S3_SECRET" ] || exit 1\necho '${printed}'`);
    const paths = pathsFor();
    const { folder } = await create(given, paths);
    assert.equal(log(), ["configure", "export-credentials", "--profile", "phil", "--format", "process"].map((a) => `[${a}]\n`).join("")); // prettier-ignore
    assert.ok(hosts.users.has(`nntp2-guest-${folder}-brian`));
    assert.deepEqual(filesIn(paths.root!), []);
    assert.deepEqual(filesIn(path.dirname(paths.meDir)), []);
    const connect = { host: "aws", region: REGION, signIn: "aws-profile:phil", handle: "philLapsley" };
    await refused(run(repositoryConnect, connect, paths), /the profile phil .* cannot be used/);

    for (const script of [
      `echo 'Recognise-Me signed out' >&2; exit 255`,
      "echo 'Recognise-Me'",
      `echo '{"AccessKeyId":"Recognise-Me"}'`,
      "echo null",
    ]) {
      tool(script);
      await refused(create(given), /gave no key for the profile phil\. Sign in with that tool first/);
    }
    await refused(create({ ...given, signIn: "aws-profile:--debug" }), /a name like that/);
    process.env["PATH"] = tempDir("empty");
    await refused(
      run(guestStop, { host: "aws", bucket: BUCKET, region: REGION, signIn: given.signIn, folder: FOLDER }),
      /aws, is not on this computer\. Install it/,
    );
  },
);

/** What Amazon's tool prints for a profile with this key. */
const prints = (keyId: string, secret: string, token?: string) =>
  `echo '${JSON.stringify({ Version: 1, AccessKeyId: keyId, SecretAccessKey: secret, SessionToken: token })}'`;

test(
  "a profile with a Backblaze key signs in at Backblaze in every verb, and only its name is remembered",
  notOnWindows("the stand-in for the tool is a shell script"),
  async () => {
    const phil = pathsFor(await setUpUser("philLapsley"));
    const signIn = "aws-profile:b2";
    const given = { host: "backblaze", bucket: BUCKET, signIn };
    const log = tool(prints(ADMIN.keyId, ADMIN.secret));
    const found = await run(bucketList, { host: "backblaze", signIn }, phil);
    assert.deepEqual(found.buckets, [{ bucket: BUCKET, region: B2_REGION }]);
    const { folder } = await create({ ...given, label: "brian" }, phil);
    const listed = (await run(guestList, given, phil)) as Guests;
    assert.deepEqual(listed.guests, [{ folder, label: "brian", publicKeys: [] }]);
    put(BUCKET, `guests/${folder}/${KEY_A}/index.txt`);
    await run(guestStop, { ...given, folder }, phil);
    await run(guestRemove, { ...given, folder, confirm: true }, phil);
    assert.deepEqual(namesIn(BUCKET), ["his.txt"]);
    assert.equal(log().match(/\[b2\]/g)?.length, 5);
    assert.equal((await known(phil))[0]?.signIn, signIn);
    assert.doesNotMatch(JSON.stringify(await preferencesOf(phil)), FOUND);
  },
);

test(
  "a profile with a key for the other host is refused with the reason, and Backblaze is not sent one of Amazon",
  notOnWindows("the stand-in for the tool is a shell script"),
  async () => {
    const signIn = "aws-profile:work";
    const b2 = { host: "backblaze", signIn };
    const aws = { host: "aws", signIn };
    const fetched = mock.method(globalThis, "fetch");
    const hosted = () => fetched.mock.calls.map(({ arguments: [to] }) => new URL(to as URL).hostname);
    for (const [script, message] of [
      [prints("AKIAIOSFODNN7EXAMPLE", ADMIN.secret), /profile work .* for Amazon, and not for Backblaze B2\. Nothing/],
      [prints("ASIAIOSFODNN7EXAMPLE", ADMIN.secret, SHORT.token), /for Amazon, and not for Backblaze B2\. Nothing/],
      [prints(SHORT.keyId, SHORT.secret, SHORT.token), /for a short time, and Backblaze B2 needs one that lasts/],
      ["exit 255", /gave no key for the profile work\. Put .* with "aws configure --profile work"/],
    ] as const) {
      tool(script);
      await refused(run(bucketList, b2), message);
      await refused(create({ ...b2, bucket: BUCKET, label: "brian" }), message);
    }
    assert.deepEqual(hosted(), []);

    const hint = /could not sign in to .* does not say which host its key is for/;
    // As Backblaze gives one.
    tool(prints("0012345678901230000000001", "Recognise-Me"));
    await refused(run(bucketList, aws), /It can be one for another host, such as Backblaze B2, and not for Amazon S3/);
    await refused(run(guestList, { ...aws, bucket: BUCKET, region: REGION }), hint);
    assert.ok(hosted().every((name) => name.endsWith(".amazonaws.com")));
    fetched.mock.resetCalls();
    await refused(run(bucketList, b2), /It can be one for another host, such as Amazon S3, and not for Backblaze B2/);
    assert.ok(hosted().every((name) => name.endsWith(".backblazeb2.com")));

    // One that is surely of Amazon, or was pasted, or a host that is not there, has no such hint.
    const bare = (e: Error) => e instanceof Refused && !hint.test(e.message) && !FOUND.test(e.message);
    tool(prints("AKIAIOSFODNN7EXAMPLE", "Recognise-Me"));
    await assert.rejects(run(bucketList, aws), bare);
    await assert.rejects(run(bucketList, { ...aws, signIn: undefined, ...ADMIN, secret: "x" }), bare);
    tool(prints("0012345678901230000000001", "Recognise-Me"));
    fetched.mock.mockImplementation(() => Promise.reject(new Error("no network")));
    mock.timers.enable({ apis: ["setTimeout"] });
    const waiting = Promise.all([aws, b2].map((given) => assert.rejects(run(bucketList, given), bare)));
    const ticks = setInterval(() => mock.timers.tick(60_000), 5);
    await waiting.finally(() => {
      clearInterval(ticks);
      mock.timers.reset();
      fetched.mock.restore();
    });
  },
);

test("the own place is the bucket when none is named, and its owner's line is in the code", async () => {
  const phil = pathsFor();
  const location = `files+https://${BUCKET}.s3.${REGION}.amazonaws.com/`;
  const settings = { endpoint: `https://s3.${REGION}.amazonaws.com`, region: REGION, bucket: BUCKET, signIn: "S3" };
  process.env["NNTP2_S3_KEY_ID"] = ADMIN.keyId;
  process.env["NNTP2_S3_SECRET"] = ADMIN.secret;
  await initRepository(phil.meDir, phil.keyFile, { location }, undefined, targetFrom(settings));
  await identityCreate.run(phil);
  await run(identitySet, { handle: "philLapsley" }, phil);
  await publishProfile(phil.meDir, phil.keyFile);
  const { publicKey } = await identityShow.run(phil);
  const { code } = await create({ host: "aws", ...ADMIN, label: "brian" }, phil);
  const by = `connection: key=${publicKey} type=pull location=${location} handle=philLapsley`;
  assert.equal(readPlaceCode(code).by, by);

  // What is remembered does not stand in for it.
  await knows(phil, "other", "another");
  assert.equal(((await run(guestList, { host: "aws", ...ADMIN }, phil)) as Guests).bucket, BUCKET);

  const brian = await brianWith(code);
  assert.equal(brian.joined.by, by);
  await refused(create({ host: "aws", ...ADMIN, label: "x" }, brian.paths), /someone else shares/);
  await refused(
    create({ ...B2, bucket: undefined, label: "x" }, phil),
    /you do not publish in a bucket at Backblaze B2/,
  );
  await refused(create({ host: "aws", ...ADMIN, label: "x" }, pathsFor(await setUpUser("x"))), /Name the bucket/);

  // The own private key is sent nowhere.
  hosts.asked.length = 0;
  const own = fs.readFileSync(phil.keyFile, "utf8").trim();
  for (const verb of [guestCreate, guestCode] as Verb<unknown, unknown>[]) {
    const more = verb === guestCreate ? { label: "x" } : { folder: FOLDER };
    await refused(run(verb, { host: "aws", keyId: "x", secret: own, ...more }, phil), /your own private key/);
  }
  assert.deepEqual(hosts.asked, []);
});

test("the buckets of an account are listed with their regions, and nothing of the sign-in is in the list", async () => {
  hosts.buckets.set("far", { isPublic: true, files: new Map(), region: "sa-east-1" });
  hosts.buckets.set("third", { isPublic: false, files: new Map() });
  hosts.page = 1;
  assert.deepEqual(await run(bucketList, { host: "aws", ...ADMIN }), {
    who: "the Amazon account 123456789012, as user/phil",
    buckets: [
      { bucket: BUCKET, region: REGION },
      { bucket: "far", region: "sa-east-1" },
      { bucket: "third", region: REGION },
    ],
  });
  assert.deepEqual(asked(), ["sts:GetCallerIdentity", ...Array<string>(3).fill("s3:ListAllMyBuckets")]);
  hosts.page = 1000;
  const found = await run(bucketList, { host: "backblaze", ...ADMIN });
  const names = [BUCKET, "far", "third"];
  assert.deepEqual(
    found.buckets,
    names.map((bucket) => ({ bucket, region: B2_REGION })),
  );
  assert.doesNotMatch(JSON.stringify(found), FOUND);
});

test("a sign-in that may not list buckets gives none, and one that is wrong or broken is refused", async () => {
  const at = { host: "aws", ...ADMIN };
  hosts.refuses.set("s3:ListAllMyBuckets", { status: 403, code: "AccessDenied" });
  assert.deepEqual(await run(bucketList, at), { who: "the Amazon account 123456789012, as user/phil" });
  hosts.refuses.set("s3:ListAllMyBuckets", { status: 400, code: "ExpiredToken" });
  await refused(run(bucketList, at), /Sign in again/);
  for (const host of ["aws", "backblaze"]) {
    await refused(run(bucketList, { host, ...ADMIN, secret: "Recognise-Me/wrong" }), /could not sign in/);
  }
  // A key that is held to one bucket is not asked for the others.
  hosts.asked.length = 0;
  const capabilities = ["writeKeys", "deleteKeys", "listKeys", "listBuckets", "listFiles", "deleteFiles"];
  hosts.says = { allowed: { capabilities, buckets: [{ id: "id-phils", name: BUCKET }], namePrefix: null } };
  const held = await run(bucketList, { host: "backblaze", ...ADMIN });
  assert.deepEqual(held.buckets, [{ bucket: BUCKET, region: B2_REGION }]);
  assert.deepEqual(asked(), ["b2_authorize_account"]);
  // One whose rights the host does not say.
  hosts.says = { allowed: null };
  hosts.refuses.set("b2_list_buckets", { status: 401, code: "unauthorized" });
  assert.deepEqual(await run(bucketList, { host: "backblaze", ...ADMIN }), { who: "the Backblaze account acc1" });
});

test("the list of buckets takes a host and one sign-in, and never the user's own private key", async () => {
  for (const wrong of [
    { host: "gcore", ...ADMIN },
    { host: "aws" },
    { host: "aws", ...ADMIN, bucket: BUCKET },
    { host: "aws", ...ADMIN, signIn: "aws-profile:x" },
    { host: "backblaze", ...ADMIN, signIn: "aws-profile:x" },
    { host: "backblaze", signIn: "Recognise-Me" },
    { host: "aws", signIn: "Recognise-Me" },
  ]) {
    assert.throws(
      () => bucketList.input(wrong),
      (e: Error) => e instanceof Refused && !FOUND.test(e.message),
      JSON.stringify(Object.keys(wrong)),
    );
  }
  const phil = pathsFor(await setUpUser("philLapsley"));
  const own = fs.readFileSync(phil.keyFile, "utf8").trim();
  await refused(run(bucketList, { host: "aws", keyId: "x", secret: own }, phil), /your own private key/);
  assert.deepEqual(hosts.asked, []);
});

test("the remembered buckets read back the same, without what is not well formed, and hold no key", () => {
  const at = { host: "aws", bucket: BUCKET, region: REGION } as const;
  const signIn = "aws-profile:work";
  const asked = "2026-12-30T10:00:00.000Z";
  const brian = { folder: FOLDER, label: "brian", made: "2026-12-29T10:00:00Z" };
  const ended = { folder: "f".repeat(16) };
  const b2 = { host: "backblaze", bucket: BUCKET } as const;
  const both = [
    { at, signIn, asked, guests: [brian, ended] },
    { at: b2, guests: [] },
  ];
  assert.deepEqual(bucketsIn(bucketsText(both)), both);
  // A profile can hold a key for Backblaze too.
  assert.deepEqual(bucketsIn(bucketsText([{ at: b2, signIn, guests: [] }])), [{ at: b2, signIn, guests: [] }]);
  assert.deepEqual(bucketsIn(bucketsText([{ at: b2, signIn: ADMIN.secret, guests: [] }])), [{ at: b2, guests: [] }]);
  // Whatever is handed over with it, and a key in the place of a profile.
  const keys = { ...ADMIN, code: "recognise-me-code" };
  const text = bucketsText([
    { at: { ...at, ...keys }, signIn: ADMIN.secret, guests: [{ ...brian, ...keys }], ...keys },
  ]);
  assert.doesNotMatch(text, FOUND);
  for (const wrong of [null, undefined, "", "x", "1", "{}", "null"])
    assert.deepEqual(bucketsIn(wrong), [], String(wrong));
  const mixed = [
    ...[null, 1, { ...at, host: "gcore" }, { ...at, bucket: "a/b" }, { ...at, region: "x.example.com/" }],
    { host: "aws", bucket: BUCKET },
    { ...at, asked: "yesterday", guests: [null, { folder: "x" }, { ...brian, label: 1 }, { ...brian, made: "x" }, brian, brian] }, // prettier-ignore
    { ...at, guests: [] },
    { ...b2, guests: "x" },
  ];
  assert.deepEqual(bucketsIn(JSON.stringify(mixed)), [
    { at, guests: [brian] },
    { at: b2, guests: [] },
  ]);
});

test("what changed since the host was asked counts each guest once, and a code with no time yet is no change", () => {
  const since = "2026-12-30T10:00:00Z";
  const at = { host: "aws", bucket: BUCKET, region: REGION } as const;
  const [a, b, c, d] = ["a", "b", "c", "d"].map((one) => one.repeat(16)) as [string, string, string, string];
  const guests = [
    { folder: a, label: "a" },
    { folder: b, label: "b" },
    { folder: c, label: "c" },
  ];
  const made = { made: "2026-12-29T10:00:00Z" };
  const now = [{ folder: a }, { folder: b, label: "b-2" }, { folder: d, label: "d" }];
  const all = { since, added: 1, gone: 1, ended: 1, renewed: 1 };
  assert.deepEqual(guestChanges({ at, asked: since, guests }, now), all);
  assert.equal(guestChanges({ at, guests }, now), undefined, "nobody knows what there was");
  assert.equal(guestChanges({ at, asked: since, guests }, guests.map((guest) => ({ ...guest, ...made }))), undefined); // prettier-ignore
});

/** Puts `buckets` at Amazon in the memory of `phil`, as if guests were hosted there. */
const knows = (phil: Paths, ...buckets: string[]) => {
  const all = buckets.map((bucket) => ({ at: { host: "aws", bucket, region: REGION } as const, guests: [] }));
  return run(memorySet, { part: "preferences", value: { look: "dark", [GUEST_BUCKETS]: bucketsText(all) } }, phil);
};
const preferencesOf = async (phil: Paths) =>
  (await memoryShow.run(phil)).memory["preferences"] as Readonly<Record<string, string>>;
const known = async (phil: Paths) => bucketsIn((await preferencesOf(phil))[GUEST_BUCKETS]);

test("with no bucket named, the one remembered at that host is used, and several are refused by name", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  const given = { host: "aws", ...ADMIN };
  await knows(phil, BUCKET);
  const { folder, address } = await create({ ...given, label: "brian" }, phil);
  assert.equal(address, `files+https://${BUCKET}.s3.${REGION}.amazonaws.com/guests/${folder}/`);
  assert.equal(((await run(guestStop, { ...given, folder }, phil)) as Guests).bucket, BUCKET);
  await refused(run(guestList, { host: "backblaze", ...ADMIN }, phil), /Name the bucket for your guests/);
  await knows(phil, "other", BUCKET);
  await refused(run(guestList, given, phil), /2 buckets at Amazon S3: other in eu-west-1, phils in eu-west-1\. Name/);
  // One that is named wins.
  assert.equal(((await run(guestList, { ...given, bucket: BUCKET, region: REGION }, phil)) as Guests).bucket, BUCKET);
  await knows(phil, "other");
  await refused(run(guestList, given, phil), /no bucket called other/);
});

for (const [name, GIVEN] of [
  ["Amazon", AWS],
  ["Backblaze", B2],
] as const) {
  test(`at ${name} the memory follows what the host lists after each verb, and holds no key and no code`, async () => {
    const phil = pathsFor(await setUpUser("philLapsley"));
    await knows(phil, "other");
    put(BUCKET, `guests/${FOLDER}/${KEY_A}/index.json`);
    await run(guestList, GIVEN, phil);
    const [other, here] = await known(phil);
    assert.equal(other!.at.bucket, "other");
    assert.deepEqual(here!.guests, [{ folder: FOLDER }]);
    assert.ok(Date.now() - Date.parse(here!.asked!) < 60_000);

    const { folder, code } = await create({ ...GIVEN, label: "brian" }, phil);
    const after = (await known(phil))[1]!;
    assert.deepEqual(
      after.guests.find((guest) => guest.folder === folder),
      { folder, label: "brian" },
    );
    assert.equal(after.guests.length, 2);
    assert.equal(after.asked, here!.asked, "the host was not asked for the list");
    assert.doesNotMatch(JSON.stringify(await memoryShow.run(phil)), FOUND);
    assert.ok(!JSON.stringify(await memoryShow.run(phil)).includes(code));

    await run(guestStop, { ...GIVEN, folder }, phil);
    assert.deepEqual((await known(phil))[1]!.guests, [{ folder: FOLDER }]);
    await run(guestRemove, { ...GIVEN, folder: FOLDER }, phil);
    assert.equal((await known(phil))[1]!.guests.length, 1, "a question removes nothing");
    await run(guestRemove, { ...GIVEN, folder: FOLDER, confirm: true }, phil);
    assert.deepEqual((await known(phil))[1]!.guests, [], "the bucket stays with no guests");
    assert.equal((await preferencesOf(phil))["look"], "dark");
  });
}

const KEY_ID = "AKIAIOSFODNN7EXAMPLE";
const NO_KEY_ID = /^that looks like a key id of Amazon/;
/** Refused before anything is asked or remembered, with nothing of what was typed in the message. */
async function refusedFirst(verb: unknown, given: object, typed: string, message: RegExp, phil: Paths) {
  const work = (async () => run(verb as Verb<unknown, unknown>, given, phil))();
  await assert.rejects(work, (e: Error) => {
    assert.ok(e instanceof Refused, String(e.stack));
    assert.match(e.message, message);
    assert.ok(!e.message.includes(typed));
    return true;
  });
  assert.deepEqual(hosts.asked, []);
  assert.ok(!JSON.stringify(await memoryShow.run(phil)).includes(typed));
}
const EVERY_VERB = [
  [guestCreate, { label: "brian" }],
  [guestList, {}],
  [guestStop, { folder: FOLDER }],
  [guestRemove, { folder: FOLDER }],
  [guestCode, { folder: FOLDER }],
] as const;

test("a new bucket at Amazon has no capitals in its name, and one that is remembered or the user's own may", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  const NO_CAPITALS = /^the name of a bucket at Amazon has no capitals/;
  for (const [verb, more] of EVERY_VERB) {
    await refusedFirst(verb, { ...AWS, bucket: "Phils", ...more }, "Phils", NO_CAPITALS, phil);
  }
  // A secret can have neither "/" nor "+", and lines to copy ask no host for the name.
  await refusedFirst(guestList, { ...LINES, bucket: "aB3".repeat(13) }, "aB3", NO_CAPITALS, phil);
  hosts.buckets.set("Phils", { isPublic: true, files: new Map() });
  put("Phils", "his.txt", "his own");
  assert.equal(((await run(guestList, { ...B2, bucket: "Phils" }, phil)) as Guests).bucket, "Phils");
  hosts.asked.length = 0;
  await refusedFirst(guestList, { ...AWS, bucket: "Others" }, "Others", NO_CAPITALS, phil);

  await knows(phil, "Phils");
  assert.equal(((await run(guestList, { ...AWS, bucket: "Phils" }, phil)) as Guests).bucket, "Phils");
  const given = { host: "aws", ...ADMIN };
  assert.equal(((await run(guestList, given, phil)) as Guests).bucket, "Phils", "also with no bucket named");

  const own = pathsFor();
  process.env["NNTP2_S3_KEY_ID"] = ADMIN.keyId;
  process.env["NNTP2_S3_SECRET"] = ADMIN.secret;
  const settings = { endpoint: `https://s3.${REGION}.amazonaws.com`, region: REGION, bucket: "Phils", signIn: "S3" };
  const location = "files+https://phils.example.com/";
  await initRepository(own.meDir, own.keyFile, { location }, undefined, targetFrom(settings));
  assert.equal(((await run(guestList, { ...AWS, bucket: "Phils" }, own)) as Guests).bucket, "Phils");
});

test("a key id of Amazon is no name for a new bucket at either host, and one that is remembered stays usable", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  for (const typed of [KEY_ID, KEY_ID.replace("AKIA", "ASIA")]) {
    for (const [verb, more] of EVERY_VERB) {
      for (const given of [AWS, B2])
        await refusedFirst(verb, { ...given, bucket: typed, ...more }, typed, NO_KEY_ID, phil);
    }
    await refusedFirst(guestList, { ...LINES, bucket: typed }, typed, NO_KEY_ID, phil);
  }
  await knows(phil, KEY_ID);
  hosts.buckets.set(KEY_ID, { isPublic: true, files: new Map() });
  assert.equal(((await run(guestList, { ...AWS, bucket: KEY_ID }, phil)) as Guests).bucket, KEY_ID);
});

test("a key id of Amazon is no label for a guest, and another word with capitals is", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  for (const typed of [KEY_ID, KEY_ID.replace("AKIA", "ASIA")]) {
    for (const given of [AWS, B2, LINES]) {
      await refusedFirst(guestCreate, { ...given, label: typed }, typed, NO_KEY_ID, phil);
    }
  }
  for (const label of ["Brian", "AKIA", KEY_ID.slice(0, -1), `${KEY_ID}X`, KEY_ID.toLowerCase()]) {
    assert.equal(guestCreate.input({ ...AWS, label }).label, label);
  }
});

test("a pasted key of Amazon is refused at Backblaze in every verb, and nothing is sent", async () => {
  const fetched = mock.method(globalThis, "fetch");
  const message = /^that is a key for Amazon, and not for Backblaze B2\. Nothing was sent to Backblaze\. Paste/;
  const verbs = [
    [bucketList, {}],
    [guestCreate, { bucket: BUCKET, label: "brian" }],
    [guestList, { bucket: BUCKET }],
    [guestStop, { bucket: BUCKET, folder: FOLDER }],
    [guestRemove, { bucket: BUCKET, folder: FOLDER, confirm: true }],
    [guestCode, { bucket: BUCKET, folder: FOLDER }],
  ] as unknown as [Verb<unknown, unknown>, object][];
  try {
    for (const keyId of [KEY_ID, KEY_ID.replace("AKIA", "ASIA")]) {
      for (const [verb, more] of verbs) {
        await refused(run(verb, { host: "backblaze", ...ADMIN, keyId, ...more }), message);
      }
    }
    assert.equal(fetched.mock.callCount(), 0);
    // At Amazon it is tried.
    await refused(run(bucketList, { host: "aws", ...ADMIN, keyId: KEY_ID }), /could not sign in to Amazon/);
    assert.ok(fetched.mock.callCount() > 0);
  } finally {
    fetched.mock.restore();
  }
});

test("a memory with the one bucket of before gives a list of it, and the first write puts the list in its place", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  const old = { host: "aws", bucket: BUCKET, region: REGION, signIn: "aws-profile:work" };
  const { signIn, ...at } = old;
  assert.deepEqual(bucketsIn(undefined, JSON.stringify(old)), [{ at, signIn, guests: [] }]);
  await run(memorySet, { part: "preferences", value: { [GUEST_BUCKET]: JSON.stringify(old) } }, phil);
  const given = { host: "aws", commands: true, shell: "sh" };
  await run(guestList, given, phil);
  const preferences = await preferencesOf(phil);
  assert.deepEqual(Object.keys(preferences), [GUEST_BUCKETS]);
  assert.deepEqual(await known(phil), [{ at, signIn, guests: [] }], "lines to copy change nothing that is known");
  assert.deepEqual(hosts.asked, []);
  await run(guestList, { ...given, bucket: "new", region: REGION }, phil);
  assert.deepEqual(
    (await known(phil)).map((one) => one.at.bucket),
    [BUCKET, "new"],
  );
});

test("a memory that cannot be written stops no verb of guest, and the result says so", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  const { publicKey } = await identityShow.run(phil);
  const file = path.join(phil.meDir, publicKey!, "private-memory.txt");
  fs.writeFileSync(file, "not a memory");
  const made = await create({ ...AWS, label: "brian" }, phil);
  assert.match(made.memoryProblem!, /^Your private memory cannot be used/);
  assert.match(made.code, /^nntp2-place-1\./);
  assert.equal(fs.readFileSync(file, "utf8"), "not a memory");
});

/** The words of each line for Amazon's tool, as `sh` gives them to it. */
function called(commands: readonly string[], users = "USER", held = "0"): string[][] {
  const bin = tempDir("bin");
  const log = path.join(bin, "log");
  // What a line finds for the next is on standard output.
  const script = `#!/bin/sh\nfor a; do printf '%s\\0' "$a"; done >> '${log}'; printf '\\n\\0' >> '${log}'
case "$*" in *'length(Users)'*) echo ${held};; *list-users*--query*) echo ${users};; *list-access-keys*) echo KEY;; esac\n`;
  fs.writeFileSync(path.join(bin, "aws"), script, { mode: 0o755 });
  const before = process.env["PATH"];
  process.env["PATH"] = `${bin}:${before}`;
  const { status, stderr } = paste(commands.join("\n"), bin);
  process.env["PATH"] = before;
  assert.equal(status, 0, stderr);
  return fs.readFileSync(log, "utf8").split("\n\0").slice(0, -1).map((line) => line.split("\0").slice(0, -1)); // prettier-ignore
}
/** A call of Amazon's tool as the request that it makes. */
function requestOf([service, action, ...words]: string[]) {
  const camel = (name: string) => name.replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase());
  const pairs = Array.from({ length: words.length / 2 }, (_, i) => [words[2 * i]!, words[2 * i + 1]!] as const);
  const own = pairs.filter(([name]) => name !== "--query" && name !== "--output");
  return {
    what: `${service}:${camel(action!)}`,
    given: Object.fromEntries(own.map(([name, value]) => [camel(name.slice(2)), value])),
  };
}

test(
  "the lines to copy ask Amazon for the same as nntp2 does, and nobody is asked for them",
  notOnWindows("the lines are for sh"),
  async () => {
    // prettier-ignore
    const boundary = "arn:aws:iam::123456789012:policy/a@b=c,d";
    const made = (await run(guestCreate, { ...LINES, label: "brian", boundary })) as GuestCommands;
    const stops = await lines(guestStop, { folder: FOLDER });
    const removes = await lines(guestRemove, { folder: FOLDER, confirm: true });
    const taken = await lines(guestRemove, { folder: FOLDER, key: KEY_B, confirm: true });
    const again = await lines(guestCreate, { folder: FOLDER, label: "brian" });
    const sized = await lines(guestList, { sizes: true });
    const lists = await lines(guestList, {});
    assert.deepEqual([hosts.asked, hosts.users.size], [[], 0]);
    const question = (await run(guestRemove, { ...LINES, folder: FOLDER })) as { question: string };
    assert.match(
      question.question,
      /The commands delete every file under guests\/0123456789abcdef\/.*still has a key, they delete nothing/,
    );
    // Whoever pastes them runs them all.
    for (const held of ["1", "''", "0; echo 3"]) {
      assert.ok(!called(removes, "", held).some(([, action]) => action === "rm"), held);
      assert.ok(!called(again, "", held).some(([, action]) => action === "create-user"), held);
    }
    const ended = called(stops, "'USER\tOTHER'").filter(
      ([, action]) => action === "delete-user" || action === "delete-access-key",
    );
    assert.deepEqual(
      ended.map((words) => words[3]),
      ["USER", "USER", "OTHER", "OTHER"],
    );
    assert.equal(called(stops, "''").length, 3);

    /** What nntp2 itself asks for, without the lists of files. */
    const asks = async (work: () => Promise<unknown>) => {
      hosts.asked.length = 0;
      await work();
      return hosts.asked.filter(({ what }) => !what.startsWith("s3:"));
    };
    const swap = (text: string, pairs: Record<string, string>) =>
      JSON.parse(Object.entries(pairs).reduce((all, [from, to]) => all.replaceAll(from, to), text)) as unknown;
    const { folder } = made;
    let other = "";
    const own = await asks(async () => (other = (await create({ ...AWS, label: "brian", boundary })).folder));
    assert.deepEqual(called(made.commands).map(requestOf), swap(JSON.stringify(own), { [other]: folder! }));
    const [id] = [...hosts.keys].find(([, key]) => key.user?.includes(other))!;
    const names = { [`nntp2-guest-${other}-brian`]: "USER", [id]: "KEY", [other]: FOLDER };
    // It finds the user twice: to say that there is none, and to end it. What comes after is the new list.
    const stop = (await asks(() => run(guestStop, { ...AWS, folder: other }))).slice(0, 7);
    // The lines list them again at the end.
    stop.push(stop[1]!);
    assert.deepEqual(stop.splice(1, 1), [stop[1]]);
    assert.deepEqual(called(stops).map(requestOf), swap(JSON.stringify(stop), names));

    const before = { what: "iam:ListUsers", given: { PathPrefix: `/nntp2-guests/phils/${FOLDER}/` } };
    assert.deepEqual(requestOf(called(again)[1]!), before);
    assert.deepEqual(requestOf(called(removes)[1]!), before);
    const rm = (of: string) => ["s3", "rm", `s3://phils/guests/${FOLDER}/${of}`, "--recursive", "--region", REGION];
    assert.deepEqual(called(removes)[2], rm(""));
    assert.deepEqual(called(taken)[2], rm(`${KEY_B}/`));
    assert.ok(called(sized)[2]!.includes("guests/") && !called(sized)[2]!.includes("--delimiter"));
    assert.ok(called(lists)[2]!.includes("--delimiter"));

    // zsh runs a pasted comment as a command, so nothing in one may mean anything to it.
    const shells = [made.commands, stops, removes, taken, again, sized, lists, await lines(guestCreate, { shell: "powershell", label: "b" })]; // prettier-ignore
    for (const line of shells.flat().filter((l) => l.startsWith("#"))) assert.match(line, /^# [\w ,.:-]+$/);
  },
);

test("for Windows PowerShell each word is quoted as it reads them, and the first line says what it may do to the policy", async () => {
  const commands = await lines(guestCreate, { shell: "powershell", label: "brian" });
  assert.match(commands[0]!, /CloudShell/);
  const policy = commands.find((line) => line.includes("put-user-policy"))!;
  const [, folder] = /nntp2-guest-([0-9a-f]{16})/.exec(policy)!;
  assert.equal(/--policy-document '(.*)'$/.exec(policy)![1]!.replaceAll("''", "'"), policyFor(BUCKET, folder!));
  const [found, used] = (await lines(guestStop, { shell: "powershell", folder: FOLDER })).filter((l) =>
    l.includes("nntp2_user"),
  );
  assert.match(
    found!,
    /^foreach \(\$nntp2_user in -split "\$\(aws iam list-users .*--query 'Users\[\]\.UserName' --output text\)"\) \{$/,
  );
  assert.match(used!, /--user-name "\$nntp2_user"/);
});

test("guest code makes a code that works from a key made by hand, and none from a key that lists too little or too much", async () => {
  for (const GIVEN of [AWS, B2]) {
    const { folder, code } = await create({ ...GIVEN, label: "brian" });
    const { keyId, secret } = readPlaceCode(code);
    const given = {
      host: GIVEN.host,
      bucket: BUCKET,
      region: GIVEN === AWS ? REGION : B2_REGION,
      folder,
      keyId,
      secret,
    };
    const made = await run(guestCode, given);
    assert.deepEqual(readPlaceCode(made.code), readPlaceCode(code));
    assert.match(made.note!, /could not check/);
    await refused(
      run(guestCode, { ...given, folder: FOLDER }),
      /could not list guests\/0123456789abcdef\/.*There is no code/,
    );
    await refused(run(guestCode, { ...given, ...ADMIN }), /may do more than publish/);
    await brianWith(made.code);
    assert.equal((await run(guestCode, given)).note, undefined);
    hosts.buckets.get(BUCKET)!.isPublic = false;
    await refused(run(guestCode, given), /nobody could read/);
    hosts.buckets.get(BUCKET)!.isPublic = true;
  }
});

test("what is wrong in the input is refused before anyone is asked, and is not repeated", () => {
  const all = [guestCreate, guestList, guestStop, guestRemove, guestCode] as Verb<unknown, unknown>[];
  const own = new Map<unknown, object>([[guestCreate, { label: "brian" }], [guestList, {}]]); // prettier-ignore
  for (const verb of all) {
    const more = own.get(verb) ?? { folder: FOLDER };
    verb.input({ ...AWS, ...more });
    for (const wrong of [
      { host: "gcore" },
      { bucket: "a/b" },
      { bucket: "a*" },
      { region: "x.example.com/" },
      { region: undefined },
      { bucket: undefined },
      { keyId: undefined },
      { secret: "Recognise-Me x" },
      { extra: 1 },
      { shell: "sh" },
      { signIn: "Recognise-Me" },
      { signIn: "aws-profile:x" },
      { commands: true },
      ...("folder" in more ? [{ folder: "guests/../x" }, { folder: "" }, { folder: undefined }] : []),
    ]) {
      assert.throws(
        () => verb.input({ ...AWS, ...more, ...wrong }),
        (e: Error) => e instanceof Refused && !FOUND.test(e.message),
        `${verb.action} ${JSON.stringify(wrong)}`,
      );
    }
  }
  for (const label of ["", "-x", "a b", "a_b", "a'b", "x".repeat(33)]) {
    assert.throws(() => guestCreate.input({ ...AWS, label }), Refused, label);
  }
  assert.throws(() => guestCreate.input({ ...AWS, label: "x", boundary: "x" }), Refused);
  assert.throws(
    () => guestCreate.input({ host: "backblaze", bucket: "phils", commands: true, label: "x" }),
    /for aws alone/,
  );
  assert.equal(guestStop.input({ ...AWS, folder: `guests/${FOLDER}/` }).folder, FOLDER);
  assert.ok(new NotFound("x") instanceof Refused);
});

/** Loaded before the command: Amazon knows the key and lists one folder with one file. Nothing reaches a real one. */
const ANSWERS =
  "data:text/javascript," +
  encodeURIComponent(`globalThis.fetch = async (to, init) => new Response(
    String(to).includes("/?max-buckets") ? "<ListAllMyBucketsResult><Bucket><Name>phils</Name><BucketRegion>eu-west-1</BucketRegion></Bucket></ListAllMyBucketsResult>"
    : String(to).includes("sts.") ? "<Account>123456789012</Account>"
    : String(to).includes("iam.") ? "<Users></Users>"
    : String(to).includes("?delete") ? "<DeleteResult></DeleteResult>"
    : String(to).includes("prefix=guests%2F${FOLDER}") ? "<ListBucketResult><Contents><Key>guests/${FOLDER}/x.txt</Key><Size>1</Size></Contents></ListBucketResult>"
    : "<ListBucketResult></ListBucketResult>");`);

test("the commands ask for the key on standard input alone, and delete only after a yes", () => {
  const nntp2 = (input: string, ...args: string[]) =>
    command(input, "guest", ...args, "--bucket", BUCKET, "--region", REGION);
  const command = (input: string, ...args: string[]) => {
    const me = path.join(tempDir("ws"), "me");
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ["--import", ANSWERS, path.join(import.meta.dirname, "..", "src", "cli.ts"), ...args],
      {
        env: { ...process.env, NNTP2_ME_DIR: me, NNTP2_KEY_FILE: path.join(me, "identity.key") },
        input,
        encoding: "utf8",
      },
    );
    assert.doesNotMatch(stdout + stderr, FOUND);
    return { status, out: stdout, err: stderr };
  };
  const key = `${ADMIN.keyId}\n${ADMIN.secret}\n`;
  assert.match(nntp2("", "list", "aws").err, /nothing was given for: Key id/);
  const none = nntp2(key, "list", "aws");
  assert.deepEqual([none.status, /There are no guests/.test(none.out)], [0, true], none.err);
  const buckets = command(key, "bucket", "list", "aws");
  assert.deepEqual([buckets.status, buckets.out.split("\n")[1]], [0, "phils  eu-west-1"], buckets.err);
  const unasked = nntp2(key, "remove", "aws", FOLDER);
  assert.equal(unasked.status, 1);
  assert.match(unasked.err, /nothing was deleted\. This deletes 1 file .*Pass --yes/);
  const removed = nntp2(key, "remove", "aws", FOLDER, "--yes");
  assert.deepEqual([removed.status, /^Deleted\./.test(removed.out)], [0, true], removed.err);
  const copied = nntp2("", "create", "aws", "brian", "--commands", "--shell", "sh");
  assert.equal(copied.status, 0, copied.err);
  assert.match(copied.out, /^# Shows [^]*\naws iam create-access-key --user-name nntp2-guest-[0-9a-f]{16}-brian\n$/);
  assert.match(copied.err, /nntp2 guest code aws [0-9a-f]{16} --bucket phils --region eu-west-1/);
  assert.equal(nntp2(key, "stop", "aws", "nope").status, 2);
});

test("a key that reaches the other guests is refused, also when it was made for every folder", async () => {
  const UserName = "wide";
  const policyOf = (start: string) => policyFor(BUCKET, FOLDER).replaceAll(`guests/${FOLDER}/*`, start);
  hosts.keys.set("WIDE", { secret: "wide", user: UserName });
  hosts.users.set(UserName, { path: "/", boundary: null, policy: policyOf("guests/*") });
  const wide = { keyId: "WIDE", secret: "wide", folder: FOLDER };
  await refused(run(guestCode, { ...AWS, ...wide }), /it can list the folders of every guest.*There is no code/);
  hosts.users.get(UserName)!.policy = policyOf(`guests/${FOLDER}/*`);
  await run(guestCode, { ...AWS, ...wide });

  const key = { applicationKeyId: "WIDE", keyName: "mine", capabilities: ["listFiles", "writeFiles"], bucketIds: ["id-phils"], namePrefix: `guests/${FOLDER}/` }; // prettier-ignore
  hosts.keys.set("WIDE", { secret: "wide" });
  for (const [change, message] of [
    [{ namePrefix: "guests/" }, /not held to the file name prefix/],
    [{ namePrefix: `guests/${FOLDER}` }, /not held to the file name prefix/],
    [{ bucketIds: ["id-phils", "id-other"] }, /not held to the bucket phils alone/],
    [{ capabilities: ["listFiles", "writeKeys"] }, /may also do this: writeKeys/],
  ] as const) {
    hosts.b2Keys = [{ ...key, ...change }];
    await refused(run(guestCode, { ...B2, ...wide }), message);
  }
  // When Backblaze does not say, what the key can list does.
  hosts.says = { allowed: undefined };
  hosts.b2Keys = [{ ...key, namePrefix: "guests/" }];
  await refused(run(guestCode, { ...B2, ...wide }), /list the folders of every guest/);
  hosts.says = {};
  hosts.b2Keys = [{ ...key, capabilities: ["writeFiles", "writeBucketEncryption"] }];
  assert.match(
    (await run(guestCode, { ...B2, ...wide })).note!,
    /may also change settings of the bucket: writeBucketEnc/,
  );
});

test("a file of a guest that nobody can read stops no new guest", async () => {
  const file = `guests/${FOLDER}/a`;
  put(BUCKET, file);
  hosts.unread.add(file);
  for (const GIVEN of [AWS, B2]) assert.equal((await create({ ...GIVEN, label: "brian" })).note, undefined);
  // Nor one of two, when there is nothing of the owner.
  hosts.buckets.get(BUCKET)!.files.delete("his.txt");
  put(BUCKET, `guests/${FOLDER}/b`, "longer");
  await create({ ...AWS, label: "brian" });
  hosts.unread.add(`guests/${FOLDER}/b`);
  await refused(create({ ...AWS, label: "brian" }), /nobody could read/);
});

test("Backblaze is trusted with no address but its own, and a key that lacks a right goes no further", async () => {
  for (const says of [
    { apiUrl: "https://api.example.com" },
    { apiUrl: "http://api004.backblazeb2.com" },
    { downloadUrl: "https://f004.backblazeb2.com.example.com" },
    { s3ApiUrl: "https://s3.example.com" },
  ]) {
    hosts.says = says;
    hosts.asked.length = 0;
    await refused(create({ ...B2, label: "brian" }), /that is not what Backblaze answers/);
    assert.deepEqual(asked(), ["b2_authorize_account"], JSON.stringify(says));
  }
  hosts.says = { allowed: { capabilities: ["listBuckets", "listFiles", "listKeys", "writeKeys"] } };
  hosts.asked.length = 0;
  await refused(create({ ...B2, label: "brian" }), /may not do all that this needs: deleteKeys, deleteFiles/);
  assert.deepEqual(asked(), ["b2_authorize_account"]);
});

test("no key is left when its answer is lost, or when no code can hold it", async () => {
  hosts.lost.add("b2_create_key");
  await refused(create({ ...B2, label: "brian" }), /internal_error/);
  assert.equal(asked().filter((what) => what === "b2_create_key").length, 1);
  assert.deepEqual(hosts.b2Keys, []);
  hosts.lost.clear();
  hosts.secret = "guest/secret'";
  for (const GIVEN of [AWS, B2]) await refused(create({ ...GIVEN, label: "brian" }), /"secret" in this code/);
  assert.deepEqual([hosts.users.size, hosts.b2Keys], [0, []]);
});

test("files that Amazon did not delete are not said to be gone, and the others go", async () => {
  const [kept, gone] = [`guests/${FOLDER}/a`, `guests/${FOLDER}/b`];
  for (const file of [kept, gone]) put(BUCKET, file);
  hosts.keeps.add(kept);
  await refused(
    run(guestRemove, { ...AWS, folder: FOLDER, confirm: true }),
    /could not delete all of the files: InternalError/,
  );
  assert.deepEqual(namesIn(BUCKET), [kept, "his.txt"]);
  hosts.keeps.clear();
  // A name that fits neither the body nor an address.
  const wild = `guests/${FOLDER}/\u0001/../../../his.txt`;
  put(BUCKET, wild);
  await refused(
    run(guestRemove, { ...AWS, folder: FOLDER, confirm: true }),
    /could not delete 1 of the files.*The others are deleted/,
  );
  assert.deepEqual(namesIn(BUCKET), [wild, "his.txt"]);
});

test("an answer that is no list is a refusal, and no route gives a sign-in back", async () => {
  const { handleApi } = await import("../app/api.ts");
  const { running } = await import("./helpers.ts");
  const call = async (action: string, given: object) => {
    let status = 0;
    let text = "";
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(given))]), {
      method: "POST",
      url: `/api/${action.includes("/") ? action : `guest/${action}`}`,
      headers: {},
    });
    const res = {
      writeHead: (code: number) => ((status = code), res),
      setHeader: () => res,
      end: (body: string) => void (text = String(body)),
    };
    await handleApi(req as never, res as never, nobody, running({ root: nobody.root! }));
    assert.doesNotMatch(text, FOUND, action);
    return { status, text, value: JSON.parse(text) as Record<string, string> };
  };
  for (const GIVEN of [AWS, B2]) {
    const { host, keyId: id, secret: its } = GIVEN;
    const listed = await call("bucket/list", { host, keyId: id, secret: its });
    assert.equal(listed.status, 200, listed.text);
    assert.match(listed.text, /"bucket":"phils"/);
    assert.equal((await call("bucket/list", { host, keyId: id, secret: "Recognise-Me/wrong" })).status, 400);
    const made = await call("create", { ...GIVEN, label: "brian" });
    assert.equal(made.status, 200, made.text);
    const { folder, code } = made.value as { folder: string; code: string };
    const { keyId, secret } = readPlaceCode(code);
    assert.equal((await call("code", { ...GIVEN, folder, keyId, secret })).status, 200);
    for (const action of ["list", "stop"]) {
      const { status, text } = await call(action, action === "list" ? GIVEN : { ...GIVEN, folder });
      assert.equal(status, 200, text);
      assert.ok(!text.includes(secret) && !text.includes(keyId) && !text.includes("nntp2-place"));
    }
    // Backblaze repeats what it was sent.
    for (const action of ["create", "list", "stop", "remove", "code"]) {
      const more = action === "create" ? { label: "x" } : action === "list" ? {} : { folder };
      assert.equal((await call(action, { ...GIVEN, ...more, secret: "Recognise-Me/wrong" })).status, 400);
    }
  }
  const before = globalThis.fetch;
  const page = (to: URL | string, init?: RequestInit) =>
    String(to).includes("s3.") ? Promise.resolve(new Response("<html>Sign in</html>")) : before(to, init);
  globalThis.fetch = page as typeof fetch;
  try {
    const { status, text } = await call("list", AWS);
    assert.deepEqual([status, /that is not a list from S3/.test(text)], [400, true], text);
  } finally {
    globalThis.fetch = before;
  }
});
