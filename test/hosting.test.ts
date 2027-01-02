/** Setting up hosting for guests at Backblaze, against the stand-in for it. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, mock, test } from "node:test";
// First: it stands in for the network.
import { ADMIN, FOUND, hosts, KEPT, keptText, put, reset, SHORT, SIX } from "./guesthosts.ts";

const { patience } = await import("../src/connect/host.ts");
const { LEFT_AT_BACKBLAZE, OWN_BUCKET } = await import("../src/guests/hosts.ts");
const { guestCreate, guestList } = await import("../src/verbs/guest.ts");
const { hostingCreate, hostingRemove, hostingShow } = await import("../src/verbs/hosting.ts");
const { Refused } = await import("../src/verbs/verb.ts");
const { notOnWindows, setUpUser, tempDir } = await import("./helpers.ts");
type Paths = import("../src/verbs/verb.ts").Paths;
type Verb<I, R> = import("../src/verbs/verb.ts").Verb<I, R>;
type Hosting = import("../src/views.ts").Hosting;
type GuestCode = import("../src/views.ts").GuestCode;
type Guests = import("../src/views.ts").Guests;

const root = path.join(import.meta.dirname, "..");

// The waits before Backblaze is asked again are over at once. Every other time is as it was, such as how long git may take.
const later = globalThis.setTimeout;
mock.method(globalThis, "setTimeout", (work: () => void, ms = 0) =>
  later(work, [500, 2000, 5000].includes(ms) ? 0 : ms),
);

const HOST = { host: "backblaze" };
const MASTER = { ...HOST, ...ADMIN };
/** A bucket as nntp2 names them. */
const own = (digit: string) => `nntp2-guests-${digit.repeat(12)}`;

beforeEach(() => {
  reset();
  patience.waits = [];
  hosts.hostingKeys = [];
  hosts.keys.delete(KEPT.keyId);
});

/** Somebody with nothing set up. The folder is not there yet. */
function pathsFor(me?: { me: string; keyFile: string }): Paths & { hostingDir: string } {
  const home = tempDir("home");
  const meDir = me?.me ?? path.join(tempDir("ws"), "me");
  return {
    meDir,
    keyFile: me?.keyFile ?? path.join(meDir, "identity.key"),
    connectionsDir: tempDir("connections"),
    hostingDir: path.join(home, ".nntp2"),
    root: tempDir("code"),
    startEnv: {},
  };
}
const run = async <I, R>(verb: Verb<I, R>, given: object, paths: Paths): Promise<R> =>
  verb.run(paths, verb.input(given));
const create = (paths: Paths, given: object = {}) => run(hostingCreate, { ...MASTER, ...given }, paths);
const remove = (paths: Paths, given: object = {}) => run(hostingRemove, { ...HOST, ...given }, paths);
const list = (paths: Paths) => run(guestList, HOST, paths) as Promise<Guests>;
const fileOf = ({ hostingDir }: { hostingDir: string }) => path.join(hostingDir, "backblaze.json");
const keptIn = (paths: { hostingDir: string }) =>
  JSON.parse(fs.readFileSync(fileOf(paths), "utf8")) as Record<string, string>;
/** As if the key were made an hour ago. */
const age = (paths: { hostingDir: string }) => {
  const made = new Date(Date.now() - 3_600_000).toISOString();
  fs.writeFileSync(fileOf(paths), JSON.stringify({ ...keptIn(paths), made }));
};
const count = (action: string) => hosts.asked.filter(({ what }) => what === action).length;
const buckets = () => [...hosts.buckets.keys()];
/** Refused, with nothing of either key in the message, nor in what led to it. */
const refused = (work: Promise<unknown>, message: RegExp) =>
  assert.rejects(work, (e: Error) => {
    assert.ok(e instanceof Refused, String(e.stack));
    assert.match(e.message, message);
    for (let one: unknown = e; one instanceof Error; one = one.cause) assert.doesNotMatch(one.message, FOUND);
    return true;
  });

test("in an empty account it makes one public bucket, and one key with six rights that it keeps", async () => {
  const phil = pathsFor();
  const made = await create(phil);
  const [bucket] = buckets();
  assert.match(bucket!, OWN_BUCKET);
  assert.deepEqual(hosts.asked.find(({ what }) => what === "b2_create_bucket")!.given, {
    accountId: "acc1",
    bucketName: bucket,
    bucketType: "allPublic",
    lifecycleRules: [
      { fileNamePrefix: "", daysFromHidingToDeleting: 1, daysFromStartingToCancelingUnfinishedLargeFiles: 1 },
    ],
  });
  const { keyName, ...key } = hosts.asked.find(({ what }) => what === "b2_create_key")!.given as { keyName: string };
  assert.deepEqual(key, { accountId: "acc1", capabilities: SIX });
  assert.match(keyName, /^nntp2-hosting-[0-9a-f]{8}$/);
  const setUp = {
    host: "backblaze",
    bucket,
    address: `https://f004.backblazeb2.com/file/${bucket}/`,
    keyName,
    file: fileOf(phil),
  };
  assert.deepEqual(made, { setUp });
  assert.deepEqual([buckets().length, hosts.hostingKeys.length], [1, 1]);

  hosts.asked.length = 0;
  assert.deepEqual(await run(hostingShow, HOST, phil), { setUp });
  assert.deepEqual(hosts.asked, []);
  assert.deepEqual(await run(hostingShow, HOST, pathsFor()), {});
  // And a guest needs nothing more.
  const { address, folder } = (await run(guestCreate, { ...HOST, label: "brian" }, phil)) as GuestCode;
  assert.equal(address, `files+${setUp.address}guests/${folder}/`);
});

test("a bucket of nntp2's that is there is used, with its guests, and no other is touched", async () => {
  hosts.buckets.set("phils", { isPublic: false, files: new Map() });
  for (const digit of ["3", "1", "2"]) hosts.buckets.set(own(digit), { isPublic: false, files: new Map() });
  const folder = "0123456789abcdef";
  const phil = pathsFor();
  // With no guest in any, the first by name.
  const first = await create(phil);
  assert.equal(first.setUp!.bucket, own("1"));
  assert.match(first.note!, /was private, and is public again/);

  const key = { applicationKeyId: "x", keyName: `nntp2-guest-${folder}-brian`, capabilities: [], namePrefix: `guests/${folder}/` }; // prettier-ignore
  hosts.b2Keys = [{ ...key, bucketIds: [`id-${own("2")}`] }];
  const second = await create(pathsFor());
  assert.equal(second.setUp!.bucket, own("2"));
  assert.deepEqual(
    [...hosts.buckets].map(([name, { isPublic }]) => [name, isPublic]),
    [
      ["phils", false],
      [own("3"), false],
      [own("1"), true],
      [own("2"), true],
    ],
  );
  assert.equal(count("b2_create_bucket"), 0);
  assert.ok(hosts.asked.filter(({ what }) => what === "b2_update_bucket").every(({ given }) => !("lifecycleRules" in (given as object)))); // prettier-ignore
});

test("a guest of before is found again by a sign-in made anew", async () => {
  const phil = pathsFor();
  await create(phil);
  const { folder } = (await run(guestCreate, { ...HOST, label: "brian" }, phil)) as GuestCode;
  const elsewhere = pathsFor();
  // The key of the first computer is named, and not deleted.
  assert.match((await create(elsewhere)).note!, new RegExp(`more keys .*: ${keptIn(phil)["name"]}\\. `));
  assert.equal(hosts.hostingKeys.length, 2);
  assert.deepEqual((await list(elsewhere)).guests, [{ folder, label: "brian", publicKeys: [] }]);
  assert.equal(buckets().length, 1);
});

test("a name that is taken and an answer that is lost end with one bucket", async () => {
  hosts.taken = 2;
  await create(pathsFor());
  assert.deepEqual([buckets().length, count("b2_create_bucket")], [1, 3]);

  reset();
  hosts.taken = 3;
  await refused(create(pathsFor()), /duplicate_bucket_name/);
  assert.deepEqual([buckets().length, count("b2_create_bucket"), count("b2_create_key")], [0, 3, 0]);

  reset();
  hosts.lost.add("b2_create_bucket");
  const { setUp } = await create(pathsFor());
  assert.deepEqual([buckets(), count("b2_create_bucket")], [[setUp!.bucket], 1]);

  // One that was not made, and whose answer does not say so.
  reset();
  hosts.refuses.set("b2_create_bucket", { status: 503, code: "service_unavailable" });
  await refused(create(pathsFor()), /service_unavailable/);
  assert.deepEqual([buckets().length, count("b2_create_bucket")], [0, 3]);
});

test("the master key is nowhere afterwards, and the kept key is in one file", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  const written: string[] = [];
  const log = (["log", "error", "warn", "info"] as const).map((how) =>
    mock.method(console, how, (...words: unknown[]) => void written.push(words.join(" "))),
  );
  const results: unknown[] = [];
  try {
    results.push(await create(phil), await run(hostingShow, HOST, phil), await list(phil));
    // Backblaze repeats what it was sent in each refusal, and `refused` reads the message.
    for (const action of ["b2_list_buckets", "b2_create_key", "b2_list_keys"]) {
      hosts.refuses = new Map([[action, { status: 400, code: "bad_request" }]]);
      if (action !== "b2_list_keys") await refused(create(phil), /bad_request/);
      else await refused(list(phil), /bad_request/);
    }
  } finally {
    for (const one of log) one.mock.restore();
  }
  assert.doesNotMatch(JSON.stringify(results) + written.join("\n") + JSON.stringify(process.env), FOUND);
  const { key, keyId } = keptIn(phil);
  const holding: string[] = [];
  for (const dir of [path.dirname(phil.hostingDir), path.dirname(phil.meDir), phil.connectionsDir, phil.root!]) {
    for (const name of fs.readdirSync(dir, { recursive: true }) as string[]) {
      const file = path.join(dir, name);
      if (!fs.statSync(file).isFile()) continue;
      const text = fs.readFileSync(file, "latin1");
      assert.ok(!text.includes(ADMIN.secret) && !text.includes(ADMIN.keyId) && !text.includes("token-of"), file);
      if (text.includes(key!) || text.includes(keyId!)) holding.push(file);
    }
  }
  assert.deepEqual(holding, [fileOf(phil)]);
});

test("a key that is not a master key makes nothing, and two kinds are not sent at all", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  const all = [...SIX, "writeBuckets"];
  for (const capabilities of [...all.map((one) => all.filter((other) => other !== one)), undefined]) {
    hosts.says = { allowed: { capabilities, buckets: null, namePrefix: null } };
    await refused(create(phil), /^that is not a master application key/);
  }
  assert.ok(hosts.asked.every(({ what }) => what === "b2_authorize_account"));
  await refused(create(phil, { secret: "Recognise-Me/wrong" }), /could not sign in/);

  hosts.asked.length = 0;
  hosts.says = {};
  await refused(create(phil, { keyId: "AKIAIOSFODNN7EXAMPLE" }), /^that is a key for Amazon/);
  const mine = fs.readFileSync(phil.keyFile, "utf8").trim();
  await refused(create(phil, { secret: mine }), /your own private key/);
  for (const wrong of [{ host: "aws" }, { host: undefined }, { secret: undefined }, { bucket: "phils" }]) {
    assert.throws(() => hostingCreate.input({ ...MASTER, ...wrong }), Refused);
  }
  assert.deepEqual([hosts.asked, buckets(), fs.existsSync(phil.hostingDir)], [[], [], false]);
});

test("what a new account lacks is named with what to do, and the next try works", async () => {
  for (const [code, todo] of [
    ["email_not_verified", /Verify your email address in Backblaze's pages.*again, with the same key/],
    ["no_payment_history", /wants a payment .*again, with the same key/],
  ] as const) {
    for (const action of ["b2_create_bucket", "b2_update_bucket"]) {
      reset();
      const phil = pathsFor();
      if (action === "b2_update_bucket") hosts.buckets.set(own("1"), { isPublic: false, files: new Map() });
      hosts.hostingKeys = [];
      hosts.refuses.set(action, { status: 403, code });
      await refused(create(phil), todo);
      assert.deepEqual([hosts.hostingKeys, fs.existsSync(fileOf(phil))], [[], false]);
      hosts.refuses.clear();
      await create(phil);
      assert.equal(hosts.hostingKeys.length, 1);
    }
  }
  // Any other refusal is as Backblaze words it.
  reset();
  hosts.refuses.set("b2_create_bucket", { status: 400, code: "too_many_buckets" });
  await refused(create(pathsFor()), /too_many_buckets/);
});

test("with a folder that cannot be written nothing is made", async () => {
  const phil = pathsFor(await setUpUser("philLapsley"));
  if (process.platform !== "win32" && process.getuid?.() !== 0) {
    const closed = tempDir("home");
    fs.chmodSync(closed, 0o500);
    await refused(create({ ...phil, hostingDir: path.join(closed, "nntp2") }), /cannot keep a key in .*EACCES/);
  }
  for (const [hostingDir, message] of [
    [path.join(phil.meDir, "hosting"), /is in your content repository/],
    [path.dirname(phil.meDir), /holds your content repository/],
    [phil.root!, /holds the nntp2 code/],
    [path.parse(phil.root!).root, /holds/],
  ] as const) {
    for (const verb of [hostingCreate, hostingShow, hostingRemove]) {
      await refused(run(verb as Verb<unknown, unknown>, verb === hostingCreate ? MASTER : HOST, { ...phil, hostingDir }), message); // prettier-ignore
    }
  }
  assert.ok(hosts.asked.every(({ what }) => what === "b2_authorize_account"));
  // Without one, nothing falls back to the home directory.
  const { hostingDir, ...without } = phil;
  void hostingDir;
  await assert.rejects(run(hostingShow, HOST, without), /needs the folder/);
});

test("when the write fails, or the answer with the key is lost, no key is left, or the message names it", async () => {
  const phil = pathsFor();
  // A folder in the place of the file, from after the folder was tried.
  const inTheWay = () => fs.mkdirSync(path.join(fileOf(phil), "x"), { recursive: true });
  hosts.after.set("b2_create_key", inTheWay);
  await refused(create(phil), /could not be written to .*nntp2 deleted it at Backblaze again/);
  assert.deepEqual([hosts.hostingKeys, buckets().length], [[], 1]);
  fs.rmSync(fileOf(phil), { recursive: true });
  hosts.after.set("b2_create_key", () => {
    inTheWay();
    hosts.refuses.set("b2_delete_key", { status: 503, code: "service_unavailable" });
  });
  await refused(create(phil), /could not be written to .*The key nntp2-hosting-[0-9a-f]{8} may be left at Backblaze/);
  fs.rmSync(fileOf(phil), { recursive: true });

  hosts.after.clear();
  hosts.refuses.clear();
  hosts.hostingKeys = [];
  hosts.lost.add("b2_create_key");
  await refused(create(phil), /internal_error/);
  assert.deepEqual(hosts.hostingKeys, []);
  hosts.refuses.set("b2_delete_key", { status: 503, code: "service_unavailable" });
  await refused(create(phil), /The key nntp2-hosting-[0-9a-f]{8} may be left at Backblaze/);
  assert.equal(fs.existsSync(fileOf(phil)), false);
});

test("a second time leaves one key and one bucket, and another account changes nothing", async () => {
  const phil = pathsFor();
  const first = await create(phil);
  const second = await create(phil);
  assert.notEqual(second.setUp!.keyName, first.setUp!.keyName);
  assert.equal(second.note, undefined);
  assert.deepEqual(
    hosts.hostingKeys.map(({ keyName }) => keyName),
    [second.setUp!.keyName],
  );
  assert.equal(buckets().length, 1);
  // One that was deleted by hand is no problem, once it is old enough to be in the list.
  age(phil);
  hosts.keys.delete(keptIn(phil)["keyId"]!);
  hosts.hostingKeys = [];
  assert.equal((await create(phil)).note, undefined);

  hosts.refuses.set("b2_delete_key", { status: 503, code: "service_unavailable" });
  const before = keptIn(phil)["name"]!;
  assert.match((await create(phil)).note!, new RegExp(`older key .* ${before} may be left`));
  hosts.refuses.clear();

  fs.writeFileSync(fileOf(phil), JSON.stringify({ ...keptIn(phil), accountId: "acc2" }));
  const text = fs.readFileSync(fileOf(phil), "utf8");
  const made = [count("b2_create_key"), count("b2_create_bucket")];
  await refused(create(phil), /another Backblaze account.*hosting remove backblaze/);
  assert.deepEqual([count("b2_create_key"), count("b2_create_bucket")], made);
  assert.equal(fs.readFileSync(fileOf(phil), "utf8"), text);
});

test("a key that Backblaze does not take yet is kept, and a note says to try again", async () => {
  hosts.notYet = 1;
  const phil = pathsFor();
  assert.match((await create(phil)).note!, /does not take the new key yet\. Try again in a few minutes/);
  assert.deepEqual((await list(phil)).guests, []);
});

test("taking it away deletes the key and the file, and leaves the bucket, the files and the guests", async () => {
  const phil = pathsFor();
  const { setUp } = await create(phil);
  const { folder } = (await run(guestCreate, { ...HOST, label: "brian" }, phil)) as GuestCode;
  put(setUp!.bucket, `guests/${folder}/x`);
  const gone = (await remove(phil)) as Hosting;
  assert.equal(gone.setUp, undefined);
  assert.match(gone.note!, /its key is deleted at Backblaze/);
  assert.ok(gone.note!.endsWith(LEFT_AT_BACKBLAZE));
  assert.deepEqual([hosts.hostingKeys, hosts.b2Keys.length, buckets()], [[], 1, [setUp!.bucket]]);
  assert.equal(hosts.buckets.get(setUp!.bucket)!.files.size, 1);
  assert.equal(fs.existsSync(fileOf(phil)), false);
  await refused(remove(phil), /is not set up on this computer/);

  // One whose key is gone already.
  await create(phil);
  age(phil);
  hosts.keys.delete(keptIn(phil)["keyId"]!);
  assert.match(((await remove(phil)) as Hosting).note!, /did not take its key/);
  assert.equal(fs.existsSync(fileOf(phil)), false);
});

test("when the key cannot be deleted it asks, and without a yes changes nothing", async () => {
  const phil = pathsFor();
  await create(phil);
  const { name } = keptIn(phil);
  const text = fs.readFileSync(fileOf(phil), "utf8");
  for (const fail of [
    () => (hosts.isAway = true),
    () => hosts.refuses.set("b2_delete_key", { status: 401, code: "unauthorized" }),
    () => hosts.refuses.set("b2_authorize_account", { status: 403, code: "transaction_cap_exceeded" }),
  ]) {
    hosts.isAway = false;
    hosts.refuses.clear();
    fail();
    const asks = (await remove(phil)) as { question: string };
    assert.match(asks.question, new RegExp(`The key ${name} could not be deleted.*nothing was changed`));
    assert.equal(fs.readFileSync(fileOf(phil), "utf8"), text);
  }
  const gone = (await remove(phil, { confirm: true })) as Hosting;
  assert.match(gone.note!, new RegExp(`The key ${name} may be left at Backblaze`));
  assert.equal(fs.existsSync(fileOf(phil)), false);

  // The answer was lost after the key was deleted.
  hosts.refuses.clear();
  hosts.hostingKeys = [];
  await create(phil);
  age(phil);
  hosts.lost.add("b2_delete_key");
  assert.match(((await remove(phil)) as Hosting).note!, /its key is deleted at Backblaze/);
});

test("a new key that Backblaze does not list yet is never said to be deleted when it was not", async () => {
  hosts.listsLate = true;
  const phil = pathsFor();
  const inTheWay = () => {
    fs.mkdirSync(path.join(fileOf(phil), "x"), { recursive: true });
    hosts.refuses.set("b2_delete_key", { status: 503, code: "service_unavailable" });
  };
  hosts.after.set("b2_create_key", inTheWay);
  await refused(create(phil), /The key nntp2-hosting-[0-9a-f]{8} may be left at Backblaze/);
  fs.rmSync(fileOf(phil), { recursive: true });
  hosts.after.clear();
  hosts.refuses.clear();

  await create(phil);
  const text = fs.readFileSync(fileOf(phil), "utf8");
  hosts.refuses.set("b2_delete_key", { status: 503, code: "service_unavailable" });
  assert.ok("question" in (await remove(phil)));
  // Nor is one that is not taken yet.
  hosts.notYet = 2;
  assert.ok("question" in (await remove(phil)));
  assert.equal(fs.readFileSync(fileOf(phil), "utf8"), text);
  // As the older key of a second set-up, too.
  const { name } = keptIn(phil);
  hosts.notYet = 0;
  assert.match((await create(phil)).note!, new RegExp(`older key .* ${name} may be left`));
});

test("a set-up that is stopped while it waits leaves one key, and the next one names any that was left", async () => {
  const phil = pathsFor();
  await create(phil);
  // What there is at the first sign-in with the new key, which is where the wait begins.
  let there: readonly string[] = [];
  hosts.after.set("b2_create_key", () => {
    hosts.signsIn = (id) => {
      if (id !== hosts.hostingKeys.at(-1)!.applicationKeyId || there.length > 0) return;
      there = hosts.hostingKeys.map(({ keyName }) => keyName);
    };
  });
  const { setUp } = await create(phil);
  assert.deepEqual(there, [setUp!.keyName]);

  hosts.after.clear();
  const left = { ...hosts.hostingKeys[0]!, applicationKeyId: "left", keyName: "nntp2-hosting-aaaaaaaa" };
  hosts.hostingKeys.push(left, { ...left, applicationKeyId: "mine", keyName: "nntp2-hosting-of-mine" });
  const { note } = await create(phil);
  assert.match(note!, /more keys that nntp2 made for itself: nntp2-hosting-aaaaaaaa\. .*no other computer/);
  assert.ok(hosts.hostingKeys.includes(left), "another computer can be using it");
});

test("while a new key is not taken yet, the guests say to wait and not to set up again", async () => {
  const phil = pathsFor();
  await create(phil);
  hosts.notYet = 1;
  await refused(list(phil), /does not take the key yet .*Wait a few minutes.*Do not set up hosting again/);
  age(phil);
  hosts.notYet = 1;
  await refused(list(phil), /^Backblaze no longer takes the key/);
});

test("an error after a private bucket was made public says that it is", async () => {
  const phil = pathsFor();
  hosts.buckets.set(own("1"), { isPublic: false, files: new Map() });
  hosts.refuses.set("b2_create_key", { status: 400, code: "bad_request" });
  await refused(create(phil), new RegExp(`bad_request.*The bucket ${own("1")} was private, and is public again`));
  hosts.buckets.get(own("1"))!.isPublic = false;
  hosts.refuses.clear();
  hosts.after.set("b2_create_key", () => fs.mkdirSync(path.join(fileOf(phil), "x"), { recursive: true }));
  await refused(create(phil), /could not be written .* was private, and is public again/);
  // The answer is lost, and it was done.
  hosts.buckets.get(own("1"))!.isPublic = false;
  hosts.lost.add("b2_update_bucket");
  fs.rmSync(fileOf(phil), { recursive: true });
  await refused(create(phil), new RegExp(`The bucket ${own("1")} may be public now`));
});

test("no message has the master key in the form that it is sent in", async () => {
  const sent = Buffer.from(`${ADMIN.keyId}:${ADMIN.secret}`).toString("base64");
  hosts.refuses.set("b2_authorize_account", { status: 403, code: "access_denied" });
  await assert.rejects(create(pathsFor()), (e: Error) => {
    assert.match(e.message, /access_denied/);
    assert.ok(!e.message.includes(sent));
    return true;
  });
});

test("a cap is named as one, with no advice about a key", async () => {
  const phil = pathsFor();
  await create(phil);
  hosts.refuses.set("b2_list_keys", { status: 403, code: "transaction_cap_exceeded" });
  await assert.rejects(list(phil), (e: Error) => {
    assert.match(e.message, /A cap that is set on your account is reached\..*Caps & Alerts/);
    assert.doesNotMatch(e.message, /Check the key/);
    return true;
  });
});

test("a folder that holds something else is left as it is", async () => {
  for (const [name, text] of [
    ["letter.txt", "x"],
    [".gitignore", "*.log\n"],
  ] as const) {
    const phil = pathsFor();
    fs.mkdirSync(phil.hostingDir, { mode: 0o755 });
    fs.writeFileSync(path.join(phil.hostingDir, name), text);
    await refused(create(phil), /holds something else/);
    assert.deepEqual(fs.readdirSync(phil.hostingDir), [name]);
    if (process.platform !== "win32") assert.equal(fs.statSync(phil.hostingDir).mode & 0o777, 0o755);
  }
  assert.equal(count("b2_create_key"), 0);
  // What nntp2 left there is no reason, nor is what came after.
  const phil = pathsFor();
  await create(phil);
  fs.writeFileSync(path.join(phil.hostingDir, "letter.txt"), "x");
  await remove(phil);
  fs.rmSync(path.join(phil.hostingDir, "letter.txt"));
  await create(phil);
});

test("the file is for the user alone, and one of another shape is not written over", async () => {
  const phil = pathsFor();
  fs.mkdirSync(phil.hostingDir, { mode: 0o755 });
  await create(phil);
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(phil.hostingDir).mode & 0o777, 0o700);
    assert.equal(fs.statSync(fileOf(phil)).mode & 0o777, 0o600);
  }
  assert.equal(fs.readFileSync(path.join(phil.hostingDir, ".gitignore"), "utf8"), "*\n");
  assert.deepEqual(Object.keys(keptIn(phil)).sort(), ["accountId", "address", "bucket", "bucketId", "key", "keyId", "made", "name"]); // prettier-ignore
  const left = fs.readdirSync(phil.hostingDir).filter((name) => /try|new/.test(name));
  assert.deepEqual(left, []);

  hosts.asked.length = 0;
  for (const text of [
    "Recognise-Me",
    "null",
    "[]",
    `{"key":"${KEPT.secret}"}`,
    keptText("a/b"),
    keptText("phils").replace("https://f004.backblazeb2.com", "https://example.com"),
  ]) {
    fs.writeFileSync(fileOf(phil), text);
    for (const work of [create, remove, list, (paths: Paths) => run(hostingShow, HOST, paths)]) {
      await refused(work(phil), /backblaze\.json is not what nntp2 writes there/);
    }
    assert.equal(fs.readFileSync(fileOf(phil), "utf8"), text);
  }
  assert.deepEqual(hosts.asked, []);
});

test("two at the same moment leave one key and one bucket", async () => {
  const phil = pathsFor();
  const done = await Promise.allSettled([create(phil), create(phil)]);
  assert.ok(done.some(({ status }) => status === "fulfilled"));
  assert.deepEqual([buckets().length, hosts.hostingKeys.length], [1, 1]);
  assert.equal(hosts.hostingKeys[0]!.keyName, keptIn(phil)["name"]);
});

test("the command shows what is set up, and takes no key as an argument", notOnWindows("one shell is enough"), () => {
  const phil = pathsFor();
  const nntp2 = (args: string[], input = "") =>
    spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
      env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: phil.meDir, NNTP2_KEY_FILE: phil.keyFile, NNTP2_HOSTING_DIR: phil.hostingDir }, // prettier-ignore
      input,
      encoding: "utf8",
    });
  assert.match(nntp2(["hosting", "show", "backblaze"]).stdout, /is not set up on this computer/);
  fs.mkdirSync(phil.hostingDir);
  fs.writeFileSync(fileOf(phil), keptText("phils"));
  const shown = nntp2(["hosting", "show", "backblaze"]);
  assert.match(shown.stdout, /in the bucket phils,/);
  assert.match(shown.stdout, /nntp2-hosting-00000000/);
  assert.doesNotMatch(shown.stdout + shown.stderr, FOUND);
  assert.notEqual(nntp2(["hosting", "create", "backblaze", "--key-id", "x"]).status, 0);
  // A key of Amazon is refused before anything is sent.
  const wrong = nntp2(["hosting", "create", "backblaze"], `AKIAIOSFODNN7EXAMPLE\n${SHORT.secret}\n`);
  assert.match(wrong.stderr, /that is a key for Amazon/);
  assert.doesNotMatch(wrong.stdout + wrong.stderr, FOUND);
});
