import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFeed } from "../src/feed.ts";
import { type Item, type NewItem, readItem, writeItem } from "../src/item.ts";
import { type Identity, newIdentity } from "../src/keys.ts";
import { encryptionOf } from "../src/seal.ts";
import { MAX_LINE, parseQuery, search, type Searched, type SearchOptions } from "../src/search.ts";
import type { GroupView, MessageView, MotionView, SearchResult, ThreadView } from "../src/views.ts";

const [me, brian, phil, stranger] = await Promise.all([newIdentity(), newIdentity(), newIdentity(), newIdentity()]);
const NAMES = new Map([
  [me.publicKey, "facetcounter-test"],
  [brian.publicKey, "brianKantor"],
  [phil.publicKey, "philLapsley"],
]);

const at = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString().replace(".000", "");

type Fields = Omit<NewItem, "body"> & { readonly text?: string };

/** An item as the user reads it. */
async function item(who: Identity, { text = "", ...fields }: Fields): Promise<Item> {
  const { raw } = await writeItem(who, { created: at(1), ...fields, body: new TextEncoder().encode(text) });
  return readItem(raw, undefined, await encryptionOf(me));
}

const message = (who: Identity, id: string, text: string, created = at(1), tags: string[] = []): MessageView => ({
  key: `${who.publicKey}/${id.repeat(32)}/1`,
  author: who.publicKey,
  mine: who === me,
  created,
  edited: false,
  text,
  tags,
});

const group = (...messages: MessageView[]): GroupView => ({
  id: "g1",
  people: [{ publicKey: phil.publicKey, name: "philLapsley", connection: true }],
  reading: true,
  messages,
  warnings: [],
});

const reading = (items: readonly Item[], ...groups: GroupView[]): Searched => ({
  threads: buildFeed(items, me.publicKey, NAMES).threads,
  groups,
  handle: "facetcounter-test",
});

/** Whether `typed` finds the one post there is. */
const finder = (post: Item) => {
  const all = reading([post]);
  return (typed: string) => search(all, typed).found === 1;
};

const lines = (results: readonly SearchResult[]) => results.map((r) => r.line);
const marked = ({ line, marks }: SearchResult) => marks.map(([start, end]) => line.slice(start, end));

test("what is typed is split into words, phrases and tags", () => {
  const word = (w: string) => ({ kind: "word", word: w });
  assert.deepEqual(parseQuery("  Prov   tin "), [word("prov"), word("tin")]);
  assert.deepEqual(parseQuery('tin "Proving, over" oat'), [
    word("tin"),
    { kind: "phrase", words: ["proving", "over"] },
    word("oat"),
  ]);
  assert.deepEqual(parseQuery('"proving over'), [{ kind: "phrase", words: ["proving", "over"] }]);
  assert.deepEqual(parseQuery("#Bread, #2026"), [
    { kind: "tag", tag: "bread" },
    { kind: "tag", tag: "2026" },
  ]);
  assert.deepEqual(parseQuery('"#bread"'), [{ kind: "phrase", words: ["bread"] }]);
  assert.deepEqual(parseQuery("facetcounter-test"), [word("facetcounter"), word("test")]);
  assert.deepEqual(parseQuery("- ... # #-- 👍 tin"), [word("tin")]);
  for (const nothing of ["", "  ", '"', '""', '"!"', "?!"]) assert.deepEqual(parseQuery(nothing), [], nothing);
});

test("each word has to match, by the start of a word", async () => {
  const finds = finder(await item(phil, { text: "Proving the dough overnight in a tin" }));
  for (const typed of ["prov", "proving", "tin prov", "OVER"]) assert.ok(finds(typed), typed);
  for (const typed of ["roving", "provings", "prov oat"]) assert.ok(!finds(typed), typed);
  assert.deepEqual(search(reading([await item(phil, { text: "Dough" })]), " ?"), { results: [], found: 0 });
});

test("a phrase matches its words together and in order", async () => {
  const finds = finder(await item(phil, { title: "Two loaves", text: "I was *proving*,\n\nover night. Then baking" }));
  for (const typed of ['"proving over"', '"was proving over nig"', '"proving over', '"two loa"']) {
    assert.ok(finds(typed), typed);
  }
  for (const typed of ['"over proving"', '"proving night"', '"prov over"', '"loaves I"']) {
    assert.ok(!finds(typed), typed);
  }
});

test("#bread matches the tag alone", async () => {
  const find = async (fields: Fields) => finder(await item(phil, fields))("#bread");
  assert.ok(await find({ text: "Hello", tags: ["oat", "bread"] }));
  assert.ok(!(await find({ text: "Hello", tags: ["breadmaking"] })));
  assert.ok(!(await find({ text: "bread" })));
});

test("#bread finds a message with the tag, and none that only has the word", () => {
  const all = reading(
    [],
    group(message(phil, "a", "more on #bread", at(1), ["bread"]), message(me, "b", "older #bread", at(2))),
  );
  assert.deepEqual(lines(search(all, "#bread").results), ["more on #bread"]);
  assert.deepEqual(lines(search(all, "more", { tag: "bread" }).results), ["more on #bread"]);
  assert.equal(search(all, "#bread", { public: true }).found, 0);
});

test("capitals and accents do not count, and words are found in text without spaces", async () => {
  const french = finder(await item(phil, { text: "Crème BRÛLÉE" }));
  for (const typed of ["creme", "CRÈME", "brûlée", "brulee", '"creme brul"']) assert.ok(french(typed), typed);
  assert.ok(finder(await item(phil, { text: "ΟΔΟΣ" }))("οδος"));
  const all = reading([await item(phil, { text: "東京でパンを作りました。" })]);
  assert.deepEqual(marked(search(all, "パン").results[0]!), ["パン"]);
  assert.equal(search(all, "ンを").found, 0);
});

test("a title, a tag and an author's name match, and an older version does not", async () => {
  const first = await item(phil, { title: "Rye", text: "Old words", tags: ["sourdough"] });
  const second = await item(phil, { id: first.key.id, version: 2, created: at(5), title: "Spelt", text: "New" });
  const by = (typed: string) => search(reading([first]), typed).found;
  assert.deepEqual([by("rye"), by("sourd"), by("phil"), by("rye phil sour old")], [1, 1, 1, 1]);
  const now = reading([first, second]);
  assert.deepEqual([search(now, "rye").found, search(now, "old").found], [0, 0]);
  const [found] = search(now, "spelt").results;
  assert.equal(found!.created, at(1), "the time of the first version");
  assert.ok(found!.key.endsWith("/2"));

  const { threads } = buildFeed([first], me.publicKey, new Map(), { connections: new Set([phil.publicKey]) });
  const [unnamed] = search({ threads, groups: [] }, phil.publicKey.slice(0, 8)).results;
  assert.equal(unnamed!.name, undefined);
});

test("each kind is found, and by, tag and public narrow", async () => {
  const post = await item(phil, { text: "Proving overnight", tags: ["bread"], created: at(1) });
  const reply = await item(brian, { text: "Proving helps", refs: [post.key], created: at(2) });
  const secret = await item(me, { text: "Proving in secret", readers: [], created: at(3) });
  const all = reading(
    [post, reply, secret],
    group(message(phil, "a", "Proving?", at(4)), message(me, "b", "Proving!", at(5))),
  );
  const found = (options: SearchOptions, typed = "prov") =>
    search(all, typed, options).results.map((r) => `${r.kind} ${r.name}${r.private ? " private" : ""}`);
  assert.deepEqual(found({}), [
    "message facetcounter-test private",
    "message philLapsley private",
    "post facetcounter-test private",
    "reply brianKantor",
    "post philLapsley",
  ]);
  assert.deepEqual(found({ kind: "post" }), ["post facetcounter-test private", "post philLapsley"]);
  assert.deepEqual(found({ kind: "reply" }), ["reply brianKantor"]);
  assert.equal(found({ kind: "message" }).length, 2);
  for (const kind of ["offer", "event", "photo"] as const) assert.deepEqual(found({ kind }), []);
  assert.deepEqual(found({ by: phil.publicKey }), ["message philLapsley private", "post philLapsley"]);
  assert.deepEqual(found({ tag: "bread" }), ["post philLapsley"]);
  assert.deepEqual(found({ public: true }), ["reply brianKantor", "post philLapsley"]);
  assert.deepEqual(found({ kind: "message" }, "facet"), ["message facetcounter-test private"]);
  assert.equal(search(all, "prov", { kind: "message" }).results[0]!.group, "g1");
});

test("a motion is found as a post by its question, and nothing by a ghost is found", async () => {
  const seen = (await item(phil, { text: "Proving" })).key;
  const { threads } = buildFeed([await item(stranger, { text: "Proving" })], me.publicKey, NAMES);
  assert.equal(threads[0]!.item!.ghost, true);
  assert.equal(search({ threads, groups: [] }, "prov").found, 0);

  const motion = { title: "What to bake", text: "Rye or spelt" } as MotionView;
  const { item: view } = buildFeed([await item(phil, { text: "ballot" })], me.publicKey, NAMES).threads[0]!;
  const thread: ThreadView = { item: view!, motion, replies: [], reactions: [] };
  const [found] = search({ threads: [thread], groups: [] }, "bake spelt").results;
  assert.deepEqual([found!.kind, found!.title, found!.line], ["post", "What to bake", "Rye or spelt"]);
  assert.equal(found!.author, seen.author);
});

test("a photo is found by its caption, what it shows, its tags and its author, and shows its caption", async () => {
  const picture = "ab".repeat(32) + ".png";
  const photo = async (alt: string, caption: string, day: number, tags: string[] = []) => {
    const { item: view } = buildFeed([await item(phil, { text: "x", created: at(day), tags })], me.publicKey, NAMES)
      .threads[0]!;
    const hearts = { emoji: "❤️", count: 0, mine: false, names: [], people: [] };
    return { item: view!, file: picture, alt, caption, hearts };
  };
  const photos = [await photo("Two loaves", "Out of the oven", 2, ["bread"]), await photo("A cold tin", "", 1)];
  const find = (typed: string, options?: SearchOptions) => search({ threads: [], photos, groups: [] }, typed, options);
  for (const typed of ["oven", '"out of"', "loav", '"two loaves"', "#bread", "oven loaves phil"]) {
    assert.deepEqual(lines(find(typed).results), ["Out of the oven"], typed);
  }
  assert.deepEqual(marked(find("oven loaves").results[0]!), ["oven"]);
  const [plain] = find("tin").results;
  assert.deepEqual([plain!.kind, plain!.line, marked(plain!)], ["photo", "A cold tin", ["tin"]]);
  assert.equal(find("phil", { kind: "photo" }).found, 2);
  assert.equal(find("phil", { kind: "post" }).found, 0);
  assert.equal(find(picture.slice(0, 8)).found, 0);
});

test("a private post that does not open is not searched", async () => {
  const { encryptKey } = await encryptionOf(brian);
  const readers = [{ publicKey: brian.publicKey, encryptKey }];
  const all = reading([await item(phil, { title: "Dinner", text: "Proving in secret", readers })]);
  for (const typed of ["prov", "dinner", "phil"]) assert.equal(search(all, typed).found, 0, typed);
});

test("the latest comes first, and at most 50 are given with a count of all", async () => {
  const items = await Promise.all(
    Array.from({ length: 60 }, async (_, i) => item(phil, { text: `Loaf ${i}`, created: at(((i * 7) % 60) + 1) })),
  );
  const { results, found } = search(reading(items), "loaf");
  assert.deepEqual([results.length, found], [50, 60]);
  assert.deepEqual(
    results.map((r) => r.created),
    Array.from({ length: 50 }, (_, i) => at(60 - i)),
  );
  const few = search(reading(items), "loaf", { limit: 8 });
  assert.deepEqual([lines(few.results), few.found], [lines(results.slice(0, 8)), 60]);
});

test("the line is what is around the first match, cut at words, with every match marked", async () => {
  const of = async (text: string, typed: string, title = "Bread") =>
    search(reading([await item(phil, { title, text })]), typed).results[0]!;
  const short = await of("Proving\n\n  the dough. Proved!", "prov dou");
  assert.equal(short.line, "Proving the dough. Proved!");
  assert.deepEqual(marked(short), ["Proving", "dough", "Proved"]);
  assert.deepEqual(marked(await of("Proving over night", '"proving over" prov')), ["Proving over"]);

  const filler = "some words here ".repeat(30);
  const middle = await of(`${filler}proving overnight ${filler}`, '"proving over"');
  assert.match(middle.line, /^…(some|words|here) .*proving overnight .*(some|words|here)…$/);
  assert.ok(middle.line.length <= MAX_LINE);
  assert.deepEqual(marked(middle), ["proving overnight"]);

  const end = await of(`${filler}proving`, "prov");
  assert.match(end.line, /^….* proving$/);
  assert.ok(end.line.length > MAX_LINE - 10 && end.line.length <= MAX_LINE);

  const start = await of(filler, "bread");
  assert.match(start.line, /^some words here .*(some|words|here)…$/);
  assert.ok(start.line.length <= MAX_LINE);
  assert.deepEqual(start.marks, []);

  const long = await of(`${"some words ".repeat(20)}prov${"𝒂".repeat(200)}`, "prov");
  assert.ok(long.line.length <= MAX_LINE && long.line.isWellFormed());
  assert.equal(marked(long).length, 1);
  assert.match(marked(long)[0]!, /^prov/);
  assert.equal((await of("", "bread")).line, "");
});
