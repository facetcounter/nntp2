/**
 * Bringing content forward when the format changes. This whole file runs as
 * if the format had changed twice: it puts two changesets of its own in place
 * of the real list, so everything from `src/` is imported after that.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { mock, test } from "node:test";
import type { Changeset, Content } from "../src/signed.ts";

const has = ({ headers }: Content, key: string) => headers.some((h) => h.key === key);
const rename = (content: Content, from: string, to: string): Content => ({
  ...content,
  headers: content.headers.map((h) => (h.key === from ? { ...h, key: to } : h)),
});
const append = (content: Content, words: string): Content => ({
  ...content,
  body: new TextEncoder().encode(new TextDecoder().decode(content.body) + words),
});
/** The outside of a private item, whose body no changeset may touch. */
const isOutside = ({ headers }: Content) => headers.some((h) => h.key === "type" && h.value.includes("private"));
const isEmoji = ({ headers }: Content) => headers.some((h) => h.key === "type" && h.value.includes("reaction"));

/** Version 2 calls `subject` `title`, and `x-colour` `x-color`. */
const two: Changeset = {
  what: "A subject is called a title.",
  profile(content) {
    // What a test does to see a changeset whose profile does not read.
    if (has(content, "x-unhandle")) return { ...content, headers: [...content.headers, { key: "handle", value: "!" }] };
    return rename(content, "x-colour", "x-color");
  },
  item(content) {
    // What a test does to see a changeset that breaks a rule.
    if (has(content, "x-renumber")) return rename(content, "version", "number");
    if (has(content, "x-readdress")) return rename(content, "to", "for");
    return rename(content, "subject", "title");
  },
};
/** Version 3 ends every text with a mark. It fails on a file that has not been through version 2. */
const three: Changeset = {
  what: "Every text ends with a mark.",
  profile(content) {
    assert.ok(!has(content, "x-colour"), "out of order");
    return append(content, "[3]");
  },
  item(content) {
    assert.ok(!has(content, "subject"), "out of order");
    if (has(content, "x-throw")) throw new Error("a bug in the changeset");
    return isEmoji(content) || isOutside(content) ? content : append(content, "[3]");
  },
};
mock.module(new URL("../src/changesets/index.ts", import.meta.url).href, { exports: { CHANGESETS: [two, three] } });

const { buildFeed } = await import("../src/feed.ts");
const { readItem } = await import("../src/item.ts");
const { readProfile } = await import("../src/profile.ts");
const { FORMAT, formatContent, InvalidFile, NewerFormat, readSigned } = await import("../src/signed.ts");
const { concat, loadIdentity, newIdentity } = await import("../src/keys.ts");
const { formatMember, MESSAGE_TYPE } = await import("../src/message.ts");
const { PRIVATE_TYPE } = await import("../src/private.ts");
const { encryptionOf, partsOf, seal } = await import("../src/seal.ts");
const { writeOwnItem } = await import("../src/own/items.ts");
const { addOwnConnection, readOwnProfile, updateOwnProfile } = await import("../src/own/profile.ts");
const { publish, publishState } = await import("../src/own/publish.ts");
const { UpgradeError, upgradeOwn } = await import("../src/own/upgrade.ts");
const { openImage } = await import("../src/image.ts");
const { readTree } = await import("../src/tree.ts");
const { repositoryUpgrade } = await import("../src/verbs/repository.ts");
const { git, newUser, signedAt, tempDir } = await import("./helpers.ts");

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const WHEN = "2026-12-09T00:00:00Z";
const POST = "a".repeat(32);
const REPLY = "b".repeat(32);

type Me = Awaited<ReturnType<typeof newUser>>;

/** Writes one of the user's own items, in any version of the format. */
async function put(
  { me, identity }: Me,
  id: string,
  format: number,
  more: [string, string][] = [],
  body = "hi",
  version = 1,
): Promise<string> {
  const file = path.join(me, identity.publicKey, id, `${version}.txt`);
  const headers: [string, string][] = [
    ["id", id],
    ["version", String(version)],
    ["created", WHEN],
    ["type", "text/markdown"],
  ];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await signedAt(identity, format, [...headers, ...more], body));
  return file;
}

/** A user who published a profile, a post and a reply to it, all in version 1. */
async function oldUser(): Promise<Me & { post: string; reply: string; profile: string }> {
  const user = await newUser("brianKantor");
  const { me, identity } = user;
  const profile = path.join(me, identity.publicKey, "profile.txt");
  const headers: [string, string][] = [
    ["handle", "brianKantor"],
    ["updated", WHEN],
    ["x-colour", "green"],
  ];
  fs.writeFileSync(profile, await signedAt(identity, 1, headers, "I count."));
  const post = await put(user, POST, 1, [
    ["subject", "Hello"],
    ["x-mood", "calm"],
  ]);
  const reply = await put(user, REPLY, 1, [["ref", `${identity.publicKey}/${POST}/1`]], "yes");
  await publish(me, user.keyFile);
  return { ...user, post, reply, profile };
}

/** Every file in `me/` but git's own, with its bytes. */
function bytesIn(dir: string): Map<string, string> {
  const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
  return new Map(
    files
      .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
      .filter((f) => !f.startsWith(".git" + path.sep))
      .sort()
      .map((f) => [f, fs.readFileSync(path.join(dir, f), "hex")]),
  );
}

test("the changesets are in place", () => assert.equal(FORMAT, 3));

test("a file reads as the newest format has it, from any version, and is not written", async () => {
  const user = await oldUser();
  const before = bytesIn(user.me);
  const { profile, items, problems } = await readTree(user.me, user.identity.publicKey);
  assert.deepEqual(problems, []);
  assert.deepEqual([profile!.format, profile!.bio], [1, "I count.[3]"]);
  assert.deepEqual(profile!.others, [{ key: "x-color", value: "green" }]);
  const post = items.find((i) => i.key.id === POST)!;
  assert.deepEqual([post.format, post.title, text(post.body)], [1, "Hello", "hi[3]"]);
  assert.deepEqual(bytesIn(user.me), before);

  const at2 = await put(user, "c".repeat(32), 2, [["title", "Two"]]);
  const at3 = await put(user, "d".repeat(32), 3, [["title", "Three"]]);
  const read = async (file: string) => readItem(new Uint8Array(fs.readFileSync(file)));
  assert.deepEqual([(await read(at2)).title, text((await read(at2)).body)], ["Two", "hi[3]"]);
  assert.deepEqual([(await read(at3)).title, text((await read(at3)).body)], ["Three", "hi"], "already there");
  await assert.rejects(read(await put(user, "e".repeat(32), 4)), NewerFormat);
});

test("an old file that was changed is refused before any changeset sees it", async () => {
  const user = await oldUser();
  const file = await put(user, "c".repeat(32), 1, [["x-throw", "yes"]]);
  const raw = new Uint8Array(fs.readFileSync(file));
  await assert.rejects(readItem(raw), /a bug in the changeset/);
  raw[raw.length - 1]! ^= 1;
  await assert.rejects(readItem(raw), (e) => e instanceof InvalidFile && /signature/.test(e.message));
});

test("a changeset may not change what is the same in every version", async () => {
  const user = await oldUser();
  const file = await put(user, "c".repeat(32), 1, [["x-renumber", "yes"]]);
  await assert.rejects(readItem(new Uint8Array(fs.readFileSync(file))), /the changeset to version 2 changed a header/);
});

test("an upgrade signs every older file again in place, and replies still find their post", async () => {
  const user = await oldUser();
  const { me, identity, keyFile } = user;
  await put(user, POST, 2, [["title", "Hello again"]], "more", 2);
  await publish(me, keyFile);
  const state = await publishState(me, keyFile);
  assert.deepEqual([state.older, state.upgrades], [4, [two.what, three.what]]);
  assert.deepEqual(state.problems, [], "older files do not stop a publish");
  const names = [...bytesIn(me).keys()];
  const read = () => readTree(me, identity.publicKey);
  const before = await read();

  const paths = { meDir: me, keyFile, connectionsDir: tempDir("connections") };
  const { upgraded, ...after } = await repositoryUpgrade.run(paths);
  assert.deepEqual(upgraded, { files: 4, changes: [two.what, three.what] });
  assert.deepEqual([after.older, after.upgrades, after.problems], [0, [], []]);
  assert.deepEqual([...bytesIn(me).keys()], names, "the same files, and none left beside them");
  assert.deepEqual(
    after.changes.map((c) => c.kind),
    ["changed", "changed", "changed", "changed"],
    "there to publish, and not published",
  );

  const now = await read();
  // Signing again changes the bytes, so the format and the hash of each file change, and nothing else.
  const plain = (items: typeof now.items) => items.map((item) => ({ ...item, format: 0, hash: "" }));
  assert.deepEqual(plain(now.items), plain(before.items), "each reads as it did");
  assert.ok([now.profile!, ...now.items].every((f) => f.format === 3));
  assert.ok(Date.parse(now.profile!.updated) > Date.parse(WHEN), "the profile is the newest there is");
  assert.deepEqual(now.profile!.others, [{ key: "x-color", value: "green" }]);
  assert.match(fs.readFileSync(user.post, "utf8"), /^x-mood: calm$/m, "a header that no one knows is kept");

  const first = now.items.filter((i) => i.key.version === 1);
  const { threads } = buildFeed(first, identity.publicKey, new Map());
  assert.equal(threads.length, 1);
  assert.equal(threads[0]!.item!.edited, false);
  assert.deepEqual([threads[0]!.replies.length, threads[0]!.replies[0]!.toVersion], [1, undefined]);

  const done = bytesIn(me);
  assert.deepEqual(await upgradeOwn(me, identity), { files: 0, changes: [] });
  assert.deepEqual(bytesIn(me), done, "a second run changes nothing");
  await publish(me, keyFile);
  assert.equal(git(me, "status", "--porcelain"), "");
});

test("when one file cannot be upgraded, none is, and the message names it", async () => {
  const user = await oldUser();
  await put(user, "f".repeat(32), 1, [["x-throw", "yes"]]);
  const before = bytesIn(user.me);
  await assert.rejects(
    upgradeOwn(user.me, user.identity),
    (e) => e instanceof UpgradeError && /nothing was upgraded.*f{32}\/1\.txt: a bug/.test(e.message),
  );
  assert.deepEqual(bytesIn(user.me), before);
});

test("a profile that would not read after its upgrade stops it, and nothing is written", async () => {
  const user = await oldUser();
  const headers: [string, string][] = [
    ["updated", WHEN],
    ["x-unhandle", "yes"],
  ];
  fs.writeFileSync(user.profile, await signedAt(user.identity, 1, headers, "I count."));
  const before = bytesIn(user.me);
  await assert.rejects(
    upgradeOwn(user.me, user.identity),
    (e) => e instanceof UpgradeError && /nothing was upgraded.*profile\.txt: bad handle/.test(e.message),
  );
  assert.deepEqual(bytesIn(user.me), before);
});

test("a file that is not signed, or is newer, is left as it is, and the rest are upgraded", async () => {
  const user = await oldUser();
  const bad = path.join(user.me, user.identity.publicKey, "c".repeat(32), "1.txt");
  fs.mkdirSync(path.dirname(bad));
  fs.writeFileSync(bad, "not signed");
  const newer = await put(user, "d".repeat(32), 4);
  const [a, b] = [fs.readFileSync(bad), fs.readFileSync(newer)];
  assert.equal((await upgradeOwn(user.me, user.identity)).files, 3);
  assert.deepEqual([fs.readFileSync(bad), fs.readFileSync(newer)], [a, b]);
});

test("an upgrade that was stopped after one file is finished by the next", async (t) => {
  const user = await oldUser();
  const rename = t.mock.method(fsp, "rename");
  rename.mock.mockImplementationOnce(() => Promise.reject(new Error("the disk is full")), 1);
  await assert.rejects(upgradeOwn(user.me, user.identity), /the disk is full/);
  const state = await publishState(user.me, user.keyFile);
  assert.deepEqual([state.older, state.problems], [2, []], "one is done, and every file still verifies");
  assert.equal(fs.readdirSync(user.me).filter((f) => f.startsWith(".saving-")).length, 0);
  assert.equal((await upgradeOwn(user.me, user.identity)).files, 2);
  assert.equal((await publishState(user.me, user.keyFile)).older, 0);
});

test("a connection that is added during a slow upgrade is kept, and so is every upgraded file", async (t) => {
  const user = await oldUser();
  const { me, identity, keyFile } = user;
  const real = fsp.rename.bind(fsp);
  const started = Promise.withResolvers<void>();
  // The first file waits just before it is put in place, when the profile is made already.
  t.mock.method(fsp, "rename").mock.mockImplementationOnce(async (from, to) => {
    started.resolve();
    await new Promise((resolve) => setTimeout(resolve, 500));
    return real(from, to);
  });
  const upgrading = upgradeOwn(me, identity);
  await started.promise;
  const connection = { publicKey: "a".repeat(64), type: "pull", location: "https://example.com/x.git", others: [] };
  await Promise.all([upgrading, addOwnConnection(me, identity, connection)]);
  const profile = (await readOwnProfile(me, identity.publicKey))!;
  assert.deepEqual([profile.connections.length, profile.bio], [1, "I count.[3]"]);
  assert.equal((await upgrading).files, 3);
  const state = await publishState(me, keyFile);
  assert.deepEqual([state.older, state.problems], [0, []]);
});

test("what the user writes is in the newest format, and moves nothing else", async () => {
  const user = await oldUser();
  const { me, identity, keyFile } = user;
  const post = fs.readFileSync(user.post);
  await updateOwnProfile(me, identity, { handle: "brian" });
  const key = await writeOwnItem(me, identity, { body: new TextEncoder().encode("new") });
  const profile = await readProfile(new Uint8Array(fs.readFileSync(user.profile)));
  assert.deepEqual([profile.format, profile.handle, profile.bio], [3, "brian", "I count.[3]"]);
  const raw = fs.readFileSync(path.join(me, identity.publicKey, key.id, "1.txt"), "utf8");
  assert.match(raw, /^nntp2: 3$/m);
  assert.deepEqual(fs.readFileSync(user.post), post);
  assert.equal((await publishState(me, keyFile)).older, 2);
});

test("a tree that version 1 wrote is upgraded whole", async () => {
  const user = await newUser("facetcounter-test");
  // The key that signed the files in `test/formats/`.
  const identity = await loadIdentity("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
  fs.writeFileSync(user.keyFile, identity.secret + "\n");
  fs.rmSync(path.join(user.me, user.identity.publicKey), { recursive: true });
  fs.cpSync(path.join(import.meta.dirname, "formats/1"), user.me, { recursive: true });
  assert.equal((await upgradeOwn(user.me, identity)).files, 9);
  const state = await publishState(user.me, user.keyFile);
  assert.deepEqual([state.older, state.problems], [0, []]);
  const { items, files } = await readTree(user.me, identity.publicKey, { checkFiles: true });
  assert.deepEqual([items.length, items[0]!.files], [4, files.filter((name) => !name.endsWith(".sealed"))]);
  // A private post is sealed again, and still opens its picture, whose file is as it was.
  const opened = await readTree(user.me, identity.publicKey, { encryption: await encryptionOf(identity) });
  const [name, key] = opened.items.flatMap((item) => [...(item.fileKeys ?? [])])[0]!;
  assert.ok(
    await openImage(key, new Uint8Array(fs.readFileSync(path.join(user.me, identity.publicKey, "files", name)))),
  );
});

const PRIVATE = "d".repeat(32);
const brian = await newIdentity();
const phil = await newIdentity();

const DINNER: [string, string][] = [
  ["type", "text/markdown"],
  ["subject", "Dinner"],
];

/** Writes a private item of the user's, as version 1 of the format had it, for themselves and for Brian. */
async function putPrivate(
  { me, identity }: Me,
  more: [string, string][] = [],
  to = [brian],
  own = true,
  what = DINNER,
) {
  const key = `${identity.publicKey}/${PRIVATE}/1`;
  const inner: [string, string][] = [
    ["nntp2", "1"],
    ...what,
    ...more,
    ...to.map((who): [string, string] => ["to", who.publicKey]),
  ];
  const headers = (list: [string, string][]) => list.map(([name, value]) => ({ key: name, value }));
  const body = new TextEncoder().encode("At eight.");
  const readers = await Promise.all((own ? [identity, ...to] : to).map(encryptionOf));
  const sealed = await seal(
    key,
    readers.map((e) => e.encryptKey),
    formatContent({ headers: headers(inner), body }),
  );
  const signed = formatContent({
    headers: headers([
      ["nntp2", "1"],
      ["author", identity.publicKey],
      ["id", PRIVATE],
      ["version", "1"],
      ["created", WHEN],
      ["type", PRIVATE_TYPE],
    ]),
    body: sealed,
  });
  const file = path.join(me, `${key}.txt`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, concat(new TextEncoder().encode(`sig: ${await identity.sign(signed)}\n`), signed));
  const read = async (who: typeof identity) =>
    readItem(new Uint8Array(fs.readFileSync(file)), undefined, await encryptionOf(who));
  return {
    file,
    read,
    parts: async () => partsOf((await readSigned(new Uint8Array(fs.readFileSync(file)))).before.body),
  };
}

test("an old private post reads the same before and after an upgrade, to the same people and no one else", async () => {
  const user = await oldUser();
  const { file, read, parts } = await putPrivate(user, [["x-mood", "calm"]]);
  const plain = async (who: typeof brian) => {
    // Signing again changes the bytes, so the hash changes with the format.
    const { format, ...item } = await read(who);
    return [format, { ...item, hash: "", body: text(item.body) }] as const;
  };
  const readers = [user.identity, brian];
  const before = await Promise.all(readers.map(plain));
  for (const [format, item] of before) {
    assert.deepEqual([format, item.title, item.body, item.to], [1, "Dinner", "At eight.[3]", [brian.publicKey]]);
  }
  const was = await parts();
  assert.equal((await publishState(user.me, user.keyFile)).older, 4);

  // Brian is no connection of theirs, so there is no encryption key of his to find.
  assert.equal((await upgradeOwn(user.me, user.identity)).files, 4);
  const after = await Promise.all(readers.map(plain));
  assert.deepEqual(
    after.map(([format]) => format),
    [3, 3],
  );
  assert.deepEqual(
    after.map(([, item]) => item),
    before.map(([, item]) => item),
  );
  assert.equal((await read(phil)).type, PRIVATE_TYPE);
  const now = await parts();
  assert.deepEqual(now.head, was.head, "the commitment, the count and every slot");
  assert.notDeepEqual(now.salt, was.salt);
  assert.notDeepEqual(now.sealed, was.sealed);
  assert.ok(!fs.readFileSync(file).includes("eight"));
  assert.equal((await publishState(user.me, user.keyFile)).older, 0);
  assert.equal((await upgradeOwn(user.me, user.identity)).files, 0);
});

test("an upgraded message keeps its group, and where each person in it publishes", async () => {
  const user = await oldUser();
  const members = [user.identity, brian].map(({ publicKey }, i) => ({
    publicKey,
    location: `https://example.com/${i}.git`,
  }));
  const lines = members.map((m): [string, string] => ["member", formatMember(m)]);
  const { read } = await putPrivate(user, lines, [brian], true, [["type", MESSAGE_TYPE]]);
  await upgradeOwn(user.me, user.identity);
  for (const who of [user.identity, brian]) {
    const item = await read(who);
    assert.deepEqual([item.format, item.type, item.to, item.members], [3, MESSAGE_TYPE, [brian.publicKey], members]);
  }
});

test("a changeset that alters who a private post is for stops the whole upgrade", async () => {
  const user = await oldUser();
  await putPrivate(user, [["x-readdress", "yes"]]);
  const before = bytesIn(user.me);
  await assert.rejects(
    upgradeOwn(user.me, user.identity),
    (e) => e instanceof UpgradeError && /d{32}\/1\.txt: .*no version may change/.test(e.message),
  );
  assert.deepEqual(bytesIn(user.me), before);
});

test("an old private post whose body was replaced is never opened by an upgrade, nor signed again", async () => {
  const user = await oldUser();
  const lines = async (title: string) => {
    const { file, read } = await putPrivate(user, [], [brian], true, [
      ["type", "text/markdown"],
      ["subject", title],
    ]);
    assert.equal((await read(user.identity)).title, title);
    const raw = fs.readFileSync(file);
    const end = raw.indexOf("\n") + 1;
    return { file, sig: raw.subarray(0, end), signed: raw.subarray(end) };
  };
  const { sig } = await lines("Dinner");
  const { file, signed } = await lines("Not by the user");
  // Sealed to the same readers for the same item, which anyone can do, under the signature of the real one.
  const forged = Buffer.concat([sig, signed]);
  fs.writeFileSync(file, forged);

  const tries = mock.method(crypto.subtle, "decapsulateBits");
  try {
    assert.equal((await upgradeOwn(user.me, user.identity)).files, 3);
    assert.equal(tries.mock.callCount(), 0);
  } finally {
    tries.mock.restore();
  }
  assert.ok(fs.readFileSync(file).equals(forged));
});

test("a private post of the user's own that does not open is left alone, and is not counted as older", async () => {
  const user = await oldUser();
  const { file } = await putPrivate(user, [], [brian], false);
  // It says one reader and has the one slot, which is not its author's.
  const bytes = fs.readFileSync(file);
  const state = await publishState(user.me, user.keyFile);
  assert.deepEqual([state.older, state.problems], [3, []]);
  assert.equal((await upgradeOwn(user.me, user.identity)).files, 3);
  assert.deepEqual(fs.readFileSync(file), bytes);
});
