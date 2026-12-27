import assert from "node:assert/strict";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import {
  connect,
  dirName,
  disconnect,
  DisconnectError,
  findConnections,
  listConnections,
  refreshConnections,
  verifyConnections,
} from "../src/connections.ts";
import { moveDirectory, notForWindows } from "../src/files.ts";
import { clone, peek } from "../src/git.ts";
import { writeItem } from "../src/item.ts";
import { newIdentity } from "../src/keys.ts";
import { type Connection, writeProfile } from "../src/profile.ts";
import { profilePath, readOwnProfile, writeOwnProfile } from "../src/own/profile.ts";
import { FORMAT } from "../src/signed.ts";
import {
  git,
  needsLinks,
  newUser,
  type NewUser,
  publishedUser,
  publishProfile,
  type RemoteUser,
  signedAt,
  tempDir,
} from "./helpers.ts";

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

  const {
    connections: [view],
  } = await refreshConnections(dir, connections);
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
  const {
    connections: [view],
  } = await refreshConnections(dir, connections);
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

  const {
    connections: [view],
  } = await refreshConnections(dir, connections);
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
  assert.deepEqual(
    views.map((v) => v.unreachable),
    [true, undefined],
  );
  assert.equal(views[1]?.profile?.handle, "philLapsley");
});

test("a fetch that fails leaves the time of the last one that worked", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  // Once for a copy only ever cloned, and once for one that was fetched since.
  for (const fetches of [1, 2]) {
    for (let i = 0; i < fetches; i++) await refreshConnections(dir, connections);
    const worked = (await listConnections(dir, connections)).connections[0]?.fetchedAt;
    assert.ok(worked);
    await new Promise((r) => setTimeout(r, 20));
    fs.renameSync(phil.url, `${phil.url}-away`);
    const {
      connections: [view],
    } = await refreshConnections(dir, connections);
    fs.renameSync(`${phil.url}-away`, phil.url);
    assert.match(view?.warnings.join(" ") ?? "", /could not fetch/);
    assert.equal(view?.fetchedAt, worked);
  }
});

test("a repository with a profile for a different public key is a warning", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const wrong: Connection = { ...pull(phil, { alias: "phil" }), publicKey: (await newIdentity()).publicKey };
  const {
    connections: [view],
  } = await refreshConnections(dir, [wrong]);

  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no profile for this public key, but the repository has one for/);
});

test("a repository that also has a profile for someone else is a warning that names them", async () => {
  const phil = await publishedUser("philLapsley");
  const brian = await newIdentity();
  fs.mkdirSync(path.join(phil.work, brian.publicKey));
  fs.writeFileSync(profilePath(phil.work, brian.publicKey), await writeProfile(brian, { handle: "brianKantor" }));
  git(phil.work, "add", "-A");
  git(phil.work, "commit", "-qm", "another profile");
  git(phil.work, "push", "-q", "origin", "main");

  const { connections } = await refreshConnections(tempDir("connections"), [pull(phil, { alias: "phil" })]);
  assert.equal(connections[0]?.profile?.handle, "philLapsley", "theirs still shows");
  assert.deepEqual(connections[0].warnings, [`the repository also has profiles for ${brian.publicKey}`]);
});

test("a tampered profile is treated as missing", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  await refreshConnections(dir, connections);

  const file = path.join(dir, "phil", phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("philLapsley", "philLapsleY"));
  const {
    connections: [view],
  } = await listConnections(dir, connections);
  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no valid profile/);
});

test("someone else's profile, put in a connection's directory, is treated as missing", async () => {
  const [phil, brian] = await Promise.all([publishedUser("philLapsley"), publishedUser("brianKantor")]);
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  await refreshConnections(dir, connections);

  const brians = path.join(brian.work, brian.identity.publicKey, "profile.txt");
  fs.copyFileSync(brians, path.join(dir, "phil", phil.identity.publicKey, "profile.txt"));
  const {
    connections: [view],
  } = await listConnections(dir, connections);
  assert.equal(view?.profile, undefined);
  assert.match(view?.warnings.join(" ") ?? "", /no valid profile/);
});

test("a profile that is a link is not followed, and is a warning on that connection alone", needsLinks, async () => {
  const [phil, brian] = await Promise.all([publishedUser("philLapsley"), publishedUser("brianKantor")]);
  const dir = tempDir("connections");
  // To a file that would verify, because a link to a device such as /dev/zero would never end if it were followed.
  const elsewhere = path.join(tempDir("elsewhere"), "profile.txt");
  const published = path.join(phil.work, phil.identity.publicKey, "profile.txt");
  fs.renameSync(published, elsewhere);
  fs.symlinkSync(elsewhere, published);
  git(phil.work, "add", "-A");
  git(phil.work, "commit", "-qm", "link");
  git(phil.work, "push", "-q", "origin", "main");

  const { connections } = await refreshConnections(dir, [pull(phil, { alias: "phil" }), pull(brian)]);
  assert.equal(fs.lstatSync(path.join(dir, "phil", phil.identity.publicKey, "profile.txt")).isSymbolicLink(), true);
  assert.equal(connections[0]!.profile, undefined);
  assert.match(connections[0]!.warnings.join(" "), /no valid profile/);
  assert.equal(connections[1]!.profile?.handle, "brianKantor");
  assert.deepEqual(connections[1]!.warnings, []);

  const me = await newUser("facetcounter-test");
  await assert.rejects(connectTo(me, tempDir("connections"), phil.url), /no profile/);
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
  const connection = {
    publicKey: phil.identity.publicKey,
    type: "pull",
    location: phil.url,
    handle: "philLapsley",
    others: [],
  };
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
  const a = await publishedUser("facetcounter-test");
  const b = await publishedUser("facetcounter-test");
  const dir = tempDir("connections");
  const { connections: views } = await refreshConnections(dir, [
    pull(a, { handle: "facetcounter-test" }),
    pull(b, { handle: "facetcounter-test" }),
  ]);

  assert.equal(views[0]?.profile?.publicKey, a.identity.publicKey);
  assert.equal(views[1]?.cloned, false);
  assert.match(views[1]?.warnings.join(" ") ?? "", /give one of them an alias/);
});

test("an empty repository with nothing pushed fetches without error", async () => {
  const url = tempDir("empty-remote");
  git(url, "init", "-q", "--bare");
  const dir = tempDir("connections");
  const c: Connection = {
    publicKey: (await newIdentity()).publicKey,
    type: "pull",
    location: url,
    alias: "empty",
    others: [],
  };

  const {
    connections: [view],
  } = await refreshConnections(dir, [c]);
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
  const list = await listConnections(dir, profile.connections);
  assert.deepEqual(list.strays, []);
  assert.deepEqual(list.connections[0]?.warnings, []);
});

test("connect refuses a name that Windows cannot use, on every system, and takes it with an alias", async () => {
  const me = await newUser("brianKantor");
  const dir = tempDir("connections");
  for (const handle of ["con", "NUL", "aux.txt", "Com1", "lpt9.a.b", "phil."]) {
    const phil = await publishedUser(handle);
    await assert.rejects(
      connectTo(me, dir, phil.url),
      /Windows cannot make a folder called .* Give them an alias/,
      handle,
    );
    assert.deepEqual((await readOwnProfile(me.me, me.identity.publicKey))?.connections, []);
    const view = await connectTo(me, dir, phil.url, { alias: "phil" });
    assert.deepEqual([view.dir, view.warnings], ["phil", []]);
    await disconnect(me.me, me.identity, dir, "phil");
  }
  for (const name of ["con1", "com", "com10", "console", "a.con", "phil.lapsley"])
    assert.equal(notForWindows(name), false, name);
});

test("on Windows, a connection whose name cannot be a folder is a warning, and touches no other copy", async (t) => {
  const phil = await publishedUser("philLapsley");
  const brian = await publishedUser("brianKantor");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" }), pull(brian, { alias: "phil." })];
  const { platform } = process;
  t.after(() => Object.defineProperty(process, "platform", { value: platform }));
  Object.defineProperty(process, "platform", { value: "win32" });
  const listed = await refreshConnections(dir, connections);
  assert.deepEqual(
    listed.connections.map((v) => v.cloned),
    [true, false],
  );
  assert.deepEqual(listed.connections[0]!.warnings, []);
  assert.match(listed.connections[1]!.warnings.join(), /Windows cannot make a folder called phil\./);
  assert.deepEqual(fs.readdirSync(dir), ["phil"]);
});

test("a folder that is in use for a moment is moved, and one that stays in use gives the error", async (t) => {
  const from = tempDir("from");
  const to = path.join(tempDir("to"), "there");
  const busy = Object.assign(new Error("in use"), { code: "EPERM" });
  const rename = t.mock.method(fsPromises, "rename");
  rename.mock.mockImplementationOnce(() => Promise.reject(busy));
  await moveDirectory(from, to);
  assert.equal(rename.mock.callCount(), 2);
  assert.ok(fs.existsSync(to));
  rename.mock.mockImplementation(() => Promise.reject(busy));
  await assert.rejects(moveDirectory(to, from), busy);
});

test("a copy whose paths pass 260 characters is made, fetched and deleted", async () => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const base = tempDir("connections");
  const dir = path.join(base, "d".repeat(Math.max(1, 180 - base.length)));
  const view = await connectTo(me, dir, phil.url);
  assert.deepEqual([view.cloned, view.warnings], [true, []]);
  const profile = path.join(dir, "philLapsley", phil.identity.publicKey, "profile.txt");
  assert.ok(profile.length > 260 && fs.existsSync(profile));
  await publishProfile(phil, "philLapsley", "a later profile");
  const fetched = await refreshConnections(dir, [view.connection]);
  assert.deepEqual([fetched.connections[0]!.warnings, fetched.connections[0]!.profile?.bio], [[], "a later profile"]);
  assert.equal((await disconnect(me.me, me.identity, dir, "philLapsley")).copyRemoved, true);
  assert.equal(fs.existsSync(path.join(dir, "philLapsley")), false);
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
  const tester = await publishedUser("facetcounter-test");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await connectTo(me, dir, tester.url);
  const before = (await readOwnProfile(me.me, me.identity.publicKey))!;
  await writeOwnProfile(me.me, me.identity, {
    handle: "brianKantor",
    connections: before.connections,
    bio: "Hello.",
    others: [{ key: "from-the-future", value: "x" }],
  });

  await connectTo(me, dir, phil.url);
  const after = (await readOwnProfile(me.me, me.identity.publicKey))!;
  assert.deepEqual(
    after.connections.map((c) => c.handle),
    ["facetcounter-test", "philLapsley"],
  );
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
  const tester = await publishedUser("facetcounter-test");
  const sameName = await publishedUser("facetcounter-test");
  const dir = tempDir("connections");
  await connectTo(me, dir, tester.url);
  const ownUrl = tempDir("own-remote");
  git(ownUrl, "init", "-q", "--bare", "-b", "main");
  git(me.me, "add", "-A");
  git(me.me, "commit", "-qm", "own");
  git(me.me, "push", "-q", ownUrl, "HEAD:main");

  const cases: [string, string, { alias?: string; key?: string }, RegExp][] = [
    ["no profile", await repositoryWith([]), {}, /no profile yet/],
    ["two profiles", await repositoryWith(["a", "b"]), {}, /one user/],
    ["a key that does not match", phil.url, { key: tester.identity.publicKey }, /not the public key you gave/],
    ["the user's own repository", ownUrl, {}, /your own repository/],
    [
      "a key already connected",
      tester.url,
      { alias: "tester" },
      /already have a connection .* called facetcounter-test/,
    ],
    ["a name taken by a connection", sameName.url, {}, /another connection is already called facetcounter-test.*alias/],
    [
      "a name taken by a connection, in other letters",
      phil.url,
      { alias: "FacetCounter-Test" },
      /another connection is already called FacetCounter-Test.*alias/,
    ],
    ["a bad alias", phil.url, { alias: ".hidden" }, /an alias is/],
    ["a bad key", phil.url, { key: "nope" }, /a public key is/],
    ["an address with a space in it", `${phil.url} x`, {}, /an address with no spaces: a git URL, or .*files\+https/],
    ["an empty address", "", {}, /give the address where they publish/],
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
  await assert.rejects(connectTo(me, dir, phil.url), /nntp2 identity set --handle/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("disconnect by name or public key removes only that line, keeps the rest, and deletes the copy", async () => {
  const me = await newUser("brianKantor");
  const tester = await publishedUser("facetcounter-test");
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await connectTo(me, dir, tester.url);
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
  assert.deepEqual(fs.readdirSync(dir), ["facetcounter-test"]);
  const after = (await readOwnProfile(me.me, me.identity.publicKey))!;
  assert.deepEqual(
    after.connections.map((c) => c.handle),
    ["facetcounter-test"],
  );
  assert.equal(after.bio, "Hello.");
  assert.deepEqual(after.others, [{ key: "from-the-future", value: "x" }]);

  await disconnect(me.me, me.identity, dir, tester.identity.publicKey);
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

test("disconnect leaves a copy that a remaining connection uses under the same name in other letters", async () => {
  const me = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const other = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  await connectTo(me, dir, phil.url);
  // On some disks both names are one folder. Such a line is written by hand: connect refuses it.
  const own = (await readOwnProfile(me.me, me.identity.publicKey))!;
  await writeOwnProfile(me.me, me.identity, {
    handle: "brianKantor",
    connections: [...own.connections, pull(other, { alias: "PHILLAPSLEY" })],
  });
  const done = await disconnect(me.me, me.identity, dir, phil.identity.publicKey);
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

  const {
    connections: [checked],
  } = await verifyConnections(dir, connections);
  assert.equal(checked?.items, 1);
  assert.deepEqual(
    checked?.problems.map((p) => p.path),
    [`philLapsley/${bad.split(path.sep).join("/")}`],
  );
  assert.ok(good);
  const {
    connections: [view],
  } = await listConnections(dir, connections);
  assert.ok(
    view?.warnings.some((w) => /1 file in their tree fails verification/.test(w)),
    view?.warnings.join("; "),
  );
});

const AHEAD = "They publish with a newer version of nntp2. Update nntp2 to read everything they publish.";

/** Writes a file in a newer format into the user's tree, and pushes it. */
async function pushNewer(user: RemoteUser, file: string, headers: [string, string][]): Promise<void> {
  const to = path.join(user.work, user.identity.publicKey, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, await signedAt(user.identity, FORMAT + 1, headers, "hi"));
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", "newer");
  git(user.work, "push", "-q", "origin", "main");
}

test("a connection with one newer item, or a newer profile, is a warning to update and not a failure", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  const connections = [pull(phil, { alias: "phil" })];
  const id = "a".repeat(32);
  await pushNewer(phil, `${id}/1.txt`, [
    ["id", id],
    ["version", "1"],
  ]);
  const item = (await refreshConnections(dir, connections)).connections[0]!;
  assert.deepEqual(item.warnings, [AHEAD]);
  assert.equal(item.profile?.handle, "philLapsley", "the rest still shows");

  await pushNewer(phil, "profile.txt", [["handle", "philLapsley"]]);
  const both = (await refreshConnections(dir, connections)).connections[0]!;
  assert.deepEqual(both.warnings, [AHEAD], "said once, and not as a missing profile");
  assert.equal(both.profile, undefined);

  const [verified] = (await verifyConnections(dir, connections)).connections;
  assert.deepEqual(
    verified!.problems.map((p) => p.newer),
    [true, true],
  );

  // Beside a file that really fails, each is said for what it is.
  fs.mkdirSync(path.join(dir, "phil", phil.identity.publicKey, "b".repeat(32)));
  fs.writeFileSync(path.join(dir, "phil", phil.identity.publicKey, "b".repeat(32), "1.txt"), "not signed");
  const { warnings } = (await listConnections(dir, connections)).connections[0]!;
  assert.equal(warnings.length, 2);
  assert.match(warnings[1]!, /^1 file in their tree fails verification/);
});

test("someone whose profile is newer cannot be added, and it says to update", async () => {
  const phil = await publishedUser("philLapsley");
  await pushNewer(phil, "profile.txt", [["handle", "philLapsley"]]);
  const me = await newUser("facetcounter-test");
  const dir = tempDir("connections");
  const message = "This person publishes with a newer version of nntp2. Update nntp2, then try again.";
  await assert.rejects(connect(me.me, me.identity, dir, { location: phil.url }), { message });
  assert.deepEqual((await readOwnProfile(me.me, me.identity.publicKey))!.connections, []);
  assert.deepEqual(fs.readdirSync(dir), []);
  const own = (await readOwnProfile(me.me, me.identity.publicKey))!;
  assert.equal((await findConnections(own, phil.url)).found[0]!.problem, message);
});

/** Adds `count` directories to the user's repository that are named as keys and sort before any real one. */
function addKeyNames(user: RemoteUser, count: number, file: string): void {
  for (let i = 0; i < count; i++) {
    const to = path.join(user.work, String(i).padStart(64, "0"), file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, "x");
  }
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", "names");
  git(user.work, "push", "-q", "origin", "main");
}

test("a profile is found behind any number of directories that are named as keys and have none", async () => {
  const phil = await publishedUser("philLapsley");
  // More than are looked up in one run of git.
  addKeyNames(phil, 250, "notes.txt");
  const me = await newUser("brianKantor");
  const own = (await readOwnProfile(me.me, me.identity.publicKey))!;
  const [found] = (await findConnections(own, phil.url)).found;
  assert.deepEqual([found!.publicKey, found!.problem], [phil.identity.publicKey, undefined]);
  const added = await connectTo(me, tempDir("connections"), phil.url);
  assert.equal(added.connection.publicKey, phil.identity.publicKey);
});

test("at most ten files of a repository are read without a copy", async () => {
  const phil = await publishedUser("philLapsley");
  addKeyNames(phil, 12, "profile.txt");
  const files = await peek(phil.url, (name) => (/^[0-9a-f]{64}$/.test(name) ? `${name}/profile.txt` : undefined));
  assert.equal(files.size, 10);
});

test("an address that starts with a dash is an address to git, and never an option", async () => {
  const names = (e: unknown) => e instanceof Error && e.message.includes("'--no-tags'");
  await assert.rejects(clone("--no-tags", path.join(tempDir("dash"), "copy")), names);
  await assert.rejects(
    peek("--no-tags", () => undefined),
    names,
  );
});
