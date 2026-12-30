import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { handleApi, isOwnOrigin, type Paths, type Running } from "../app/api.ts";
import { root } from "../src/config.ts";
import { writeItem } from "../src/item.ts";
import { memoryPath } from "../src/own/memory.ts";
import { writeOwnPost } from "../src/own/items.ts";
import { loadKeyFile } from "../src/own/keyfile.ts";
import { writeOwnProfile } from "../src/own/profile.ts";
import { publish } from "../src/own/publish.ts";
import {
  copiesIn,
  emptyRepo,
  git,
  newUser,
  notOnWindows,
  ownCode,
  publishedUser,
  remoteFiles,
  running,
  tempDir,
  setUpUser,
} from "./helpers.ts";
import { IMAGES, SVG, TAGGED } from "./images.ts";
import type { Change } from "../src/views.ts";

/** Runs the API, without the front end, for the content repository at `paths`. */
async function serve(paths: Paths, app: Running = running()): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    void handleApi(req, res, paths, app).then((handled) => {
      if (!handled) res.writeHead(404).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

async function call(base: string, method: string, route: string, body?: unknown) {
  const res = await fetch(base + route, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { code: res.status, text, json: JSON.parse(text) as Record<string, unknown> };
}

test("status walks from no repository to ready, and never returns the secret", async () => {
  const meDir = path.join(tempDir("ws"), "me");
  const paths = { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "GET", "/api/identity/show")).json["stage"], "no-repo");

    fs.mkdirSync(meDir);
    git(meDir, "init", "-q");
    assert.equal((await call(app.url, "GET", "/api/identity/show")).json["stage"], "no-key");

    const made = await call(app.url, "POST", "/api/identity/create");
    assert.equal(made.json["stage"], "no-profile");
    const secret = fs.readFileSync(paths.keyFile, "utf8").trim();
    assert.ok(!made.text.includes(secret));

    assert.equal((await call(app.url, "POST", "/api/identity/create")).code, 400, "a second keygen is refused");
    assert.equal((await call(app.url, "POST", "/api/identity/set", { handle: ".bad" })).code, 400);

    const saved = await call(app.url, "POST", "/api/identity/set", { handle: "facetcounter-test", bio: "Hi." });
    assert.equal(saved.json["stage"], "not-published");
    assert.equal(saved.json["location"], undefined, "a repository with no origin has no location");
    assert.ok(!saved.text.includes(secret));
    assert.equal((saved.json["profile"] as { handle: string }).handle, "facetcounter-test");
    const only = { confirm: true, only: "profile" };
    assert.equal((await call(app.url, "POST", "/api/repository/publish", only)).code, 400, "there is no host");

    const url = tempDir("remote");
    git(url, "init", "-q", "--bare");
    git(meDir, "remote", "add", "origin", url);
    const sent = await call(app.url, "POST", "/api/repository/publish", only);
    assert.equal(sent.code, 200, sent.text);
    assert.equal(sent.json["unpushedProfile"], false);
    assert.equal((await call(app.url, "GET", "/api/identity/show")).json["stage"], "ready");
  } finally {
    app.close();
  }
});

test("init clones the content repository and moves on to the key", async () => {
  const meDir = path.join(tempDir("ws"), "me");
  const paths = { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  const url = tempDir("remote");
  git(url, "init", "-q", "--bare");
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "POST", "/api/repository/init", {})).code, 400, "a location is needed");
    assert.equal((await call(app.url, "POST", "/api/repository/init", { location: path.join(url, "nope") })).code, 400);
    assert.ok(!fs.existsSync(meDir), "a failed clone leaves nothing behind");

    const cloned = await call(app.url, "POST", "/api/repository/init", { location: url });
    assert.equal(cloned.code, 200, cloned.text);
    assert.equal(cloned.json["stage"], "no-key");
    assert.equal(cloned.json["location"], url, 'the status says where the repository publishes, for "Add me"');

    assert.equal((await call(app.url, "POST", "/api/repository/init", { location: url })).code, 400, "only at no-repo");
  } finally {
    app.close();
  }
});

test("connections are fetched for a ready user, and strays are named, then deleted", async () => {
  const brian = await publishedUser("brianKantor");
  const meDir = emptyRepo();
  const paths = { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  git(paths.connectionsDir, "clone", "-q", brian.url, "someone");
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "GET", "/api/connection/list")).code, 400, "no profile yet");
    await call(app.url, "POST", "/api/identity/create");
    await call(app.url, "POST", "/api/identity/set", { handle: "facetcounter-test" });

    // Add brian as a connection by writing the profile directly, so that no copy is made yet.
    const identity = await loadKeyFile(paths.keyFile);
    const connection = {
      publicKey: brian.identity.publicKey,
      type: "pull",
      location: brian.url,
      handle: "brianKantor",
      others: [],
    };
    await writeOwnProfile(meDir, identity, { handle: "facetcounter-test", connections: [connection] });

    const before = await call(app.url, "GET", "/api/connection/list");
    assert.deepEqual(before.json["strays"], ["someone"]);
    const { json } = await call(app.url, "POST", "/api/connection/pull");
    const list = json as unknown as { connections: { dir: string; profile?: { handle: string } }[]; strays: string[] };
    assert.deepEqual(
      list.connections.map((c) => [c.dir, c.profile?.handle]),
      [["brianKantor", "brianKantor"]],
    );
    assert.deepEqual(list.strays, []);
  } finally {
    app.close();
  }
});

test("adding a connection returns it in the list, and a bad request is a 400", async () => {
  const user = await setUpUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "POST", "/api/connection/create", {})).code, 400, "a location is needed");
    const gone = await call(app.url, "POST", "/api/connection/create", {
      location: path.join(tempDir("x"), "missing.git"),
    });
    assert.equal(gone.code, 400, gone.text);
    assert.match(gone.json["error"] as string, /could not copy/);

    const added = await call(app.url, "POST", "/api/connection/create", { location: phil.url, alias: "", key: "" });
    assert.equal(added.code, 200, added.text);
    const list = added.json as unknown as { connections: { dir: string; connection: { publicKey: string } }[] };
    assert.deepEqual(
      list.connections.map((c) => [c.dir, c.connection.publicKey]),
      [["philLapsley", phil.identity.publicKey]],
    );
    const status = await call(app.url, "GET", "/api/identity/show");
    const profile = status.json["profile"] as { connections: unknown[] };
    assert.equal(profile.connections.length, 1);
  } finally {
    app.close();
  }
});

/** Publishes as the page does: what it was shown a moment ago. */
async function publishShown(url: string) {
  const { json } = await call(url, "GET", "/api/repository/changes");
  return call(url, "POST", "/api/repository/publish", { confirm: true, shown: json["hash"] });
}

test("what is not published says whether each file is new, changed or removed", async () => {
  const user = await setUpUser("brianKantor");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") });
  const unpublished = async () =>
    ((await call(app.url, "GET", "/api/repository/changes")).json["changes"] as Change[])
      .map((c) => `${c.kind}: ${c.what}`)
      .sort();
  try {
    const posted = await call(app.url, "POST", "/api/post/create", { text: "x".repeat(80) });
    const ref = feedIn(posted).threads[0]!.item!.key;
    assert.ok((await unpublished()).includes(`new: your post "${"x".repeat(60)}…"`));
    await publishShown(app.url);
    assert.deepEqual(await unpublished(), []);

    await call(app.url, "POST", "/api/identity/set", { bio: "Hello" });
    await call(app.url, "POST", "/api/item/edit", { ref, text: "shorter" });
    assert.deepEqual(await unpublished(), ["changed: your profile", 'new: an edit of your post "shorter"']);
    await publishShown(app.url);

    await call(app.url, "POST", "/api/item/remove", { ref: everyVersion(ref) });
    assert.deepEqual(await unpublished(), Array(2).fill("removed: a post, reply or reaction"), "both versions");
  } finally {
    app.close();
  }
});

test("publish lists what is not published, needs confirm, then commits and pushes", async () => {
  const user = await newUser("brianKantor");
  const pk = user.identity.publicKey;
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") });
  try {
    const state = await call(app.url, "GET", "/api/repository/changes");
    assert.equal(state.code, 200, state.text);
    assert.deepEqual(state.json["changes"], [
      { path: ".gitignore", kind: "new", what: "keeps your private key out of git", private: false },
      { path: `${pk}/profile.txt`, kind: "new", what: "your profile", private: false },
    ]);
    assert.deepEqual(state.json["problems"], []);

    const shown = state.json["hash"];
    assert.equal((await call(app.url, "POST", "/api/repository/publish", { shown })).code, 400);
    assert.equal((await call(app.url, "POST", "/api/repository/publish", { confirm: true })).code, 400);
    assert.equal((await call(app.url, "POST", "/api/repository/publish", { confirm: "yes", shown })).code, 400);
    assert.deepEqual(remoteFiles(user.url, user.me), []);

    const done = await publishShown(app.url);
    assert.equal(done.code, 200, done.text);
    assert.deepEqual(done.json, {
      hash: (await call(app.url, "GET", "/api/repository/changes")).json["hash"],
      changes: [],
      unpushed: 0,
      unpushedPrivate: 0,
      unpushedPublic: 0,
      unpushedProfile: false,
      discards: [],
      problems: [],
      removable: [],
      warnings: [],
      older: 0,
      upgrades: [],
    });
    assert.deepEqual(remoteFiles(user.url, user.me).sort(), [
      ".gitignore",
      `${pk}/index.json`,
      `${pk}/private-memory.txt`,
      `${pk}/profile.txt`,
    ]);
  } finally {
    app.close();
  }
});

interface ItemJson {
  key: string;
  name?: string;
  mine: boolean;
  title?: string;
  text?: string;
}

interface ThreadJson {
  item?: ItemJson & { edited: boolean };
  missing?: { ref: string };
  replies: ThreadJson[];
  reactions: { emoji: string; count: number; mine: boolean; names: string[] }[];
}

interface FeedJson {
  threads: ThreadJson[];
}

/** The feed that a route which signs an item returned. */
const feedIn = (answer: { json: Record<string, unknown> }) => answer.json["feed"] as FeedJson;

/** `<public key>/<contentid>` of an item's key: the content, whatever the version. */
const everyVersion = (key: string) => key.split("/").slice(0, 2).join("/");

/** The items that start threads, in order. */
const posts = (feed: FeedJson) => feed.threads.flatMap((t) => (t.item === undefined ? [] : [t.item]));

test("posting returns a feed led by the new post, and a fetched connection's posts show too", async () => {
  const user = await setUpUser("philLapsley");
  const brian = await publishedUser("brianKantor");
  const paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "POST", "/api/post/create", { text: " " })).code, 400, "empty text");
    assert.equal((await call(app.url, "POST", "/api/post/create", { title: "a\nb", text: "x" })).code, 400);

    const first = await call(app.url, "POST", "/api/post/create", { title: "Hi", text: "From phil." });
    assert.equal(first.code, 200, first.text);
    const feed = posts(feedIn(first));
    assert.equal(feed.length, 1);
    assert.deepEqual(
      [feed[0]!.mine, feed[0]!.name, feed[0]!.title, feed[0]!.text],
      [true, "philLapsley", "Hi", "From phil."],
    );
    const unpublished = await call(app.url, "GET", "/api/repository/changes");
    assert.ok(
      (unpublished.json["changes"] as Change[]).some(
        (c) => c.path === `${feed[0]!.key}.txt` && c.what === 'your post "Hi"',
      ),
    );

    // brian publishes a post, and phil connects to him and fetches.
    const { raw, key } = await writeItem(brian.identity, {
      created: "2020-01-01T00:00:00Z",
      body: new TextEncoder().encode("From brian."),
    });
    fs.mkdirSync(path.join(brian.work, key.author, key.id), { recursive: true });
    fs.writeFileSync(path.join(brian.work, key.author, key.id, "1.txt"), raw);
    git(brian.work, "add", "-A");
    git(brian.work, "commit", "-qm", "post");
    git(brian.work, "push", "-q", "origin", "main");
    assert.equal((await call(app.url, "POST", "/api/connection/create", { location: brian.url })).code, 200);
    await call(app.url, "POST", "/api/connection/pull");

    const both = posts((await call(app.url, "GET", "/api/feed/show")).json as unknown as FeedJson);
    assert.deepEqual(
      both.map((p) => [p.name, p.mine, p.text]),
      [
        ["philLapsley", true, "From phil."],
        ["brianKantor", false, "From brian."],
      ],
    );
  } finally {
    app.close();
  }
});

/** Every file under `dir`, with its bytes, so a test can tell nothing changed. */
function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    files.set(path.relative(dir, file), fs.readFileSync(file, "base64"));
  }
  return files;
}

test("a reply and a reaction to a connection's post show under it, and the reaction can be taken back", async () => {
  const user = await setUpUser("philLapsley");
  const brian = await publishedUser("brianKantor");
  const connectionsDir = tempDir("connections");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir });
  try {
    const { raw, key } = await writeItem(brian.identity, { body: new TextEncoder().encode("From brian.") });
    fs.mkdirSync(path.join(brian.work, key.author, key.id), { recursive: true });
    fs.writeFileSync(path.join(brian.work, key.author, key.id, "1.txt"), raw);
    git(brian.work, "add", "-A");
    git(brian.work, "commit", "-qm", "post");
    git(brian.work, "push", "-q", "origin", "main");
    assert.equal((await call(app.url, "POST", "/api/connection/create", { location: brian.url })).code, 200);
    const before = snapshot(connectionsDir);
    const ref = `${key.author}/${key.id}/1`;

    assert.equal((await call(app.url, "POST", "/api/reply/create", { ref: "nope", text: "x" })).code, 400, "bad ref");
    assert.equal((await call(app.url, "POST", "/api/reply/create", { ref, text: " " })).code, 400, "empty text");
    assert.equal((await call(app.url, "POST", "/api/reaction/create", { ref, emoji: "👍🎉" })).code, 400, "two emoji");
    assert.equal((await call(app.url, "POST", "/api/reaction/create", { ref })).code, 400, "no emoji");

    const replied = await call(app.url, "POST", "/api/reply/create", { ref, text: "Nice." });
    assert.equal(replied.code, 200, replied.text);
    const reacted = await call(app.url, "POST", "/api/reaction/create", { ref, emoji: "👍" });
    assert.equal(reacted.code, 200, reacted.text);
    const [thread] = feedIn(reacted).threads;
    assert.equal(thread!.item!.text, "From brian.");
    assert.deepEqual(
      thread!.replies.map((r) => [r.item!.name, r.item!.mine, r.item!.text]),
      [["philLapsley", true, "Nice."]],
    );
    assert.deepEqual(thread!.reactions, [
      { emoji: "👍", count: 1, mine: true, names: ["philLapsley"], people: [user.identity.publicKey] },
    ]);
    const unpublished = (await call(app.url, "GET", "/api/repository/changes")).json["changes"] as Change[];
    const items = unpublished.filter((c) => !c.path.endsWith("profile.txt") && c.path !== ".gitignore");
    assert.deepEqual(items.map((c) => c.what).sort(), ["your reaction 👍", 'your reply "Nice."']);

    const removed = await call(app.url, "POST", "/api/reaction/remove", { ref, emoji: "👍" });
    assert.equal(removed.code, 200, removed.text);
    const [after] = (removed.json as unknown as FeedJson).threads;
    assert.deepEqual(after!.reactions, []);
    assert.equal(after!.replies.length, 1, "the reply stays");
    assert.deepEqual(snapshot(connectionsDir), before, "nothing under the connections directory changed");
  } finally {
    app.close();
  }
});

test("edit and remove change only your own content, and a removed post's reply stays under a placeholder", async () => {
  const user = await setUpUser("philLapsley");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") });
  try {
    const posted = feedIn(await call(app.url, "POST", "/api/post/create", { title: "Hi", text: "Frist" }));
    const ref = posted.threads[0]!.item!.key;
    const someone = `${"a".repeat(64)}/${"b".repeat(32)}`;
    assert.equal((await call(app.url, "POST", "/api/item/edit", { ref: someone, text: "x" })).code, 400, "not mine");
    assert.equal((await call(app.url, "POST", "/api/item/edit", { ref, text: " " })).code, 400, "empty");

    const edited = await call(app.url, "POST", "/api/item/edit", { ref, title: "Hi", text: "First" });
    assert.equal(edited.code, 200, edited.text);
    const [thread] = feedIn(edited).threads;
    assert.deepEqual([thread!.item!.text, thread!.item!.title, thread!.item!.edited], ["First", "Hi", true]);

    const replyTo = thread!.item!.key;
    await call(app.url, "POST", "/api/reply/create", { ref: replyTo, text: "A reply." });
    assert.equal((await call(app.url, "POST", "/api/item/remove", { ref: someone })).code, 400, "not mine");
    const removed = await call(app.url, "POST", "/api/item/remove", { ref: everyVersion(replyTo) });
    assert.equal(removed.code, 200, removed.text);
    const [left] = (removed.json as unknown as FeedJson).threads;
    assert.equal(left!.item, undefined);
    assert.equal(left!.missing!.ref, ref.split("/").slice(0, 2).join("/"));
    assert.deepEqual(
      left!.replies.map((r) => r.item!.text),
      ["A reply."],
    );
    assert.equal(
      (await call(app.url, "POST", "/api/item/remove", { ref: everyVersion(replyTo) })).code,
      400,
      "already gone",
    );
  } finally {
    app.close();
  }
});

test("disconnecting removes the connection and its posts from the feed", async () => {
  const user = await setUpUser("philLapsley");
  const brian = await publishedUser("brianKantor");
  const connectionsDir = tempDir("connections");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir });
  try {
    const { raw, key } = await writeItem(brian.identity, { body: new TextEncoder().encode("From brian.") });
    fs.mkdirSync(path.join(brian.work, key.author, key.id), { recursive: true });
    fs.writeFileSync(path.join(brian.work, key.author, key.id, "1.txt"), raw);
    git(brian.work, "add", "-A");
    git(brian.work, "commit", "-qm", "post");
    git(brian.work, "push", "-q", "origin", "main");
    await call(app.url, "POST", "/api/connection/create", { location: brian.url });
    assert.equal(((await call(app.url, "GET", "/api/feed/show")).json as unknown as FeedJson).threads.length, 1);

    assert.equal((await call(app.url, "POST", "/api/connection/remove", {})).code, 400, "no name");
    assert.equal((await call(app.url, "POST", "/api/connection/remove", { name: "nobody" })).code, 400);
    const done = await call(app.url, "POST", "/api/connection/remove", { name: brian.identity.publicKey });
    assert.equal(done.code, 200, done.text);
    const removed = { name: "brianKantor", publicKey: brian.identity.publicKey, copyRemoved: true };
    assert.deepEqual(done.json, { connections: [], strays: [], removed });
    assert.deepEqual(copiesIn(connectionsDir), []);
    assert.equal(((await call(app.url, "GET", "/api/feed/show")).json as unknown as FeedJson).threads.length, 0);
  } finally {
    app.close();
  }
});

test("a post's image is served from your tree and a connection's, and nothing else is", async () => {
  const phil = await setUpUser("philLapsley");
  const stranger = await setUpUser("stranger");
  const image = { data: Buffer.from(TAGGED.webp.raw).toString("base64"), alt: "a cat" };
  for (const user of [phil, stranger]) {
    await writeOwnPost(user.me, user.identity, { text: "", images: [{ bytes: IMAGES.png, alt: "" }] });
    await publish(user.me, user.keyFile);
  }
  const brian = await setUpUser("brianKantor");
  const connectionsDir = tempDir("connections");
  const app = await serve({ meDir: brian.me, keyFile: brian.keyFile, connectionsDir });
  const nameIn = (feed: unknown, author: string) =>
    (feed as { threads: { item: { author: string; files: string[]; text: string } }[] }).threads.find(
      (t) => t.item.author === author,
    )!.item;
  const get = (author: string, name: string) => fetch(`${app.url}/api/file/get/${author}/${name}`);
  try {
    assert.equal((await call(app.url, "POST", "/api/connection/create", { location: phil.url })).code, 200);
    // A stranger's copy, in the connections directory but not in the profile.
    git(connectionsDir, "clone", "-q", stranger.url, "stranger");

    const svg = { data: Buffer.from(SVG).toString("base64"), alt: "" };
    assert.equal((await call(app.url, "POST", "/api/post/create", { text: "x", images: [svg] })).code, 400);
    assert.equal(
      (await call(app.url, "POST", "/api/post/create", { text: "x", images: Array(5).fill(image) })).code,
      400,
    );
    assert.equal((await call(app.url, "POST", "/api/post/create", { text: "x", images: "no" })).code, 400);
    assert.equal((await call(app.url, "POST", "/api/post/create", { text: "", images: [] })).code, 400);
    assert.equal(
      (await call(app.url, "POST", "/api/reply/create", { ref: "x", text: "x".repeat(70_000) })).code,
      400,
      "only posts may be large",
    );

    // Well over what any other route takes. That it is no image is found only once it has been read.
    const large = { data: "A".repeat(200_000), alt: "" };
    for (const [route, given] of [
      ["post/create", { text: "x", images: [large] }],
      ["offer/create", { kind: "lend", title: "A tin", images: [large] }],
      ["event/create", { title: "Bake sale", when: "2999-01-09T10:00:00Z", images: [large] }],
    ] as const) {
      const answered = await call(app.url, "POST", `/api/${route}`, given);
      assert.equal(answered.code, 400, route);
      assert.match(answered.text, /image/i, route);
      assert.doesNotMatch(answered.text, /too (?:large|long)/i, route);
    }

    const feed = await call(app.url, "POST", "/api/post/create", { text: "", images: [image] });
    assert.equal(feed.code, 200, feed.text);
    const mine = nameIn(feedIn(feed), brian.identity.publicKey);
    const theirs = nameIn(feedIn(feed), phil.identity.publicKey).files[0]!;
    assert.equal(mine.text, `![a cat](files/${mine.files[0]})\n`);

    const res = await get(brian.identity.publicKey, mine.files[0]!);
    assert.equal(res.status, 200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.from(TAGGED.webp.clean));
    assert.equal(res.headers.get("content-type"), "image/webp");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("content-security-policy"), "default-src 'none'; sandbox");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal((await get(phil.identity.publicKey, theirs)).status, 200);

    assert.equal((await get(stranger.identity.publicKey, theirs)).status, 404, "a stranger");
    assert.equal((await get(brian.identity.publicKey, theirs)).status, 404, "not in this tree");
    for (const name of ["profile.txt", "..%2f..%2fidentity.key", "%2e%2e/identity.key", `..%2f${theirs}`]) {
      assert.equal((await get(brian.identity.publicKey, name)).status, 404, name);
    }

    // A changed byte: the image is gone and the post still shows.
    const file = path.join(connectionsDir, "philLapsley", phil.identity.publicKey, "files", theirs);
    const bytes = fs.readFileSync(file);
    bytes[60]! ^= 1;
    fs.writeFileSync(file, bytes);
    assert.equal((await get(phil.identity.publicKey, theirs)).status, 404);
    assert.deepEqual(nameIn((await call(app.url, "GET", "/api/feed/show")).json, phil.identity.publicKey).files, [
      theirs,
    ]);
    const listed = (await call(app.url, "GET", "/api/connection/list")).json as {
      connections?: { warnings: string[] }[];
    };
    assert.match(listed.connections![0]!.warnings.join(), /1 file in their tree fails/);
  } finally {
    app.close();
  }
});

test("a post takes four images of the largest size", async () => {
  const user = await setUpUser("philLapsley");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") });
  try {
    const images = Array(4).fill({ data: Buffer.alloc(5_000_000).toString("base64"), alt: "" });
    const sent = await call(app.url, "POST", "/api/post/create", { text: "x", images });
    assert.match(sent.json["error"] as string, /image 1: that is not/, "read in full, then refused for what it holds");
  } finally {
    app.close();
  }
});

test("a bad request body is a 400, not a crash", async () => {
  const meDir = emptyRepo();
  const app = await serve({ meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") });
  try {
    const res = await fetch(app.url + "/api/identity/set", { method: "POST", body: "not json" });
    assert.equal(res.status, 400);
    assert.equal((await call(app.url, "GET", "/api/nothing")).code, 404);
  } finally {
    app.close();
  }
});

test("only this app's own page may call it", () => {
  const req = (headers: Record<string, string>) => ({ headers }) as unknown as http.IncomingMessage;
  assert.equal(isOwnOrigin(req({ host: "localhost:4000" }), 4000), true);
  assert.equal(isOwnOrigin(req({ host: "127.0.0.1:4000", origin: "http://127.0.0.1:4000" }), 4000), true);
  assert.equal(isOwnOrigin(req({ host: "localhost:4000", origin: "https://evil.example" }), 4000), false);
  assert.equal(isOwnOrigin(req({ host: "evil.example:4000" }), 4000), false, "DNS rebinding");
  assert.equal(isOwnOrigin(req({ host: "localhost:4001" }), 4000), false);
  assert.equal(isOwnOrigin(req({}), 4000), false);
});

test(
  "a restart is refused until the code changes under the server, and then answers first and restarts once",
  notOnWindows("the app cannot restart itself on Windows"),
  async () => {
    const code = ownCode();
    const from = git(code.root, "rev-parse", "HEAD").trim();
    const restarts: (string | undefined)[] = [];
    const meDir = emptyRepo();
    const app = await serve(
      { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") },
      running({ root: code.root, commit: from, restart: (to) => restarts.push(to) }),
    );
    const commit = (text: string, file: string) => {
      fs.appendFileSync(path.join(code.root, file), text);
      git(code.root, "commit", "-qam", text);
    };
    const ask = () => call(app.url, "POST", "/api/server/restart");
    try {
      assert.equal((await ask()).code, 400, "nothing changed");
      // On a branch, and with a change that is not committed: neither is in the way, as they are of an update.
      git(code.root, "checkout", "-q", "-b", "try-1");
      commit("// new", "src/tags.ts");
      fs.appendFileSync(path.join(code.root, "src/tags.ts"), "// newer");
      const foreign = await fetch(`${app.url}/api/server/restart`, { method: "GET" });
      assert.equal(foreign.status, 404, "only a POST restarts");
      const both = await Promise.all([ask(), ask()]);
      assert.deepEqual(both.map((a) => a.code).sort(), [200, 400], "one at a time");
      assert.equal(both.find((a) => a.code === 200)!.json["stale"], true);
      for (let i = 0; i < 100 && restarts.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 10));
      assert.deepEqual(restarts, [undefined], "it is given no commit to put in place");
    } finally {
      app.close();
    }
  },
);

test(
  "an update answers first and restarts once, and not when it is refused",
  notOnWindows("the app cannot update itself on Windows"),
  async () => {
    const code = ownCode();
    const user = await newUser("brianKantor");
    const secret = fs.readFileSync(user.keyFile, "utf8").trim();
    const from = git(code.root, "rev-parse", "HEAD").trim();
    const commit = code.push("Something new", { "src/new.ts": "export {};\n" });
    const restarts: string[] = [];
    const app = await serve(
      { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") },
      running({ root: code.root, commit: from, restart: (to) => restarts.push(to!) }),
    );
    const texts: string[] = [];
    const ask = async (method: string, route: string, body?: unknown) => {
      const answer = await call(app.url, method, route, body);
      texts.push(answer.text);
      return answer;
    };
    try {
      assert.equal((await ask("GET", "/api/app/show")).json["target"], undefined, "it does not fetch");
      assert.equal((await ask("POST", "/api/app/update", { commit })).code, 400, "nobody has seen this one");
      assert.equal((await ask("POST", "/api/app/check")).json["target"], commit);
      assert.equal((await ask("POST", "/api/app/update", { commit: from })).code, 400);
      assert.equal((await ask("POST", "/api/app/update", {})).code, 400);
      assert.deepEqual(restarts, []);
      assert.deepEqual((await ask("GET", "/api/server")).json, { startedAt: "2026-12-07T10:00:00.000Z", stale: false });

      const both = await Promise.all([
        ask("POST", "/api/app/update", { commit }),
        ask("POST", "/api/app/update", { commit }),
      ]);
      assert.deepEqual(both.map((a) => a.code).sort(), [200, 400], "one at a time");
      assert.match(both.find((a) => a.code === 400)!.text, /running already/);
      for (let i = 0; i < 100 && restarts.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 10));
      assert.deepEqual(restarts, [commit]);
      assert.equal(git(code.root, "rev-parse", "HEAD").trim(), from, "the server switches as it restarts");

      git(code.root, "merge", "-q", "--ff-only", commit);
      assert.equal((await ask("GET", "/api/server")).json["stale"], true, "the code changed under the server");
      for (const text of texts) assert.ok(!text.includes(secret));
    } finally {
      app.close();
    }
  },
);

/** Starts the real server at `code`, with the front end, the way `npm start` does. */
async function start(code: string, port: number, env: Record<string, string> = {}): Promise<ChildProcess> {
  const child = spawn(process.execPath, [path.join(code, "app/server.ts")], {
    env: {
      ...process.env,
      PORT: String(port),
      NNTP2_ME_DIR: emptyRepo(),
      NNTP2_CONNECTIONS_DIR: tempDir("connections"),
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    let out = "";
    child.stdout.on("data", (d: Buffer) => {
      out += d.toString();
      if (out.includes("open http")) resolve();
    });
    child.stderr.on("data", (d: Buffer) => (out += d.toString()));
    child.on("exit", (code) => reject(new Error(`server exited ${code}: ${out}`)));
  });
  return child;
}

const anyPort = () => 40000 + Math.floor(Math.random() * 20000);

let child: ChildProcess | undefined;
let base = "";

before(async () => {
  const port = anyPort();
  base = `http://127.0.0.1:${port}`;
  child = await start(root, port);
});

after(() => child?.kill());

test("the page has the icon of the site", async () => {
  const page = await (await fetch(`${base}/`)).text();
  const href = /<link rel="icon" href="([^"]+)"/.exec(page)?.[1];
  assert.ok(href, "the page names an icon");
  const icon = await fetch(new URL(href, `${base}/`));
  assert.match(icon.headers.get("content-type")!, /^image\/svg\+xml/);
  assert.equal(await icon.text(), fs.readFileSync(path.join(root, "site/public/favicon.svg"), "utf8"));
});

test(
  "an update replaces the running server with the new code, in the same process and on the same port",
  notOnWindows("the app cannot update itself on Windows"),
  async () => {
    const code = ownCode();
    const port = anyPort();
    const url = `http://127.0.0.1:${port}`;
    const server = await start(code.root, port);
    let printed = "";
    for (const from of [server.stdout!, server.stderr!]) from.on("data", (d: Buffer) => (printed += d.toString()));
    try {
      const was = (await call(url, "GET", "/api/server")).json;
      assert.equal(was["stale"], false);
      const html = fs.readFileSync(path.join(code.work, "app/web/index.html"), "utf8");
      const commit = code.push("A new page", { "app/web/index.html": html.replace("</body>", "<!-- new --></body>") });
      assert.doesNotMatch(await (await fetch(`${url}/`)).text(), /<!-- new -->/);
      const target = (await call(url, "POST", "/api/app/check")).json["target"];
      assert.equal(target, commit);
      const answer = await call(url, "POST", "/api/app/update", { commit });
      assert.equal(answer.code, 200, answer.text);

      let now = was;
      for (let i = 0; i < 300 && now["startedAt"] === was["startedAt"]; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        now = await call(url, "GET", "/api/server").then(
          (a) => (a.code === 200 ? a.json : was),
          () => was,
        );
      }
      assert.notEqual(now["startedAt"], was["startedAt"], printed);
      assert.equal(now["stale"], false);
      assert.equal(server.exitCode, null, "the process that was started is the one that answers");
      assert.equal((await call(url, "GET", "/api/app/show")).json["commit"], commit);
      assert.match(await (await fetch(`${url}/`)).text(), /<!-- new -->/);
      assert.match(printed, /Updated to/);
    } finally {
      server.kill();
    }
    await new Promise((resolve) => server.once("exit", resolve));
    await assert.rejects(fetch(`${url}/`), "nothing is left behind on the port");
  },
);

test(
  "a restart has the running server run what is on disk, in the same process and on the same port",
  notOnWindows("the app cannot restart itself on Windows"),
  async () => {
    const code = ownCode();
    const port = anyPort();
    const url = `http://127.0.0.1:${port}`;
    const server = await start(code.root, port);
    let printed = "";
    for (const from of [server.stdout!, server.stderr!]) from.on("data", (d: Buffer) => (printed += d.toString()));
    try {
      const was = (await call(url, "GET", "/api/server")).json;
      // In the server's own code, which only a new process reads.
      const api = path.join(code.root, "app/api.ts");
      const text = fs.readFileSync(api, "utf8");
      fs.writeFileSync(
        api,
        text.replace("return { startedAt, stale: false };", "return { startedAt, stale: false, new: 1 };"),
      );
      git(code.root, "commit", "-qam", "New");
      assert.equal((await call(url, "GET", "/api/server")).json["stale"], true);
      const answer = await call(url, "POST", "/api/server/restart");
      assert.equal(answer.code, 200, answer.text);
      let now = was;
      for (let i = 0; i < 300 && now["startedAt"] === was["startedAt"]; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        now = await call(url, "GET", "/api/server").then(
          (a) => (a.code === 200 ? a.json : was),
          () => was,
        );
      }
      assert.deepEqual([now["stale"], now["new"]], [false, 1], printed);
      assert.equal(server.exitCode, null, "the process that was started is the one that answers");
      assert.doesNotMatch(printed, /could not/);
    } finally {
      server.kill();
    }
  },
);

test("the real server tells a sign-in in .env from one in the environment it was started with", async () => {
  const code = ownCode();
  fs.writeFileSync(path.join(code.root, ".env"), "NNTP2_HOST_TOKENS=codeberg.org=x\n");
  const port = anyPort();
  const server = await start(code.root, port, { NNTP2_GITHUB_TOKEN: "x" });
  try {
    const { json } = await call(`http://127.0.0.1:${port}`, "GET", "/api/sign-in/list");
    const from = (json["signIns"] as { host?: string; from: string }[]).map((one) => [one.host, one.from]);
    assert.deepEqual(
      from.filter(([host]) => host !== undefined),
      [
        ["github.com", "environment"],
        ["codeberg.org", ".env"],
      ],
    );
  } finally {
    server.kill();
  }
});

test("npm start serves the API and the front end on one port", async () => {
  const status = await fetch(`${base}/api/identity/show`);
  assert.equal(((await status.json()) as { stage: string }).stage, "no-key");
  const page = await fetch(`${base}/`);
  assert.match(await page.text(), /<div id="root">/);
  const foreign = await fetch(`${base}/api/identity/show`, { headers: { origin: "https://evil.example" } });
  assert.equal(foreign.status, 403);
});

test("the front end's imports are served, and other files in the repository are not", async () => {
  const page = await (await fetch(`${base}/Profile.tsx`)).text();
  const imported = /from "(\/@fs\/[^"]*\/src\/connectionline\.ts[^"]*)"/.exec(page)?.[1];
  assert.ok(imported, "Profile.tsx imports the format code");
  assert.equal((await fetch(base + imported)).status, 200);
  // A file beside me/, so what holds for it holds for me/identity.key.
  // Written as Vite writes a path, with `/`, and on Windows as `/@fs/D:/…`.
  const beside = path.join(root, "config/default.json").replaceAll(path.sep, "/");
  const address = `/@fs${beside.startsWith("/") ? "" : "/"}${beside}`;
  for (const query of ["", "?raw", "?url", "?import&raw"]) {
    const res = await fetch(`${base}${address}${query}`);
    assert.equal(res.status, 403, `config/default.json${query}`);
  }
});

test("Markdown is served in a form that runs in a worker, where there is no document", async () => {
  const worker = await (await fetch(`${base}/parse.ts`)).text();
  const imported = [...worker.matchAll(/from "([^"]+)"/g)].map((m) => new URL(m[1]!, base).href);
  assert.ok(imported.some((url) => url.includes("react-markdown")));
  const seen = new Set<string>();
  for (let next = imported.pop(); next !== undefined; next = imported.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    const code = await (await fetch(next)).text();
    assert.doesNotMatch(code, /document\.createElement\("i"\)/, next);
    for (const m of code.matchAll(/from "([^"]+)"/g)) imported.push(new URL(m[1]!, next).href);
  }
});

test("the app makes the private memory when it starts", async () => {
  const user = await newUser("philLapsley");
  const file = path.join(user.me, memoryPath(user.identity.publicKey));
  assert.ok(!fs.existsSync(file));
  const server = await start(root, anyPort(), { NNTP2_ME_DIR: user.me });
  server.kill();
  assert.ok(fs.existsSync(file));
});
