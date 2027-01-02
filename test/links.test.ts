/** Links to items: what is one, what each names in the feed, and who may write one. See "Links to items" in docs/format.md. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test } from "node:test";
import { handleApi } from "../app/api.ts";
import { root } from "../src/config.ts";
import { fetchedOf, NO_ADDRESS, NOT_THERE_NOW } from "../src/ghosts.ts";
import { type Item, REACTION_TYPE, readItem } from "../src/item.ts";
import { linkedBy, linksIn, startOfText, withReferences } from "../src/links.ts";
import { parseRef } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { connectionCreate } from "../src/verbs/connection.ts";
import { feedOf } from "../src/verbs/feed.ts";
import { eventCreate } from "../src/verbs/event.ts";
import { itemEdit, itemFind } from "../src/verbs/item.ts";
import { offerCreate } from "../src/verbs/offer.ts";
import { postCreate } from "../src/verbs/post.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import { type Paths, Refused, WrongInput } from "../src/verbs/verb.ts";
import type { Feed, FoundItem, ItemView, LinkView, ThreadView } from "../src/views.ts";
import { allowPaths, follow, line, publish, push, refOf, run, three, write } from "./ghosthelpers.ts";
import { publishedUser, running } from "./helpers.ts";

const KEY = "a".repeat(64);
const ID = "b".repeat(32);
const REF = `${KEY}/${ID}`;
const LINK = `[Proving overnight](nntp2:${REF})`;

/** The words of each link, and whether it stands alone. */
const found = (text: string) => linksIn(text).map(({ words, alone }) => [words, alone]);

test("a link in a sentence, and one alone in its paragraph", () => {
  assert.deepEqual(linksIn(`See ${LINK}.`), [
    { author: KEY, id: ID, words: "Proving overnight", alone: false, start: 4, end: 4 + LINK.length },
  ]);
  const alone = ["Proving overnight", true];
  for (const text of [LINK, `Words:\n\n${LINK}\n\nMore`, `Words:\r\n\r\n  ${LINK}  \r\n`, `> ${LINK}`, `- ${LINK}`]) {
    assert.deepEqual(found(text), [alone], text);
  }
  for (const text of [`Words\n${LINK}`, `${LINK}\nWords`, `**${LINK}**`, `# ${LINK}`, `${LINK} ${LINK}`]) {
    assert.ok(found(text).length > 0, text);
    for (const [, is] of found(text)) assert.equal(is, false, text);
  }
  assert.deepEqual(found(`[a](nntp2:${REF} "Title")\n\n[b](<nntp2:${REF}>)\n\n<nntp2:${REF}>`), [
    ["a", true],
    ["b", true],
    [`nntp2:${REF}`, true],
  ]);
  assert.deepEqual(found(`[an [old] \`]\` one](nntp2:${REF})`), [["an [old] `]` one", true]]);
});

test("another address, code and an image are no links to an item", () => {
  for (const address of [
    `nntp2:${REF}/1`,
    `nntp2:${REF}/`,
    `nntp2:${KEY}/`,
    `nntp2:${KEY}`,
    `nntp2://${REF}`,
    `nntp2:${KEY.slice(1)}/${ID}`,
    `nntp2:${KEY.toUpperCase()}/${ID}`,
    `nntp2:${REF}?x`,
    `https://a.example/${REF}`,
  ]) {
    assert.equal(linkedBy(address), undefined, address);
    assert.deepEqual(linksIn(`[x](${address})`), [], address);
  }
  for (const text of [
    `\`${LINK}\``,
    `\`\`\`\n${LINK}\n\`\`\``,
    `~~~\n\n${LINK}\n~~~`,
    `!${LINK}`,
    `\\${LINK}`,
    `[x] (nntp2:${REF})`,
    `nntp2:${REF}`,
  ]) {
    assert.deepEqual(linksIn(text), [], text);
  }
});

test("a scan of a long text of brackets is quick", () => {
  const start = performance.now();
  for (const part of ["[", "](", "[](nntp2:", `[x](nntp2:${REF} "`, "`[", "<nntp2:"]) linksIn(part.repeat(20_000));
  assert.ok(performance.now() - start < 2_000);
});

test("a terminal shows a link as its words and the reference", () => {
  assert.equal(withReferences(`See ${LINK}, or \`${LINK}\`.`), `See Proving overnight (${REF}), or \`${LINK}\`.`);
  assert.equal(withReferences("[x](https://a.example)"), "[x](https://a.example)");
});

test("the start of a text is its first words, without marks and images", () => {
  assert.equal(
    startOfText(`# Bread\n\n![A loaf](files/x.png)\n- **Prove** it *overnight*, says [Phil](nntp2:${REF})`, true),
    "Bread Prove it overnight, says Phil",
  );
  assert.equal(startOfText("snake_case_name and 2 * 3 * 4", true), "snake_case_name and 2 * 3 * 4");
  assert.equal(startOfText("# *as typed*\nmore", false), "# *as typed* more");
  assert.equal(startOfText("🍞".repeat(300), true), `${"🍞".repeat(200)}…`);
});

const linkTo = (item: Item | string, words = "this") =>
  `[${words}](nntp2:${typeof item === "string" ? item : refOf(item)})`;
const contentOf = (key: string) => key.split("/", 2).join("/");
const itemsIn = (threads: readonly ThreadView[]): ItemView[] =>
  threads.flatMap((t) => [...(t.item === undefined ? [] : [t.item]), ...itemsIn(t.replies)]);
/** What each link in the item with this text names. */
const linksOf = (feed: Feed, start: string) => itemsIn(feed.threads).find((i) => i.text?.startsWith(start))!.links;

/** Seals an item to the user. */
const toMe = async ({ me }: Awaited<ReturnType<typeof three>>) => ({
  readers: [{ publicKey: me.identity.publicKey, encryptKey: (await encryptionOf(me.identity)).encryptKey }],
});

test("the feed says what each link names: an item, one that is private, or one that is not here", async () => {
  const people = await three();
  const { me, phil, brian, paths, pull } = people;
  const stranger = await publishedUser("stranger");
  const long = await write(phil, `**Prove** it ${"slowly ".repeat(60)}`, undefined, { title: "Proving overnight" });
  const reply = await write(phil, "Or in a day.", long);
  const opens = await write(phil, "Only for facet", undefined, await toMe(people));
  const { encryptKey } = await encryptionOf(brian.identity);
  const sealed = await write(phil, "Only for Brian", undefined, {
    readers: [{ publicKey: brian.identity.publicKey, encryptKey }],
  });
  const like = await write(phil, "👍", long, { type: REACTION_TYPE });
  const gone = `${phil.identity.publicKey}/${"0".repeat(32)}`;
  const brians = await write(brian, "Not fetched");
  const unknown = `${stranger.identity.publicKey}/${"1".repeat(32)}`;
  const all = [long, reply, opens, sealed, like, gone, brians, unknown, long];
  await publish(phil, `See ${all.map((to) => linkTo(to)).join(" ")}`);
  await pull();

  const base = (ref: Item | string) => {
    const at = typeof ref === "string" ? ref : refOf(ref);
    const [author] = at.split("/") as [string];
    return { ref: at, author, ...(author === phil.identity.publicKey ? { name: "phil" } : {}) };
  };
  const links = linksOf(await feedOf(paths), "See")!;
  assert.deepEqual(links, [
    {
      ...base(long),
      item: {
        kind: "post",
        created: long.created,
        title: "Proving overnight",
        start: `Prove it ${"slowly ".repeat(60)}`.slice(0, 200).trimEnd() + "…",
      },
    },
    { ...base(reply), item: { kind: "reply", created: reply.created, start: "Or in a day." } },
    { ...base(opens), private: true },
    { ...base(sealed), private: true },
    { ...base(like), missing: { located: true } },
    { ...base(gone), missing: { located: true } },
    { ...base(brians), missing: { located: true } },
    { ...base(unknown), missing: { located: false } },
  ]);
  assert.ok(!JSON.stringify(links).includes("Only for"), "nothing of what is private is given");

  const mine = await run(postCreate, paths, { text: `Mine: ${linkTo(long)}` });
  const second = await run(postCreate, paths, { text: `Again: ${linkTo(contentOf(mine.key))}` });
  const [own] = linksOf(second.feed, "Again")!;
  assert.deepEqual([own!.name, own!.author], ["facetcounter-test", me.identity.publicKey]);
});

test("a link is to the latest version, also in something private, and is worked out for nothing that is not Markdown", async () => {
  const people = await three();
  const { phil, paths, pull } = people;
  const post = await write(phil, "First");
  await write(phil, "Second", undefined, { id: post.key.id, version: 2 });
  await write(phil, `Public: ${linkTo(post)}`);
  await write(phil, `Private: ${linkTo(post)}`, undefined, await toMe(people));
  await write(phil, `Plain: ${linkTo(post)}`, undefined, { type: "text/plain" });
  push(phil);
  await pull();
  const feed = await feedOf(paths);
  const { start, created } = linksOf(feed, "Public")![0]!.item!;
  assert.deepEqual([start, created], ["Second", post.created]);
  assert.deepEqual(linksOf(feed, "Private"), linksOf(feed, "Public"));
  assert.equal(linksOf(feed, "Plain"), undefined);
});

/** The file `key` names in the user's own tree. */
const ownItem = ({ meDir }: Paths, key: string) => {
  const { author, id, version } = parseRef(key)!;
  return readItem(new Uint8Array(fs.readFileSync(path.join(meDir, `${key}.txt`))), { author, id, version: version! });
};

test("a post with a link is in its own thread only, answers nothing, and moves nothing", async () => {
  const { phil, paths, pull } = await three();
  const old = await publish(phil, "The old one");
  await publish(phil, "The newer one");
  await pull();
  const { key, feed } = await run(postCreate, paths, { text: `Look:\n\n${linkTo(old)}` });
  // The old one has no reply, and is still under the newer one.
  assert.deepEqual(
    feed.threads.map((t) => [t.item!.text!.split("\n")[0], t.replies.length]),
    [
      ["Look:", 0],
      ["The newer one", 0],
      ["The old one", 0],
    ],
  );
  const item = await ownItem(paths, key);
  assert.deepEqual([item.refs, item.thread], [[], undefined]);
});

test("each verb that writes refuses a link from something public to something private, and writes nothing", async () => {
  const people = await three();
  const { me, phil, paths, pull } = people;
  const open = await write(phil, "For everyone");
  const secret = await write(phil, "Only for facet", undefined, await toMe(people));
  push(phil);
  await pull();
  const elsewhere = linkTo(`${"d".repeat(64)}/${"0".repeat(32)}`);
  const mine = await run(postCreate, paths, { text: `Not here: ${elsewhere}` });
  assert.ok(mine.key, "a link to an item that is not here is written");
  const kept = await run(postCreate, paths, { text: "Only for me", private: true });

  const files = () => fs.readdirSync(path.join(paths.meDir, me.identity.publicKey), { recursive: true }).sort();
  const before = files();
  const toSecret = linkTo(secret, "secret");
  const toPrivate = /^something public cannot have a link to something private\. Take out \[secret\]\(nntp2:/;
  const refused = (work: Promise<unknown>) =>
    assert.rejects(work, (e: Error) => e instanceof WrongInput && toPrivate.test(e.message));
  await refused(run(postCreate, paths, { text: toSecret }));
  await refused(run(replyCreate, paths, { ref: refOf(open), text: toSecret }));
  await refused(run(itemEdit, paths, { ref: contentOf(mine.key), text: toSecret }));
  await refused(run(offerCreate, paths, { kind: "lend", title: "A tin", text: toSecret }));
  await refused(run(eventCreate, paths, { title: "Sale", when: "2999-01-09T10:00:00Z", text: toSecret }));
  await refused(run(postCreate, paths, { text: linkTo(contentOf(kept.key), "secret") }));
  for (const args of [
    ["post", "create", "-m", toSecret],
    ["reply", "create", refOf(open), "-m", toSecret],
    ["item", "edit", contentOf(mine.key), "-m", toSecret],
  ]) {
    const { status, stderr } = nntp2(paths, ...args);
    assert.equal(status, 2, stderr);
    assert.match(stderr, /Take out \[/);
  }
  assert.deepEqual(files(), before);

  // Something private takes both, and shows both.
  const text = `Both: ${linkTo(open)} ${linkTo(secret)}`;
  const shown = (links: readonly LinkView[] | undefined) => links?.map((l) => [l.item?.start, l.private]);
  const both = [
    ["For everyone", undefined],
    ["Only for facet", true],
  ];
  const posted = await run(postCreate, paths, { text, private: true });
  assert.deepEqual(shown(linksOf(posted.feed, "Both")), both);
  assert.equal(posted.notes, undefined, "nobody else reads it, and the secret is someone else's");
  const edited = await run(itemEdit, paths, { ref: contentOf(kept.key), text: `Now ${text}` });
  assert.deepEqual(shown(linksOf(edited.feed, "Now")), both);
  const replied = await run(replyCreate, paths, { ref: refOf(secret), text: `Re ${text}` });
  assert.deepEqual(shown(linksOf(replied.feed, "Re")), both);
});

test("a public link to a private item shows nothing of it, whoever wrote the link and whoever can open the item", async () => {
  const people = await three();
  const { phil, paths, pull } = people;
  const opens = await write(phil, "Only for facet", undefined, { title: "Secret", ...(await toMe(people)) });
  await publish(phil, `In public: ${linkTo(opens)}`);
  await publish(phil, `In private: ${linkTo(opens)}`, undefined, await toMe(people));
  await pull();
  const feed = await feedOf(paths);
  const base = { ref: refOf(opens), author: phil.identity.publicKey, name: "phil", private: true };
  assert.deepEqual(linksOf(feed, "In public"), [base]);
  assert.deepEqual(linksOf(feed, "In private"), [
    { ...base, item: { kind: "post", created: opens.created, title: "Secret", start: "Only for facet" } },
  ]);
});

function nntp2(paths: Paths, ...args: string[]) {
  return spawnSync(process.execPath, [path.join(root, "src/cli.ts"), ...args], {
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
}

test("item find reads one item that is not here, shows it in the links to it, and keeps no copy", async () => {
  const people = await three();
  const { me, phil, brian, paths, pull } = people;
  const post = await write(brian, "Phil is **right**.", undefined, { title: "On bread" });
  const secret = await write(brian, "Only for facet", undefined, await toMe(people));
  const tin = await write(brian, "Heavy steel.", undefined, { title: "A bread tin", feed: "offers", offer: "lend" });
  const name = `${"ab".repeat(32)}.jpg`;
  const loaf = await write(brian, `![](files/${name})\n\nA loaf`, undefined, { feed: "photos", files: [name] });
  push(brian);
  await publish(phil, `See ${linkTo(post)} and ${linkTo(secret)}`);
  await pull();
  const everything = () => [paths.connectionsDir, paths.meDir].map((dir) => fs.readdirSync(dir, { recursive: true }));
  const before = everything();
  const threads = (await feedOf(paths)).threads.length;

  const { item, link, feed } = await run(itemFind, paths, { ref: refOf(post) });
  assert.deepEqual([item!.title, item!.text, item!.ghost], ["On bread", "Phil is **right**.", true]);
  const expected: LinkView = {
    ref: refOf(post),
    author: brian.identity.publicKey,
    item: {
      kind: "post",
      created: post.created,
      title: "On bread",
      start: "Phil is right.",
      ghost: true,
      followed: { publicKey: phil.identity.publicKey, name: "phil", handle: "brianKantor", alias: "brian" },
      foundOnly: true,
    },
  };
  assert.deepEqual(link, expected);
  assert.deepEqual(linksOf(feed, "See")![0], expected);
  assert.equal(feed.threads.length, threads, "it is in no thread");
  assert.deepEqual(linksOf(await feedOf(paths), "See")![0], expected, "it stays in memory");

  const hidden = await run(itemFind, paths, { ref: refOf(secret) });
  assert.equal(hidden.item, undefined);
  assert.deepEqual(hidden.link, { ref: refOf(secret), author: brian.identity.publicKey, private: true });

  // An offer and a photo are in no thread of the feed, and are found all the same.
  const offered = await run(itemFind, paths, { ref: refOf(tin) });
  assert.deepEqual([offered.item?.title, offered.item?.ghost, offered.link.item?.kind], ["A bread tin", true, "offer"]);
  assert.deepEqual(offered.feed.offers, []);
  assert.equal((await run(itemFind, paths, { ref: refOf(loaf) })).item?.key, `${refOf(loaf)}/1`);
  const printed = nntp2(paths, "item", "find", refOf(tin));
  assert.match(printed.stdout, /\| A bread tin\n\| Heavy steel\./, printed.stderr);
  assert.deepEqual(everything(), before);
  assert.equal(fs.existsSync(paths.ghostsDir), false);

  // One that is here is read from the disk alone.
  fs.renameSync(phil.url, `${phil.url}-gone`);
  const own = await run(postCreate, paths, { text: "Mine" });
  assert.equal((await run(itemFind, paths, { ref: contentOf(own.key) })).item!.author, me.identity.publicKey);
  assert.equal(fetchedOf(paths.meDir).size, 4);
});

test("item find says why there is nothing, and refuses with no address", async () => {
  const { phil, brian, paths, pull } = await three();
  const gone = await write(brian, "Never published");
  const post = await publish(phil, `See ${linkTo(gone)}`);
  fs.rmSync(path.join(brian.work, refOf(gone)), { recursive: true, force: true });
  await pull();
  const problem = async (ref: string) => (await run(itemFind, paths, { ref })).link.missing?.problem;
  assert.equal(await problem(refOf(gone)), NOT_THERE_NOW);
  assert.deepEqual(linksOf(await feedOf(paths), "See")![0]!.missing, { located: true, problem: NOT_THERE_NOW });

  // Phil's file, put where one of Brian's would be.
  const forged = await write(phil, "Not Brian's", undefined, { id: "3".repeat(32) });
  const to = path.join(brian.work, brian.identity.publicKey, forged.key.id, "1.txt");
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(phil.work, refOf(forged), "1.txt"), to);
  push(brian);
  assert.equal(await problem(`${brian.identity.publicKey}/${forged.key.id}`), NOT_THERE_NOW);

  const stranger = `${"d".repeat(64)}/${"0".repeat(32)}`;
  await assert.rejects(
    run(itemFind, paths, { ref: stranger }),
    (e: Error) => e instanceof Refused && e.message === NO_ADDRESS,
  );
  for (const given of [{}, { ref: "x" }, { ref: `${refOf(post)}/1` }, { ref: refOf(post), x: 1 }]) {
    assert.throws(() => itemFind.input(given), Refused);
  }

  fs.renameSync(brian.url, `${brian.url}-gone`);
  assert.match((await problem(refOf(gone)))!, /^Could not read /);
});

test("item find reads a connection at the user's own address for them", async () => {
  const { phil, brian, paths, pull } = await three();
  await run(connectionCreate, paths, { location: brian.url, alias: "bri" });
  // Phil has an old address for Brian, and Brian wrote this after the last fetch.
  await follow(phil, "philLapsley", [line({ identity: brian.identity, url: "/nowhere" })]);
  await pull();
  const post = await publish(brian, "Just now");
  const { item, link } = await run(itemFind, paths, { ref: refOf(post) });
  assert.deepEqual([item!.text, link.name, link.item!.ghost], ["Just now", "bri", undefined]);
});

test("the command prints links with their references, and what item find found, as the route gives", async (t) => {
  const { phil, brian, paths, pull } = await three();
  const post = await publish(brian, "Phil is right.");
  await publish(phil, `See ${linkTo(post, "what Brian says")}.`);
  await pull();
  // A reference is wider than the terminal, so it is broken over two lines.
  const shown = nntp2(paths, "feed", "show").stdout.replace(/[\s|]/g, "");
  assert.ok(shown.includes(`SeewhatBriansays(${refOf(post)}).`), shown);
  const found = nntp2(paths, "item", "find", refOf(post));
  assert.equal(found.status, 0, found.stderr);
  assert.match(found.stdout, /^👻 brianKantor, as phil follows them {2}2026.*\n\| Phil is right\.\n$/);
  const json = JSON.parse(nntp2(paths, "item", "find", refOf(post), "--json").stdout) as FoundItem;

  const missing = `${brian.identity.publicKey}/${"0".repeat(32)}`;
  const nothing = nntp2(paths, "item", "find", missing);
  assert.deepEqual([nothing.status, nothing.stderr.trim()], [1, `nntp2 item find: ${NOT_THERE_NOW}`]);
  assert.equal(nntp2(paths, "item", "find", `${missing}/1`).status, 2);

  const server = http.createServer((req, res) => void handleApi(req, res, paths, running()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const sent = await fetch(`http://127.0.0.1:${port}/api/item/find`, {
    method: "POST",
    body: JSON.stringify({ ref: refOf(post) }),
  });
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), json);
});
