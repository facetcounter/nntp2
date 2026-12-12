import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { connect, dirName, disconnect, DisconnectError, listConnections, refreshConnections, verifyConnections } from "../src/connections.ts";
import { writeItem } from "../src/item.ts";
import { newIdentity } from "../src/keys.ts";
import { type Connection, writeProfile } from "../src/profile.ts";
import { profilePath, readOwnProfile, writeOwnProfile } from "../src/store.ts";
import { git, newUser, type NewUser, publishedUser, publishProfile, type RemoteUser, tempDir } from "./helpers.ts";

const pull = (user: RemoteUser, more: Partial<Connection> = {}): Connection => ({
  publicKey: user.identity.publicKey,
  type: "pull",
  location: user.url,
  others: [],
  ...more,
});

test("a connection's folder is its alias, else its handle, else the start of its key", () => {
  const c = { publicKey: "ab".repeat(32), type: "pull", location: "x", others: [] };
  assert.equal(dirName({ ...c, handle: "philLapsley", alias: "phil" }), "phil");
  assert.equal(dirName({ ...c, handle: "philLapsley" }), "philLapsley");
  assert.equal(dirName(c), "ab".repeat(8));
});

test("fetching copies a connection that has no copy yet, and shows their profile", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { handle: "philLapsley" })];

  const before = await listConnections(dir, connections);
  assert.equal(before.connections[0]?.cloned, false);

  const { connections: [view] } = await refreshConnections(dir, connections);
  assert.equal(view?.dir, "philLapsley");
  assert.equal(view?.cloned, true);
  assert.equal(view?.profile?.handle, "philLapsley");
  assert.deepEqual(view?.warnings, []);
  assert.ok(view?.fetchedAt);
});

test("fetching picks up a connection's new content", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  await refreshConnections(dir, connections);

  await publishProfile(phil, "philLapsley", "Now with a bio.");
  const { connections: [view] } = await refreshConnections(dir, connections);
  assert.equal(view?.profile?.bio, "Now with a bio.");
});

/** Writes a signed item into the user's working copy and commits it. Returns its path in the tree. */
async function commitItem(user: RemoteUser, text: string): Promise<string> {
  const { raw, key } = await writeItem(user.identity, { body: new TextEncoder().encode(text) });
  const rel = path.join(key.author, key.id, "1.txt");
  fs.mkdirSync(path.join(user.work, key.author, key.id), { recursive: true });
  fs.writeFileSync(path.join(user.work, rel), raw);
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", text);
  return rel;
}

test("fetching resets a copy to theirs when they rewrote their history", async () => {
  const phil = await publishedUser("philLapsley");
  const dropped = await commitItem(phil, "regretted");
  git(phil.work, "push", "-q", "origin", "main");
  const dir = tempDir("connections");
  const connections = [pull(phil, { handle: "philLapsley" })];
  await refreshConnections(dir, connections);
  assert.ok(fs.existsSync(path.join(dir, "philLapsley", dropped)));

  // phil drops the commit and force pushes a different one in its place.
  git(phil.work, "reset", "-q", "--hard", "HEAD~1");
  const kept = await commitItem(phil, "instead");
  git(phil.work, "push", "-q", "--force", "origin", "main");
  fs.writeFileSync(path.join(dir, "philLapsley", "notes.txt"), "mine");

  const { connections: [view] } = await refreshConnections(dir, connections);
  assert.deepEqual(view?.warnings, []);
  assert.equal(fs.existsSync(path.join(dir, "philLapsley", dropped)), false, "the dropped post is gone");
  assert.ok(fs.existsSync(path.join(dir, "philLapsley", kept)));
  assert.equal(fs.readFileSync(path.join(dir, "philLapsley", "notes.txt"), "utf8"), "mine", "untracked files stay");
});

test("a connection that cannot be reached is reported, and the others still load", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const gone: Connection = {
    publicKey: (await newIdentity()).publicKey,
    type: "pull",
    location: path.join(tempDir("nothing"), "missing.git"),
    alias: "gone",
    others: [],
  };
  const { connections: views } = await refreshConnections(dir, [gone, pull(phil, { alias: "phil" })]);

  assert.equal(views[0]?.cloned, false);
  assert.match(views[0]?.warnings.join(" ") ?? "", /could not fetch/);
  assert.equal(views[1]?.profile?.handle, "philLapsley");
});

test("a repository with a profile for a different public key is a warning", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const wrong: Connection = { ...pull(phil, { alias: "phil" }), publicKey: (await newIdentity()).publicKey };
  const { connections: [view] } = await refreshConnections(dir, [wrong]);

  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no profile for this public key, but the repository has one for/);
});

test("a tampered profile is treated as missing", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  await refreshConnections(dir, connections);

  const file = path.join(dir, "phil", phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("philLapsley", "philLapsleY"));
  const { connections: [view] } = await listConnections(dir, connections);
  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no valid profile/);
});

test("anything in the folder that no connection accounts for is a stray, is not read, and is deleted by a fetch", async () => {
  const brian = await publishedUser("brianKantor");
  const dir = tempDir("connections");
  git(dir, "clone", "-q", brian.url, "brian");
  fs.writeFileSync(path.join(dir, "notes.txt"), "");
  fs.writeFileSync(path.join(dir, ".gitkeep"), "");

  const list = await listConnections(dir, []);
  assert.deepEqual(list.connections, []);
  assert.deepEqual(list.strays, ["brian", "notes.txt"]);

  assert.deepEqual((await refreshConnections(dir, [])).strays, []);
  assert.deepEqual(fs.readdirSync(dir), [".gitkeep"], "dot names are kept");
});

test("a fetch replaces something that is not a clone, and keeps a copy whose name differs only in case", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connection = { publicKey: phil.identity.publicKey, type: "pull", location: phil.url, handle: "philLapsley", others: [] };
  fs.mkdirSync(path.join(dir, "philLapsley"));
  const first = await refreshConnections(dir, [connection]);
  assert.equal(first.connections[0]?.profile?.handle, "philLapsley");
  fs.writeFileSync(path.join(dir, "philLapsley", "mark"), "");
  await refreshConnections(dir, [{ ...connection, alias: "PHILLAPSLEY" }]);
  assert.ok(fs.existsSync(path.join(dir, "philLapsley", "mark")), "the copy was not deleted");
});

test("connect replaces a stray that has the name it needs", async () => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  fs.mkdirSync(path.join(dir, "philLapsley"));
  fs.writeFileSync(path.join(dir, "philLapsley", "old"), "");
  const view = await connectTo(me, dir, phil.url);
  assert.equal(view.profile?.handle, "philLapsley");
  assert.equal(fs.existsSync(path.join(dir, "philLapsley", "old")), false);
});

test("two connections that would share a folder get a warning, and only the first is read", async () => {
  const a = await publishedUser("sam");
  const b = await publishedUser("sam");
  const dir = tempDir("connections");
  const { connections: views } = await refreshConnections(dir, [pull(a, { handle: "sam" }), pull(b, { handle: "sam" })]);

  assert.equal(views[0]?.profile?.publicKey, a.identity.publicKey);
  assert.equal(views[1]?.cloned, false);
  assert.match(views[1]?.warnings.join(" ") ?? "", /give one of them an alias/);
});

test("an empty repository with nothing pushed fetches without error", async () => {
  const url = tempDir("empty-remote");
  git(url, "init", "-q", "--bare");
  const dir = tempDir("connections");
  const c: Connection = { publicKey: (await newIdentity()).publicKey, type: "pull", location: url, alias: "empty", others: [] };

  const { connections: [view] } = await refreshConnections(dir, [c]);
  assert.equal(view?.cloned, true);
  assert.deepEqual(view?.warnings, ["no valid profile published"]);
});

/** Connects `me` to the repository at `location`, with the connections directory `dir`. */
function connectTo(me: NewUser, dir: string, location: string, more: { alias?: string; key?: string } = {}) {
  return connect(me.me, me.identity, dir, { location, ...more });
}

test("connect adds one connection line and makes the copy, named by their handle", async () => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");

  const view = await connectTo(me, dir, phil.url);
  assert.equal(view.dir, "philLapsley");
  assert.deepEqual(view.warnings, []);
  assert.equal(view.profile?.handle, "philLapsley");

  const profile = await readOwnProfile(me.me, me.identity.publicKey);
  assert.deepEqual(profile?.connections, [
    { publicKey: phil.identity.publicKey, type: "pull", location: phil.url, handle: "philLapsley", others: [] },
  ]);
  assert.deepEqual(fs.readdirSync(dir), ["philLapsley"]);
  const list = await listConnections(dir, profile!.connections);
  assert.deepEqual(list.strays, []);
  assert.deepEqual(list.connections[0]?.warnings, []);
});

test("connect with an alias names the copy and the line by it", async () => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");

  const view = await connectTo(me, dir, phil.url, { alias: "phil", key: phil.identity.publicKey });
  assert.equal(view.dir, "phil");
  assert.equal(view.connection.alias, "phil");
  assert.equal(view.connection.handle, "philLapsley");
  assert.deepEqual(fs.readdirSync(dir), ["phil"]);
});

test("connect keeps unknown headers and the connections already there", async () => {
  const me = await newUser("brianKantor");
  const sam = await publishedUser("sam");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await connectTo(me, dir, sam.url);
  const before = (await readOwnProfile(me.me, me.identity.publicKey))!;
  await writeOwnProfile(me.me, me.identity, {
    handle: "brianKantor",
    connections: before.connections,
    bio: "Hello.",
    others: [{ key: "from-the-future", value: "x" }],
  });

  await connectTo(me, dir, phil.url);
  const after = (await readOwnProfile(me.me, me.identity.publicKey))!;
  assert.deepEqual(after.connections.map((c) => c.handle), ["sam", "philLapsley"]);
  assert.equal(after.bio, "Hello.");
  assert.deepEqual(after.others, [{ key: "from-the-future", value: "x" }]);
  assert.ok(after.updated >= before.updated);
});

/** A bare repository holding the given users' profiles, all in one commit. */
async function repositoryWith(handles: string[]): Promise<string> {
  const url = tempDir("remote");
  git(url, "init", "-q", "--bare", "-b", "main");
  const work = tempDir("work");
  git(work, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(work, ".gitignore"), "");
  for (const handle of handles) {
    const identity = await newIdentity();
    fs.mkdirSync(path.join(work, identity.publicKey));
    fs.writeFileSync(profilePath(work, identity.publicKey), await writeProfile(identity, { handle }));
  }
  git(work, "add", "-A");
  git(work, "commit", "-qm", "files");
  git(work, "push", "-q", url, "main");
  return url;
}

test("connect refuses, and changes nothing, in every case it must", async (t) => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const sam = await publishedUser("sam");
  const otherSam = await publishedUser("sam");
  const dir = tempDir("connections");
  await connectTo(me, dir, sam.url);
  const ownUrl = tempDir("own-remote");
  git(ownUrl, "init", "-q", "--bare", "-b", "main");
  git(me.me, "add", "-A");
  git(me.me, "commit", "-qm", "own");
  git(me.me, "push", "-q", ownUrl, "HEAD:main");

  const cases: [string, string, { alias?: string; key?: string }, RegExp][] = [
    ["no profile", await repositoryWith([]), {}, /no profile yet/],
    ["two profiles", await repositoryWith(["a", "b"]), {}, /one user/],
    ["a key that does not match", phil.url, { key: sam.identity.publicKey }, /not the public key you gave/],
    ["the user's own repository", ownUrl, {}, /your own repository/],
    ["a key already connected", sam.url, { alias: "sam2" }, /already have a connection .* called sam/],
    ["a name taken by a connection", otherSam.url, {}, /another connection is already called sam.*alias/],
    ["a bad alias", phil.url, { alias: ".hidden" }, /an alias is/],
    ["a bad key", phil.url, { key: "nope" }, /a public key is/],
    ["a location that cannot be reached", path.join(tempDir("nothing"), "missing.git"), {}, /could not copy/],
  ];
  for (const [name, location, more, message] of cases) {
    await t.test(name, async () => {
      const file = profilePath(me.me, me.identity.publicKey);
      const before = fs.readFileSync(file);
      const entries = fs.readdirSync(dir).sort();
      await assert.rejects(connectTo(me, dir, location, more), message);
      assert.deepEqual(fs.readFileSync(file), before, "the profile is unchanged");
      assert.deepEqual(fs.readdirSync(dir).sort(), entries, "nothing is left in the connections folder");
    });
  }
});

test("connect needs a profile", async () => {
  const me = await newUser("brianKantor");
  fs.rmSync(profilePath(me.me, me.identity.publicKey));
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await assert.rejects(connectTo(me, dir, phil.url), /nntp2 profile --handle/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("disconnect by name or public key removes only that line, keeps the rest, and deletes the copy", async () => {
  const me = await newUser("brianKantor");
  const sam = await publishedUser("sam");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await connectTo(me, dir, sam.url);
  await connectTo(me, dir, phil.url);
  const before = (await readOwnProfile(me.me, me.identity.publicKey))!;
  await writeOwnProfile(me.me, me.identity, {
    handle: "brianKantor",
    connections: before.connections,
    bio: "Hello.",
    others: [{ key: "from-the-future", value: "x" }],
  });

  await assert.rejects(disconnect(me.me, me.identity, dir, "nobody"), DisconnectError);
  assert.equal((await readOwnProfile(me.me, me.identity.publicKey))!.connections.length, 2, "a miss changes nothing");

  const done = await disconnect(me.me, me.identity, dir, "PHILLAPSLEY");
  assert.equal(done.connection.publicKey, phil.identity.publicKey);
  assert.equal(done.copyRemoved, true);
  assert.deepEqual(fs.readdirSync(dir), ["sam"]);
  const after = (await readOwnProfile(me.me, me.identity.publicKey))!;
  assert.deepEqual(after.connections.map((c) => c.handle), ["sam"]);
  assert.equal(after.bio, "Hello.");
  assert.deepEqual(after.others, [{ key: "from-the-future", value: "x" }]);

  await disconnect(me.me, me.identity, dir, sam.identity.publicKey);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("disconnect leaves a copy that a remaining connection still uses", async () => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const other = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await connectTo(me, dir, phil.url);
  // A second connection whose folder would have the same name, written by hand.
  const own = (await readOwnProfile(me.me, me.identity.publicKey))!;
  await writeOwnProfile(me.me, me.identity, {
    handle: "brianKantor",
    connections: [...own.connections, pull(other, { handle: "philLapsley" })],
  });
  await assert.rejects(disconnect(me.me, me.identity, dir, "philLapsley"), /Give the public key/);
  const done = await disconnect(me.me, me.identity, dir, other.identity.publicKey);
  assert.equal(done.copyRemoved, false);
  assert.deepEqual(fs.readdirSync(dir), ["philLapsley"]);
});

test("verify counts the items that verify and names a tampered one, and the list warns", async () => {
  const phil = await publishedUser("philLapsley");
  const good = await commitItem(phil, "good");
  const bad = await commitItem(phil, "bad");
  git(phil.work, "push", "-q", "origin", "main");
  const dir = tempDir("connections");
  const connections = [pull(phil, { handle: "philLapsley" })];
  await refreshConnections(dir, connections);
  const file = path.join(dir, "philLapsley", bad);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("bad", "mad"));

  const { connections: [checked] } = await verifyConnections(dir, connections);
  assert.equal(checked?.items, 1);
  assert.deepEqual(checked?.problems.map((p) => p.path), [`philLapsley/${bad.split(path.sep).join("/")}`]);
  assert.ok(good);
  const { connections: [view] } = await listConnections(dir, connections);
  assert.ok(view?.warnings.some((w) => /1 file in their tree fails verification/.test(w)), view?.warnings.join("; "));
});
