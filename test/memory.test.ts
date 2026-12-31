/** The private memory: its file, and the user's own. See "Private memory" in docs/format.md. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { mock, test } from "node:test";
import { refreshConnections } from "../src/connections.ts";
import { ownGitFile } from "../src/git.ts";
import { readItem, writeItem } from "../src/item.ts";
import { type Bytes, concat, type Identity, newIdentity } from "../src/keys.ts";
import {
  checkMemory,
  fetchedIn,
  isWholePart,
  type Memory,
  memoryObject,
  NotTheirs,
  type Parts,
  readMemory,
  stoppedIn,
  withFetched,
  withPart,
  writeMemory,
} from "../src/memory.ts";
import { changeOwnMemory, memoryPath, readOwnMemory, startOwnMemory } from "../src/own/memory.ts";
import { discard } from "../src/own/discard.ts";
import { writeOwnItem } from "../src/own/items.ts";
import { holdingLock, patience } from "../src/own/lock.ts";
import { addOwnConnection, updateOwnProfile } from "../src/own/profile.ts";
import { publish, publishProfile, publishState } from "../src/own/publish.ts";
import { initRepository } from "../src/own/repository.ts";
import { type Connection, readProfile } from "../src/profile.ts";
import { formatRef } from "../src/ref.ts";
import { encryptionOf, MemoryFull, open, openMemory, seal, sealMemory } from "../src/seal.ts";
import { CHANGESETS } from "../src/changesets/index.ts";
import {
  type Changeset,
  type Content,
  FORMAT,
  forward,
  InvalidFile,
  MEMORY_TYPE,
  NewerFormat,
  parseContent,
  signedBy,
} from "../src/signed.ts";
import { readTree } from "../src/tree.ts";
import {
  connectionCreate,
  connectionEdit,
  connectionList,
  connectionPull,
  connectionRemove,
  connectionShow,
} from "../src/verbs/connection.ts";
import { memorySet, memoryShow } from "../src/verbs/memory.ts";
import { repositoryMove, repositorySet, repositoryTest } from "../src/verbs/repository.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import type { Connections } from "../src/views.ts";
import { root } from "../src/config.ts";
import {
  git,
  needsLinks,
  newUser,
  type NewUser,
  notOnWindows,
  publishedUser,
  publishProfile as publishAgain,
  remoteFiles,
  type RemoteUser,
  setUpUser,
  tempDir,
} from "./helpers.ts";

const bytes = (s: string): Bytes => new TextEncoder().encode(s);
const [tester, brian] = await Promise.all([newIdentity(), newIdentity()]);
const SAVED = "2026-12-27T10:00:00.000Z";
const at = (who: Identity) => memoryPath(who.publicKey);
const partsOf = (object: object): Parts => new Map(Object.entries(object));
const read = async (who: Identity, raw: Bytes): Promise<Memory> =>
  readMemory(raw, at(who), who.publicKey, await encryptionOf(who));

/** The bytes of `raw` after its headers. */
const bodyOf = (raw: Bytes): Bytes => raw.slice(Buffer.from(raw).indexOf("\n\n") + 2);
const [COMMIT, SLOT, SALT, TAG] = [32, 1168, 32, 16];
/** The parts of the body of a memory. */
const cut = (body: Bytes) => {
  const salt = COMMIT + 1 + SLOT;
  return [body.slice(0, COMMIT), body.slice(COMMIT + 1, salt), body.slice(salt, salt + SALT), body.slice(salt + SALT)];
};
const steps = (raw: Bytes) => (bodyOf(raw).length - COMMIT - 1 - SLOT - SALT - TAG) / 10_240;

/** A file signed by `who` with any headers and any body. */
async function signedWith(
  who: Identity,
  headers: readonly (readonly [string, string])[],
  body: Bytes,
  format: number = FORMAT,
): Promise<Bytes> {
  const all = [["nntp2", String(format)], ["author", who.publicKey], ...headers];
  const signed = concat(bytes(`${all.map(([k, v]) => `${k}: ${v}\n`).join("")}\n`), body);
  return concat(bytes(`sig: ${await who.sign(signed)}\n`), signed);
}
const HEADERS = [
  ["saved", SAVED],
  ["type", MEMORY_TYPE],
] as const;

test("a memory opens for its author with the same JSON, and with no other key", async () => {
  const parts = partsOf({ preferences: { look: "dark" }, stopped: ["a".repeat(64)], later: [1, { x: null }] });
  const raw = await writeMemory(tester, { saved: SAVED, parts });
  assert.deepEqual(await read(tester, raw), { saved: SAVED, parts });
  assert.equal(Buffer.from(raw).indexOf("look"), -1);
  await assert.rejects(readMemory(raw, at(tester), tester.publicKey, await encryptionOf(brian)), InvalidFile);
});

test("the file has the headers that the format says, and no other", async () => {
  const raw = await writeMemory(tester, { saved: SAVED, parts: new Map() });
  const head = Buffer.from(raw).toString("latin1").split("\n\n")[0]!.split("\n").slice(1);
  assert.deepEqual(head, [
    `nntp2: ${FORMAT}`,
    `author: ${tester.publicKey}`,
    `saved: ${SAVED}`,
    `type: application/x-nntp2-private-memory`,
  ]);
  assert.equal(bodyOf(raw)[COMMIT], 1, "one slot");
});

test("the same memory sealed twice differs in every part of the body", async () => {
  const memory = { saved: SAVED, parts: partsOf({ preferences: { look: "dark" } }) };
  const [one, two] = [cut(bodyOf(await writeMemory(tester, memory))), cut(bodyOf(await writeMemory(tester, memory)))];
  one.forEach((part, i) => assert.notDeepEqual(part, two[i], `part ${i}`));
});

test("it is padded in steps of 10,240 bytes, and what would need 101 of them is refused", async () => {
  const sealed = async (length: number) => {
    const body = await sealMemory(tester, SAVED, new Uint8Array(length));
    return (body.length - COMMIT - 1 - SLOT - SALT - TAG) / 10_240;
  };
  assert.equal(steps(await writeMemory(tester, { saved: SAVED, parts: new Map() })), 1);
  assert.deepEqual([await sealed(0), await sealed(10_236), await sealed(10_237)], [1, 1, 2]);
  assert.equal(await sealed(1_024_000 - 4), 100);
  await assert.rejects(sealMemory(tester, SAVED, new Uint8Array(1_024_000 - 3)), MemoryFull);
});

test("a key made for a private item opens no memory, and the other way round", async () => {
  const encryption = await encryptionOf(tester);
  const itemKey = `${at(tester)}${SAVED}`;
  // 16,384 bytes and 10,240 have no size in common, so the sizes are made to fit by hand.
  const memory = await sealMemory(tester, SAVED, bytes("{}"));
  const item = await seal(itemKey, [encryption.encryptKey], bytes("{}"));
  const salt = COMMIT + 1 + SLOT + SALT;
  const asItem = concat(memory.slice(0, salt), new Uint8Array(1024 + TAG));
  const asMemory = concat(item.slice(0, salt), new Uint8Array(10_240 + TAG));
  assert.equal(await open(itemKey, asItem, encryption), undefined);
  assert.equal(await openMemory(tester.publicKey, SAVED, asMemory, encryption), undefined);
  assert.equal((await openMemory(tester.publicKey, SAVED, memory, encryption))?.length, 2);
});

test("the body opens under no other time and for no other user's path", async () => {
  const encryption = await encryptionOf(tester);
  const body = await sealMemory(tester, SAVED, bytes("{}"));
  assert.equal(await openMemory(tester.publicKey, "2026-12-27T10:00:00Z", body, encryption), undefined);
  assert.equal(await openMemory(brian.publicKey, SAVED, body, encryption), undefined);
});

test("one that someone else signed is not the user's, and is not opened, also when it is sealed to them", async () => {
  const body = await sealMemory(tester, SAVED, bytes('{"stopped":[]}'));
  const { privateKey, encryptKey } = await encryptionOf(tester);
  const watched = mock.method(crypto.subtle, "decapsulateBits");
  try {
    for (const raw of [
      await signedWith(brian, HEADERS, body),
      await signedWith({ ...brian, publicKey: tester.publicKey }, HEADERS, body),
      bytes("not a signed file"),
      new Uint8Array(0),
    ]) {
      await assert.rejects(readMemory(raw, at(tester), tester.publicKey, { privateKey, encryptKey }), NotTheirs);
    }
    assert.equal(watched.mock.callCount(), 0);
  } finally {
    watched.mock.restore();
  }
});

test("each rule that a memory breaks refuses it before anything is decrypted", async () => {
  const body = await sealMemory(tester, SAVED, bytes("{}"));
  const twoSteps = await sealMemory(tester, SAVED, new Uint8Array(10_240));
  const good = await signedWith(tester, HEADERS, body);
  const flipped = good.slice();
  flipped[good.length - 1]! ^= 1;
  const two = concat(body.slice(0, COMMIT), new Uint8Array([2]), body.slice(COMMIT + 1), new Uint8Array(SLOT));
  const head = body.slice(0, COMMIT + 1 + SLOT + SALT);
  const type = HEADERS[1];
  const wrong: Record<string, Bytes> = {
    "a bad signature": flipped,
    "another author than who signed it": await signedWith({ ...tester, publicKey: brian.publicKey }, HEADERS, body),
    "a wrong type": await signedWith(tester, [HEADERS[0], ["type", "text/markdown"]], body),
    "no type": await signedWith(tester, [HEADERS[0]], body),
    "an id": await signedWith(tester, [...HEADERS, ["id", "a".repeat(32)]], body),
    "a version": await signedWith(tester, [...HEADERS, ["version", "1"]], body),
    "an updated": await signedWith(tester, [...HEADERS, ["updated", SAVED]], body),
    "no saved": await signedWith(tester, [type], body),
    "two saved": await signedWith(tester, [...HEADERS, HEADERS[0]], body),
    "a saved that is no time": await signedWith(tester, [["saved", "yesterday"], type], body),
    "a saved of four digits": await signedWith(tester, [["saved", "2026-12-27T10:00:00.0000Z"], type], body),
    // More than a key can be made with.
    "a long saved": await signedWith(tester, [["saved", `2026-12-27T10:00:00.${"0".repeat(2000)}Z`], type], body),
    "a saved after the last time": await signedWith(tester, [["saved", "9999-12-31T24:00:00Z"], type], body),
    "a saved with an offset": await signedWith(tester, [["saved", "2026-12-27T10:00:00+00:00"], type], body),
    "no whole number of steps, above one": await signedWith(tester, HEADERS, concat(body, new Uint8Array(1))),
    "no whole number of steps, below two": await signedWith(tester, HEADERS, twoSteps.slice(0, -1)),
    "no step": await signedWith(tester, HEADERS, concat(head, new Uint8Array(TAG))),
    "101 steps": await signedWith(tester, HEADERS, concat(head, new Uint8Array(101 * 10_240 + TAG))),
    "a count of 2": await signedWith(tester, HEADERS, two),
    "a count of 0": await signedWith(tester, HEADERS, concat(body.slice(0, COMMIT), new Uint8Array(1 + 10_240 + 48))),
    "no body": await signedWith(tester, HEADERS, new Uint8Array(0)),
  };
  const encryption = await encryptionOf(tester);
  const watched = [mock.method(crypto.subtle, "decapsulateBits"), mock.method(crypto.subtle, "decrypt")];
  try {
    for (const [name, raw] of Object.entries(wrong)) {
      await assert.rejects(readMemory(raw, at(tester), tester.publicKey, encryption), InvalidFile, name);
    }
    for (const path of ["private-memory.txt", `${brian.publicKey}/private-memory.txt`, `${tester.publicKey}/x.txt`]) {
      await assert.rejects(readMemory(good, path, tester.publicKey, encryption), InvalidFile, path);
    }
    const newer = await signedWith(tester, [], new Uint8Array(0), FORMAT + 1);
    await assert.rejects(readMemory(newer, at(tester), tester.publicKey, encryption), NewerFormat);
    for (const { mock: calls } of watched) assert.equal(calls.callCount(), 0);
  } finally {
    for (const { mock: calls } of watched) calls.restore();
  }
  assert.equal((await checkMemory(good, at(tester), tester.publicKey)).saved, SAVED);
});

test("a body that was put in another file, or holds no JSON object, is refused, and the error has none of it", async () => {
  const sealed = async (text: string | Bytes) =>
    signedWith(tester, HEADERS, await sealMemory(tester, SAVED, typeof text === "string" ? bytes(text) : text));
  const later = [["saved", "2026-12-28T10:00:00.000Z"], HEADERS[1]] as const;
  const wrong = [
    await signedWith(tester, later, await sealMemory(tester, SAVED, bytes("{}"))),
    // JSON but for one byte that is not UTF-8, inside a string.
    await sealed(concat(bytes('{"x":"'), new Uint8Array([0xff]), bytes('"}'))),
    // For the last, the error of `JSON.parse` has the text.
    ...(await Promise.all(["[]", "null", '"Bread"', '{"Bread', '{"look":Bread}'].map(sealed))),
  ];
  const body = await sealMemory(tester, SAVED, bytes("{}"));
  for (const i of [0, COMMIT + 1, COMMIT + SLOT, COMMIT + 1 + SLOT, body.length - 1]) {
    const changed = body.slice();
    changed[i]! ^= 1;
    wrong.push(await signedWith(tester, HEADERS, changed));
  }
  for (const raw of wrong) {
    await assert.rejects(read(tester, raw), (e) => e instanceof InvalidFile && !/Bread/.test(e.message));
  }
});

test("the private key that opens a memory cannot be taken out of its object", async () => {
  assert.equal((await encryptionOf(tester)).privateKey.extractable, false);
});

test("a memory is no profile and no item, and no changeset sees it", async () => {
  const raw = await writeMemory(tester, { saved: SAVED, parts: new Map() });
  await assert.rejects(readProfile(raw, tester.publicKey), InvalidFile);
  await assert.rejects(readItem(raw), InvalidFile);
  // One that would change it, as the next version of the format may have.
  const seen: string[] = [];
  const see = (kind: string) => (content: Content) => {
    seen.push(kind);
    return { ...content, headers: [...content.headers, { key: "x-seen", value: kind }] };
  };
  const all = CHANGESETS as Changeset[];
  all.push({ what: "a test", profile: see("profile"), item: see("item") });
  try {
    const memory = parseContent((await signedBy(raw, tester.publicKey))!);
    assert.deepEqual(forward(memory, CHANGESETS.length), memory);
    assert.deepEqual(seen, []);
    // The same without its type is a profile, so the changeset does run.
    forward({ ...memory, headers: memory.headers.filter((h) => h.key !== "type") }, CHANGESETS.length);
    assert.deepEqual(seen, ["profile"]);
  } finally {
    all.pop();
  }
});

test("a part of the wrong shape counts as absent, the others are read, and all are written back", async () => {
  const text = `{"stopped":["x"],"preferences":{"look":1},"fetched":{"${"b".repeat(64)}":{"last":"${SAVED}"}},"__proto__":{"x":1}}`;
  const { parts } = await read(tester, await signedWith(tester, HEADERS, await sealMemory(tester, SAVED, bytes(text))));
  assert.deepEqual([...stoppedIn(parts)], []);
  assert.deepEqual([...fetchedIn(parts).keys()], ["b".repeat(64)]);
  assert.deepEqual(Object.keys(memoryObject(parts)), ["fetched", "__proto__"]);
  assert.equal(({} as Record<string, unknown>)["x"], undefined);

  const changed = withPart(parts, "stopped", ["a".repeat(64)]);
  const { parts: again } = await read(tester, await writeMemory(tester, { saved: SAVED, parts: changed }));
  assert.deepEqual([...again.keys()], [...parts.keys()]);
  assert.deepEqual(again.get("__proto__"), { x: 1 });
  assert.deepEqual(again.get("preferences"), { look: 1 });
  for (const wrong of [null, [], 1, "x"]) assert.equal(fetchedIn(new Map([["fetched", wrong]])).size, 0);
});

test("the times that pages were opened are read only when each is a time", () => {
  const partsWith = (opened: unknown) => new Map([["opened", opened]]);
  const good = { feed: SAVED, "x-later": SAVED };
  assert.deepEqual(memoryObject(partsWith(good)), { opened: good });
  for (const wrong of [null, [], "x", { feed: 1 }, { feed: "Monday" }, { feed: SAVED, votes: {} }]) {
    assert.deepEqual(memoryObject(partsWith(wrong)), {}, JSON.stringify(wrong));
    assert.equal(isWholePart("opened", wrong), false);
  }
  assert.ok(isWholePart("opened", good) && isWholePart("opened", {}));
});

test("a connection named __proto__ changes no object but its own entry", () => {
  const given = JSON.parse(`{"__proto__":{"last":"${SAVED}"},"${"b".repeat(64)}":{"last":"${SAVED}"}}`) as unknown;
  const parts = withFetched(
    new Map([["fetched", given]]),
    ["b".repeat(64), "c".repeat(64)],
    "2026-12-28T00:00:00.000Z",
  );
  assert.deepEqual(Object.fromEntries(fetchedIn(parts)), {
    ["b".repeat(64)]: { last: "2026-12-28T00:00:00.000Z", before: SAVED },
    ["c".repeat(64)]: { last: "2026-12-28T00:00:00.000Z" },
  });
  assert.ok(Object.hasOwn(parts.get("fetched") as object, "__proto__"));
  assert.equal(({} as Record<string, unknown>)["last"], undefined);
});

test("a fetch that is noted late replaces no later time", () => {
  const key = "b".repeat(64);
  const at = (second: number) => `2026-12-27T10:00:0${second}.000Z`;
  let parts: Parts = new Map();
  const note = (second: number) => fetchedIn((parts = withFetched(parts, [key], at(second)))).get(key);
  assert.deepEqual(note(3), { last: at(3) });
  assert.deepEqual(note(1), { last: at(3) });
  assert.deepEqual(note(3), { last: at(3) });
  assert.deepEqual(note(5), { last: at(5), before: at(3) });
});

// The user's own.

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const pathsOf = (user: NewUser): Paths => ({
  meDir: user.me,
  keyFile: user.keyFile,
  connectionsDir: tempDir("connections"),
});
const fileOf = (user: NewUser) => path.join(user.me, at(user.identity));
const onDisk = (user: NewUser): Bytes => new Uint8Array(fs.readFileSync(fileOf(user)));
const own = async ({ me, identity }: NewUser) => readOwnMemory(me, identity.publicKey, await encryptionOf(identity));
const look = (value: string) => (parts: Parts) => withPart(parts, "preferences", { look: value });
const lookOf = ({ parts }: { parts: Parts }) => (parts.get("preferences") as { look: string } | undefined)?.look;
const versions = (user: NewUser) =>
  git(user.url, "log", "--format=%H", "main", "--", at(user.identity)).split("\n").filter(Boolean);
const versionAt = (user: NewUser, commit: string): Bytes => {
  const shown = spawnSync("git", ["-C", user.url, "cat-file", "blob", `${commit}:${at(user.identity)}`]);
  return new Uint8Array(shown.stdout);
};

test("a part that nntp2 does not know is still there after another part is changed", async () => {
  const user = await newUser("philLapsley");
  await changeOwnMemory(user.me, user.identity, () => partsOf({ "x-later": { log: [1] } }));
  await run(memorySet, pathsOf(user), { part: "preferences", value: { look: "dark" } });
  const { parts } = await read(user.identity, onDisk(user));
  assert.deepEqual(Object.fromEntries(parts), { "x-later": { log: [1] }, preferences: { look: "dark" } });
});

test("with no file the app makes one when it starts, once there is a profile", async () => {
  const user = await newUser("philLapsley");
  const profile = path.join(user.me, user.identity.publicKey, "profile.txt");
  fs.renameSync(profile, `${profile}-gone`);
  await startOwnMemory(user.me, user.keyFile);
  assert.ok(!fs.existsSync(fileOf(user)));
  fs.renameSync(`${profile}-gone`, profile);

  fs.writeFileSync(ownGitFile(user.me, "nntp2-stopped"), `${"a".repeat(64)}\n`);
  assert.equal(await startOwnMemory(user.me, user.keyFile), undefined);
  assert.deepEqual(Object.fromEntries((await own(user)).parts), { stopped: ["a".repeat(64)] });
  const made = onDisk(user);
  await startOwnMemory(user.me, user.keyFile);
  assert.deepEqual(onDisk(user), made, "it is made once");
});

test("one in a newer format is left as it is, by every way of changing it, and nntp2 says to update", async () => {
  const user = await setUpUser("philLapsley");
  const newer = await signedWith(user.identity, [["what", "ever"]], bytes("x"), FORMAT + 1);
  fs.writeFileSync(fileOf(user), newer);
  const memory = await own(user);
  assert.deepEqual([memory.parts.size, memory.problem?.kind], [0, "newer"]);
  assert.match((await startOwnMemory(user.me, user.keyFile))!, /Update nntp2/);
  for (const confirm of [false, true]) {
    const set = run(memorySet, pathsOf(user), { part: "stopped", value: [], confirm });
    await assert.rejects(set, (e) => e instanceof Refused && /Update nntp2/.test(e.message));
  }
  await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  const { committed, state } = await publish(user.me, user.keyFile);
  assert.ok(!committed.includes(at(user.identity)));
  assert.equal(state.warnings.filter((w) => /Update nntp2/.test(w)).length, 1);
  assert.deepEqual(onDisk(user), newer);
});

test("one of the user's that does not open stays until they agree, and nntp2 runs without it", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const other = await sealMemory(brian, SAVED, bytes('{"preferences":{"look":"x"}}'));
  const bad = await signedWith(user.identity, HEADERS, other);
  fs.writeFileSync(fileOf(user), bad);
  const shown = await run(memoryShow, paths);
  assert.deepEqual(shown.memory, {});
  assert.match(shown.problem!, /cannot be used/);
  const given = { part: "preferences", value: { look: "dark" } };
  const asked = await run(memorySet, paths, given);
  assert.match(asked.question!, /cannot be used: .+\. Replace it/);
  assert.equal((await publish(user.me, user.keyFile)).pushed, false);
  assert.match((await startOwnMemory(user.me, user.keyFile))!, /cannot be used/);
  assert.deepEqual(onDisk(user), bad);

  const { question, problem, memory } = await run(memorySet, paths, { ...given, confirm: true });
  assert.deepEqual([question, problem, memory], [undefined, undefined, { preferences: { look: "dark" } }]);
  assert.equal(lookOf(await own(user)), "dark");
});

for (const [what, by] of [
  ["breaks", undefined],
  ["is replaced by one that someone else signed", brian],
] as const)
  test(`when a memory that was opened ${what}, nntp2 goes by what it read, and replacing the file keeps it`, async () => {
    const user = await setUpUser("philLapsley");
    const paths = pathsOf(user);
    await changeOwnMemory(user.me, user.identity, look("dark"));
    const bad = await signedWith(by ?? user.identity, HEADERS, bytes("x"));
    fs.writeFileSync(fileOf(user), bad);
    const shown = await run(memoryShow, paths);
    assert.deepEqual(shown.memory, { preferences: { look: "dark" } });
    assert.match(shown.problem!, /cannot be used.* goes by what it read before/);
    const given = { part: "stopped", value: ["a".repeat(64)] };
    const asked = await run(memorySet, paths, given);
    assert.match(asked.question!, /Replace it with what nntp2 read from it before/);
    assert.deepEqual(asked.memory, shown.memory);
    assert.deepEqual(onDisk(user), bad);
    await run(memorySet, paths, { ...given, confirm: true });
    const { parts } = await read(user.identity, onDisk(user));
    assert.deepEqual(Object.fromEntries(parts), { preferences: { look: "dark" }, stopped: ["a".repeat(64)] });
  });

test("a link where the memory belongs is not followed", needsLinks, async () => {
  const user = await setUpUser("philLapsley");
  const elsewhere = path.join(tempDir("elsewhere"), "memory.txt");
  const theirs = await writeMemory(user.identity, {
    saved: "2099-01-01T00:00:00.000Z",
    parts: partsOf({ preferences: { look: "elsewhere" } }),
  });
  fs.writeFileSync(elsewhere, theirs);
  fs.rmSync(fileOf(user));
  fs.symlinkSync(elsewhere, fileOf(user));
  const memory = await own(user);
  assert.deepEqual([lookOf(memory), memory.problem?.kind], [undefined, "foreign"]);
  await changeOwnMemory(user.me, user.identity, look("dark"), { replace: true });
  assert.ok(fs.lstatSync(fileOf(user)).isFile());
  assert.deepEqual(new Uint8Array(fs.readFileSync(elsewhere)), theirs);
});

test("a directory where the memory belongs stops no fetch, and nntp2 says to remove it", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await followed(user, "brianKantor");
  fs.rmSync(fileOf(user));
  fs.mkdirSync(fileOf(user));
  const mine = { meDir: user.me, identity: user.identity };
  const dir = tempDir("connections");
  const fetched = await refreshConnections(dir, [line(theirs)], undefined, mine);
  assert.deepEqual(fetched.connections[0]!.warnings, []);
  assert.match(fetched.memoryProblem!, /Remove the directory/);
  assert.match((await run(memoryShow, pathsOf(user))).problem!, /Remove the directory/);
  const set = run(memorySet, pathsOf(user), { part: "stopped", value: [], confirm: true });
  await assert.rejects(set, (e) => e instanceof Refused && /Remove the directory/.test(e.message));
  assert.match((await startOwnMemory(user.me, user.keyFile))!, /Remove the directory/);

  fs.rmdirSync(fileOf(user));
  assert.equal((await refreshConnections(dir, [line(theirs)], undefined, mine)).memoryProblem, undefined);
  assert.equal((await times(user)).size, 1, "what was fetched before is noted now");
});

test("one that someone else signed is not opened, and stays until the user agrees to replace it", async () => {
  const user = await setUpUser("philLapsley");
  const forged = await signedWith(brian, HEADERS, await sealMemory(user.identity, SAVED, bytes('{"stopped":["x"]}')));
  const another = path.join(tempDir("another"), "me");
  git(user.url, "clone", "-q", user.url, another);
  const file = path.join(another, at(user.identity));
  fs.writeFileSync(file, forged);
  git(another, "commit", "-qam", "forged");
  const before = await readOwnMemory(another, user.identity.publicKey, await encryptionOf(user.identity));
  assert.deepEqual([before.parts.size, before.problem?.kind], [0, "foreign"]);
  assert.deepEqual(new Uint8Array(fs.readFileSync(file)), forged, "reading writes nothing");
  const paths = { ...pathsOf(user), meDir: another };
  const given = { part: "preferences", value: { look: "dark" } };
  const asked = await run(memorySet, paths, given);
  assert.match(asked.problem!, /not signed by you.* runs without it/);
  assert.match(asked.question!, /cannot be used: it is not signed by you\. Replace it with a new one/);
  await writeOwnItem(another, user.identity, { body: bytes("x") });
  const { pushed, committed, state } = await publish(another, user.keyFile);
  assert.deepEqual([pushed, committed.includes(at(user.identity))], [true, false]);
  assert.equal(state.warnings.filter((w) => /not signed by you/.test(w)).length, 1);
  assert.match((await startOwnMemory(another, user.keyFile))!, /not signed by you/);
  assert.deepEqual(new Uint8Array(fs.readFileSync(file)), forged, "nothing but a yes writes over it");

  const { question, problem } = await run(memorySet, paths, { ...given, confirm: true });
  assert.deepEqual([question, problem], [undefined, undefined]);
  assert.equal(lookOf(await read(user.identity, new Uint8Array(fs.readFileSync(file)))), "dark");
});

test("a file that git changed is put back, and one of the user's that breaks a rule is not", async () => {
  const user = await setUpUser("philLapsley");
  await changeOwnMemory(user.me, user.identity, look("dark"));
  await publish(user.me, user.keyFile);
  const unfinished = () => fs.writeFileSync(ownGitFile(user.me, "nntp2-repairing"), "");
  const good = onDisk(user);
  fs.writeFileSync(fileOf(user), Buffer.from(good).toString("latin1").replaceAll("\n", "\r\n"), "latin1");
  unfinished();
  const { problem } = await changeOwnMemory(user.me, user.identity, (parts) => parts);
  assert.equal(problem, undefined);
  assert.equal(lookOf(await own(user)), "dark");

  const bad = await signedWith(user.identity, HEADERS, bytes("x"));
  fs.writeFileSync(fileOf(user), bad);
  unfinished();
  assert.equal((await changeOwnMemory(user.me, user.identity, (parts) => parts)).written, false);
  assert.deepEqual(onDisk(user), bad);
});

test("an earlier file put in place of one that was opened is not read, and the later one is written again", async () => {
  const user = await setUpUser("philLapsley");
  await changeOwnMemory(user.me, user.identity, look("light"));
  const earlier = onDisk(user);
  await changeOwnMemory(user.me, user.identity, look("dark"));
  fs.writeFileSync(fileOf(user), earlier);
  const kept = await own(user);
  assert.deepEqual([lookOf(kept), kept.problem?.kind], ["dark", "earlier"]);
  assert.match((await publishState(user.me, user.keyFile)).warnings.join(), /went back to an earlier one/);
  const { state } = await publish(user.me, user.keyFile);
  assert.match(state.warnings.join(), /went back to an earlier one/);
  assert.equal(lookOf(await read(user.identity, onDisk(user))), "dark");
  assert.deepEqual((await publishState(user.me, user.keyFile)).warnings, []);
});

test("a later memory has a later time, also when the clock went back", async (t) => {
  const user = await setUpUser("philLapsley");
  const { saved } = await read(user.identity, onDisk(user));
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(saved) - 60_000 });
  for (let i = 1; i <= 2; i++) {
    await changeOwnMemory(user.me, user.identity, (parts) => parts);
    assert.equal(Date.parse((await read(user.identity, onDisk(user))).saved), Date.parse(saved) + i);
  }
});

test("a memory with the last time there is can still be changed and published, and keeps what it holds", async () => {
  const user = await setUpUser("philLapsley");
  const saved = "9999-12-31T23:59:59.999Z";
  const parts = partsOf({ preferences: { look: "dark" } });
  fs.writeFileSync(fileOf(user), await writeMemory(user.identity, { saved, parts }));
  const { written, problem } = await changeOwnMemory(user.me, user.identity, (now) => withPart(now, "stopped", []));
  assert.deepEqual([written, problem], [true, undefined]);
  const changed = onDisk(user);
  const { committed } = await publish(user.me, user.keyFile);
  assert.ok(committed.includes(at(user.identity)));
  assert.notDeepEqual(onDisk(user), changed);
  const { parts: now, ...rest } = await read(user.identity, onDisk(user));
  assert.deepEqual([rest.saved, Object.fromEntries(now)], [saved, { preferences: { look: "dark" }, stopped: [] }]);
});

test("a memory takes a time with fewer digits of a second", async () => {
  for (const saved of ["2026-12-27T10:00:00Z", "2026-12-27T10:00:00.5Z"]) {
    assert.equal((await read(tester, await writeMemory(tester, { saved, parts: new Map() }))).saved, saved);
  }
});

for (const startWith of [0, 1])
  test(`while the clock is behind, the times of two publishes say nothing about the changes between them, with ${startWith} before the first`, async (t) => {
    const user = await setUpUser("philLapsley");
    const sent = async () => {
      await publish(user.me, user.keyFile);
      return Date.parse((await read(user.identity, onDisk(user))).saved);
    };
    // The first publish is with the right clock, at the end of a second.
    const { saved } = await read(user.identity, onDisk(user));
    const first = Math.ceil(Date.parse(saved) / 1000) * 1000 + 999;
    t.mock.timers.enable({ apis: ["Date"], now: first });
    let last = await sent();
    assert.equal(last, first + 1, "a whole second");
    t.mock.timers.setTime(first - 3_600_000);
    for (const changes of [startWith, 0, 1, 7]) {
      for (let i = 0; i < changes; i++) await changeOwnMemory(user.me, user.identity, look(String(i)));
      const next = await sent();
      assert.equal(next - last, 1000, `after ${changes} changes`);
      last = next;
    }
  });

test("many changes at once are all kept, and a read meanwhile finds nothing wrong", async () => {
  const user = await setUpUser("philLapsley");
  const names = Array.from({ length: 12 }, (_, i) => String(i));
  const reads: Promise<unknown>[] = [];
  await Promise.all(
    names.map((name) => {
      reads.push(own(user).then(({ problem }) => assert.equal(problem, undefined)));
      return changeOwnMemory(user.me, user.identity, (parts) => new Map([...parts, [name, true]]));
    }),
  );
  await Promise.all(reads);
  assert.deepEqual([...(await own(user)).parts.keys()].sort(), [...names].sort());
});

test("a change makes no commit, waits for no publish and starts none, with at once chosen too", async () => {
  const user = await setUpUser("philLapsley");
  const paths = pathsOf(user);
  const { hash: shown } = await publishState(user.me, user.keyFile);
  await run(repositorySet, paths, { publish: "at-once", confirm: true, shown });
  const head = git(user.me, "rev-parse", "HEAD");
  // As a command, which publishes after a verb that publishes.
  const set = spawnSync(
    process.execPath,
    [path.join(root, "src/cli.ts"), "memory", "set", "preferences", '{"look":"dark"}'],
    { env: { ...process.env, NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: paths.connectionsDir }, encoding: "utf8" },
  );
  assert.equal(set.status, 0, set.stderr);
  assert.equal(lookOf(await own(user)), "dark");
  assert.equal(git(user.me, "rev-parse", "HEAD"), head);
  assert.equal(git(user.url, "rev-parse", "main"), head);
  const state = await publishState(user.me, user.keyFile);
  assert.deepEqual([state.changes, state.unpushed, state.discards, state.hash], [[], 0, [], shown]);
});

test("a saved post makes no commit of the memory, and its publish says nothing of it", async () => {
  const user = await setUpUser("philLapsley");
  const head = git(user.me, "rev-parse", "HEAD");
  await changeOwnMemory(user.me, user.identity, look("dark"));
  const key = await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  assert.equal(git(user.me, "rev-parse", "HEAD"), head);
  const { changes } = await publishState(user.me, user.keyFile);
  assert.deepEqual(
    changes.map((c) => c.path),
    [`${formatRef(key)}.txt`],
  );
  await publish(user.me, user.keyFile);
  await publish(user.me, user.keyFile);
  const subjects = git(user.url, "log", "--format=%s", "main").trim().split("\n");
  assert.equal(subjects.length, 3);
  for (const subject of subjects) assert.match(subject, /^Publish \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
});

test("each publish has one new version, however many changes there were, and it differs in every part", async () => {
  const user = await setUpUser("philLapsley");
  assert.equal(versions(user).length, 1);
  await publish(user.me, user.keyFile);
  for (const value of ["a", "b", "c"]) await changeOwnMemory(user.me, user.identity, look(value));
  await publish(user.me, user.keyFile);
  await updateOwnProfile(user.me, user.identity, { bio: "new" });
  await publishProfile(user.me, user.keyFile);
  await publishProfile(user.me, user.keyFile);
  const all = versions(user).map((commit) => versionAt(user, commit));
  assert.equal(all.length, 5);
  const looks = await Promise.all(all.map(async (raw) => lookOf(await read(user.identity, raw))));
  assert.deepEqual(looks, ["c", "c", "c", undefined, undefined]);
  for (let i = 1; i < all.length; i++) {
    assert.equal(all[i]!.length, all[i - 1]!.length);
    const before = cut(bodyOf(all[i - 1]!));
    cut(bodyOf(all[i]!)).forEach((part, n) => assert.notDeepEqual(part, before[n], `${i}, part ${n}`));
  }
  assert.equal(git(user.me, "status", "--porcelain"), "");
});

test("a publish of nothing but the memory that failed is no work that waits, and the next one sends one version", async () => {
  const user = await setUpUser("philLapsley");
  git(user.me, "remote", "set-url", "--push", "origin", "/nowhere");
  for (let i = 0; i < 2; i++) await assert.rejects(publish(user.me, user.keyFile), /the push failed/);
  const { changes, unpushed, unpushedPublic, unpushedPrivate } = await publishState(user.me, user.keyFile);
  assert.deepEqual([changes, unpushed, unpushedPublic, unpushedPrivate], [[], 0, 0, 0]);
  git(user.me, "remote", "set-url", "--push", "origin", user.url);
  assert.equal((await publish(user.me, user.keyFile)).pushed, true);
  assert.equal(versions(user).length, 2);
});

test("a discard takes back what was written, and leaves the memory", async () => {
  const user = await setUpUser("philLapsley");
  await writeOwnItem(user.me, user.identity, { body: bytes("x") });
  await changeOwnMemory(user.me, user.identity, look("dark"));
  await discard(user.me, user.keyFile, (await publishState(user.me, user.keyFile)).hash);
  const memory = await own(user);
  assert.deepEqual([lookOf(memory), memory.problem], ["dark", undefined]);
  assert.deepEqual((await publishState(user.me, user.keyFile)).changes, []);
});

test("a memory that the user's own git settings ignore is published all the same", async () => {
  const user = await newUser("philLapsley");
  fs.appendFileSync(path.join(user.me, ".git", "info", "exclude"), "*.txt\n");
  await publish(user.me, user.keyFile);
  assert.ok(remoteFiles(user.url, user.me).includes(at(user.identity)));
});

test("someone who sets nntp2 up again from their repository and key has the memory", async () => {
  const user = await setUpUser("philLapsley");
  await changeOwnMemory(user.me, user.identity, look("dark"));
  await publish(user.me, user.keyFile);
  const me = path.join(tempDir("again"), "me");
  const keyFile = path.join(tempDir("key"), "identity.key");
  fs.copyFileSync(user.keyFile, keyFile);
  await initRepository(me, keyFile, { location: user.url });
  assert.equal(lookOf(await own({ ...user, me, keyFile })), "dark");
});

const line = (user: { identity: Identity; url: string }): Connection => ({
  publicKey: user.identity.publicKey,
  type: "pull",
  location: user.url,
  others: [],
});
/** Someone whom `user` follows, with no copy yet. */
async function followed(user: NewUser, handle: string): Promise<RemoteUser> {
  const theirs = await publishedUser(handle);
  await addOwnConnection(user.me, user.identity, line(theirs));
  return theirs;
}
const times = async (user: NewUser) => fetchedIn((await own(user)).parts);

test("two fetches that brought something leave both times, and one that brought nothing changes neither", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await followed(user, "brianKantor");
  const key = theirs.identity.publicKey;
  const gone = { ...line(theirs), publicKey: "c".repeat(64), location: "/nowhere", alias: "gone" };
  const dir = tempDir("connections");
  const mine = { meDir: user.me, identity: user.identity };
  const fetch = () => refreshConnections(dir, [line(theirs), gone], undefined, mine);
  const head = git(user.me, "rev-parse", "HEAD");

  const start = Date.now();
  assert.equal((await fetch()).memoryProblem, undefined);
  const first = (await times(user)).get(key)!;
  assert.ok(Date.parse(first.last) >= start && first.before === undefined);
  assert.deepEqual([...(await times(user)).keys()], [key], "not one that could not be reached");

  const before = onDisk(user);
  await fetch();
  assert.deepEqual(onDisk(user), before);

  await publishAgain(theirs, "brianKantor", "new");
  await fetch();
  const second = (await times(user)).get(key)!;
  assert.equal(second.before, first.last);
  assert.ok(Date.parse(second.last) > Date.parse(first.last));
  assert.equal(git(user.me, "rev-parse", "HEAD"), head, "a fetch makes no commit");
});

test("the first copy of a connection is noted, and removing the connection takes its times out", async () => {
  const user = await setUpUser("philLapsley");
  const [theirs, other] = await Promise.all([publishedUser("brianKantor"), publishedUser("facetcounter-test")]);
  const [key, otherKey] = [theirs.identity.publicKey, other.identity.publicKey];
  const paths = pathsOf(user);
  const start = Date.now();
  assert.equal((await run(connectionCreate, paths, { location: theirs.url })).memoryProblem, undefined);
  await run(connectionCreate, paths, { location: other.url });
  const first = (await times(user)).get(key)!;
  assert.ok(Date.parse(first.last) >= start && first.before === undefined);
  const before = onDisk(user);
  await run(connectionPull, paths);
  assert.deepEqual(onDisk(user), before, "a pull after it brings nothing");

  assert.equal((await run(connectionRemove, paths, { name: key })).memoryProblem, undefined);
  assert.deepEqual([...(await times(user)).keys()], [otherKey]);
  await run(connectionCreate, paths, { location: theirs.url });
  const again = (await times(user)).get(key)!;
  assert.ok(Date.parse(again.last) > Date.parse(first.last) && again.before === undefined, "as if never followed");
});

test("every verb that lists connections gives the times of the memory, and only of who has some", async () => {
  const user = await setUpUser("philLapsley");
  const [theirs, other] = await Promise.all([publishedUser("brianKantor"), publishedUser("facetcounter-test")]);
  const key = theirs.identity.publicKey;
  const paths = pathsOf(user);
  const of = ({ connections }: Connections) => connections.map((c) => c.brought);
  const created = await run(connectionCreate, paths, { location: theirs.url });
  const first = (await times(user)).get(key)!;
  assert.deepEqual(of(created), [first]);
  assert.deepEqual(of(await run(connectionPull, paths)), [first], "a fetch that brought nothing changes neither");
  await publishAgain(theirs, "brianKantor", "new");
  const pulled = await run(connectionPull, paths);
  const second = (await times(user)).get(key)!;
  assert.equal(second.before, first.last);
  assert.deepEqual(of(pulled), [second]);
  await addOwnConnection(user.me, user.identity, line(other));
  assert.deepEqual(of(await run(connectionList, paths)), [second, undefined]);
  assert.deepEqual(of(await run(connectionEdit, paths, { name: key, trust: 3 })), [second, undefined]);
  assert.deepEqual((await run(connectionShow, paths, { name: key })).connection.brought, second);

  const env = { ...process.env, NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: paths.connectionsDir };
  const listed = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), "connection", "list"], {
    env,
    encoding: "utf8",
  });
  assert.ok(listed.stdout.includes(`, last brought something ${second.last}\n`), listed.stdout);

  fs.writeFileSync(fileOf(user), await signedWith(user.identity, HEADERS, bytes("x")));
  assert.equal((await run(connectionList, paths)).connections.length, 2, "a memory that is broken hides nobody");
});

test("one that is removed while a fetch of it runs is not noted", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await publishedUser("brianKantor");
  const mine = { meDir: user.me, identity: user.identity };
  await refreshConnections(tempDir("connections"), [line(theirs)], undefined, mine);
  assert.equal((await times(user)).size, 0);
});

test("adding and removing a connection work when the memory cannot be used, and say so", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await publishedUser("brianKantor");
  const bad = await signedWith(user.identity, HEADERS, bytes("x"));
  fs.writeFileSync(fileOf(user), bad);
  const paths = pathsOf(user);
  assert.match((await run(connectionCreate, paths, { location: theirs.url })).memoryProblem!, /cannot be used/);
  const { memoryProblem, removed } = await run(connectionRemove, paths, { name: theirs.identity.publicKey });
  assert.match(memoryProblem!, /cannot be used/);
  assert.equal(removed.copyRemoved, true);
  assert.deepEqual(onDisk(user), bad);
});

test("repository publish with nothing that waits sends the memory, plain and with --json, and says what it does", async () => {
  const user = await setUpUser("philLapsley");
  const env = { ...process.env, NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: tempDir("connections") };
  const publishes = (...more: string[]) => {
    const args = [path.join(root, "src/cli.ts"), "repository", "publish", ...more];
    return spawnSync(process.execPath, args, { env, encoding: "utf8" });
  };
  const plain = publishes("--yes");
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /This sends only your private memory[^]*Pushed/);
  assert.doesNotMatch(plain.stdout, /Nothing to publish/);
  assert.equal(versions(user).length, 2);
  assert.equal(publishes("--yes", "--json").status, 0);
  assert.equal(versions(user).length, 3);
  assert.equal(publishes().status, 2, "it asks first");
  assert.equal(versions(user).length, 3);

  const bad = await signedWith(user.identity, HEADERS, bytes("x"));
  fs.writeFileSync(fileOf(user), bad);
  const without = publishes("--yes");
  assert.equal(without.status, 0, without.stderr);
  assert.match(without.stdout, /Nothing to publish\.[^]*cannot be used/);
  assert.doesNotMatch(without.stdout, /Pushed/);
  assert.equal(versions(user).length, 3);
});

/** Runs the commands at the end of `said` as the user would, from `cd` on. */
function runCommands(said: string): void {
  const names = { GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@nntp2.invalid" };
  const env = { ...process.env, ...names, GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@nntp2.invalid" };
  const { status, stderr } = spawnSync("sh", ["-c", said.slice(said.indexOf("cd "))], { env, encoding: "utf8" });
  assert.equal(status, 0, stderr);
}
const inSh = notOnWindows("it runs the commands in sh");

/** A second computer of `user`, which has what is published now. */
function otherComputer(user: NewUser): NewUser {
  const me = path.join(tempDir("other"), "me");
  git(user.me, "clone", "-q", user.url, me);
  return { ...user, me };
}
const publishPost = async ({ me, identity, keyFile }: NewUser) => {
  const { id } = await writeOwnItem(me, identity, { body: bytes("from the other one") });
  await publish(me, keyFile);
  return id;
};

/** A time for the clock of a test, so that which memory is the later one does not depend on how fast it runs. */
const CLOCK = Date.parse("2099-01-01T00:00:00.500Z");

test("a publish gets what another computer published, and keeps the memory here when it is the later one", async (t) => {
  const user = await setUpUser("philLapsley");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  for (const neverCommitted of [false, true]) {
    if (neverCommitted) {
      // As on a computer that has not published since nntp2 has a memory.
      git(user.me, "rm", "-q", at(user.identity));
      git(user.me, "commit", "-qm", "none");
      git(user.me, "push", "-q");
    }
    const id = await publishPost(otherComputer(user));
    t.mock.timers.tick(5000);
    const mine = await writeOwnItem(user.me, user.identity, { body: bytes("not published") });
    const chosen = neverCommitted ? "light" : "dark";
    await changeOwnMemory(user.me, user.identity, look(chosen));
    const { checks } = await run(repositoryTest, pathsOf(user));
    assert.deepEqual(
      checks.filter((c) => c.result === "problem"),
      [],
    );
    assert.match(checks.map((c) => c.detail).join(), /The next publish from this one gets that first/);
    const { pushed, state } = await publish(user.me, user.keyFile);
    assert.deepEqual([pushed, state.problems, state.unpushed], [true, [], 0]);
    assert.ok(fs.existsSync(path.join(user.me, user.identity.publicKey, id)));
    assert.equal(lookOf(await own(user)), chosen);
    // What people get has both posts, and the memory that was kept.
    const there = otherComputer(user);
    for (const item of [id, mine.id])
      assert.ok(fs.existsSync(path.join(there.me, user.identity.publicKey, item)), item);
    assert.equal(lookOf(await own(there)), chosen);
    t.mock.timers.tick(5000);
  }
});

test("the memory that another computer published later is taken whole, though a publish here seals anew", async (t) => {
  const user = await setUpUser("philLapsley");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  await changeOwnMemory(user.me, user.identity, (parts) => withPart(look("dark")(parts), "stopped", ["a".repeat(64)]));
  t.mock.timers.tick(5000);
  const other = otherComputer(user);
  await changeOwnMemory(other.me, user.identity, look("light"));
  await publishPost(other);
  t.mock.timers.tick(5000);
  assert.equal((await publish(user.me, user.keyFile)).pushed, true);
  const { parts } = await own(user);
  assert.deepEqual([lookOf({ parts }), [...stoppedIn(parts)]], ["light", []]);
  assert.equal(lookOf(await own(otherComputer(user))), "light");
});

test("a move gets what another computer published first, and keeps the memory here", async (t) => {
  const user = await setUpUser("philLapsley");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  const id = await publishPost(otherComputer(user));
  t.mock.timers.tick(5000);
  await changeOwnMemory(user.me, user.identity, look("dark"));
  const place = path.join(tempDir("place"), "new.git");
  git(user.me, "init", "-q", "--bare", "-b", "main", place);
  await run(repositoryMove, pathsOf(user), { location: place });
  assert.ok(fs.existsSync(path.join(user.me, user.identity.publicKey, id)));
  assert.equal(lookOf(await own(user)), "dark");
  assert.match(git(place, "ls-tree", "-r", "--name-only", "main"), new RegExp(id));
});

test("the computer that did not move gets what is at the new place, and keeps its memory", inSh, async (t) => {
  const user = await setUpUser("philLapsley");
  t.mock.timers.enable({ apis: ["Date"], now: CLOCK });
  const other = otherComputer(user);
  const place = path.join(tempDir("place"), "new.git");
  git(user.me, "init", "-q", "--bare", "-b", "main", place);
  await run(repositoryMove, pathsOf(user), { location: place });
  await publishProfile(user.me, user.keyFile);
  const id = await publishPost(user);
  t.mock.timers.tick(5000);
  await changeOwnMemory(other.me, user.identity, look("dark"));
  await assert.rejects(publish(other.me, other.keyFile), (e: Error) => {
    assert.match(e.message, /You moved to .* on another computer/);
    runCommands(e.message);
    return true;
  });
  const { pushed, state } = await publish(other.me, other.keyFile);
  assert.deepEqual([pushed, state.problems, state.unpushed], [true, [], 0]);
  assert.ok(fs.existsSync(path.join(other.me, user.identity.publicKey, id)));
  assert.equal(lookOf(await own(other)), "dark");
});

test("the time of a fetch is when it began", async (t) => {
  const user = await setUpUser("philLapsley");
  const theirs = await followed(user, "brianKantor");
  const now = Date.parse("2099-01-01T00:00:00.000Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  const mine = { meDir: user.me, identity: user.identity };
  const fetching = refreshConnections(tempDir("connections"), [line(theirs)], undefined, mine);
  t.mock.timers.tick(60_000);
  await fetching;
  assert.equal((await times(user)).get(theirs.identity.publicKey)!.last, new Date(now).toISOString());
});

test("of two fetches at once that bring the same, one is noted, and the time before stays", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await followed(user, "brianKantor");
  const key = theirs.identity.publicKey;
  const dir = tempDir("connections");
  const mine = { meDir: user.me, identity: user.identity };
  const fetch = () => refreshConnections(dir, [line(theirs)], undefined, mine);
  await fetch();
  const first = (await times(user)).get(key)!;
  await publishAgain(theirs, "brianKantor", "new");
  // The lock holds back both, so that each has fetched before either notes it.
  const lock = ownGitFile(user.me, "nntp2-lock");
  let both: Promise<unknown> | undefined;
  await holdingLock(lock, "busy", async () => {
    // One after the other: git lets one fetch at a time into a copy.
    const one = fetch();
    const copy = path.join(dir, key.slice(0, 16));
    const tip = git(theirs.url, "rev-parse", "main").trim();
    for (let i = 0; i < 500 && git(copy, "rev-parse", "HEAD").trim() !== tip; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    both = Promise.all([one, fetch()]);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });
  // Counted, because they can take the lock in either order, and only one order would show in the times.
  const saves = mock.method(fsPromises, "rename");
  await both;
  const saved = saves.mock.calls.filter((call) => call.arguments[1] === fileOf(user)).length;
  saves.mock.restore();
  assert.equal(saved, 1);
  const second = (await times(user)).get(key)!;
  assert.equal(second.before, first.last);
  assert.ok(Date.parse(second.last) > Date.parse(first.last));
});

test("a fetch that cannot be noted still lists, says so, and is noted by the next one", async (t) => {
  const user = await setUpUser("philLapsley");
  const theirs = await followed(user, "brianKantor");
  const dir = tempDir("connections");
  const mine = { meDir: user.me, identity: user.identity };
  const fetch = () => refreshConnections(dir, [line(theirs)], undefined, mine);
  const { limit } = patience;
  t.after(() => (patience.limit = limit));
  patience.limit = 100;
  const listed = await holdingLock(ownGitFile(user.me, "nntp2-lock"), "busy", fetch);
  patience.limit = limit;
  assert.deepEqual(listed.connections[0]!.warnings, []);
  assert.match(listed.memoryProblem!, /could not be noted: another change .*\. The next fetch tries again\.$/);
  assert.equal((await times(user)).size, 0);
  assert.equal((await fetch()).memoryProblem, undefined);
  assert.equal((await times(user)).size, 1, "though that one brought nothing itself");
  const before = onDisk(user);
  await fetch();
  assert.deepEqual(onDisk(user), before);
});

test(
  "with a repository that cannot be written to, a fetch still lists, and says so",
  notOnWindows("it takes away the right to write with chmod"),
  async (t) => {
    const user = await setUpUser("philLapsley");
    const theirs = await followed(user, "brianKantor");
    t.after(() => fs.chmodSync(user.me, 0o755));
    fs.chmodSync(user.me, 0o555);
    const mine = { meDir: user.me, identity: user.identity };
    const listed = await refreshConnections(tempDir("connections"), [line(theirs)], undefined, mine);
    assert.deepEqual([listed.connections.length, listed.connections[0]!.warnings], [1, []]);
    assert.match(listed.memoryProblem!, /could not be noted: EACCES/);
  },
);

test("connection pull notes the time, and says what is wrong with the memory, also as a command", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await followed(user, "brianKantor");
  const key = theirs.identity.publicKey;
  const paths = pathsOf(user);
  const pull = () => run(connectionPull, paths);
  assert.equal((await pull()).memoryProblem, undefined);
  const first = (await times(user)).get(key)!;
  await publishAgain(theirs, "brianKantor", "new");
  await pull();
  assert.equal((await times(user)).get(key)!.before, first.last);

  const forged = await signedWith(brian, HEADERS, bytes("x"));
  fs.writeFileSync(fileOf(user), forged);
  await publishAgain(theirs, "brianKantor", "newer");
  assert.match((await pull()).memoryProblem!, /not signed by you/);
  fs.writeFileSync(fileOf(user), forged);
  await publishAgain(theirs, "brianKantor", "newest");
  const env = { ...process.env, NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: paths.connectionsDir };
  const args = [path.join(root, "src/cli.ts"), "connection", "pull"];
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { env, encoding: "utf8" });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^warning: .*not signed by you/m);
});

test("a connection who published nothing but a new memory brings nothing, and nothing of it shows", async () => {
  const user = await setUpUser("philLapsley");
  const theirs = await setUpUser("brianKantor");
  await addOwnConnection(user.me, user.identity, line(theirs));
  await writeOwnItem(theirs.me, theirs.identity, { body: bytes("x") });
  await publish(theirs.me, theirs.keyFile);
  const dir = tempDir("connections");
  const mine = { meDir: user.me, identity: user.identity };
  const fetch = () => refreshConnections(dir, [line(theirs)], undefined, mine);
  assert.deepEqual((await fetch()).connections[0]!.warnings, []);
  const before = await times(user);

  await changeOwnMemory(theirs.me, theirs.identity, look("dark"));
  await publish(theirs.me, theirs.keyFile);
  const [view] = (await fetch()).connections;
  assert.deepEqual(view!.warnings, []);
  const copy = path.join(dir, view!.dir);
  assert.equal(git(copy, "rev-parse", "HEAD"), git(theirs.url, "rev-parse", "main"), "it was fetched");
  assert.deepEqual(await times(user), before);
  const tree = await readTree(copy, theirs.identity.publicKey, { checkFiles: true });
  assert.deepEqual([tree.items.length, tree.problems], [1, []]);
  const index = fs.readFileSync(path.join(copy, theirs.identity.publicKey, "index.json"), "utf8");
  assert.ok(!index.includes("memory"));

  // One that breaks every rule is theirs, and says nothing here either.
  fs.writeFileSync(path.join(copy, at(theirs.identity)), "x");
  assert.deepEqual((await readTree(copy, theirs.identity.publicKey)).problems, []);
});

test("memory set refuses what is no part or has the wrong shape, and no message has the value", async () => {
  const user = await setUpUser("philLapsley");
  const wrong = [
    {},
    { part: "log", value: [] },
    { part: "__proto__", value: {} },
    { part: "preferences" },
    { part: "preferences", value: { look: ["Bread"] } },
    { part: "stopped", value: ["Bread"] },
    { part: "fetched", value: "Bread" },
    { part: "fetched", value: { Bread: 1 } },
    { part: "fetched", value: { Bread: { last: SAVED } } },
    { part: "fetched", value: { ["b".repeat(64)]: { last: "Bread" } } },
    { part: "fetched", value: { ["b".repeat(64)]: { last: SAVED, before: "Bread" } } },
    { part: "fetched", value: { ["b".repeat(64)]: { last: SAVED, Bread: 1 } } },
    { part: "stopped", value: [], confirm: "Bread" },
    { part: "publishing", value: { when: { value: "at-once", chosen: SAVED } } },
  ];
  for (const given of wrong) {
    assert.throws(
      () => memorySet.input(given),
      (e) => e instanceof Refused && !/Bread/.test(e.message),
      JSON.stringify(given),
    );
  }
  const whole = { part: "fetched", value: { ["b".repeat(64)]: { last: SAVED, before: SAVED } } };
  assert.deepEqual(memorySet.input(whole), { ...whole, confirm: false });
  const env = { ...process.env, NNTP2_ME_DIR: user.me, NNTP2_CONNECTIONS_DIR: tempDir("connections") };
  // The error of `JSON.parse` for the second has the text.
  for (const value of ['{"Bread', '{"look":Bread}', '["Bread"]']) {
    const args = [path.join(root, "src/cli.ts"), "memory", "set", "stopped", value];
    const { status, stdout, stderr } = spawnSync(process.execPath, args, { env, encoding: "utf8" });
    assert.equal(status, 2);
    assert.doesNotMatch(stdout + stderr, /Bread/);
  }
  const large = run(memorySet, pathsOf(user), { part: "preferences", value: { x: "Bread".repeat(300_000) } });
  await assert.rejects(
    large,
    (e) => e instanceof Refused && /holds at most/.test(e.message) && !/Bread/.test(e.message),
  );
  assert.equal((await own(user)).parts.size, 0);
});

test("a private item is still sealed and opened as before", async () => {
  const { raw } = await writeItem(brian, { body: bytes("note"), readers: [] });
  assert.equal(new TextDecoder().decode((await readItem(raw, undefined, await encryptionOf(brian))).body), "note");
});
