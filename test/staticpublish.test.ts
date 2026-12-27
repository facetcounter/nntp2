/** Publishing to a static host, and setting one up. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { assertWhole, brian, host, HOST, inFolder, LOCATION, post } from "./statichost.ts";

const { INDEX } = await import("../src/indexfile.ts");
const { refreshConnections } = await import("../src/connections.ts");
const { loadKeyFile } = await import("../src/own/keyfile.ts");
const { editOwnItem, removeOwnItem } = await import("../src/own/items.ts");
const { updateOwnProfile } = await import("../src/own/profile.ts");
const { publish, publishProfile, publishState } = await import("../src/own/publish.ts");
const { initRepository } = await import("../src/own/repository.ts");
const { targetFrom } = await import("../src/targets/target.ts");
const { repositoryInit, repositoryMove } = await import("../src/verbs/repository.ts");
const { directoryTarget } = await import("../src/targets/directory.ts");
const { git, tempDir } = await import("./helpers.ts");
const { IMAGES } = await import("./images.ts");

test("a post, an edit, an image and a removal are published to a directory, and pulled from it", async () => {
  const user = await brian();
  const { me, keyFile, identity, key } = user;
  assert.deepEqual(host.steps, ["put profile.txt", "put private-memory.txt", "put index.json"]);
  assertWhole(key);
  const dir = tempDir("connections");
  const line = { publicKey: key, type: "pull", location: LOCATION, handle: "brianKantor", others: [] };
  const pulled = async () => {
    const [view] = (await refreshConnections(dir, [line])).connections;
    assert.deepEqual(view?.warnings, []);
    const files = fs.readdirSync(path.join(dir, "brianKantor", key), { recursive: true, withFileTypes: true });
    assert.equal(files.filter((e) => e.isFile()).length, inFolder(key).length - 1, "all but the memory");
  };

  const first = await post(user, "Hello");
  const photo = await post(user, "A photo", [IMAGES.png]);
  host.steps = [];
  const { state } = await publish(me, keyFile);
  assert.equal(state.unpushed, 0);
  assert.deepEqual(state.warnings, []);
  assert.equal(host.steps.length, 5);
  assert.equal(host.steps.at(-1), "put index.json", "it is put after what it names");
  assertWhole(key);
  await pulled();

  await editOwnItem(me, identity, first.id, { body: new TextEncoder().encode("Hello again") });
  await removeOwnItem(me, identity, photo.id);
  const image = inFolder(key).find((f) => f.startsWith("files/"))!;
  host.steps = [];
  await publish(me, keyFile);
  assert.deepEqual(host.steps.slice(0, 3), [`put ${first.id}/2.txt`, "put private-memory.txt", "put index.json"]);
  assert.deepEqual(host.steps.slice(3).sort(), [`delete ${photo.id}/1.txt`, `delete ${image}`].sort());
  assertWhole(key);
  await pulled();

  host.steps = [];
  assert.equal((await publish(me, keyFile)).pushed, true);
  assert.deepEqual(host.steps, ["put private-memory.txt"], "nothing else changed");
  assertWhole(key);
});

test("only what the index names is uploaded, and what others have in the folder stays", async () => {
  const user = await brian();
  const { me, keyFile, key } = user;
  fs.writeFileSync(path.join(host.folder, "index.html"), "a site");
  fs.writeFileSync(path.join(me, "notes.txt"), "mine");
  // Written and not published, so only on disk.
  await post(user, "Not yet");
  await publishProfile(me, keyFile);
  fs.writeFileSync(path.join(host.folder, key, "left-over.txt"), "old");
  await updateOwnProfile(me, user.identity, { bio: "New" });
  await publishProfile(me, keyFile);
  assert.deepEqual(inFolder(key), [INDEX, "private-memory.txt", "profile.txt"]);
  assert.deepEqual(fs.readdirSync(host.folder).sort(), [key, "index.html"].sort());
  assert.equal((await publishState(me, keyFile)).changes.length, 1);
});

test("a publish says when people do not get what was uploaded", async () => {
  const user = await brian();
  const { me, keyFile, key, identity } = user;
  const old = tempDir("cdn");
  fs.cpSync(host.folder, old, { recursive: true });
  host.served = old;
  await post(user, "Hello");
  const { state } = await publish(me, keyFile);
  assert.match(state.warnings.join(), /people still get older ones/);
  host.served = tempDir("nothing");
  await updateOwnProfile(me, identity, { bio: "New" });
  assert.match((await publishProfile(me, keyFile)).state.warnings.join(), /nobody can read them at https:.*404/);
  assertWhole(key);
});

test("with the branch setting nothing is set up or uploaded", async () => {
  const { me, keyFile, identity } = await brian();
  await updateOwnProfile(me, identity, { bio: "New" });
  host.steps = [];
  await assert.rejects(publish(me, keyFile, "try"), /a static host has no branches/);
  await assert.rejects(publishProfile(me, keyFile, "try"), /a static host has no branches/);
  assert.deepEqual(host.steps, []);
  const target = targetFrom({ directory: host.folder });
  const free = path.join(tempDir("ws"), "me");
  await assert.rejects(initRepository(free, keyFile, { location: LOCATION }, "try", target), /has no branches/);
  assert.equal(fs.existsSync(free), false);
});

test("a folder that is, holds or is inside me/ is refused, also through a link", async () => {
  const { me, keyFile } = await brian();
  const link = path.join(tempDir("links"), "me");
  fs.symlinkSync(me, link, "junction");
  for (const directory of [me, path.dirname(me), path.join(me, "public"), link, path.join(link, "public")]) {
    await assert.rejects(directoryTarget(directory, me), /has your private key/, directory);
    git(me, "config", "remote.origin.nntp2-directory", directory);
    await updateOwnProfile(me, await loadKeyFile(keyFile), { bio: directory });
    await assert.rejects(publishProfile(me, keyFile), /has your private key/, directory);
  }
  await assert.rejects(directoryTarget(path.join(tempDir("x"), "gone"), me), /is not a directory/);
  const target = await directoryTarget(tempDir("public"), me);
  await assert.rejects(target.put("../out.txt", new Uint8Array()), /not a path in/);
});

test("setting up needs a target, takes an empty place or one user's, and nothing else", async () => {
  const user = await brian();
  const ws = tempDir("ws");
  const paths = { meDir: path.join(ws, "me"), keyFile: path.join(ws, "me", "identity.key"), connectionsDir: ws };
  const init = (given: object) =>
    (async () => repositoryInit.run(paths, repositoryInit.input({ location: LOCATION, ...given })))();
  await assert.rejects(
    init({}),
    /directory, for a bucket endpoint, region and bucket, or for a web server host, user and folder/,
  );
  const s3 = { endpoint: "https://s3.example.com", region: "auto", bucket: "posts", signIn: "NOT_THERE" };
  await assert.rejects(init({ endpoint: s3.endpoint }), /missing: region, bucket/);
  await assert.rejects(init(s3), /NNTP2_NOT_THERE_KEY_ID and NNTP2_NOT_THERE_SECRET/);
  await assert.rejects(init({ location: "https://example.com/a.git", directory: host.folder }), /is for a static host/);
  await assert.rejects(init({ directory: host.folder, push: "https://example.com/a.git" }), /no address to push to/);

  const other = path.join(host.folder, "ab".repeat(32));
  fs.mkdirSync(other);
  await assert.rejects(init({ directory: host.folder }), /2 users' trees/);
  fs.rmdirSync(other);
  const profile = path.join(host.folder, user.key, "profile.txt");
  const raw = fs.readFileSync(profile);
  fs.writeFileSync(profile, "changed");
  await assert.rejects(init({ directory: host.folder }), /profile/);
  fs.writeFileSync(profile, raw);
  assert.deepEqual(fs.readdirSync(ws), [], "nothing is left behind");

  const status = await init({ directory: host.folder });
  assert.equal(status.stage, "no-key");
  assert.equal(status.location, LOCATION);
  assert.deepEqual(status.destination, {
    name: HOST,
    readAt: LOCATION,
    publishesWith: `copying files, to ${host.folder}`,
    signIn: "none",
    signsInWith: "nothing",
  });
});

test("a move to a static host needs where its files go, and a move to a git URL takes none", () => {
  const cases: [unknown, RegExp][] = [
    [{ location: "files+https://other.example.com/" }, /needs to know where to put your files/],
    [{ location: "https://example.com/brian.git", directory: "/srv/www" }, /directory is for a static host/],
    [{ location: "files+https://other.example.com/", name: "brian-nntp2" }, /an address or a name, and not both/],
  ];
  for (const [given, why] of cases) assert.throws(() => repositoryMove.input(given), why, JSON.stringify(given));
  assert.deepEqual(repositoryMove.input({ location: "files+https://other.example.com/", directory: "/srv/www" }), {
    to: { location: "files+https://other.example.com/", target: { kind: "directory", directory: "/srv/www" } },
  });
});
