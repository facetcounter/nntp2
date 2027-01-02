/** Tags: what is one, how a body gets its own, and who sees them. See "Tags" in docs/format.md. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { type Item, type NewItem, REACTION_TYPE, readItem, writeItem } from "../src/item.ts";
import { newIdentity } from "../src/keys.ts";
import { editOwnItem, writeOwnItem, writeOwnPost } from "../src/own/items.ts";
import { formatRef, parseRef } from "../src/ref.ts";
import { encryptionOf } from "../src/seal.ts";
import { isTag, tagsIn, tagUse } from "../src/tags.ts";
import { TRUSTMARK_TYPE } from "../src/trustmark.ts";
import { postCreate } from "../src/verbs/post.ts";
import { replyCreate } from "../src/verbs/reply.ts";
import type { Paths } from "../src/verbs/verb.ts";
import { newUser, type NewUser, setUpUser, signedAt, tempDir } from "./helpers.ts";

const text = (s: string) => new TextEncoder().encode(s);
const NINE = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];

test("a tag is 1 to 64 lowercase letters, digits and hyphens", () => {
  for (const tag of ["bread", "a", "2026", "rye-bread", "-", "a".repeat(64)]) assert.ok(isTag(tag), tag);
  for (const tag of ["", "Bread", "#bread", "café", "a_b", "a b", "bread\n", "a".repeat(65)]) {
    assert.ok(!isTag(tag), JSON.stringify(tag));
  }
});

test("how much a tag is used is said in words, with one in the singular and no kind that has none", () => {
  const none = { threads: 0, photos: 0, offers: 0, events: 0, messages: 0 };
  assert.equal(tagUse({ ...none, threads: 2, photos: 1, people: 3 }), "2 threads, 1 photo, 3 people");
  assert.equal(tagUse({ ...none, offers: 1, events: 1, people: 1 }), "1 offer, 1 event, 1 person");
  assert.equal(
    tagUse({ threads: 1, photos: 2, offers: 3, events: 4, messages: 6, people: 5 }),
    "1 thread, 2 photos, 3 offers, 4 events, 6 messages, 5 people",
  );
});

test("the tags of a body are its #words, in the order they first occur", () => {
  const cases: Record<string, readonly string[]> = {
    "#bread": ["bread"],
    "Proving overnight #bread": ["bread"],
    "two\n#bread\tand\n\n#rye-2": ["bread", "rye-2"],
    "(#bread) (see #rye)": ["bread", "rye"],
    "#Bread. #rye, #oat; #spelt: #malt! #corn? #teff!?)": ["bread", "rye", "oat", "spelt", "malt", "corn", "teff"],
    "#sourdough #bread #sourdough": ["sourdough", "bread"],
    "#Bread #bread #BREAD": ["bread"],
    [NINE.map((name) => `#${name}`).join(" ")]: NINE.slice(0, 8),
    [`#a ${NINE.map((name) => `#${name}`).join(" ")}`]: NINE.slice(0, 8),
    [`#${"a".repeat(64)}`]: ["a".repeat(64)],
    "# Bread": [],
    "## #bread": ["bread"],
    "- #bread\n> #rye": ["bread", "rye"],
    "": [],
  };
  for (const [body, tags] of Object.entries(cases)) assert.deepEqual(tagsIn(body), tags, body);
});

test("what is no tag is not cut short to make one", () => {
  // The last starts with the sign for a kelvin, which is `k` as a small letter.
  const none = [
    "#123",
    "#café",
    "#a_b",
    "#-a",
    "##bread",
    "a#bread",
    '"#bread"',
    "*#bread*",
    "#",
    "#!",
    "#\u212aelvin",
  ];
  for (const body of [...none, `#${"a".repeat(65)}`, "https://example.org/#bread", "#bread/rye", "\\#bread"]) {
    assert.deepEqual(tagsIn(body), [], body);
  }
});

test("a tag is not looked for in code, or in the address of a link", () => {
  const none = [
    "```\n#bread\n```",
    "```sh\n# Bread\n#bread\n",
    "~~~\n```\n#bread\n~~~",
    "````\n```\n#bread\n````",
    "- a list\n  ```\n  #bread\n  ```",
    "1. ```\n   #bread\n   ```",
    "> ```\n> #bread\n> ```",
    "` #bread `",
    "`` a ` #bread ``",
    "`one\n#bread two`",
    "[x](#bread)",
    "[x]( #bread )",
    "![x](#bread)",
    '[x](https://example.org "about #bread now")',
    "[x](a(b) #bread)",
    "[x]: #bread",
    '[x]: #bread "Bread"',
  ];
  for (const body of none) {
    assert.deepEqual(tagsIn(body), [], body);
    assert.deepEqual(tagsIn(`#rye\n\n${body}`), ["rye"], `before ${body}`);
  }
  const after: Record<string, string> = {
    "a closed block": "```\n#rye\n```\n#bread",
    "a quote that ended, with its block": "> ```\n> #rye\n#bread",
    "a code span": "`#rye` #bread",
    "three backticks in a line, which are a span": "```#rye``` #bread",
    "a link": "[x](#rye) #bread",
    "a link in brackets": "(see [x](#rye) #bread)",
    "a backtick that nothing closes": "it`s #bread",
    "a backtick that another paragraph has too": "it`s #bread\n\nit`s",
    "a backtick that another list item has too": "- it`s #bread\n- it`s",
    "an escaped backtick": "\\`#rye #bread \\`",
    "a bracket that nothing closes": "[x](#rye_ #bread",
    "a footnote": "[^1]: #bread",
    "words that look like an address given apart": "[Topics]: rye #bread",
  };
  for (const [why, body] of Object.entries(after)) assert.deepEqual(tagsIn(body), ["bread"], why);
});

test("no text takes long to search", () => {
  const long = 64 * 1024;
  const started = performance.now();
  for (const part of [
    "`",
    "` ",
    "`a``b```c",
    "](",
    "](()",
    "#",
    "#a.",
    "#.",
    "\\",
    "[",
    "[x]: ",
    "> ",
    "- ",
    "```a`",
  ]) {
    tagsIn(part.repeat(long / part.length));
    tagsIn(`${part.repeat(long / part.length)}\n\`a\``);
  }
  assert.ok(performance.now() - started < 5_000, `${Math.round(performance.now() - started)} ms`);
});

const brian = await newIdentity();
const phil = await newIdentity();
const tester = await newIdentity();
const POST = { author: phil.publicKey, id: "c".repeat(32), version: 1 };

/** An item with exactly these headers, whoever would refuse to write it. */
const signed = (headers: readonly (readonly [string, string])[], body = "hi") =>
  signedAt(brian, 1, [["id", "a".repeat(32)], ["version", "1"], ["created", "2026-12-07T10:00:00Z"], ...headers], body);
const tagLines = (...tags: string[]) => tags.map((tag) => ["tag", tag] as const);

test("a reader ignores a tag that is malformed, repeated or a ninth, and the item is valid", async () => {
  const read = async (...tags: string[]) =>
    (await readItem(await signed([["type", "text/markdown"], ...tagLines(...tags)]))).tags;
  assert.deepEqual(await read(), []);
  assert.deepEqual(await read("bread", "Rye", "", "a_b", "#oat", "x".repeat(65), "2026", "bread"), ["bread", "2026"]);
  // What is ignored does not count.
  assert.deepEqual(await read("A", "a", ...NINE), NINE.slice(0, 8));
});

test("a reader ignores a tag on anything but a post or a reply in Markdown", async () => {
  const tags = async (headers: readonly (readonly [string, string])[], body?: string) =>
    (await readItem(await signed([...headers, ...tagLines("bread")], body))).tags;
  const ref = ["ref", formatRef(POST)] as const;
  assert.deepEqual(await tags([["type", "text/markdown"], ref]), ["bread"], "a reply");
  assert.deepEqual(await tags([["type", "text/markdown; charset=utf-8"]]), ["bread"]);
  assert.deepEqual(await tags([["type", REACTION_TYPE], ref], "🎉"), []);
  assert.deepEqual(await tags([["type", TRUSTMARK_TYPE], ref], "a".repeat(64)), []);
  assert.deepEqual(await tags([["type", "text/plain"]]), []);
});

test("a private post has its tags inside, and its file and those it is not for say nothing of them", async () => {
  const readers = [{ publicKey: phil.publicKey, encryptKey: (await encryptionOf(phil)).encryptKey }];
  const { raw } = await writeItem(brian, { body: text("At eight."), tags: ["sourdough"], readers });
  assert.ok(!Buffer.from(raw).includes("sourdough") && !Buffer.from(raw).includes("\ntag:"));
  assert.deepEqual((await readItem(raw, undefined, await encryptionOf(phil))).tags, ["sourdough"]);
  assert.deepEqual((await readItem(raw)).tags, []);
  assert.deepEqual((await readItem(raw, undefined, await encryptionOf(tester))).tags, []);
});

test("writeItem refuses a tag on what has none, and tags that readers would ignore", async () => {
  const body = text("hi");
  const refuses = (item: NewItem, why: RegExp) => assert.rejects(writeItem(brian, item), why);
  const tags = ["bread"];
  await refuses({ type: REACTION_TYPE, refs: [POST], body: text("🎉"), tags }, /only a post or a reply/);
  await refuses({ type: "text/plain", body, tags }, /only a post or a reply/);
  const readers = [{ publicKey: phil.publicKey, encryptKey: (await encryptionOf(phil)).encryptKey }];
  const members = [brian, phil].map(({ publicKey }) => ({ publicKey, location: "https://example.org/a.git" }));
  await refuses({ readers, members, body, tags, groupTitle: "hi" }, /only a post or a reply/);
  for (const bad of [["Bread"], ["a", "a"], NINE]) await refuses({ body, tags: bad }, /at most 8 tags/);
});

const itemOf = async (user: NewUser, ref: string): Promise<Item> =>
  readItem(
    new Uint8Array(fs.readFileSync(path.join(user.me, `${ref}.txt`))),
    undefined,
    await encryptionOf(user.identity),
  );

test("an edit of the text changes the tags, and an edit of the title keeps them", async () => {
  const user = await newUser("brianKantor");
  const tags = async (key: Parameters<typeof formatRef>[0]) => (await itemOf(user, formatRef(key))).tags;
  const edit = (id: string, body: string, title?: string) =>
    editOwnItem(user.me, user.identity, id, { body: text(body), ...(title === undefined ? {} : { title }) });

  const post = await writeOwnPost(user.me, user.identity, { title: "Night", text: "Proving #Bread, #rye" });
  assert.deepEqual(await tags(post), ["bread", "rye"]);
  assert.deepEqual(await tags(await edit(post.id, "Proving #Bread, #rye", "Morning")), ["bread", "rye"]);
  assert.deepEqual(await tags(await edit(post.id, "Baking #rye #oat")), ["rye", "oat"]);
  assert.deepEqual(await tags(await edit(post.id, "Baking")), []);

  const plain = await writeOwnItem(user.me, user.identity, { type: "text/plain", body: text("one") });
  assert.deepEqual(await tags(await edit(plain.id, "two #bread")), [], "another type gets none");
});

test("a reply has the tags of its own text, and none of the post it answers", async () => {
  const user = await setUpUser("brianKantor");
  const paths: Paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const { key: post } = await postCreate.run(paths, postCreate.input({ text: "Proving #bread" }));
  const reply = async (said: string) =>
    (await itemOf(user, (await replyCreate.run(paths, { ref: parseRef(post)!, text: said })).key)).tags;
  assert.deepEqual(await reply("How long?"), []);
  assert.deepEqual(await reply("Is it #sourdough?"), ["sourdough"]);
});

test("a private post is written with the tags of its text", async () => {
  const user = await setUpUser("brianKantor");
  const paths: Paths = { meDir: user.me, keyFile: user.keyFile, connectionsDir: tempDir("connections") };
  const { key } = await postCreate.run(paths, postCreate.input({ text: "A note #bread", private: true }));
  assert.deepEqual((await itemOf(user, key)).tags, ["bread"]);
});
