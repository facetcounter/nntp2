/**
 * Moving between places of any kind: git repositories, which are bare ones here, and folders that a web server gives
 * out, which a stand-in for `fetchFile` serves. Nothing reaches a network.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, mock, test } from "node:test";
import * as real from "../src/fetchfile.ts";

/** The folder that each host serves, by its name. A host that is not here cannot be reached. */
const hosts = new Map<string, string>();
const fetchFile: real.FetchFile = async (url) => {
  const { host, pathname } = new URL(url);
  const dir = hosts.get(host);
  if (dir === undefined) throw new Error(`getaddrinfo ENOTFOUND ${host}`);
  const raw = await fs.promises.readFile(path.join(dir, decodeURIComponent(pathname.slice(1)))).catch(() => undefined);
  if (raw === undefined) throw new real.NotServed("the host has no such file (404)");
  return new Uint8Array(raw);
};
mock.module(new URL("../src/fetchfile.ts", import.meta.url).href, { exports: { ...real, fetchFile } });

const { INDEX } = await import("../src/indexfile.ts");
const { createKeyFile, loadKeyFile } = await import("../src/own/keyfile.ts");
const { writeOwnPost } = await import("../src/own/items.ts");
const { readOwnProfile, updateOwnProfile } = await import("../src/own/profile.ts");
const { publish, publishProfile } = await import("../src/own/publish.ts");
const { initRepository } = await import("../src/own/repository.ts");
const { targetFrom } = await import("../src/targets/target.ts");
const { connectionCreate, connectionMove, connectionPull } = await import("../src/verbs/connection.ts");
const { feedShow } = await import("../src/verbs/feed.ts");
const { identityShow } = await import("../src/verbs/identity.ts");
const { repositoryMove, repositoryPublish } = await import("../src/verbs/repository.ts");
const { Refused } = await import("../src/verbs/verb.ts");
const { git, setUpUser, tempDir } = await import("./helpers.ts");
type Paths = import("../src/verbs/verb.ts").Paths;
type Verb<I, R> = import("../src/verbs/verb.ts").Verb<I, R>;

// An address from a profile is read only over HTTPS. This lets git read the bare repositories that stand in here.
const allowPaths = path.join(tempDir("git"), "config");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
const before = process.env["GIT_CONFIG_GLOBAL"];
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;
after(() => {
  if (before === undefined) delete process.env["GIT_CONFIG_GLOBAL"];
  else process.env["GIT_CONFIG_GLOBAL"] = before;
});

const run = async <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: unknown = {}): Promise<Result> =>
  verb.run(paths, verb.input(given));
const refused = (work: Promise<unknown>, why: RegExp) =>
  assert.rejects(work, (e) => e instanceof Refused && why.test(e.message));

/** A place to move to, as `repository move` takes it, and what people get there. */
interface Place {
  readonly given: { readonly location: string; readonly directory?: string };
  /** The index of `publicKey` that people get there, or undefined with none. */
  index(publicKey: string): string | undefined;
}

let hostCount = 0;

/** An empty folder that a web server gives out. */
function folder(): Place {
  const dir = tempDir("public");
  const name = `host${++hostCount}.example.com`;
  hosts.set(name, dir);
  return {
    given: { location: `files+https://${name}/`, directory: dir },
    index: (publicKey) => {
      const file = path.join(dir, publicKey, INDEX);
      return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
    },
  };
}

/** An empty bare repository. */
function repository(url = tempDir("place")): Place {
  if (!fs.existsSync(path.join(url, "HEAD"))) git(url, "init", "-q", "--bare", "-b", "main");
  return {
    given: { location: url },
    index: (publicKey) => {
      try {
        return git(url, "show", `main:${publicKey}/${INDEX}`);
      } catch {
        return undefined;
      }
    },
  };
}

const KINDS = { repository, folder } as const;
type Kind = keyof typeof KINDS;

/** Someone who has published their profile at a place of `kind`. */
async function person(handle: string, kind: Kind) {
  let me: string, keyFile: string, place: Place;
  if (kind === "repository") {
    const user = await setUpUser(handle);
    ({ me, keyFile } = user);
    place = repository(user.url);
  } else {
    place = folder();
    me = path.join(tempDir("ws"), "me");
    keyFile = path.join(me, "identity.key");
    const { location, directory } = place.given;
    await initRepository(me, keyFile, { location }, undefined, targetFrom({ directory: directory! }));
    const identity = await createKeyFile(me, keyFile);
    await updateOwnProfile(me, identity, { handle });
    await publishProfile(me, keyFile);
  }
  const publicKey = (await run(identityShow, { meDir: me, keyFile, connectionsDir: "" })).publicKey!;
  const paths: Paths = { meDir: me, keyFile, connectionsDir: tempDir("connections") };
  return {
    paths,
    publicKey,
    place,
    post: async (text: string) => writeOwnPost(me, await loadKeyFile(keyFile), { text, images: [] }),
    publish: async () => (await publish(me, keyFile)).state,
    location: async () => (await readOwnProfile(me, publicKey))!.location,
    /** The index that is published from here. */
    published: () => git(me, "show", `@{upstream}:${publicKey}/${INDEX}`),
    origin: () => git(me, "config", "--local", "--get", "remote.origin.url").trim(),
    /** All that a refused move must leave alone. */
    state: () => [fs.readFileSync(path.join(me, ".git/config"), "utf8"), git(me, "for-each-ref")],
  };
}

const MOVES: [Kind, Kind][] = [
  ["repository", "folder"],
  ["folder", "repository"],
  ["folder", "folder"],
];

for (const [from, to] of MOVES) {
  test(`from a ${from} to a ${to}: Brian is told, follows, and misses nothing until the move ends`, async () => {
    const phil = await person("philLapsley", from);
    const brian = await person("brianKantor", "repository");
    const old = phil.place.given.location;
    await run(connectionCreate, brian.paths, { location: old, alias: "phil", key: phil.publicKey });

    const next = KINDS[to]();
    const moved = await run(repositoryMove, phil.paths, next.given);
    assert.deepEqual([moved.location, moved.moving?.from], [next.given.location, old]);
    assert.equal(phil.origin(), next.given.location);
    assert.equal(await phil.location(), next.given.location);
    assert.equal(next.index(phil.publicKey), phil.published(), "the new place has what was published");
    await refused(run(repositoryMove, phil.paths, KINDS[to]().given), /End that first/);

    // The profile with the new address reaches the old place too.
    await run(repositoryPublish, phil.paths, { confirm: true, only: "profile" });
    assert.equal((await run(identityShow, phil.paths)).moving!.told, true);
    await phil.post("to both");
    assert.deepEqual((await phil.publish()).warnings, []);
    assert.equal(phil.place.index(phil.publicKey), phil.published(), "the old place got it");
    assert.equal(next.index(phil.publicKey), phil.published(), "the new place got it");

    await run(connectionPull, brian.paths);
    const feed = await run(feedShow, brian.paths);
    assert.deepEqual([feed.threads[0]?.item?.text, feed.moved], ["to both", ["phil"]]);
    await run(connectionMove, brian.paths, { name: "phil" });
    assert.equal((await run(feedShow, brian.paths)).moved, undefined);

    const done = await run(repositoryMove, phil.paths, { finish: true, confirm: true });
    assert.deepEqual([done.moving, done.left?.costs], [undefined, from === "folder"]);
    assert.doesNotMatch(git(phil.paths.meDir, "config", "--local", "--list"), /nntp2-before-move/);
    const was = phil.place.index(phil.publicKey);
    await phil.post("only new");
    await phil.publish();
    assert.equal(phil.place.index(phil.publicKey), was, "the old place is left as it was");
    await run(connectionPull, brian.paths);
    // Not the first one: a post has its time to the second, and of two in one second either can be.
    const texts = (await run(feedShow, brian.paths)).threads.map((thread) => thread.item?.text);
    assert.deepEqual(texts.sort(), ["only new", "to both"]);
  });
}

test("a new place that holds something else, or that people cannot read, stops the move and changes nothing", async (t) => {
  const phil = await person("philLapsley", "repository");
  // An index of Phil's that was never published from here, beside someone else's site.
  const forged = folder();
  const dir = forged.given.directory!;
  fs.mkdirSync(path.join(dir, phil.publicKey));
  fs.writeFileSync(path.join(dir, phil.publicKey, INDEX), "{}");
  fs.writeFileSync(path.join(dir, "index.html"), "a site");
  const hidden = folder();
  // People get another folder there than the one the files are put in.
  hosts.set(new URL(hidden.given.location.slice("files+".length)).host, tempDir("elsewhere"));
  const cases: [string, Place["given"], RegExp][] = [
    ["an index that is not from here", forged.given, /has something else in it/],
    [
      "a host that cannot be reached",
      { location: "files+https://gone.example.com/", directory: tempDir("x") },
      /nobody could read you at/,
    ],
    ["files that nobody gets", hidden.given, /do not get what you published/],
  ];
  for (const [name, given, why] of cases) {
    await t.test(name, async () => {
      const was = phil.state();
      await refused(run(repositoryMove, phil.paths, given), why);
      assert.deepEqual(phil.state(), was);
    });
  }
  assert.deepEqual(fs.readdirSync(path.join(dir, phil.publicKey)), [INDEX], "nothing there was written over");
  assert.equal(forged.index(phil.publicKey), "{}");
});

test("a branch of another checkout at the old repository does not stop a move", async () => {
  const phil = await person("philLapsley", "repository");
  const url = phil.place.given.location;
  const other = tempDir("other");
  git(other, "clone", "-q", url, ".");
  git(other, "-c", "user.name=t", "-c", "user.email=t@nntp2.invalid", "commit", "-q", "--allow-empty", "-m", "try");
  git(other, "push", "-q", "origin", "HEAD:refs/heads/try-1");
  const next = folder();
  await run(repositoryMove, phil.paths, next.given);
  assert.equal(next.index(phil.publicKey), phil.published());
});

test("an old folder that cannot be reached is a warning, and the next publish sends there again", async () => {
  const phil = await person("philLapsley", "folder");
  const next = repository();
  await run(repositoryMove, phil.paths, next.given);
  const dir = phil.place.given.directory!;
  fs.renameSync(dir, `${dir}-gone`);
  await phil.post("while it was gone");
  const state = await phil.publish();
  assert.match(state.warnings.join("\n"), /The old place: /);
  assert.equal(state.moving?.behind, true);
  fs.renameSync(`${dir}-gone`, dir);
  const back = await phil.publish();
  assert.deepEqual([back.warnings, back.moving?.behind], [[], false]);
  assert.equal(phil.place.index(phil.publicKey), phil.published());
});

test("ending a move asks first when the old place never got the new address, and names the lines in .env", async () => {
  const phil = await person("philLapsley", "folder");
  await run(repositoryMove, phil.paths, repository().given);
  const asked = await run(repositoryMove, phil.paths, { finish: true });
  assert.match(asked.question!, /never got your new address/);
  assert.ok(asked.moving);
  // As if the old place was a bucket.
  const me = phil.paths.meDir;
  for (const [name, value] of [
    ["target", "s3"],
    ["endpoint", "https://s3.example.com"],
    ["region", "auto"],
    ["bucket", "b"],
    ["sign-in", "OLD"],
  ]) {
    git(me, "config", "--local", `remote.nntp2-before-move.nntp2-${name}`, value!);
  }
  git(me, "config", "--local", "--unset", "remote.nntp2-before-move.nntp2-directory");
  const done = await run(repositoryMove, phil.paths, { finish: true, confirm: true });
  assert.deepEqual(done.left, { costs: true, signIn: ["NNTP2_OLD_KEY_ID", "NNTP2_OLD_SECRET"] });
  assert.doesNotMatch(git(me, "config", "--local", "--list"), /nntp2-before-move/);
});

test("moving back to a folder that has what was published before works once the move has ended", async () => {
  const phil = await person("philLapsley", "folder");
  const first = phil.place;
  await run(repositoryMove, phil.paths, repository().given);
  await run(repositoryPublish, phil.paths, { confirm: true, only: "profile" });
  await run(repositoryMove, phil.paths, { finish: true, confirm: true });
  await phil.post("on the repository");
  await phil.publish();
  await run(repositoryMove, phil.paths, first.given);
  assert.equal(first.index(phil.publicKey), phil.published());
  assert.equal(phil.origin(), first.given.location);
});

test("nothing outside src/own/places/ asks what kind a place is", () => {
  for (const file of ["src/own/move.ts", "src/own/place.ts"]) {
    const code = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(code, /\b(isStatic|upload|pushTo|refsAt|fetchFile|targetSettings)\b/, file);
  }
});
