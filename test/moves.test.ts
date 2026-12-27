/** Following someone who publishes somewhere else now: what says so, what is checked, and that nothing is read unasked. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, test, type TestContext } from "node:test";
import { shellHere } from "../src/files.ts";
import { addressWord } from "../src/shell.ts";
import { root } from "../src/config.ts";
import { writeItem } from "../src/item.ts";
import { newIdentity } from "../src/keys.ts";
import { profilePath, readOwnProfile, writeOwnProfile } from "../src/own/profile.ts";
import { type Connection, type NewProfile, writeProfile } from "../src/profile.ts";
import { FORMAT } from "../src/signed.ts";
import {
  connectionCreate,
  connectionList,
  connectionMove,
  connectionPull,
  connectionTroubleshoot,
} from "../src/verbs/connection.ts";
import { feedShow } from "../src/verbs/feed.ts";
import { type Paths, Refused, type Verb } from "../src/verbs/verb.ts";
import { git, publishedUser, type RemoteUser, serveGit, setUpUser, signedAt, tempDir } from "./helpers.ts";

// An address from a profile is read only over HTTPS. This lets git read the bare repositories that stand in here.
const allowPaths = path.join(tempDir("git"), "config");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
const before = process.env["GIT_CONFIG_GLOBAL"];
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;
after(() => {
  if (before === undefined) delete process.env["GIT_CONFIG_GLOBAL"];
  else process.env["GIT_CONFIG_GLOBAL"] = before;
});

/** As for everyone else: no address from a profile is read but an HTTPS one. */
function onlyHttps(t: TestContext): void {
  process.env["GIT_CONFIG_GLOBAL"] = "/dev/null";
  t.after(() => void (process.env["GIT_CONFIG_GLOBAL"] = allowPaths));
}

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));

/** An empty bare repository, for someone to move to. */
function newPlace(): string {
  const url = tempDir("place");
  git(url, "init", "-q", "--bare", "-b", "main");
  return url;
}

/** Commits what is in the user's working copy, and pushes it to each of `places`. */
function push(user: RemoteUser, ...places: string[]): void {
  git(user.work, "add", "-A");
  git(user.work, "commit", "-q", "--allow-empty", "-m", "more");
  for (const place of places) git(user.work, "push", "-q", "--force", place, "HEAD:main");
}

/** Signs a profile for the user and pushes it to each of `places`. */
async function sign(user: RemoteUser, profile: NewProfile, ...places: string[]): Promise<void> {
  fs.writeFileSync(profilePath(user.work, user.identity.publicKey), await writeProfile(user.identity, profile));
  push(user, ...places);
}

async function post(user: RemoteUser, text: string, ...places: string[]): Promise<void> {
  const { raw, key } = await writeItem(user.identity, { body: new TextEncoder().encode(text) });
  fs.mkdirSync(path.join(user.work, key.author, key.id));
  fs.writeFileSync(path.join(user.work, key.author, key.id, "1.txt"), raw);
  push(user, ...places);
}

/** Brian, who reads Phil as `phil`, with a field in the line that this code does not know. */
async function brianReadsPhil() {
  const brian = await setUpUser("brianKantor");
  const phil = await publishedUser("philLapsley");
  const paths = { meDir: brian.me, keyFile: brian.keyFile, connectionsDir: tempDir("connections") };
  await run(connectionCreate, paths, { location: phil.url, alias: "phil" });
  const profile = async () => (await readOwnProfile(brian.me, brian.identity.publicKey))!;
  const now = await profile();
  const connections = now.connections.map((c): Connection => ({ ...c, others: [["since", "2026"]] }));
  await writeOwnProfile(brian.me, brian.identity, { ...now, connections });
  const copy = path.join(paths.connectionsDir, "phil");
  return {
    brian,
    phil,
    paths,
    copy,
    profile,
    /** All that a failure must leave alone. */
    state: () => ({
      line: fs.readFileSync(profilePath(brian.me, brian.identity.publicKey), "utf8"),
      copy: [git(copy, "rev-parse", "HEAD"), git(copy, "config", "remote.origin.url")],
      names: fs.readdirSync(paths.connectionsDir).sort(),
    }),
  };
}

/** Adds someone to those whom the user reads, whose own profile has `location` as Phil's address. */
async function addFollower(paths: Paths, handle: string, phil: RemoteUser, location: string): Promise<RemoteUser> {
  const user = await publishedUser(handle);
  const { publicKey } = phil.identity;
  await sign(user, { handle, connections: [{ publicKey, type: "pull", location, others: [] }] }, user.url);
  await run(connectionCreate, paths, { location: user.url });
  return user;
}

test("someone who moved is followed with one step, which changes the address in the line and nothing else", async () => {
  const { phil, paths, copy, profile, state } = await brianReadsPhil();
  const place = newPlace();
  await sign(phil, { handle: "philLapsley", location: place }, phil.url, place);
  assert.equal((await run(connectionList, paths)).connections[0]!.moved, undefined, "nothing was fetched yet");
  const { line } = state();

  const [view] = (await run(connectionPull, paths)).connections;
  assert.deepEqual([view!.moved, view!.warnings, view!.elsewhere], [place, [], undefined]);
  assert.equal((await run(connectionList, paths)).connections[0]!.moved, place);
  assert.equal(state().line, line, "a fetch changes no line");
  const was = await profile();

  const done = await run(connectionMove, paths, { name: "PHIL" });
  const { publicKey } = phil.identity;
  assert.deepEqual(done.changed, { name: "phil", publicKey, from: phil.url, to: place });
  assert.deepEqual(
    [done.question, done.connections[0]!.moved, done.connections[0]!.warnings],
    [undefined, undefined, []],
  );
  const is = await profile();
  assert.deepEqual(is, { ...was, updated: is.updated, connections: [{ ...was.connections[0]!, location: place }] });
  assert.ok(Date.parse(is.updated) >= Date.parse(was.updated));
  assert.equal(git(copy, "config", "remote.origin.url").trim(), place);
  assert.deepEqual(state().names, ["phil"]);

  await post(phil, "Only here now", place);
  await run(connectionPull, paths);
  const { threads } = await run(feedShow, paths);
  assert.deepEqual([threads[0]!.item!.text, threads[0]!.item!.name], ["Only here now", "phil"]);
  await assert.rejects(run(connectionMove, paths, { name: "phil" }), /does not say that they publish anywhere else/);
  await assert.rejects(run(connectionMove, paths, { name: "phil", location: place }), /at that address already/);
});

test("someone who moved twice is followed one place at a time", async () => {
  const { phil, paths } = await brianReadsPhil();
  const [second, third] = [newPlace(), newPlace()];
  await sign(phil, { handle: "philLapsley", location: second }, phil.url);
  await sign(phil, { handle: "philLapsley", location: third }, second, third);
  await run(connectionPull, paths);
  assert.equal((await run(connectionMove, paths, { name: "phil" })).connections[0]!.moved, third);
  assert.equal((await run(connectionMove, paths, { name: "phil" })).connections[0]!.moved, undefined);
});

test("following someone leaves the copy alone when another connection has its name in other letters", async () => {
  const { brian, phil, paths, copy, profile } = await brianReadsPhil();
  const place = newPlace();
  await sign(phil, { handle: "philLapsley", location: place }, phil.url, place);
  await run(connectionPull, paths);
  // On some disks both names are one folder, and the copy in it may be the other's.
  const now = await profile();
  const other = await publishedUser("philLapsley");
  const line: Connection = {
    publicKey: other.identity.publicKey,
    type: "pull",
    location: other.url,
    alias: "PHIL",
    others: [],
  };
  await writeOwnProfile(brian.me, brian.identity, { ...now, connections: [...now.connections, line] });
  await run(connectionMove, paths, { name: phil.identity.publicKey });
  assert.equal((await profile()).connections[0]!.location, place, "the line has the new address");
  assert.equal(git(copy, "config", "remote.origin.url").trim(), phil.url);
});

test("the same address in another form is not a move", async () => {
  const { brian, phil, paths, profile } = await brianReadsPhil();
  await sign(phil, { location: "https://github.com/philLapsley/philLapsley-nntp2.git" }, phil.url);
  await run(connectionPull, paths);
  for (const [location, moved] of [
    ["git@github.com:PhilLapsley/philLapsley-nntp2.git", false],
    ["https://github.com/phillapsley/philLapsley-nntp2", false],
    ["https://github.com/philLapsley/other-nntp2.git", true],
  ] as const) {
    const now = await profile();
    await writeOwnProfile(brian.me, brian.identity, { ...now, connections: [{ ...now.connections[0]!, location }] });
    assert.equal((await run(connectionList, paths)).connections[0]!.moved !== undefined, moved, location);
  }
});

test("a place that is not where they publish now is refused, and the line and the copy stay", async (t) => {
  const { phil, paths, state } = await brianReadsPhil();
  const { identity } = phil;
  const at = async (fill: (work: string) => Promise<void>): Promise<string> => {
    const [url, work] = [newPlace(), tempDir("work")];
    git(work, "init", "-q", "-b", "main");
    await fill(work);
    push({ identity, url, work }, url);
    return url;
  };
  const put = async (work: string, who: RemoteUser["identity"], raw?: Uint8Array) => {
    fs.mkdirSync(path.join(work, who.publicKey));
    fs.writeFileSync(profilePath(work, who.publicKey), raw ?? (await writeProfile(who, {})));
  };
  const other = await newIdentity();
  const newer = await signedAt(identity, FORMAT + 1, []);
  const tampered = (await signedAt(identity, FORMAT, [["updated", "2099-01-01T00:00:00Z"]])).slice(0, -1);
  const cases: [string, string, RegExp][] = [
    ["another key's profile", await at((w) => put(w, other)), /the profile there is for .*, and your connection is to/],
    ["two profiles", await at(async (w) => void (await put(w, identity), await put(w, other))), /one user/],
    ["no profile", await at(() => Promise.resolve()), /no profile yet/],
    ["a profile that does not verify", await at((w) => put(w, identity, tampered)), /no profile yet/],
    ["a newer profile than can be read", await at((w) => put(w, identity, newer)), /Update nntp2/],
    // As moments: as text, this one sorts after the one that Brian has.
    [
      "an older profile",
      await at(async (w) => put(w, identity, await writeProfile(identity, { updated: "2020-01-01T00:00:00+02:00" }))),
      /older than your copy/,
    ],
    ["nothing", path.join(tempDir("nothing"), "gone"), /could not copy/],
  ];
  for (const [name, url, why] of cases) {
    await t.test(name, async () => {
      // Both as the address that Phil's own profile gives, and as one that Brian types.
      await sign(phil, { handle: "philLapsley", location: url }, phil.url);
      await run(connectionPull, paths);
      const was = state();
      await assert.rejects(
        run(connectionMove, paths, { name: "phil" }),
        (e) => e instanceof Refused && why.test(e.message),
      );
      await assert.rejects(run(connectionMove, paths, { name: "phil", location: url, confirm: true }), why);
      assert.deepEqual(state(), was);
    });
  }
  for (const given of [{}, { name: " " }, { name: "phil", location: 1 }, { name: "phil", yes: true }]) {
    assert.throws(() => connectionMove.input(given), Refused);
  }
  await assert.rejects(run(connectionMove, paths, { name: "nobody" }), /no connection called nobody/);
});

test("a copy in a newer format than what is at the new address is not replaced", async () => {
  const { phil, paths, state } = await brianReadsPhil();
  const place = newPlace();
  await sign(phil, { location: place }, place);
  const { publicKey } = phil.identity;
  fs.writeFileSync(profilePath(phil.work, publicKey), await signedAt(phil.identity, FORMAT + 1, []));
  push(phil, phil.url);
  await run(connectionPull, paths);
  const was = state();
  await assert.rejects(run(connectionMove, paths, { name: "phil", location: place }), /Update nntp2/);
  assert.deepEqual(state(), was);
});

/** Serves the repository at `dir` over plain HTTP, and counts who asks. */
async function serve(t: TestContext, dir: string): Promise<{ location: string; asked: () => number }> {
  let asked = 0;
  const server = http.createServer((req, res) => {
    asked++;
    serveGit(dir, req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return { location: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked: () => asked };
}

test("nothing calls an address from a profile until the user asks, and then only over HTTPS", async (t) => {
  const { phil, paths, state } = await brianReadsPhil();
  const place = newPlace();
  const [own, typed] = [await serve(t, place), await serve(t, place)];
  const follower = await serve(t, place);
  await addFollower(paths, "facetcounter-test", phil, follower.location);
  onlyHttps(t);
  await sign(phil, { handle: "philLapsley", location: own.location }, phil.url, place);
  assert.equal((await run(connectionPull, paths)).connections[0]!.moved, own.location);
  fs.renameSync(phil.url, `${phil.url}-away`);
  const [gone] = (await run(connectionPull, paths)).connections;
  assert.deepEqual([gone!.moved, gone!.elsewhere?.[0]?.location], [own.location, follower.location]);
  for (const verb of [connectionList, feedShow] as Verb[]) await run(verb, paths);
  await run(connectionTroubleshoot, paths, { who: "phil" });
  assert.deepEqual([own.asked(), follower.asked()], [0, 0]);

  const was = state();
  for (const given of [{}, { location: own.location }, { location: follower.location, confirm: true }]) {
    await assert.rejects(
      run(connectionMove, paths, { name: "phil", ...given }),
      (e) => e instanceof Refused && /not an HTTPS one/.test(e.message),
    );
  }
  assert.deepEqual([own.asked(), follower.asked(), state()], [0, 0, was]);
  // One that nobody's profile has is the user's own choice, as when they add a connection.
  const done = await run(connectionMove, paths, { name: "phil", location: typed.location, confirm: true });
  assert.equal(done.changed?.to, typed.location);
  assert.deepEqual([own.asked(), follower.asked()], [0, 0]);
});

test("no path, program or other protocol in someone's profile is read", async (t) => {
  const { phil, paths, state } = await brianReadsPhil();
  const ran = path.join(tempDir("ran"), "ran");
  onlyHttps(t);
  for (const location of [
    newPlace(),
    `file://${newPlace()}`,
    `ext::sh%20-c%20touch%%20${ran}`,
    "--upload-pack=touch",
    "ssh://git@127.0.0.1:1/a.git",
    "git@127.0.0.1:a/b.git",
    "git://127.0.0.1:1/a.git",
  ]) {
    await sign(phil, { location }, phil.url);
    await run(connectionPull, paths);
    const was = state();
    await assert.rejects(run(connectionMove, paths, { name: "phil", confirm: true }), /could not copy/, location);
    assert.deepEqual(state(), was);
  }
  assert.ok(!fs.existsSync(ran));
});

test("a sign-in in the address that a profile gives does not get into the line", async () => {
  const { phil, paths } = await brianReadsPhil();
  await sign(phil, { location: "https://made-up-user:made-up-password@example.com/a.git" }, phil.url);
  assert.equal((await run(connectionPull, paths)).connections[0]!.moved, "https://example.com/a.git");
});

test("when their place is gone, where others read them is offered, and one that they do not name needs a yes", async () => {
  const { phil, paths, state, profile } = await brianReadsPhil();
  const [named, kept] = [newPlace(), newPlace()];
  await sign(phil, { handle: "philLapsley" }, phil.url, kept);
  const follower = await addFollower(paths, "facetcounter-test", phil, named);
  const reads = (location: string) => [{ publicKey: follower.identity.publicKey, name: "facetcounter-test", location }];
  assert.equal((await run(connectionPull, paths)).connections[0]!.elsewhere, undefined, "they can still be read");
  fs.renameSync(phil.url, `${phil.url}-away`);
  assert.deepEqual((await run(connectionPull, paths)).connections[0]!.elsewhere, reads(named));
  assert.equal(
    (await run(connectionList, paths)).connections[0]!.elsewhere,
    undefined,
    "only after a fetch that failed",
  );
  const { checks } = await run(connectionTroubleshoot, paths, { who: "phil" });
  const { fix } = checks.find((c) => c.result === "problem")!;
  assert.ok(fix!.includes(`facetcounter-test reads phil at ${named}. `), fix);
  assert.ok(fix!.includes(`nntp2 connection move phil ${addressWord(named, shellHere())}`), fix);
  assert.ok(fix!.includes('"nntp2 connection move phil <address>"'), fix);

  // Someone else's copy of Phil's repository, which is as new as what Brian has.
  const was = state();
  const asked = await run(connectionMove, paths, { name: "phil", location: kept });
  assert.equal(
    asked.question,
    "This is signed by phil, but phil does not say they publish here. Read them here anyway?",
  );
  assert.deepEqual([asked.changed, state()], [undefined, was]);

  const { status, out, err } = nntp2(paths, "connection", "move", "phil", kept);
  assert.deepEqual([status, out], [1, ""]);
  assert.match(err, /nothing was changed\. This is signed by phil, .* Pass --yes to do that\./);
  const json = nntp2(paths, "connection", "move", "phil", kept, "--json");
  assert.equal(json.status, 1);
  assert.equal((JSON.parse(json.out) as { question: string }).question, asked.question);
  assert.deepEqual(state(), was);

  // Phil's own words, at the address that the follower has.
  await sign(phil, { handle: "philLapsley", location: named }, named);
  const done = await run(connectionMove, paths, { name: "phil", location: named });
  assert.deepEqual([done.question, done.changed?.to], [undefined, named]);
  // And a yes.
  await sign(phil, { handle: "philLapsley" }, kept);
  assert.equal((await run(connectionMove, paths, { name: "phil", location: kept, confirm: true })).changed?.to, kept);
  assert.deepEqual([(await profile()).connections[0]!.alias, state().names], ["phil", ["facetcounter-test", "phil"]]);
});

test("a copy of another address than the line's is made again, and stays when that fails", async () => {
  const { brian, phil, paths, copy, profile, state } = await brianReadsPhil();
  const [place, wrong] = [newPlace(), await publishedUser("facetcounter-test")];
  await sign(phil, { handle: "philLapsley", bio: "At the new place" }, place);
  const readAt = async (location: string) => {
    const now = await profile();
    await writeOwnProfile(brian.me, brian.identity, { ...now, connections: [{ ...now.connections[0]!, location }] });
  };
  for (const location of [path.join(tempDir("nothing"), "gone"), wrong.url]) {
    await readAt(location);
    const was = state();
    const [view] = (await run(connectionPull, paths)).connections;
    assert.equal(view!.unreachable, true);
    assert.match(view!.warnings.join("\n"), /^could not fetch: [^]*the copy is from .*, but your connection says/);
    assert.equal(view!.profile?.handle, "philLapsley", "the old copy still shows");
    assert.deepEqual(state(), was);
  }
  await readAt(place);
  const [view] = (await run(connectionPull, paths)).connections;
  assert.deepEqual([view!.profile?.bio, view!.warnings], ["At the new place", []]);
  assert.equal(git(copy, "config", "remote.origin.url").trim(), place);
});

test("troubleshooting notes that someone has moved, and how to follow them", async () => {
  const { phil, paths } = await brianReadsPhil();
  const place = newPlace();
  await sign(phil, { location: place }, phil.url, place);
  const { checks } = await run(connectionTroubleshoot, paths, { who: "phil" });
  const note = checks.find((c) => c.result === "note")!;
  assert.ok(note.detail.endsWith(`somewhere else now: ${place}`));
  assert.match(note.fix!, /nntp2 connection pull.*nntp2 connection move phil/);
  assert.ok(
    checks.every((c) => c.result !== "problem"),
    "a fetch still works",
  );

  // Once it was fetched, the copy says so too, when the address is gone.
  await run(connectionPull, paths);
  fs.renameSync(phil.url, `${phil.url}-away`);
  const gone = (await run(connectionTroubleshoot, paths, { who: "phil" })).checks.find((c) => c.result === "problem");
  assert.ok(gone!.fix!.includes(`phil says that they publish at ${place} now. `), gone!.fix);
});

/** Runs the nntp2 command, with nothing at the terminal. */
function nntp2(paths: Paths, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
    env: {
      PATH: process.env["PATH"] ?? "",
      GIT_CONFIG_GLOBAL: allowPaths,
      NNTP2_ME_DIR: paths.meDir,
      NNTP2_KEY_FILE: paths.keyFile,
      NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
    },
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

test("the commands say who moved and what to run, and the move publishes the profile", async () => {
  const { brian, phil, paths } = await brianReadsPhil();
  const place = newPlace();
  await sign(phil, { location: place }, phil.url, place);
  for (const action of ["pull", "list"]) {
    const { out } = nntp2(paths, "connection", action);
    assert.ok(out.includes(`  phil publishes somewhere else now: ${place}\n`), out);
    assert.ok(out.includes("run: nntp2 connection move phil\n"), out);
  }
  const moved = nntp2(paths, "connection", "move", "phil");
  assert.equal(moved.status, 0, moved.err);
  assert.match(moved.out, /^You read phil at .* from now on, and not at .*\n[^]*^Published\.$/m);
  const published = git(brian.url, "show", `main:${brian.identity.publicKey}/profile.txt`);
  assert.ok(published.includes(` location=${place} handle=philLapsley alias=phil since=2026\n`), published);
  assert.equal(nntp2(paths, "connection", "move").status, 2);
  assert.equal(nntp2(paths, "connection", "move", "phil", place, "more").status, 2);

  // A command to copy is safe, whatever someone has for an address.
  await addFollower(paths, "facetcounter-test", phil, "https://example.com/$(id);x");
  fs.renameSync(place, `${place}-away`);
  const pulled = nntp2(paths, "connection", "pull").out;
  const word = shellHere() === "sh" ? "'https://example.com/$(id);x'" : "'<the address>'";
  assert.ok(pulled.includes(`connection move phil ${word}\n`), pulled);
});
