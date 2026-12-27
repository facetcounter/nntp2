/** Publishing to a web server with SFTP, against a stand-in for the `sftp` program that keeps the files in a folder. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { mock, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Program } from "../src/targets/sftp.ts";
import type { SftpSettings } from "../src/targets/target.ts";

const FAKE = fileURLToPath(new URL("./fakesftp.ts", import.meta.url));

/** The server of a test: where its files are, and how the stand-in answers. */
const server = { settings: "", root: "", log: "" };

/** A new server, with an empty home folder. `answers` are the settings of the stand-in but its folders. */
function newServer(answers: Record<string, unknown> = {}): void {
  const dir = tempDir("sftp");
  server.root = path.join(dir, "home");
  server.log = path.join(dir, "log");
  server.settings = path.join(dir, "settings.json");
  fs.mkdirSync(server.root);
  fs.writeFileSync(server.log, "");
  answer(answers);
}

/** Changes how the stand-in answers. */
const answer = (answers: Record<string, unknown>) =>
  fs.writeFileSync(server.settings, JSON.stringify({ root: server.root, log: server.log, ...answers }));

/** Each run of the stand-in: its arguments, its commands and its folder. */
const runs = (): { args: string[]; lines: string[]; cwd: string }[] =>
  fs
    .readFileSync(server.log, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as { args: string[]; lines: string[]; cwd: string });

const stand_in = (): Program => [process.execPath, FAKE, server.settings];

// Before anything in `src/` loads it, so that a publish runs the stand-in.
const real = await import("../src/targets/sftp.ts");
mock.module(new URL("../src/targets/sftp.ts", import.meta.url).href, {
  exports: { ...real, sftpTarget: (settings: SftpSettings) => real.sftpTarget(settings, stand_in()) },
});
const { host } = await import("./statichost.ts");
const { sftpArguments, sftpTarget, SftpProblem, PART } = real;
const { BadTarget, sftpHost, sftpPath, sftpUser, targetFrom } = await import("../src/targets/target.ts");
const { tempDir } = await import("./helpers.ts");
const { createKeyFile } = await import("../src/own/keyfile.ts");
const { writeOwnPost, removeOwnItem } = await import("../src/own/items.ts");
const { updateOwnProfile } = await import("../src/own/profile.ts");
const { publish, publishProfile } = await import("../src/own/publish.ts");
const { IMAGES } = await import("./images.ts");
const { initRepository } = await import("../src/own/repository.ts");
const { checkTarget } = await import("../src/own/targettest.ts");
const { INDEX, indexedFiles, readIndex } = await import("../src/indexfile.ts");

const SETTINGS = targetFrom({ host: "example.com", user: "brianKantor", folder: "example.com/nntp2" }) as SftpSettings;
const KEY = "a".repeat(64);
const ID = "b".repeat(32);
const IMAGE = `${"c".repeat(64)}.png`;
const bytes = (text: string) => new TextEncoder().encode(text);
/** The files on the server under `dir`, by their paths from it. */
const files = (dir: string) =>
  fs.existsSync(path.join(server.root, dir))
    ? fs
        .readdirSync(path.join(server.root, dir), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) =>
          path.relative(path.join(server.root, dir), path.join(e.parentPath, e.name)).split(path.sep).join("/"),
        )
        .sort()
    : [];

test("a host, a user and a path that could be read as something else are refused before anything runs", () => {
  for (const bad of ["-oProxyCommand=x", "a b", 'a"b', "a\nb", "a..b", "a/b", ""])
    assert.equal(sftpHost(bad), false, bad);
  for (const bad of ["-l", "a b", 'a"b', "a\nb", "a@b", ""]) assert.equal(sftpUser(bad), false, bad);
  for (const bad of ["-x", "a b", 'a"b', "a'b", "a\\b", "a\nb", "../a", "a/../b", "a/*", ""]) {
    assert.equal(sftpPath(bad), false, JSON.stringify(bad));
  }
  assert.ok(sftpHost("example.com") && sftpHost("192.0.2.1") && sftpHost("2001:db8::1"));
  assert.ok(sftpUser("brian_k.1-x") && sftpPath("/home/brian/example.com/nntp2") && sftpPath("example.com"));
  const given = { host: "example.com", user: "brianKantor", folder: "example.com/nntp2" };
  for (const bad of [
    { host: "-oProxyCommand=touch x" },
    { user: "-oX" },
    { folder: "a/../../me" },
    { folder: "/" },
    { port: "0" },
    { port: "22 -oX" },
    { user: undefined },
  ]) {
    assert.throws(() => targetFrom({ ...given, ...bad }), BadTarget, JSON.stringify(bad));
  }
  assert.throws(() => targetFrom({ ...given, bucket: "b" }), /only one/);
  assert.deepEqual(targetFrom({ ...given, port: "2222", folder: "example.com/nntp2/" }), {
    kind: "sftp",
    host: "example.com",
    port: 2222,
    user: "brianKantor",
    folder: "example.com/nntp2",
  });
});

test("the options are always the fixed ones, and the user and host come after --", async () => {
  newServer();
  const target = sftpTarget(SETTINGS, stand_in());
  await target.put(`${KEY}/profile.txt`, bytes("p"));
  await target.get(`${KEY}/profile.txt`);
  const fixed = sftpArguments(SETTINGS);
  assert.deepEqual(fixed, [
    "-b",
    "-",
    "-P",
    "22",
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ConnectTimeout=30",
    "--",
    "brianKantor@example.com",
  ]);
  for (const run of runs()) assert.deepEqual(run.args, fixed);
  assert.equal(sftpArguments({ ...SETTINGS, host: "2001:db8::1", port: 2222 }).at(-1), "brianKantor@[2001:db8::1]");
});

test("a publish, an edit, an image and a removal each arrive, and a file is never at its name before it is whole", async () => {
  newServer();
  const target = sftpTarget(SETTINGS, stand_in());
  await Promise.all([
    target.put(`${KEY}/profile.txt`, bytes("p1")),
    target.put(`${KEY}/${ID}/1.txt`, bytes("v1")),
    target.put(`${KEY}/files/${IMAGE}`, new Uint8Array([1, 2, 3])),
    target.put(`${KEY}/${INDEX}`, bytes("i1")),
  ]);
  assert.equal(runs().length, 1, "the four went in one run");
  await target.put(`${KEY}/${INDEX}`, bytes("i2"));
  assert.deepEqual(await target.get(`${KEY}/${INDEX}`), bytes("i2"));
  assert.deepEqual(await target.get(`${KEY}/files/${IMAGE}`), new Uint8Array([1, 2, 3]));
  assert.equal(await target.get(`${KEY}/${ID}/2.txt`), undefined);
  assert.deepEqual(await target.top(), [KEY]);
  await target.delete(`${KEY}/${ID}/1.txt`);
  await target.delete(`${KEY}/${ID}/1.txt`);
  assert.deepEqual(files("example.com/nntp2"), [`${KEY}/files/${IMAGE}`, `${KEY}/${INDEX}`, `${KEY}/profile.txt`]);
  assert.equal(
    fs.existsSync(path.join(server.root, "example.com/nntp2", KEY, ID)),
    false,
    "the folder of the item went",
  );
  const lines = runs().flatMap((run) => run.lines);
  for (const line of lines.filter((l) => l.startsWith("put "))) assert.match(line, new RegExp(`${PART}"$`), line);
  assert.ok(
    lines.some((l) => l === `rename "example.com/nntp2/${KEY}/${INDEX}${PART}" "example.com/nntp2/${KEY}/${INDEX}"`),
  );
});

test("where the server will not rename onto a file, the old one is removed first", async () => {
  newServer({ legacy: true });
  const target = sftpTarget(SETTINGS, stand_in());
  await target.put(`${KEY}/${INDEX}`, bytes("i1"));
  await target.put(`${KEY}/${INDEX}`, bytes("i2"));
  assert.deepEqual(await target.get(`${KEY}/${INDEX}`), bytes("i2"));
  assert.deepEqual(files("example.com/nntp2"), [`${KEY}/${INDEX}`]);
});

test("a command that fails stops the run, and the next one ends in the same files", async () => {
  newServer({ failOn: `put "2"` });
  const target = sftpTarget(SETTINGS, stand_in());
  const all = [`${KEY}/profile.txt`, `${KEY}/${ID}/1.txt`, `${KEY}/files/${IMAGE}`, `${KEY}/${INDEX}`];
  const putAll = () => Promise.all(all.map((file) => target.put(file, bytes(file))));
  await assert.rejects(putAll(), /could not put 4 files on example.com: .*Failure/);
  const first = files("example.com/nntp2");
  assert.ok(!first.includes(`${KEY}/${INDEX}`), "nothing after the failure ran");
  assert.ok(first.includes(`${KEY}/${ID}/1.txt`) && !first.includes(`${KEY}/files/${IMAGE}`));
  await putAll();
  const listed = await target.list(KEY);
  for (const stray of listed.filter((file) => !all.includes(file))) await target.delete(stray);
  assert.deepEqual(files("example.com/nntp2"), all.sort());
});

test("a name in the folder that no tree can have is left, and is reported", async () => {
  newServer();
  const target = sftpTarget(SETTINGS, stand_in());
  await target.put(`${KEY}/${INDEX}`, bytes("i"));
  const there = path.join(server.root, "example.com/nntp2", KEY);
  fs.writeFileSync(path.join(there, "index.html"), "a page");
  fs.writeFileSync(path.join(there, `profile.txt${PART}`), "half");
  fs.mkdirSync(path.join(there, "files"));
  fs.writeFileSync(path.join(there, "files", "notes.txt"), "mine");
  const listed = await target.list(KEY);
  assert.deepEqual(listed.sort(), [
    `${KEY}/files/notes.txt`,
    `${KEY}/index.html`,
    `${KEY}/${INDEX}`,
    `${KEY}/profile.txt${PART}`,
  ]);
  assert.deepEqual(
    listed.filter((file) => target.keeps!(file)),
    [`${KEY}/files/notes.txt`, `${KEY}/index.html`],
  );
});

test("with no sftp program, a refused key or a host whose key is not known, it says which and what to do", async () => {
  newServer();
  const none = sftpTarget(SETTINGS, [path.join(tempDir("bin"), "sftp")]);
  await assert.rejects(
    none.top(),
    (e) => e instanceof SftpProblem && /no sftp program/.test(e.message) && /Windows/.test(e.fix),
  );
  for (const [refuse, said, fix] of [
    ["key", /accepted no SSH key of yours for brianKantor/, /authorized_keys/],
    ["unknown", /does not know the key of example.com/, /ssh brianKantor@example.com/],
    ["changed", /may not be the server it was/, /ssh-keygen -R example.com/],
  ] as const) {
    answer({ refuse });
    await assert.rejects(sftpTarget(SETTINGS, stand_in()).put(`${KEY}/x.txt`, bytes("x")), (e) => {
      assert.ok(e instanceof SftpProblem);
      assert.match(e.message, said);
      assert.match(e.fix, fix);
      return true;
    });
  }
});

test("a path that leaves the folder is refused, and only files of its own are sent", async () => {
  newServer();
  const target = sftpTarget(SETTINGS, stand_in());
  for (const bad of ["../me/identity.key", `${KEY}/../../x`, "/etc/passwd", `${KEY}/a b`, `${KEY}//x`]) {
    await assert.rejects(target.put(bad, bytes("x")), /cannot be a path/, bad);
  }
  await target.put(`${KEY}/profile.txt`, bytes("p"));
  for (const run of runs()) {
    for (const line of run.lines.filter((l) => l.startsWith("put "))) assert.match(line, /^put "\d+" /);
    assert.ok(path.basename(run.cwd).startsWith("nntp2-sftp-"), run.cwd);
  }
  assert.equal(fs.existsSync(runs()[0]!.cwd), false, "its folder is gone");
});

test("Brian publishes a post, an image, an edit and a removal, and the test says when his key is refused", async () => {
  newServer();
  const folder = "example.com/nntp2";
  host.folder = path.join(server.root, folder);
  host.served = undefined;
  host.before = () => undefined;
  const me = path.join(tempDir("ws"), "me");
  const keyFile = path.join(me, "identity.key");
  const settings = targetFrom({ host: "example.com", user: "brianKantor", folder });
  await initRepository(me, keyFile, { location: "files+https://pub.example.com/" }, undefined, settings);
  const identity = await createKeyFile(me, keyFile);
  await updateOwnProfile(me, identity, { handle: "brianKantor" });
  assert.deepEqual((await publishProfile(me, keyFile)).state.warnings, []);
  const key = identity.publicKey;
  const whole = () => {
    const index = readIndex(new Uint8Array(fs.readFileSync(path.join(host.folder, key, INDEX))), key);
    const there = files(`${folder}/${key}`).filter((file) => file !== "index.html");
    assert.deepEqual(there, [INDEX, "private-memory.txt", ...indexedFiles(index).map(([file]) => file)].sort());
    return index;
  };
  const { id } = await writeOwnPost(me, identity, {
    text: "Hello over SFTP.",
    images: [{ bytes: IMAGES.png, alt: "" }],
  });
  await writeOwnPost(me, identity, { text: "Another." });
  await publish(me, keyFile);
  assert.equal(whole().items.size, 2);
  assert.equal(whole().files.length, 1);
  fs.writeFileSync(path.join(host.folder, key, "index.html"), "a page of the site");
  await removeOwnItem(me, identity, id);
  const { state } = await publish(me, keyFile);
  assert.equal(whole().items.has(id), false);
  assert.equal(whole().files.length, 0, "the image went with the post");
  assert.equal(fs.existsSync(path.join(host.folder, key, id)), false);
  assert.match(state.warnings.join("\n"), new RegExp(`left where they are.*${key}/index.html`));
  assert.ok(fs.existsSync(path.join(host.folder, key, "index.html")));

  answer({ refuse: "key" });
  const [, canPublish] = await checkTarget(me, "files+https://pub.example.com/", key);
  assert.equal(canPublish!.result, "problem");
  assert.match(canPublish!.detail, /accepted no SSH key of yours for brianKantor/);
  assert.match(canPublish!.fix!, /authorized_keys/);
});

test("someone on a git host moves to a web server with SFTP, and the move publishes there", async () => {
  const { repositoryMove } = await import("../src/verbs/repository.ts");
  const { setUpUser } = await import("./helpers.ts");
  newServer();
  const folder = "example.com/nntp2";
  host.folder = path.join(server.root, folder);
  host.served = undefined;
  const user = await setUpUser("brianKantor");
  const paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const given = { location: "files+https://pub.example.com/", host: "example.com", user: "brianKantor", folder };
  await repositoryMove.run(paths, repositoryMove.input(given));
  const key = user.identity.publicKey;
  assert.ok(fs.existsSync(path.join(host.folder, key, INDEX)), "the new place has the index");
  assert.ok(runs().length > 0, "it went through sftp");
});
