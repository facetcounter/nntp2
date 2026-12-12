import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { handleApi, isOwnOrigin, type Paths } from "../app/api.ts";
import { root } from "../src/config.ts";
import { writeItem } from "../src/item.ts";
import { loadKeyFile, writeOwnProfile } from "../src/store.ts";
import { emptyRepo, git, newUser, publishedUser, remoteFiles, tempDir } from "./helpers.ts";
import type { Change } from "../src/views.ts";

/** Runs the API, without the front end, for the content repository at `paths`. */
async function serve(paths: Paths): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    void handleApi(req, res, paths).then((handled) => {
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
    assert.equal((await call(app.url, "GET", "/api/status")).json["stage"], "no-repo");

    fs.mkdirSync(meDir);
    git(meDir, "init", "-q");
    assert.equal((await call(app.url, "GET", "/api/status")).json["stage"], "no-key");

    const made = await call(app.url, "POST", "/api/keygen");
    assert.equal(made.json["stage"], "no-profile");
    const secret = fs.readFileSync(paths.keyFile, "utf8").trim();
    assert.ok(!made.text.includes(secret));

    assert.equal((await call(app.url, "POST", "/api/keygen")).code, 400, "a second keygen is refused");
    assert.equal((await call(app.url, "POST", "/api/profile", { handle: ".bad" })).code, 400);

    const ready = await call(app.url, "POST", "/api/profile", { handle: "facetcounter", bio: "Hi." });
    assert.equal(ready.json["stage"], "ready");
    assert.equal(ready.json["location"], undefined, "a repository with no origin has no location");
    assert.ok(!ready.text.includes(secret));
    assert.equal((ready.json["profile"] as { handle: string }).handle, "facetcounter");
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
    assert.equal((await call(app.url, "POST", "/api/init", {})).code, 400, "a location is needed");
    assert.equal((await call(app.url, "POST", "/api/init", { location: path.join(url, "nope") })).code, 400);
    assert.ok(!fs.existsSync(meDir), "a failed clone leaves nothing behind");

    const cloned = await call(app.url, "POST", "/api/init", { location: url });
    assert.equal(cloned.code, 200, cloned.text);
    assert.equal(cloned.json["stage"], "no-key");
    assert.equal(cloned.json["location"], url, "the status says where the repository publishes, for \"Add me\"");

    assert.equal((await call(app.url, "POST", "/api/init", { location: url })).code, 400, "only at no-repo");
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
    assert.equal((await call(app.url, "GET", "/api/connections")).code, 400, "no profile yet");
    await call(app.url, "POST", "/api/keygen");
    await call(app.url, "POST", "/api/profile", { handle: "facetcounter" });

    // Add brian as a connection by writing the profile directly, so that no copy is made yet.
    const identity = await loadKeyFile(paths.keyFile);
    const connection = {
      publicKey: brian.identity.publicKey,
      type: "pull",
      location: brian.url,
      handle: "brianKantor",
      others: [],
    };
    await writeOwnProfile(meDir, identity, { handle: "facetcounter", connections: [connection] });

    const before = await call(app.url, "GET", "/api/connections");
    assert.deepEqual(before.json["strays"], ["someone"]);
    const { json } = await call(app.url, "POST", "/api/connections/refresh");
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
  const user = await newUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "POST", "/api/connections", {})).code, 400, "a location is needed");
    const gone = await call(app.url, "POST", "/api/connections", { location: path.join(tempDir("x"), "missing.git") });
    assert.equal(gone.code, 400, gone.text);
    assert.match(gone.json["error"] as string, /could not copy/);

    const added = await call(app.url, "POST", "/api/connections", { location: phil.url, alias: "", key: "" });
    assert.equal(added.code, 200, added.text);
    const list = added.json as unknown as { connections: { dir: string; connection: { publicKey: string } }[] };
    assert.deepEqual(
      list.connections.map((c) => [c.dir, c.connection.publicKey]),
      [["philLapsley", phil.identity.publicKey]],
    );
    const status = await call(app.url, "GET", "/api/status");
    const profile = status.json["profile"] as { connections: unknown[] };
    assert.equal(profile.connections.length, 1);
  } finally {
    app.close();
  }
});

test("what is not published says whether each file is new, changed or removed", async () => {
  const user = await newUser("brianKantor");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") });
  const unpublished = async () =>
    ((await call(app.url, "GET", "/api/publish")).json["changes"] as Change[]).map((c) => `${c.kind}: ${c.what}`).sort();
  try {
    const posted = await call(app.url, "POST", "/api/posts", { text: "x".repeat(80) });
    const ref = (posted.json as unknown as FeedJson).threads[0]!.item!.key;
    assert.ok((await unpublished()).includes(`new: your post "${"x".repeat(60)}…"`));
    await call(app.url, "POST", "/api/publish", { confirm: true });
    assert.deepEqual(await unpublished(), []);

    await call(app.url, "POST", "/api/profile", { bio: "Hello" });
    await call(app.url, "POST", "/api/items/edit", { ref, text: "shorter" });
    assert.deepEqual(await unpublished(), ["changed: your profile", 'new: an edit of your post "shorter"']);
    await call(app.url, "POST", "/api/publish", { confirm: true });

    await call(app.url, "POST", "/api/items/remove", { ref });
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
    const state = await call(app.url, "GET", "/api/publish");
    assert.equal(state.code, 200, state.text);
    assert.deepEqual(state.json["changes"], [
      { path: ".gitignore", kind: "new", what: "keeps your private key out of git" },
      { path: `${pk}/profile.txt`, kind: "new", what: "your profile" },
    ]);
    assert.deepEqual(state.json["problems"], []);

    assert.equal((await call(app.url, "POST", "/api/publish", {})).code, 400);
    assert.equal((await call(app.url, "POST", "/api/publish", { confirm: "yes" })).code, 400);
    assert.deepEqual(remoteFiles(user.url, user.me), []);

    const done = await call(app.url, "POST", "/api/publish", { confirm: true });
    assert.equal(done.code, 200, done.text);
    assert.deepEqual(done.json, { changes: [], unpushed: 0, problems: [] });
    assert.deepEqual(remoteFiles(user.url, user.me).sort(), [".gitignore", `${pk}/profile.txt`]);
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

/** The items that start threads, in order. */
const posts = (feed: FeedJson) => feed.threads.flatMap((t) => (t.item === undefined ? [] : [t.item]));

test("posting returns a feed led by the new post, and a fetched connection's posts show too", async () => {
  const user = await newUser("philLapsley");
  const brian = await publishedUser("brianKantor");
  const paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const app = await serve(paths);
  try {
    assert.equal((await call(app.url, "POST", "/api/posts", { text: " " })).code, 400, "empty text");
    assert.equal((await call(app.url, "POST", "/api/posts", { title: "a\nb", text: "x" })).code, 400);

    const first = await call(app.url, "POST", "/api/posts", { title: "Hi", text: "From phil." });
    assert.equal(first.code, 200, first.text);
    const feed = posts(first.json as unknown as FeedJson);
    assert.equal(feed.length, 1);
    assert.deepEqual(
      [feed[0]!.mine, feed[0]!.name, feed[0]!.title, feed[0]!.text],
      [true, "philLapsley", "Hi", "From phil."],
    );
    const unpublished = await call(app.url, "GET", "/api/publish");
    assert.ok((unpublished.json["changes"] as Change[]).some((c) => c.path === `${feed[0]!.key}.txt` && c.what === 'your post "Hi"'));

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
    assert.equal((await call(app.url, "POST", "/api/connections", { location: brian.url })).code, 200);
    await call(app.url, "POST", "/api/connections/refresh");

    const both = posts((await call(app.url, "GET", "/api/feed")).json as unknown as FeedJson);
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
  const user = await newUser("philLapsley");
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
    assert.equal((await call(app.url, "POST", "/api/connections", { location: brian.url })).code, 200);
    const before = snapshot(connectionsDir);
    const ref = `${key.author}/${key.id}/1`;

    assert.equal((await call(app.url, "POST", "/api/replies", { ref: "nope", text: "x" })).code, 400, "bad ref");
    assert.equal((await call(app.url, "POST", "/api/replies", { ref, text: " " })).code, 400, "empty text");
    assert.equal((await call(app.url, "POST", "/api/reactions", { ref, emoji: "👍🎉" })).code, 400, "two emoji");
    assert.equal((await call(app.url, "POST", "/api/reactions", { ref })).code, 400, "no emoji");

    const replied = await call(app.url, "POST", "/api/replies", { ref, text: "Nice." });
    assert.equal(replied.code, 200, replied.text);
    const reacted = await call(app.url, "POST", "/api/reactions", { ref, emoji: "👍" });
    assert.equal(reacted.code, 200, reacted.text);
    const [thread] = (reacted.json as unknown as FeedJson).threads;
    assert.equal(thread!.item!.text, "From brian.");
    assert.deepEqual(
      thread!.replies.map((r) => [r.item!.name, r.item!.mine, r.item!.text]),
      [["philLapsley", true, "Nice."]],
    );
    assert.deepEqual(thread!.reactions, [{ emoji: "👍", count: 1, mine: true, names: ["philLapsley"] }]);
    const unpublished = (await call(app.url, "GET", "/api/publish")).json["changes"] as Change[];
    const items = unpublished.filter((c) => !c.path.endsWith("profile.txt") && c.path !== ".gitignore");
    assert.deepEqual(items.map((c) => c.what).sort(), ["your reaction 👍", 'your reply "Nice."']);

    const removed = await call(app.url, "POST", "/api/reactions/remove", { ref, emoji: "👍" });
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
  const user = await newUser("philLapsley");
  const app = await serve({ meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") });
  try {
    const posted = (await call(app.url, "POST", "/api/posts", { title: "Hi", text: "Frist" })).json as unknown as FeedJson;
    const ref = posted.threads[0]!.item!.key;
    const someone = `${"a".repeat(64)}/${"b".repeat(32)}`;
    assert.equal((await call(app.url, "POST", "/api/items/edit", { ref: someone, text: "x" })).code, 400, "not mine");
    assert.equal((await call(app.url, "POST", "/api/items/edit", { ref, text: " " })).code, 400, "empty");

    const edited = await call(app.url, "POST", "/api/items/edit", { ref, title: "Hi", text: "First" });
    assert.equal(edited.code, 200, edited.text);
    const [thread] = (edited.json as unknown as FeedJson).threads;
    assert.deepEqual([thread!.item!.text, thread!.item!.title, thread!.item!.edited], ["First", "Hi", true]);

    const replyTo = thread!.item!.key;
    await call(app.url, "POST", "/api/replies", { ref: replyTo, text: "A reply." });
    assert.equal((await call(app.url, "POST", "/api/items/remove", { ref: someone })).code, 400, "not mine");
    const removed = await call(app.url, "POST", "/api/items/remove", { ref: replyTo });
    assert.equal(removed.code, 200, removed.text);
    const [left] = (removed.json as unknown as FeedJson).threads;
    assert.equal(left!.item, undefined);
    assert.equal(left!.missing!.ref, ref.split("/").slice(0, 2).join("/"));
    assert.deepEqual(left!.replies.map((r) => r.item!.text), ["A reply."]);
    assert.equal((await call(app.url, "POST", "/api/items/remove", { ref: replyTo })).code, 400, "already gone");
  } finally {
    app.close();
  }
});

test("disconnecting removes the connection and its posts from the feed", async () => {
  const user = await newUser("philLapsley");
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
    await call(app.url, "POST", "/api/connections", { location: brian.url });
    assert.equal(((await call(app.url, "GET", "/api/feed")).json as unknown as FeedJson).threads.length, 1);

    assert.equal((await call(app.url, "POST", "/api/connections/remove", {})).code, 400, "no key");
    assert.equal((await call(app.url, "POST", "/api/connections/remove", { key: "nobody" })).code, 400);
    const done = await call(app.url, "POST", "/api/connections/remove", { key: brian.identity.publicKey });
    assert.equal(done.code, 200, done.text);
    assert.deepEqual(done.json, { connections: [], strays: [] });
    assert.deepEqual(fs.readdirSync(connectionsDir), []);
    assert.equal(((await call(app.url, "GET", "/api/feed")).json as unknown as FeedJson).threads.length, 0);
  } finally {
    app.close();
  }
});

test("a bad request body is a 400, not a crash", async () => {
  const meDir = emptyRepo();
  const app = await serve({ meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") });
  try {
    const res = await fetch(app.url + "/api/profile", { method: "POST", body: "not json" });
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

// The real server, with the front end, started the way `npm start` does.
let child: ChildProcess | undefined;
let base = "";

before(async () => {
  const meDir = emptyRepo();
  const port = 40000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [path.join(root, "app/server.ts")], {
    env: { ...process.env, PORT: String(port), NNTP2_ME_DIR: meDir, NNTP2_CONNECTIONS_DIR: tempDir("connections") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    let out = "";
    child!.stdout!.on("data", (d: Buffer) => {
      out += d.toString();
      if (out.includes("open http")) resolve();
    });
    child!.stderr!.on("data", (d: Buffer) => (out += d.toString()));
    child!.on("exit", (code) => reject(new Error(`server exited ${code}: ${out}`)));
  });
});

after(() => child?.kill());

test("npm start serves the API and the front end on one port", async () => {
  const status = await fetch(`${base}/api/status`);
  assert.equal(((await status.json()) as { stage: string }).stage, "no-key");
  const page = await fetch(`${base}/`);
  assert.match(await page.text(), /<div id="root">/);
  const foreign = await fetch(`${base}/api/status`, { headers: { origin: "https://evil.example" } });
  assert.equal(foreign.status, 403);
});

test("the front end's imports are served, and other files in the repository are not", async () => {
  const app = await (await fetch(`${base}/App.tsx`)).text();
  const imported = /from "(\/@fs\/[^"]*\/src\/connectionline\.ts[^"]*)"/.exec(app)?.[1];
  assert.ok(imported, "App.tsx imports the format code");
  assert.equal((await fetch(base + imported)).status, 200);
  // A file beside me/, so what holds for it holds for me/identity.key.
  for (const query of ["", "?raw", "?url", "?import&raw"]) {
    const res = await fetch(`${base}/@fs${path.join(root, "config/default.json")}${query}`);
    assert.equal(res.status, 403, `config/default.json${query}`);
  }
});
