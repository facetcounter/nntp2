/** Ghosts: what leaves the feed, the count beside a name, ghost copies, and the verbs. Nothing reaches a network. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { handleApi } from "../app/api.ts";
import { root } from "../src/config.ts";
import { checksOf, copyGhosts, keepLookup, progressOf } from "../src/ghosts.ts";
import { REACTION_TYPE } from "../src/item.ts";
import type { Identity } from "../src/keys.ts";
import { encryptionOf } from "../src/seal.ts";
import { connectionCreate } from "../src/verbs/connection.ts";
import { feedOf } from "../src/verbs/feed.ts";
import { ghostCheck, ghostList, ghostPreview, hideGhosts } from "../src/verbs/ghost.ts";
import { postCreate } from "../src/verbs/post.ts";
import { reactionCreate } from "../src/verbs/reaction.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { type Paths, Refused } from "../src/verbs/verb.ts";
import type { Feed } from "../src/views.ts";
import { git, publishedUser, type RemoteUser, running, tempDir } from "./helpers.ts";
import { allowPaths, follow, line, outline, publish, push, refOf, run, three, write } from "./ghosthelpers.ts";

test("the number is of the last fetch that brought something, and one that brings no answer empties the ghost", async () => {
  const { phil, brian, pull, mark, philCopy } = await three();
  assert.equal(await mark(), undefined, "Phil answers nobody");
  const post = await publish(brian, "Lunch on Friday?");
  await write(phil, "I'll be there.", post);
  await publish(phil, "👍", undefined, { type: REACTION_TYPE, refs: [{ author: post.key.author, id: post.key.id }] });
  await pull();
  assert.equal(await mark(), 1, "two answers to one person");
  await pull();
  assert.equal(await mark(), 1, "a fetch that brings nothing leaves it");
  const own = path.join(phil.work, phil.identity.publicKey);
  fs.writeFileSync(path.join(own, "private-memory.txt"), "sealed anew");
  fs.writeFileSync(path.join(phil.work, "README.md"), "hello");
  push(phil);
  await pull();
  assert.equal(git(philCopy, "log", "-1", "--format=%H"), git(phil.work, "log", "-1", "--format=%H"));
  assert.equal(await mark(), 1, "their memory and what is no content are nothing");
  await publish(phil, "An answer to nobody.");
  await pull();
  assert.equal(await mark(), 0);

  const third = await publish(phil, "With cake.", post);
  await publish(phil, "Phil's own post");
  await pull();
  assert.equal(await mark(), 1, "a post answers nobody");
  // A fetch that fails leaves the number, and what it is worked out from.
  fs.renameSync(phil.url, `${phil.url}-gone`);
  await pull();
  assert.equal(await mark(), 1);
  fs.renameSync(`${phil.url}-gone`, phil.url);

  await publish(phil, "With two cakes.", post, { id: third.key.id, version: 2, refs: [post.key] });
  await pull();
  assert.equal(await mark(), 1, "a new version is new");
  // What they rewrote is compared with what was here, whatever their history says.
  git(phil.work, "checkout", "-q", "--orphan", "again");
  git(phil.work, "commit", "-qm", "all of it");
  git(phil.work, "push", "-qf", "origin", "again:main");
  await pull();
  assert.equal(await mark(), 1, "the same content brings nothing");
  assert.equal(git(philCopy, "rev-list", "--count", "HEAD").trim(), "1");
});

test("the number counts people: three answers to one ghost are 1, and answers to two are 2", async () => {
  const { phil, brian, pull, mark } = await three();
  const third = await publishedUser("third");
  await follow(phil, "philLapsley", [line(brian), line(third)]);
  const post = await publish(brian, "Lunch?");
  for (const text of ["Yes.", "At noon.", "Bring cake."]) await write(phil, text, post);
  push(phil);
  await pull();
  assert.equal(await mark(), 1);
  await write(phil, "And you?", await publish(third, "Dinner?"));
  await publish(phil, "Or both?", post);
  await pull();
  assert.equal(await mark(), 2);
});

test("a file that moved counts as one that was added", async () => {
  const { phil, brian, pull, mark } = await three();
  const post = await publish(brian, "Lunch?");
  const first = await publish(phil, "Yes, and I will bring everything that we need for it.", post);
  await pull();
  await pull();
  fs.rmSync(path.join(phil.work, phil.identity.publicKey, first.key.id), { recursive: true });
  await publish(phil, "Yes, and I will bring everything that we need for it!", post);
  await pull();
  assert.equal(await mark(), 1);
});

test("a copy that was just made counts all of it, and before-fetch is in the copy alone", async () => {
  const { me, phil, brian, paths, pull, mark, philCopy } = await three();
  const post = await publish(brian, "Lunch?");
  await write(phil, "Yes.", post);
  await publish(phil, "No.", post);
  // A branch of theirs whose name ends like the ref is not it.
  git(phil.work, "push", "-q", "origin", "main:refs/heads/refs/nntp2/before-fetch");
  git(phil.work, "push", "-q", "origin", "main:refs/nntp2/before-fetch");
  fs.rmSync(philCopy, { recursive: true });
  await pull();
  assert.equal(await mark(), 1);
  const refs = (dir: string) => git(dir, "for-each-ref", "--format=%(refname)", "refs/nntp2");
  assert.doesNotMatch(refs(philCopy), /before-fetch/);
  await pull();
  assert.equal(await mark(), 1, "nothing came since the copy was made");
  await publish(phil, "Hello.");
  await pull();
  assert.equal(await mark(), 0);
  assert.match(refs(philCopy), /before-fetch/);
  assert.equal(refs(me.me), "");
  assert.equal(fs.existsSync(paths.ghostsDir), false, "a fetch makes no ghost copy");
});

test("what answers only a ghost is out of the feed and on the ghost page, and stays with something of yours", async () => {
  const { phil, brian, paths, pull, list } = await three();
  const post = await publish(brian, "Lunch on Friday?");
  const other = await publish(brian, "Never mind.");
  const answer = await write(phil, "I'll be there.", post);
  const gone = await write(phil, "Phil's own post");
  await write(phil, "To my own post", gone);
  await publish(phil, "Why?", other);
  fs.rmSync(path.join(phil.work, refOf(gone)), { recursive: true });
  push(phil);
  await pull();
  assert.deepEqual(outline((await feedOf(paths)).threads), [["missing", "To my own post"]], "Phil wrote that top");

  const { connection, ghosts } = await list();
  assert.deepEqual(connection, { publicKey: phil.identity.publicKey, name: "phil" });
  assert.equal(ghosts.length, 1);
  const [ghost] = ghosts;
  assert.equal(ghost!.publicKey, brian.identity.publicKey);
  const { since, ...line } = ghost!.line!;
  assert.deepEqual(line, { type: "pull", location: brian.url, handle: "brianKantor", alias: "brian" });
  assert.match(since!, /Z$/, "since when Phil has followed them, from Phil's history");
  assert.deepEqual([ghost!.answered.count, ghost!.answers.count, ghost!.located], [2, 0, true]);
  assert.equal(ghost!.answered.first, answer.created);
  assert.deepEqual(outline(ghost!.threads), [
    ["missing", "Why?"],
    ["missing", "I'll be there."],
  ]);

  const { feed } = await run(replyCreate, paths, { ref: refOf(answer), text: "Me too." });
  assert.deepEqual(outline(feed.threads)[0], ["missing", ["I'll be there.", "Me too."]]);
});

test("the page says who else follows a ghost, and those answered most recently come first", async () => {
  const { me, phil, brian, paths, pull, list } = await three();
  const [another, third, fourth] = (await Promise.all(["another", "third", "fourth"].map(publishedUser))) as [
    RemoteUser,
    RemoteUser,
    RemoteUser,
  ];
  // A second connection follows Brian, and gives the only address there is for the third person.
  await follow(another, "another", [line(brian, { handle: "phil" }), line(third, { alias: "d" })]);
  await run(connectionCreate, paths, { location: another.url });
  await follow(phil, "philLapsley", [
    line(fourth),
    line(me, { handle: "facet" }),
    line(brian, { handle: "brianKantor" }),
    line(another),
  ]);
  await write(phil, "To Brian", await publish(brian, "One"));
  await publish(phil, "To someone else", await publish(third, "Two"));
  await pull();
  const { ghosts } = await list();
  assert.deepEqual(
    ghosts.map((g) => [g.publicKey, g.line?.handle, g.others.map((o) => [o.name, o.handle, o.alias]), g.located]),
    [
      [third.identity.publicKey, undefined, [["another", undefined, "d"]], true],
      [brian.identity.publicKey, "brianKantor", [["another", "phil", undefined]], true],
      [fourth.identity.publicKey, undefined, [], true],
    ],
    "neither you nor a connection is a ghost",
  );
  assert.equal(ghosts[0]!.line, undefined, "Phil does not follow the third person");
  for (const connection of ["nobody", brian.identity.publicKey]) {
    await assert.rejects(run(ghostList, paths, { connection }), /you have no connection called/);
  }
  assert.throws(() => ghostList.input({}), Refused);
});

test("the page gives each follower's step and since when they have followed a ghost, with no copy of the ghost", async () => {
  const { phil, brian, paths, pull, list, brianCopy } = await three();
  const another = await publishedUser("another");
  await follow(another, "another", [line(brian, { trust: "2" })]);
  await run(connectionCreate, paths, { location: another.url });
  const before = (await list()).ghosts[0]!.line;
  assert.equal(before?.trust, undefined, "Phil said nothing");
  assert.ok(before?.since !== undefined);

  await follow(phil, "philLapsley", [line(brian, { handle: "brianKantor", alias: "brian", trust: "4" })]);
  await follow(another, "another", [line(brian, { trust: "high" })]);
  await pull();
  const [ghost] = (await list()).ghosts;
  assert.equal(ghost!.line?.trust, 4);
  assert.equal(ghost!.line?.since, before.since, "a new step does not move it");
  assert.equal(ghost!.others[0]!.trust, undefined, "a step this code does not know says nothing");
  assert.ok(ghost!.others[0]!.since !== undefined);
  assert.equal(fs.existsSync(brianCopy), false);
});

test("a preview shows a ghost's public posts and not their replies, and keeps a copy with no history", async () => {
  const { phil, brian, paths, list, brianCopy, pull } = await three();
  const post = await publish(brian, "First");
  await publish(brian, "Second");
  await publish(brian, "A reply", post);
  await write(phil, "An answer", post);
  push(phil);
  await pull();
  // Over `file://`, because git gives all the history of a path.
  await follow(phil, "philLapsley", [line({ ...brian, url: `file://${brian.url}` })]);
  await pull();
  const key = brian.identity.publicKey;
  const before = outline((await feedOf(paths)).threads);
  const preview = await run(ghostPreview, paths, { key });
  assert.deepEqual([preview.publicKey, preview.location], [key, `file://${brian.url}`]);
  assert.deepEqual(
    preview.posts.map((p) => [p.text, p.ghost, p.name]),
    [
      ["Second", true, undefined],
      ["First", true, undefined],
    ],
  );
  assert.equal(git(brianCopy, "rev-list", "--count", "HEAD").trim(), "1");
  assert.deepEqual(outline((await feedOf(paths)).threads), before, "the feed has nothing of it");
  const [ghost] = (await list()).ghosts;
  assert.deepEqual(outline(ghost!.threads), [["ghost: First", "An answer"]], "the copy has what Phil answered");
  assert.equal(ghost!.copiedFrom, `file://${brian.url}`);

  const inode = fs.statSync(brianCopy).ino;
  await publish(brian, "Third");
  assert.equal((await run(ghostPreview, paths, { key })).posts[0]!.text, "Third");
  assert.equal(fs.statSync(brianCopy).ino, inode, "it was fetched and not cloned again");
  assert.equal(git(brianCopy, "rev-list", "--count", "HEAD").trim(), "1");
  await pull();
  assert.ok(fs.existsSync(brianCopy), "a fetch leaves it alone");
});

test("a preview says why there is nothing to show", async () => {
  const { me, phil, brian, paths, list, pull, brianCopy } = await three();
  const key = brian.identity.publicKey;
  const another = await publishedUser("another");
  const preview = () => run(ghostPreview, paths, { key });

  // Phil's line gives Brian's key with the address of another person's repository.
  await follow(phil, "philLapsley", [line({ identity: brian.identity, url: another.url })]);
  await pull();
  await assert.rejects(preview(), (e) => e instanceof Refused && e.message.includes(another.identity.publicKey));
  assert.match((await list()).ghosts[0]!.problem!, /no valid profile for them/);
  assert.equal(fs.existsSync(brianCopy), false);
  assert.deepEqual(fs.readdirSync(paths.ghostsDir), [], "nothing is left of it");

  // A profile that is there and was changed after it was signed.
  const file = path.join(brian.work, key, "profile.txt");
  const signed = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, signed.replace("brianKantor", "someoneElse"));
  push(brian);
  await follow(phil, "philLapsley", [line(brian)]);
  await pull();
  await assert.rejects(preview(), /no valid profile for them\.$/);

  // The second address that a connection gives is tried, and the page says which one it was.
  fs.writeFileSync(file, signed);
  push(brian);
  await follow(phil, "philLapsley", [line({ identity: brian.identity, url: `${brian.url}-gone` })]);
  await follow(another, "another", [line(brian)]);
  await run(connectionCreate, paths, { location: another.url });
  await pull();
  assert.equal((await preview()).location, brian.url);
  const [ghost] = (await list()).ghosts;
  assert.deepEqual([ghost!.copiedFrom, ghost!.problem], [brian.url, undefined]);

  const nobody = await publishedUser("nobody");
  await publish(phil, "To nobody", await publish(nobody, "Hi"));
  await pull();
  assert.equal((await list()).ghosts[0]!.located, false);
  await assert.rejects(
    run(ghostPreview, paths, { key: nobody.identity.publicKey }),
    /^Error: None of your connections says where they publish\.$/,
  );
  for (const own of [me, phil]) {
    await assert.rejects(run(ghostPreview, paths, { key: own.identity.publicKey }), Refused);
  }
  for (const given of [{}, { key: "brian" }, { key: "../me" }]) {
    assert.throws(() => ghostPreview.input(given), Refused);
  }
});

test("an address from someone else is read only over HTTPS", async (t) => {
  const { phil, brian, paths, pull } = await three();
  const key = brian.identity.publicKey;
  const ran = path.join(tempDir("ran"), "ran");
  t.after(() => void (process.env["GIT_CONFIG_GLOBAL"] = allowPaths));
  process.env["GIT_CONFIG_GLOBAL"] = "/dev/null";
  for (const url of [
    brian.url,
    `file://${brian.url}`,
    `ext::sh -c touch% ${ran}`.replaceAll(" ", "%20"),
    "ssh://git@127.0.0.1:1/a.git",
    "git@127.0.0.1:a/b.git",
    "git://127.0.0.1:1/a.git",
    "http://127.0.0.1:1/a.git",
  ]) {
    await follow(phil, "philLapsley", [line({ identity: brian.identity, url })]);
    await pull();
    await assert.rejects(run(ghostPreview, paths, { key }), /only those are read|not supported|remote helper/i, url);
  }
  assert.equal(fs.existsSync(ran), false);
});

test("a check puts ghosts' replies in their place with the answers to them, and hiding takes them out", async () => {
  const { me, phil, brian, paths, pull, mark, list } = await three();
  const post = await publish(phil, "Is anyone out there?");
  const unrelated = await publish(phil, "Another post");
  const reply = await write(brian, "I am.", post);
  await write(brian, "To the other one", unrelated);
  await write(brian, "👍", undefined, { type: REACTION_TYPE, refs: [{ author: post.key.author, id: post.key.id }] });
  const deeper = await publish(brian, "Still am.", reply);
  const answer = await publish(phil, "Welcome!", deeper);
  await pull();
  const before = await feedOf(paths);
  assert.deepEqual(outline(before.threads), ["Another post", "Is anyone out there?"]);
  assert.equal(await mark(), 1);

  const feed = await run(ghostCheck, paths, { ref: refOf(post) });
  const whole = ["Is anyone out there?", ["ghost: I am.", ["ghost: Still am.", "Welcome!"]]];
  assert.deepEqual(outline(feed.threads), [whole, "Another post"]);
  assert.deepEqual(feed.checks, { [refOf(post)]: { of: 1, failed: 0, replies: 2 } });
  assert.deepEqual(feed.ghosts, {}, "Phil's answer is in the feed now");
  const shown = feed.threads[0]!.replies[0]!;
  assert.equal(shown.item!.name, undefined, "a name of Phil's is never yours");
  assert.deepEqual(shown.item!.followed, {
    publicKey: phil.identity.publicKey,
    name: "phil",
    handle: "brianKantor",
    alias: "brian",
  });
  assert.deepEqual(feed.threads[0]!.reactions, [], "a reaction is not a reply");
  assert.deepEqual(outline((await feedOf(paths)).threads)[0], whole, "it stays in memory");
  const [ghost] = (await list()).ghosts;
  assert.deepEqual([ghost!.answered.count, ghost!.answers.count], [1, 3]);

  // A command is a process of its own, and knows nothing of it.
  const hidden = await hideGhosts(paths, { ref: refOf(post) });
  assert.deepEqual(hidden, before);
  await publish(brian, "One more", post);
  const again = await run(ghostCheck, paths, { ref: refOf(post) });
  assert.equal(again.checks![refOf(post)]!.replies, 3);

  // What is yours keeps its thread, also once the ghosts are gone.
  await run(replyCreate, paths, { ref: refOf(answer), text: "Hello both." });
  const kept = await hideGhosts(paths, { ref: refOf(post) });
  assert.deepEqual(outline(kept.threads)[0], ["missing", ["Welcome!", "Hello both."]]);

  const mine = await run(postCreate, paths, { text: "Mine" });
  for (const [ref, why] of [
    [mine.key, /only a connection's post/],
    [refOf(answer), /that is a reply/],
    [refOf(reply), /not here/],
    [`${me.identity.publicKey}/${"0".repeat(32)}`, /not here/],
  ] as const) {
    await assert.rejects(run(ghostCheck, paths, { ref }), (e) => e instanceof Refused && why.test(e.message));
  }
  for (const given of [{}, { ref: "x" }]) assert.throws(() => ghostCheck.input(given), Refused);
});

test("an event of an offer can be checked as the post that it is, and a reply to it cannot", async () => {
  const { phil, brian, paths, pull } = await three();
  const lesson = await write(phil, "", undefined, { title: "Shaping a loaf", feed: "offers", offer: "teach" });
  const thread = { author: lesson.key.author, id: lesson.key.id };
  const when = "2999-01-09T10:00:00Z";
  const date = await publish(phil, "", undefined, {
    title: "A Saturday",
    feed: "events",
    when,
    refs: [thread],
    thread,
  });
  const answer = await publish(phil, "Bring an apron.", date);
  await publish(brian, "May I bring rye?", date);
  await pull();
  const feed = await run(ghostCheck, paths, { ref: refOf(date) });
  assert.deepEqual(feed.checks, { [refOf(date)]: { of: 1, failed: 0, replies: 1 } });
  assert.deepEqual(
    feed.events[0]!.replies.map((r) => r.item?.text),
    ["Bring an apron.", "May I bring rye?"],
  );
  await assert.rejects(run(ghostCheck, paths, { ref: refOf(answer) }), /that is a reply/);
});

test("one ghost that cannot be read is counted and stops no other, and no more than four are read at once", async (t) => {
  const { phil, brian, paths, pull, list } = await three();
  const key = "d".repeat(64);
  const gone = { publicKey: key, type: "pull", location: path.join(tempDir("none"), "gone"), others: [] };
  await follow(phil, "philLapsley", [gone, line(brian)]);
  const post = await publish(phil, "Hello?");
  await publish(brian, "Hello.", post);
  await pull();
  const feed = await run(ghostCheck, paths, { ref: refOf(post) });
  assert.deepEqual(outline(feed.threads), [["Hello?", "ghost: Hello."]]);
  assert.deepEqual(feed.checks![refOf(post)], { of: 2, failed: 1, replies: 1 });
  const failed = (await list()).ghosts.find((g) => g.publicKey === key);
  assert.match(failed!.problem!, /Could not read/);

  await progressThroughRoute(t, paths, refOf(post), brian);
});

/** Holds a check of 9 ghosts to at most 4 at once, with the progress that the route gives. */
async function progressThroughRoute(
  t: TestContext,
  paths: Paths & { ghostsDir: string },
  post: string,
  of: RemoteUser,
) {
  const server = http.createServer((req, res) => void handleApi(req, res, paths, running()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const ask = async () =>
    (await (await fetch(`http://127.0.0.1:${port}/api/ghost/progress?ref=${post}`)).json()) as {
      checked: number;
      of: number;
    };
  assert.deepEqual(await ask(), { checked: 0, of: 0 });
  const ghosts = Array.from({ length: 9 }, (_, n) => ({
    publicKey: String(n).repeat(64),
    locations: [of.url],
  }));
  const copying = () => fs.readdirSync(paths.ghostsDir).filter((name) => name.startsWith(".incoming-")).length;
  const work = copyGhosts(paths, post, ghosts);
  const seen: number[] = [];
  let most = 0;
  const watch = setInterval(() => {
    most = Math.max(most, copying());
    const at = progressOf(paths.meDir, post);
    if (at !== undefined) seen.push(at.checked);
  }, 1);
  assert.equal((await ask()).of, 9);
  const { failed } = await work;
  clearInterval(watch);
  assert.equal(failed, 9, "Brian's repository is not theirs");
  assert.ok(most > 1 && most <= 4, `${most} at once`);
  assert.deepEqual(
    seen,
    [...seen].sort((a, b) => a - b),
  );
  assert.deepEqual(await ask(), { checked: 0, of: 0 });

  const call = async (method: string, route: string, body?: object) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/ghost/${route}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return [res.status, await res.json()] as const;
  };
  const [listed, { ghosts: found }] = (await call("GET", "list?connection=phil")) as [number, { ghosts: unknown[] }];
  assert.deepEqual([listed, found.length], [200, 2]);
  assert.equal((await call("GET", "list"))[0], 400);
  assert.ok(checksOf(paths.meDir).has(post));
  const [hid, feed] = (await call("POST", "hide", { ref: post })) as [number, Feed];
  assert.deepEqual([hid, feed.checks, checksOf(paths.meDir).has(post)], [200, undefined, false]);
  assert.equal((await call("POST", "hide", {}))[0], 400);
}

test("a ghost who becomes a connection loses their ghost copy and shows as a connection", async () => {
  const { phil, brian, paths, pull, brianCopy, list } = await three();
  const post = await publish(phil, "Hello?");
  await publish(brian, "Hello.", post);
  await pull();
  await run(ghostCheck, paths, { ref: refOf(post) });
  assert.ok(fs.existsSync(brianCopy));
  await run(connectionCreate, paths, { location: brian.url, alias: "b" });
  assert.equal(fs.existsSync(brianCopy), false);
  const feed = await feedOf(paths);
  assert.deepEqual(outline(feed.threads), [["Hello?", "Hello."]]);
  const reply = feed.threads[0]!.replies[0]!.item!;
  assert.deepEqual([reply.name, reply.ghost, reply.followed], ["b", undefined, undefined]);
  assert.deepEqual((await list()).ghosts, []);
});

test("a private answer to a ghost that you can open is on the page, and one you cannot open is nowhere", async () => {
  const { me, phil, brian, paths, pull, mark, list } = await three();
  const post = await publish(brian, "Who is in?");
  const keyOf = async (identity: Identity) => ({
    publicKey: identity.publicKey,
    encryptKey: (await encryptionOf(identity)).encryptKey,
  });
  const readers = [await keyOf(brian.identity)];
  await write(phil, "Between us two", post, { refs: [post.key], readers });
  push(phil);
  await pull();
  assert.equal(await mark(), undefined);
  assert.equal((await list()).ghosts[0]!.answered.count, 0);

  await write(phil, "Between us three", post, {
    refs: [post.key],
    readers: [...readers, await keyOf(me.identity)],
  });
  push(phil);
  await pull();
  assert.equal(await mark(), 1);
  const feed = await feedOf(paths);
  assert.deepEqual(feed.threads, []);
  assert.deepEqual(outline((await list()).ghosts[0]!.threads), [["missing", "Between us three"]]);
});

test("a public reply that a check or a lookup found is answered in public, also when a connection answers it in private", async () => {
  const { me, phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Is anyone out there?");
  const reply = await publish(brian, "I am.", post);
  const { encryptKey } = await encryptionOf(me.identity);
  await publish(phil, "Between us", reply, { readers: [{ publicKey: me.identity.publicKey, encryptKey }] });
  await pull();
  const given = { ref: refOf(reply), text: "Hello" };
  await assert.rejects(run(replyCreate, paths, given), /that is not here/, "nothing says that it is public");
  await run(ghostCheck, paths, { ref: refOf(post) });
  const { key } = await run(replyCreate, paths, given);
  await run(reactionCreate, paths, { ref: refOf(reply), emoji: "👍" });
  const file = fs.readFileSync(path.join(paths.meDir, `${key}.txt`), "utf8");
  assert.match(file, /Hello$/, "it is public");

  // The same with what a lookup found.
  await hideGhosts(paths, { ref: refOf(post) });
  await assert.rejects(run(replyCreate, paths, given), /that is not here/);
  keepLookup(paths.meDir, refOf(reply), { post: refOf(post), items: [reply] });
  await run(replyCreate, paths, given);
});

test("the command marks a connection that answers ghosts, and what a ghost wrote", async () => {
  const { phil, brian, paths, pull } = await three();
  const post = await publish(phil, "Hello?");
  await publish(brian, "Hello.", post);
  await publish(phil, "To Brian", await publish(brian, "Lunch?"));
  const sale = await publish(phil, "", undefined, { title: "Bake sale", feed: "events", when: "2999-01-09T10:00:00Z" });
  await publish(brian, "I will bring rye.", sale);
  await pull();
  const nntp2 = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
      env: {
        PATH: process.env["PATH"],
        GIT_CONFIG_GLOBAL: allowPaths,
        NNTP2_ME_DIR: paths.meDir,
        NNTP2_KEY_FILE: paths.keyFile,
        NNTP2_CONNECTIONS_DIR: paths.connectionsDir,
        NNTP2_GHOSTS_DIR: paths.ghostsDir,
      },
      encoding: "utf8",
    });
    assert.equal(status, 0, stderr);
    return stdout;
  };
  assert.match(nntp2("feed", "show"), /^phil 👻 1 {2}/m);
  await publish(phil, "Phil's own post");
  await pull();
  assert.match(nntp2("feed", "show"), /^phil 👻 {2}/m);

  const listed = await run(ghostList, paths, { connection: "phil" });
  assert.deepEqual(JSON.parse(nntp2("ghost", "list", "phil", "--json")), listed);
  const list = nntp2("ghost", "list", "phil");
  assert.match(
    list,
    new RegExp(`^👻 ${brian.identity.publicKey}\n  phil follows them as brianKantor, and calls them brian$`, "m"),
  );
  assert.match(list, /^ {2}1 answer from phil to them, on 2026-/m);
  assert.match(list, /\| To Brian$/m);
  assert.match(nntp2("ghost", "preview", brian.identity.publicKey), /^👻 .*\n\| Lunch\?$/m);
  const check = nntp2("ghost", "check", refOf(post));
  assert.match(check, /^ {4}👻 brianKantor, as phil follows them {2}2026/m);
  assert.match(check, /People you do not follow, read: 1 of 1\.\nReplies from them: 1\.$/m);
  // Offers and events are in lists of their own, and are printed as a post is.
  assert.match(nntp2("ghost", "check", refOf(sale)), /\| Bake sale\n[^]*\| I will bring rye\.\n/);
  const json = JSON.parse(nntp2("ghost", "check", refOf(post), "--json")) as Feed;
  assert.deepEqual(json.checks, { [refOf(post)]: { of: 1, failed: 0, replies: 1 } });
});
