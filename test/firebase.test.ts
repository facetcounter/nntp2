/** Publishing to Firebase Hosting, against a stand-in for it. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, afterEach, beforeEach, test } from "node:test";
import { EMAIL, filesShown, google, keyFileIn, PEM, PROJECT, reset, writes } from "./sitehosts.ts";

const { refreshConnections } = await import("../src/connections.ts");
const { firebase } = await import("../src/deploys/firebase.ts");
const { choicesOf, setChoices } = await import("../src/own/choice.ts");
const { createKeyFile, loadKeyFile } = await import("../src/own/keyfile.ts");
const { editOwnItem, removeOwnItem, writeOwnPost } = await import("../src/own/items.ts");
const { updateOwnProfile } = await import("../src/own/profile.ts");
const { publish, publishMemory, publishProfile } = await import("../src/own/publish.ts");
const { repositoryChanges, repositoryInit, repositoryMove, repositoryTest } =
  await import("../src/verbs/repository.ts");
const { git, setUpUser, tempDir } = await import("./helpers.ts");
const { siteReader } = await import("../src/own/site.ts");
const { MAX_SEALED_FILE_BYTES } = await import("../src/seal.ts");
const { IMAGES } = await import("./images.ts");
const { bytesOf, noise } = await import("./pictures.ts");

const FOUND = /recognise-me|PRIVATE KEY/i;

const clear = () => delete process.env["NNTP2_FIREBASE_KEY_FILE"];
beforeEach(() => {
  reset();
  process.env["NNTP2_FIREBASE_KEY_FILE"] = keyFileIn(tempDir("keys"));
});
afterEach(clear);

function computer() {
  const ws = tempDir("ws");
  const meDir = path.join(ws, "me");
  return { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
}
type Paths = ReturnType<typeof computer>;
const init = async (paths: Paths, given: object) => repositoryInit.run(paths, repositoryInit.input(given));
const move = async (paths: Paths, given: object) => repositoryMove.run(paths, repositoryMove.input(given));

/** Brian, who has published a profile to a new site. */
async function brian() {
  const paths = computer();
  const { location } = await init(paths, { firebase: true });
  const identity = await createKeyFile(paths.meDir, paths.keyFile);
  await updateOwnProfile(paths.meDir, identity, { handle: "brianKantor" });
  const { state, pushed } = await publishProfile(paths.meDir, paths.keyFile);
  assert.equal(pushed, true);
  assert.deepEqual(state.warnings, []);
  return { ...paths, paths, identity, key: identity.publicKey, location: location! };
}
type Brian = Awaited<ReturnType<typeof brian>>;
const post = ({ meDir, identity }: Brian, text: string, images: Uint8Array<ArrayBuffer>[] = []) =>
  writeOwnPost(meDir, identity, { text, images: images.map((bytes) => ({ bytes, alt: "" })) });
const committed = (meDir: string, key: string) =>
  git(meDir, "ls-tree", "-r", "--name-only", "HEAD", "--", key).trim().split("\n");
const sentFiles = () => writes().filter(({ url }) => url.includes("/upload/"));

/** Phil, who publishes to a bare repository, for a move. Git reads it with no sign-in. */
async function onGit() {
  const { me: meDir, keyFile, identity, url } = await setUpUser("philLapsley");
  return { meDir, keyFile, identity, url, paths: { meDir, keyFile, connectionsDir: tempDir("connections") } };
}
const allowPaths = path.join(tempDir("git"), "config");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
const gitConfig = process.env["GIT_CONFIG_GLOBAL"];
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;
after(() => {
  if (gitConfig === undefined) delete process.env["GIT_CONFIG_GLOBAL"];
  else process.env["GIT_CONFIG_GLOBAL"] = gitConfig;
});

test("a post, an edit, an image and a removal arrive, and only what changed is sent", async () => {
  const user = await brian();
  const { meDir, keyFile, identity, key, location } = user;
  const line = { publicKey: key, type: "pull", location, handle: "brianKantor", others: [] };
  const dir = tempDir("connections");
  const whole = async () => {
    const paths = [...filesShown().keys()].map((file) => file.slice(1)).sort();
    assert.deepEqual(paths, committed(meDir, key).sort());
    const [view] = (await refreshConnections(dir, [line])).connections;
    assert.deepEqual(view?.warnings, []);
  };
  await whole();
  fs.writeFileSync(path.join(meDir, "notes.txt"), "mine");
  const first = await post(user, "Hello");
  const photo = await post(user, "A photo", [IMAGES.png]);
  google.asked = [];
  assert.deepEqual((await publish(meDir, keyFile)).state.warnings, []);
  assert.equal(sentFiles().length, 5, "two posts, an image, the memory and the index");
  await whole();
  const image = committed(meDir, key).find((file) => file.includes("/files/"))!;
  const hash = filesShown().get(`/${image}`);

  await editOwnItem(meDir, identity, first.id, { body: new TextEncoder().encode("Hello again") });
  await removeOwnItem(meDir, identity, photo.id);
  google.asked = [];
  assert.deepEqual((await publish(meDir, keyFile)).state.warnings, []);
  assert.equal(sentFiles().length, 3, "the edit, the memory and the index");
  await whole();
  const { versions, shown } = google.site;
  assert.deepEqual([...versions.keys()], [shown], "no older version is left");
  for (const { files } of versions.values()) assert.ok(![...files.values()].includes(hash!));
});

test("people get the old site until the new one is whole, also after a publish that stops", async () => {
  const user = await brian();
  const { meDir, keyFile } = user;
  const old = google.site.shown;
  await post(user, "Hello");
  let left = 1;
  google.before = ({ url, authorization }) => {
    if (!url.includes("/upload/")) return undefined;
    assert.equal(google.site.shown, old);
    return left-- > 0 ? undefined : Response.json({ error: { message: `no ${authorization}` } }, { status: 422 });
  };
  const stopped = await publish(meDir, keyFile).then(
    ({ state, pushed }) => `${pushed} ${JSON.stringify(state)}`,
    (e: unknown) => String(e),
  );
  assert.match(stopped, /could not send .*422/);
  assert.doesNotMatch(stopped, FOUND);
  assert.equal(google.site.shown, old);
  google.before = () => undefined;
  assert.deepEqual((await publish(meDir, keyFile)).state.warnings, []);
  assert.deepEqual([...google.site.versions.keys()], [google.site.shown]);
});

test("another computer gets what is there, and one that is behind sends nothing", async () => {
  const user = await brian();
  await post(user, "Hello");
  await publish(user.meDir, user.keyFile);
  const other = computer();
  await init(other, { firebase: true, location: user.location });
  fs.copyFileSync(user.keyFile, other.keyFile);
  const identity = await loadKeyFile(other.keyFile);
  await updateOwnProfile(other.meDir, identity, { bio: "From the other one" });
  assert.deepEqual((await publishProfile(other.meDir, other.keyFile)).state.warnings, []);

  await post(user, "Behind");
  google.asked = [];
  const { shown } = google.site;
  const said = await publish(user.meDir, user.keyFile).then(
    ({ state }) => JSON.stringify(state),
    (e: unknown) => String(e),
  );
  assert.match(said, /published from another computer/);
  assert.deepEqual(
    writes().filter(({ url }) => !url.includes("oauth2")),
    [],
  );
  assert.equal(google.site.shown, shown);
});

test("a choice that went out alone reaches another computer with its next publish, and is not undone", async () => {
  const user = await brian();
  await setChoices(user.meDir, user.identity, { publishes: "at-once" });
  await publish(user.meDir, user.keyFile);
  const other = computer();
  await init(other, { firebase: true });
  fs.copyFileSync(user.keyFile, other.keyFile);
  await setChoices(user.meDir, user.identity, { publishes: "on-demand" });
  await publishMemory(user.meDir, user.keyFile);

  await writeOwnPost(other.meDir, user.identity, { text: "From the other one", images: [] });
  const { state } = await publish(other.meDir, other.keyFile);
  assert.deepEqual([state.chosenElsewhere, state.warnings], ["on-demand", []]);
  const third = computer();
  await init(third, { firebase: true });
  assert.equal((await choicesOf(third.meDir, user.identity)).publishes, "on-demand", "the host has it");
  assert.equal([...google.site.versions.keys()].length, 1, "the publish that was not sent left no version");
});

test("when an older version cannot be deleted, the publish works and says so", async () => {
  const user = await brian();
  await post(user, "Hello");
  google.before = ({ method, authorization }) =>
    method === "DELETE" ? Response.json({ error: { message: `no ${authorization}` } }, { status: 403 }) : undefined;
  const { state, pushed } = await publish(user.meDir, user.keyFile);
  assert.equal(pushed, true);
  assert.match(state.warnings.join(), /Older copies of your site are still at the host\. Removed posts may be read/);
  assert.match(state.warnings.join(), /Delete them at https:\/\/console\.firebase/);
  assert.doesNotMatch(state.warnings.join(), FOUND);
  const said = await repositoryChanges.run(user.paths);
  assert.equal(said.olderCopies, true);
  assert.match(said.warnings.join(), /^Older copies[^]*Publish again to delete them/);
  const refused = await publish(user.meDir, user.keyFile);
  assert.equal(refused.state.warnings.length, 1, "it is said once");
  assert.match(refused.state.warnings.join(), /403/);
  google.before = () => undefined;
  google.asked = [];
  const { state: after } = await publish(user.meDir, user.keyFile);
  assert.deepEqual([after.warnings, after.olderCopies], [[], undefined]);
  assert.equal(google.site.versions.size, 1, "the next one deletes them, with nothing new to publish");
  assert.equal(sentFiles().length, 1, "the memory alone");
});

test("a publish that ends before the older versions are deleted is done again, with the deletes", async () => {
  const user = await brian();
  await post(user, "Hello");
  const copy = path.join(tempDir("stopped"), "me");
  google.before = ({ method }) => {
    if (method !== "DELETE") return undefined;
    // What is on the disk at this moment is what a program that is stopped here leaves.
    if (!fs.existsSync(copy)) fs.cpSync(user.meDir, copy, { recursive: true });
    return Response.json({}, { status: 403 });
  };
  await publish(user.meDir, user.keyFile);
  google.before = () => undefined;
  assert.equal(google.site.versions.size, 2);
  const { state, pushed } = await publish(copy, path.join(copy, "identity.key"));
  assert.deepEqual([pushed, state.warnings], [true, []]);
  assert.deepEqual([...google.site.versions.keys()], [google.site.shown]);
});

test("another computer that publishes at the same time loses nothing", async () => {
  const user = await brian();
  const here = google.site;
  const [labels] = [...here.versions.values()].map((v) => v.labels);
  const theirs = {
    id: `sites/${PROJECT}/versions/theirs`,
    draft: false,
    labels,
    done: true,
  };
  const goLive = () => {
    if (!here.versions.has(theirs.id)) here.versions.set(theirs.id, { ...theirs, files: new Map(filesShown()) });
    here.shown = theirs.id;
  };
  const deletes = () =>
    google.asked.filter(({ method }) => method === "DELETE").map(({ url }) => url.split("/").at(-1));

  // While the files are sent.
  await post(user, "Hello");
  google.before = ({ url }) => {
    if (url.includes("/upload/")) goLive();
    return undefined;
  };
  await assert.rejects(publish(user.meDir, user.keyFile), /published from another computer/);
  assert.equal(here.shown, theirs.id);
  assert.ok(here.versions.has(theirs.id));

  // Between showing the new version and deleting the others.
  google.before = () => undefined;
  const old = here.shown;
  google.asked = [];
  google.before = ({ method, url }) => {
    const lists = method === "GET" && url.includes("/versions?");
    if (lists && here.shown !== old) {
      here.versions.set("late", { ...theirs, id: "late", files: new Map(filesShown()) });
      here.shown = "late";
    }
    return undefined;
  };
  const { state } = await publish(user.meDir, user.keyFile);
  assert.match(state.warnings.join(), /Older copies[^]*another version than the one sent from here/);
  assert.equal(here.shown, "late");
  assert.deepEqual(deletes(), []);
});

test("a site that shows nothing and has a version of someone else's is refused, and keeps it", async () => {
  const here = google.site;
  const location = `files+https://${here.host}/`;
  here.versions.set("mine", { id: "mine", files: new Map(), done: true });
  const paths = computer();
  for (const shown of [undefined, "mine"]) {
    // Turned off, or with only previews. Then one with no files, which only sends people on.
    here.shown = shown;
    google.before = ({ url }) => (url.includes("/v1beta1/mine/files") ? Response.json({}) : undefined);
    await assert.rejects(init(paths, { firebase: true, location }), /has versions that nntp2 did not make \(1\)/);
    assert.equal(fs.existsSync(paths.meDir), false);
  }
  here.shown = undefined;
  here.versions.clear();
  await init(paths, { firebase: true, location });
  const identity = await createKeyFile(paths.meDir, paths.keyFile);
  await updateOwnProfile(paths.meDir, identity, { handle: "brianKantor" });
  here.versions.set("mine", { id: "mine", files: new Map(), done: true });
  await assert.rejects(publishProfile(paths.meDir, paths.keyFile), /has versions that nntp2 did not make/);
  const [, publishes] = (await repositoryTest.run(paths)).checks;
  assert.equal(publishes!.result, "problem");
  assert.match(publishes!.detail, /did not make/);
  assert.deepEqual([...here.versions.keys()], ["mine"]);

  // One that comes beside nntp2's own is left alone.
  here.versions.clear();
  await publishProfile(paths.meDir, paths.keyFile);
  here.versions.set("mine", { id: "mine", files: new Map(), done: true });
  await updateOwnProfile(paths.meDir, identity, { bio: "Hello" });
  assert.deepEqual((await publishProfile(paths.meDir, paths.keyFile)).state.warnings, []);
  assert.deepEqual([...here.versions.keys()].sort(), ["mine", here.shown].sort());
});

test("when people do not get the new version, the old one is not deleted", async () => {
  const user = await brian();
  const old = google.site.shown!;
  await post(user, "Hello");
  google.locked = true;
  await assert.rejects(publish(user.meDir, user.keyFile), /people do not get it/);
  assert.equal(google.site.shown, old);
  assert.ok(google.site.versions.has(old));
  google.locked = false;
  assert.deepEqual((await publish(user.meDir, user.keyFile)).state.warnings, []);
  assert.deepEqual([...google.site.versions.keys()], [google.site.shown]);
});

test("a version that could not be started is deleted, and one that stays is named", async () => {
  const user = await brian();
  const { versions, shown } = google.site;
  const result = async () => (await repositoryTest.run(user.paths)).checks[1]!;
  let refuses = false;
  google.before = ({ method, url }) => {
    if (url.endsWith(":populateFiles")) return Response.json({}, { status: 400 });
    if (refuses && method === "DELETE") return Response.json({}, { status: 403 });
    return undefined;
  };
  assert.match((await result()).detail, /could not start a new version/);
  assert.deepEqual([...versions.keys()], [shown]);
  refuses = true;
  assert.match((await result()).detail, /is still there\. Delete it at https:/);
});

test("the test fails when something else is there by now", async () => {
  const user = await brian();
  const here = google.site;
  const id = `sites/${PROJECT}/versions/mine`;
  here.versions.set(id, { id, files: new Map([["/index.html", "x"]]), done: true });
  here.shown = id;
  const [, publishes] = (await repositoryTest.run(user.paths)).checks;
  assert.equal(publishes!.result, "problem");
  assert.match(publishes!.detail, /did not put there: index\.html/);
  assert.match(publishes!.fix!, /See what is there at https:/);
});

test("a sealed file of the largest size is read back from the site, and by the test of it", async () => {
  const user = await brian();
  await setChoices(user.meDir, user.identity, { privateImageBytes: 5_000_000 });
  // So many bytes that it is sealed in the largest size there is.
  const picture = await bytesOf(noise(1250, 1200).png());
  assert.ok(picture.length > 4_194_300 && picture.length <= 5_000_000, `${picture.length} bytes`);
  await writeOwnPost(user.meDir, user.identity, { text: "Look", images: [{ bytes: picture, alt: "" }], readers: [] });
  await publish(user.meDir, user.keyFile);
  const file = committed(user.meDir, user.key).find((name) => name.endsWith(".sealed"))!;
  const site = {
    name: "the site",
    shows: () => Promise.resolve([...filesShown().keys()].map((name) => name.slice(1))),
  };
  const raw = await siteReader(site as Parameters<typeof siteReader>[0], user.location).get(file);
  assert.equal(raw?.length, MAX_SEALED_FILE_BYTES);
  const [read] = (await repositoryTest.run(user.paths)).checks;
  assert.equal(read!.result, "ok", read!.detail);
  assert.ok(read!.detail.includes(file), "it is that file that was read");
});

test("the test leaves no version, and fails for an image with other bytes", async () => {
  const user = await brian();
  await post(user, "A photo", [IMAGES.png]);
  await publish(user.meDir, user.keyFile);
  const { versions, shown } = google.site;
  const results = async () => (await repositoryTest.run(user.paths)).checks;
  google.asked = [];
  assert.deepEqual(
    (await results()).map((c) => c.result),
    ["ok", "ok", "ok"],
  );
  assert.deepEqual(sentFiles(), []);
  assert.deepEqual([[...versions.keys()], google.site.shown], [[shown], shown]);

  google.changed = (file, bytes) => (file.includes("/files/") ? bytes.subarray(1) : bytes);
  const [read] = await results();
  assert.equal(read!.result, "problem");
  assert.match(read!.detail, /changed the image/);
  google.changed = () => undefined;
  assert.deepEqual(
    (await results()).map((c) => c.result),
    ["note", "ok", "problem"],
    "the site has the index, and nobody gets it",
  );
});

test("the sign-in is in no message, also when the host repeats it", async () => {
  const user = await brian();
  await post(user, "Hello");
  for (const status of [401, 403, 400]) {
    google.before = ({ authorization, body }) =>
      Response.json({ error: { message: `${authorization} ${body.toString()}` } }, { status });
    const said = await publish(user.meDir, user.keyFile).then(
      ({ state }) => JSON.stringify(state),
      (e: unknown) => String(e),
    );
    assert.match(said, new RegExp(String(status)));
    assert.doesNotMatch(said, FOUND);
    assert.doesNotMatch(JSON.stringify(await repositoryTest.run(user.paths)), FOUND);
  }
  // Where what is said is cut, a part of it would be left.
  for (const before of [280, 290, 295]) {
    google.before = ({ authorization, body }) => {
      const said = `${"x".repeat(before)}${authorization.replace("Bearer ", "")}${body.toString().split("assertion=")[1] ?? ""}`;
      return Response.json({ error: { message: said } }, { status: 400 });
    };
    const said = JSON.stringify(await repositoryTest.run(user.paths));
    assert.match(said, /xxx…/);
    assert.doesNotMatch(said, /Recog|eyJ/i);
  }
  google.before = () => undefined;
  clear();
  const [, publishes] = (await repositoryTest.run(user.paths)).checks;
  assert.match(publishes!.detail, /sign-in for .* is missing: NNTP2_/);
});

test("a list that is not there is not an empty one", async () => {
  const user = await brian();
  await post(user, "Hello");
  const { shown } = google.site;
  for (const [list, says] of [
    ["/files?", /read what your site shows: Firebase Hosting has no such site/],
    ["/versions?", /list the versions of your site: Firebase Hosting has no such site/],
  ] as const) {
    google.before = ({ url }) => (url.includes(list) ? Response.json({}, { status: 404 }) : undefined);
    await assert.rejects(publish(user.meDir, user.keyFile), says);
    assert.equal(google.site.shown, shown);
  }
});

test("a move from a git host and back, where both places get what is published", async () => {
  const user = await onGit();
  google.before = ({ method, url }) =>
    method === "POST" && url.endsWith("/versions") ? Response.json({}, { status: 422 }) : undefined;
  await assert.rejects(move(user.paths, { firebase: true }), /nothing was changed/);
  google.before = () => undefined;
  const moved = await move(user.paths, { firebase: true });
  assert.equal(moved.destination!.name, "Firebase Hosting");
  assert.match(moved.destination!.publishesWith, /brian-project\.web\.app at Firebase Hosting/);
  assert.deepEqual(moved.destination!.signInOf, { firebase: "FIREBASE" });
  await publishProfile(user.meDir, user.keyFile);
  const there = () => [...filesShown().keys()].map((file) => file.slice(1)).sort();
  assert.deepEqual(there(), committed(user.meDir, user.identity.publicKey).sort());
  await assert.rejects(move(user.paths, { firebase: true }), /publish at that address already/);
  await move(user.paths, { finish: true, confirm: true });

  const back = tempDir("place");
  git(back, "init", "-q", "--bare", "-b", "main");
  await move(user.paths, { location: back });
  google.before = ({ method }) => (method === "DELETE" ? Response.json({}, { status: 403 }) : undefined);
  await updateOwnProfile(user.meDir, user.identity, { bio: "Hello" });
  const { state } = await publishProfile(user.meDir, user.keyFile);
  assert.equal(state.olderCopies, true);
  assert.match(state.warnings.join(), /^The old place: Older copies/);
  google.before = () => undefined;
  assert.deepEqual((await publishProfile(user.meDir, user.keyFile)).state.warnings, []);
  assert.equal(google.site.versions.size, 1, "a publish of nothing new deletes those at the old place too");
  const { left } = await move(user.paths, { finish: true, confirm: true });
  assert.deepEqual(left!.signIn, ["NNTP2_FIREBASE_KEY_FILE"]);
});

test("what is given with a site, and a name that cannot be one, are refused before anything is asked", () => {
  for (const [given, says] of [
    [{ firebase: true, bucket: "b" }, /leave out bucket/],
    [{ firebase: true, signIn: "no" }, /capital letters/],
    [{ firebase: true, location: "https://example.com/" }, /files\+https/],
  ] as const) {
    assert.throws(() => repositoryInit.input(given), says);
    assert.throws(() => repositoryMove.input(given), says);
  }
  assert.throws(() => repositoryMove.input({ firebase: true, finish: true }), /not both/);
  assert.deepEqual(google.asked, []);
});

test("a site that shows something else is refused, and stays as it is", async () => {
  const site = google.site;
  const files = new Map([["/index.html", "x"]]);
  site.versions.set("mine", { id: "mine", files, done: true });
  site.shown = "mine";
  google.before = ({ url }) =>
    url.includes("/v1beta1/mine/files") ? Response.json({ files: [{ path: "/index.html" }] }) : undefined;
  const paths = computer();
  await assert.rejects(init(paths, { firebase: true }), /did not put there: index\.html/);
  assert.equal(fs.existsSync(paths.meDir), false);

  const user = await onGit();
  await assert.rejects(move(user.paths, { firebase: true }), /did not put there: index\.html/);
  assert.equal(site.shown, "mine");
  assert.equal(site.versions.size, 1);
});

test("a project with no site is refused with the page that makes one, and the site has to be the one named", async () => {
  await assert.rejects(
    init(computer(), { firebase: true, location: "files+https://other.web.app/" }),
    /is files\+https:\/\/brian-project\.web\.app\/, and not/,
  );
  google.hasDefault = false;
  await assert.rejects(init(computer(), { firebase: true }), /no site yet.*https:\/\/console\.firebase/);
});

test("the gzip is the same each time, and what the key file holds is only in the request that signs", async () => {
  const host = await firebase(PROJECT, process.env["NNTP2_FIREBASE_KEY_FILE"]!, "FIREBASE");
  const bytes = new TextEncoder().encode("Hello");
  const packed = host.pack(bytes);
  assert.deepEqual(host.pack(bytes), packed);
  assert.deepEqual([...packed.body.subarray(0, 10)], [31, 139, 8, 0, 0, 0, 0, 0, packed.body[8], 255]);

  await brian();
  const secret = PEM.split("\n")[1]!;
  let signs = 0;
  for (const { url, authorization, body } of google.asked) {
    const all = `${url} ${authorization} ${body.toString()}`;
    const claims = Buffer.from(body.toString().split(".")[1] ?? "", "base64url").toString();
    if (url.startsWith("https://oauth2.googleapis.com/")) signs++;
    else assert.ok(!all.includes(EMAIL) && !claims.includes(EMAIL), url);
    assert.ok(!all.includes(secret) && !claims.includes(secret), url);
    assert.ok(!url.includes("elsewhere.example"), "the address in the file is not used");
  }
  assert.ok(signs > 0);
});

test("the files go to Google alone, whatever the host says", async () => {
  const paths = computer();
  await init(paths, { firebase: true });
  const identity = await createKeyFile(paths.meDir, paths.keyFile);
  await updateOwnProfile(paths.meDir, identity, { handle: "brianKantor" });
  google.before = ({ url }) =>
    url.endsWith(":populateFiles")
      ? Response.json({ uploadRequiredHashes: ["x"], uploadUrl: "https://googleapis.com.example/x" })
      : undefined;
  const said = await publishProfile(paths.meDir, paths.keyFile).then(
    ({ state }) => JSON.stringify(state),
    (e: unknown) => String(e),
  );
  assert.match(said, /not Google's/);
  assert.ok(!google.asked.some(({ url }) => url.includes("example")));
});
