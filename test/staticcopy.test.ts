/** Reading someone who publishes on a static host, which here is a directory. Nothing reaches a network. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mock, test } from "node:test";
import * as real from "../src/fetchfile.ts";
import type { Bytes, Identity } from "../src/keys.ts";
import type { Connection, Profile } from "../src/profile.ts";

/** What was asked for since it was last emptied, as paths on the host. */
let asked: string[] = [];
/** What the host does in place of sending the file, by the path. */
const instead = new Map<string, () => Bytes>();
/** The directory that each host serves. */
const hosts = new Map<string, string>();

const fetchFile: real.FetchFile = async (url, most) => {
  const { host, pathname } = new URL(url);
  const file = decodeURIComponent(pathname.slice(1));
  asked.push(file);
  const other = instead.get(file);
  if (other !== undefined) return other();
  const dir = hosts.get(host);
  if (dir === undefined) throw new Error(`getaddrinfo ENOTFOUND ${host}`);
  const raw = await fs.promises.readFile(path.join(dir, file)).catch(() => undefined);
  if (raw === undefined) throw new real.NotServed("the host has no such file (404)");
  if (raw.length > most) throw new real.NotServed("it is larger than 5 MB");
  return new Uint8Array(raw);
};
mock.module(new URL("../src/fetchfile.ts", import.meta.url).href, { exports: { ...real, fetchFile } });

const { connect, findConnections, listConnections, moveConnection, profileAt, refreshConnections, verifyConnections } =
  await import("../src/connections.ts");
const { makeCopy } = await import("../src/copies.ts");
const { buildIndex } = await import("../src/indexfile.ts");
const { writeItem } = await import("../src/item.ts");
const { newIdentity } = await import("../src/keys.ts");
const { readOwnProfile } = await import("../src/own/profile.ts");
const { writeProfile } = await import("../src/profile.ts");
const { FORMAT } = await import("../src/signed.ts");
const { followedSince } = await import("../src/since.ts");
const { readTree, readTrees } = await import("../src/tree.ts");
const { troubleshoot } = await import("../src/troubleshoot.ts");
const { feedOf } = await import("../src/verbs/feed.ts");
const { git, publishedUser, newUser, signedAt, tempDir } = await import("./helpers.ts");
const { sealImage } = await import("../src/image.ts");
const { sealFile } = await import("../src/seal.ts");
const { IMAGES } = await import("./images.ts");

const sha256 = (raw: Uint8Array) => createHash("sha256").update(raw).digest("hex");

interface Host {
  readonly identity: Identity;
  readonly location: string;
  /** What the host serves. */
  readonly dir: string;
  readonly tree: string;
}

const HOST = "pub.example.com";

async function index({ identity, dir, tree }: Pick<Host, "identity" | "dir" | "tree">): Promise<void> {
  const text = buildIndex(identity.publicKey, await readTree(dir, identity.publicKey));
  fs.writeFileSync(path.join(tree, "index.json"), text);
}

/** Brian, who publishes on a static host. */
async function brian(name = HOST): Promise<Host> {
  const identity = await newIdentity();
  const dir = tempDir("host");
  const tree = path.join(dir, identity.publicKey);
  fs.mkdirSync(path.join(tree, "files"), { recursive: true });
  hosts.set(name, dir);
  const host = { identity, location: `files+https://${name}/`, dir, tree };
  await publishProfile(host, { updated: "2026-01-01T00:00:00Z" });
  return host;
}

async function publishProfile(host: Host, more: Partial<Profile>): Promise<void> {
  const raw = await writeProfile(host.identity, { handle: "brianKantor", ...more });
  fs.writeFileSync(path.join(host.tree, "profile.txt"), raw);
  await index(host);
}

/** Publishes a post, or a new version of one, and gives its path in the tree. */
async function post(host: Host, text: string, more: Partial<Parameters<typeof writeItem>[1]> = {}): Promise<string> {
  const { raw, key } = await writeItem(host.identity, { body: new TextEncoder().encode(text), ...more });
  fs.mkdirSync(path.join(host.tree, key.id), { recursive: true });
  const file = `${key.id}/${key.version}.txt`;
  fs.writeFileSync(path.join(host.tree, file), raw);
  await index(host);
  return file;
}

const line = ({ identity, location }: Host, more: Partial<Connection> = {}): Connection => ({
  publicKey: identity.publicKey,
  type: "pull",
  location,
  alias: "brian",
  others: [],
  ...more,
});

/** Pulls Brian, and gives his view, what was asked of the host, and the files in the copy. */
async function pull(dir: string, connection: Connection) {
  asked = [];
  const { connections } = await refreshConnections(dir, [connection]);
  const tree = path.join(dir, "brian", connection.publicKey);
  const files = fs.existsSync(tree)
    ? fs
        .readdirSync(tree, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => path.relative(tree, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
        .sort()
    : [];
  assert.deepEqual(
    fs.readdirSync(dir).filter((name) => name.startsWith(".incoming-")),
    [],
    "nothing is left behind",
  );
  return { view: connections[0]!, asked: asked.map((f) => f.slice(65)), files };
}

test("a pull brings a post, an edit, an image and a removal, and fetches only what is new", async () => {
  const host = await brian();
  const first = await post(host, "Hello");
  const dir = tempDir("connections");
  const before = await listConnections(dir, [line(host)]);
  assert.deepEqual(before.connections[0]?.warnings, ["not fetched yet"]);

  const one = await pull(dir, line(host));
  assert.deepEqual(one.view.warnings, []);
  assert.equal(one.view.cloned, true);
  assert.equal(one.view.profile?.handle, "brianKantor");
  assert.ok(one.view.fetchedAt);
  assert.deepEqual(one.files, [first, "index.json", "profile.txt"].sort());

  assert.deepEqual((await pull(dir, line(host))).asked, ["index.json"], "nothing changed");

  const [id] = first.split("/");
  const edit = await post(host, "Hello again", { id: id!, version: 2 });
  const name = `${sha256(IMAGES.png)}.png`;
  fs.writeFileSync(path.join(host.tree, "files", name), IMAGES.png);
  const photo = await post(host, "A photo", { files: [name] });
  const two = await pull(dir, line(host));
  assert.deepEqual(two.asked.sort(), [edit, `files/${name}`, "index.json", photo].sort());
  assert.deepEqual(two.view.warnings, []);
  const verified = await verifyConnections(dir, [line(host)]);
  assert.deepEqual([verified.connections[0]?.items, verified.connections[0]?.problems], [3, []]);

  fs.rmSync(path.join(host.tree, id!), { recursive: true });
  await index(host);
  const three = await pull(dir, line(host));
  assert.deepEqual(three.asked, ["index.json"]);
  assert.deepEqual(three.files, [`files/${name}`, "index.json", photo, "profile.txt"].sort());
});

test("a file that is stale, missing or too large is left as it was, or out, and the next pull looks again", async (t) => {
  t.after(() => instead.clear());
  const host = await brian();
  const kept = await post(host, "Hello");
  const dir = tempDir("connections");
  await pull(dir, line(host));

  const [stale, missing, large] = [await post(host, "1"), await post(host, "2"), await post(host, "3")];
  await publishProfile(host, { bio: "New", updated: "2026-01-02T00:00:00Z" });
  const at = (file: string) => `${host.identity.publicKey}/${file}`;
  instead.set(at(stale), () => new TextEncoder().encode("an old one"));
  instead.set(at(missing), () => {
    throw new real.NotServed("the host has no such file (404)");
  });
  instead.set(at(large), () => {
    throw new real.NotServed("it is larger than 5 MB");
  });
  const oldProfile = new Uint8Array(fs.readFileSync(path.join(dir, "brian", at("profile.txt"))));
  instead.set(at("profile.txt"), () => oldProfile);

  const one = await pull(dir, line(host));
  assert.deepEqual(one.view.warnings, ["Some files are not up to date yet. Pull again later."]);
  assert.equal(one.view.unreachable, undefined);
  assert.equal(one.view.profile?.bio, "");
  assert.deepEqual(one.files, [kept, "profile.txt"].sort());
  const again = await listConnections(dir, [line(host)]);
  assert.deepEqual(again.connections[0]?.warnings, one.view.warnings, "it is told from the disk");

  instead.clear();
  const two = await pull(dir, line(host));
  assert.deepEqual(two.view.warnings, []);
  assert.equal(two.view.profile?.bio, "New");
  assert.deepEqual(two.asked.sort(), ["index.json", "profile.txt", stale, missing, large].sort());
});

test("an index that is wrong, a profile that is older or forged, and a host that is gone leave the copy", async (t) => {
  t.after(() => instead.clear());
  const host = await brian();
  await post(host, "Hello");
  await publishProfile(host, { updated: "2026-02-01T00:00:00Z" });
  const dir = tempDir("connections");
  const good = await pull(dir, line(host));
  const refused = async (why: RegExp) => {
    const { view, files } = await pull(dir, line(host));
    assert.match(view.warnings[0] ?? "", why);
    assert.equal(view.unreachable, true);
    assert.equal(view.fetchedAt, good.view.fetchedAt, "the time is that of the last one that worked");
    assert.equal(view.profile?.updated, "2026-02-01T00:00:00Z");
    assert.deepEqual(files, good.files);
  };
  const file = path.join(host.tree, "index.json");
  const text = fs.readFileSync(file, "utf8");

  fs.writeFileSync(file, text.replace(/"files": \[\]/, '"files": ["../../../me/identity.key"]'));
  await refused(/bad file name/);
  fs.writeFileSync(file, text.replace(/"nntp2": \d+/, '"nntp2": 999'));
  await refused(/newer version of nntp2/);
  fs.writeFileSync(file, "<html>");
  await refused(/not JSON/);

  await publishProfile(host, { updated: "2026-01-01T00:00:00Z" });
  await refused(/older than the one in your copy/);

  // Signed by someone else. The index is not signed, so the host can write any hash in it.
  const forged = await writeProfile(await newIdentity(), { handle: "brianKantor" });
  fs.writeFileSync(path.join(host.tree, "profile.txt"), forged);
  fs.writeFileSync(file, text.replace(/"profile": "[0-9a-f]+"/, `"profile": "${sha256(forged)}"`));
  await refused(/could not fetch: .*(author|sign)/i);

  hosts.delete(HOST);
  await refused(/ENOTFOUND/);
});

test("a host that is gone half way leaves the copy", async (t) => {
  t.after(() => instead.clear());
  const host = await brian();
  const dir = tempDir("connections");
  const good = await pull(dir, line(host));
  await post(host, "1");
  const lost = await post(host, "2");
  instead.set(`${host.identity.publicKey}/${lost}`, () => {
    throw new Error("timed out: nothing came for 30 seconds");
  });
  const { view, files } = await pull(dir, line(host));
  assert.match(view.warnings[0] ?? "", /timed out/);
  assert.deepEqual(files, good.files);
});

test("connecting needs the public key, and then adds the line and the copy", async () => {
  const host = await brian();
  await post(host, "Hello");
  const phil = await newUser("philLapsley");
  const dir = tempDir("connections");
  const { publicKey: key } = host.identity;
  const { location } = host;
  asked = [];
  await assert.rejects(connect(phil.me, phil.identity, dir, { location }), /whole connection line/);
  await assert.rejects(
    connect(phil.me, phil.identity, dir, { location: location.slice(0, -1), key }),
    /ends with "\/"/,
  );
  assert.deepEqual(asked, []);
  await assert.rejects(
    connect(phil.me, phil.identity, dir, { location, key: phil.identity.publicKey }),
    /could not copy .* no such file/,
  );

  const view = await connect(phil.me, phil.identity, dir, { location, key });
  assert.deepEqual([view.dir, view.cloned, view.warnings], ["brianKantor", true, []]);
  const own = await readOwnProfile(phil.me, phil.identity.publicKey);
  assert.deepEqual(
    own!.connections.map((c) => [c.publicKey, c.location, c.handle]),
    [[key, location, "brianKantor"]],
  );
  const items = await readTrees(phil.me, phil.identity.publicKey, dir, own!.connections);
  assert.equal(items.length, 1);
});

test("finding and testing an address read the profile when the key is known, and ask for the line when not", async () => {
  const host = await brian();
  const { location } = host;
  const { publicKey } = host.identity;
  const phil = await newUser("philLapsley");
  const own = (await readOwnProfile(phil.me, phil.identity.publicKey))!;
  const { found } = await findConnections(own, location);
  assert.match(found[0]?.problem ?? "", /whole connection line/);
  assert.equal((await profileAt(location, undefined, publicKey)).handle, "brianKantor");

  const dir = tempDir("connections");
  const connection = line(host);
  await pull(dir, connection);
  const results = async () =>
    (await troubleshoot(dir, location, { connection, connections: [connection] })).checks.map((c) => c.result);
  assert.deepEqual(await results(), ["ok", "ok"]);
  hosts.delete(HOST);
  assert.deepEqual(await results(), ["problem", "ok"]);
  const [check] = (await troubleshoot(dir, location, { connection })).checks;
  assert.match(check?.fix ?? "", /cannot find the host/);

  hosts.set(HOST, host.dir);
  const newer = await signedAt(host.identity, FORMAT + 1, [["handle", "brianKantor"]]);
  fs.writeFileSync(path.join(host.tree, "profile.txt"), newer);
  const [ahead] = (await troubleshoot(dir, location, { connection, connections: [connection] })).checks;
  assert.equal(ahead?.result, "problem");
  assert.match(ahead?.fix ?? "", /^Update nntp2: [^.]*\.$/, "and nothing about another address");
});

test("a copy is made again when the address changes between a repository and a static host", async () => {
  const user = await publishedUser("brianKantor");
  const dir = tempDir("connections");
  const identity = user.identity;
  const clone: Connection = {
    publicKey: identity.publicKey,
    type: "pull",
    location: user.url,
    alias: "brian",
    others: [],
  };
  const host = {
    identity,
    dir: user.work,
    tree: path.join(user.work, identity.publicKey),
    location: `files+https://${HOST}/`,
  };
  hosts.set(HOST, host.dir);
  await index(host);
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", "index");
  git(user.work, "push", "-q", "origin", "main");
  await pull(dir, clone);
  assert.ok(fs.existsSync(path.join(dir, "brian", identity.publicKey, "index.json")), "it has the same index");

  const files = await pull(dir, line(host));
  assert.deepEqual(files.view.warnings, []);
  assert.equal(fs.existsSync(path.join(dir, "brian", ".git")), false);

  const [before] = (await listConnections(dir, [clone])).connections;
  assert.match(before?.warnings.join() ?? "", /the copy is from a static host/);
  const back = await pull(dir, clone);
  assert.deepEqual(back.view.warnings, []);
  assert.equal(fs.existsSync(path.join(dir, "brian", ".git")), true);
});

test("a connection can move to a static host", async () => {
  const host = await brian();
  const phil = await newUser("philLapsley");
  const dir = tempDir("connections");
  await connect(phil.me, phil.identity, dir, { location: host.location, key: host.identity.publicKey, alias: "brian" });
  hosts.set("new.example.com", host.dir);
  const to = "files+https://new.example.com/";
  await publishProfile(host, { location: to });
  const done = await moveConnection(phil.me, phil.identity, dir, { name: "brian", location: to });
  assert.equal(done.changed?.to, to);
  const [view] = (await listConnections(dir, [line(host, { location: to })])).connections;
  assert.deepEqual(view?.warnings, []);
});

test("a copy left by a pull that was stopped is deleted, and one that may be at work is not", async () => {
  const dir = tempDir("connections");
  const [old, now] = [path.join(dir, ".incoming-old"), path.join(dir, ".incoming-now")];
  for (const each of [old, now]) fs.mkdirSync(each);
  const time = new Date(Date.now() - 3 * 60 * 60_000);
  fs.utimesSync(old, time, time);
  await refreshConnections(dir, []);
  assert.deepEqual([fs.existsSync(old), fs.existsSync(now)], [false, true]);
});

test("files with no history give no time and nothing new, and only a connection is read there", async () => {
  const host = await brian();
  const phil = await newUser("philLapsley");
  const someone = `${"ab".repeat(32)}/${"cd".repeat(16)}`;
  await publishProfile(host, { connections: [line(host, { publicKey: phil.identity.publicKey, alias: "phil" })] });
  await post(host, "To someone you do not follow", {
    refs: [{ author: "ab".repeat(32), id: "cd".repeat(16) }],
  });
  const connectionsDir = tempDir("connections");
  const { publicKey: key } = host.identity;
  await connect(phil.me, phil.identity, connectionsDir, { location: host.location, key, alias: "brian" });
  // Inside a repository, as the connections directory is inside the code: git would answer for that one.
  assert.equal((await followedSince(path.join(connectionsDir, "brian"), key)).size, 0);
  const feed = await feedOf({ meDir: phil.me, keyFile: phil.keyFile, connectionsDir });
  assert.deepEqual(feed.ghosts, { [key]: { latest: 0 } }, someone);
  await assert.rejects(makeCopy(tempDir("ghosts"), key, [host.location]), /reads only connections there/);
});

test("a sealed file is in the index, and is fetched and checked by its hash, also one over 5 MB", async (t) => {
  t.after(() => instead.clear());
  const host = await brian();
  const save = (name: string, bytes: Uint8Array) => fs.writeFileSync(path.join(host.tree, "files", name), bytes);
  const small = await sealImage(IMAGES.png);
  save(small.name, small.bytes);
  const { bytes } = await sealFile(new Uint8Array(4_500_000));
  const large = `${sha256(bytes)}.sealed`;
  assert.ok(bytes.length > 8_000_000);
  save(large, bytes);
  await index(host);
  const listed = JSON.parse(fs.readFileSync(path.join(host.tree, "index.json"), "utf8")) as { files: string[] };
  assert.deepEqual(listed.files, [small.name, large].sort());

  const dir = tempDir("connections");
  const changed = small.bytes.slice();
  changed[5]! ^= 1;
  const at = `${host.identity.publicKey}/files/${small.name}`;
  instead.set(at, () => changed);
  const one = await pull(dir, line(host));
  assert.ok(one.files.includes(`files/${large}`));
  assert.equal(one.files.includes(`files/${small.name}`), false, "it is not the file that its name says");
  instead.clear();
  const two = await pull(dir, line(host));
  assert.ok(two.files.includes(`files/${small.name}`));
  const { connections } = await verifyConnections(dir, [line(host)]);
  assert.deepEqual(connections[0]!.problems, []);
});
