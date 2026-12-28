import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PAGES, readPlans } from "../scripts/site.ts";
import { CONTEXTS } from "../site/contexts.ts";
import { erase, filesOf, newMix, write } from "../site/mix.ts";
import { parsePlan, plain, planUrl, THEME_ORDER, THEMES } from "../site/roadmap.ts";
import { check, sign } from "../site/signing.ts";
import * as sim from "../site/sim.ts";
import { HANDLES, play, STEPS } from "../site/steps.ts";
import { VERBS } from "../site/verbs.ts";
import { newIdentity } from "../src/keys.ts";
import { VERBS as BUILT } from "../src/verbs/index.ts";
import type { ThreadView } from "../src/views.ts";

const [ME, BRIAN, PHIL] = HANDLES;
const START = Date.parse("2026-12-09T12:00:00Z");
const siteDir = path.resolve(import.meta.dirname, "../site");

/** The step with this title, as a count of steps to play. */
function after(title: string): number {
  const at = STEPS.findIndex((step) => step.title === title);
  assert.notEqual(at, -1, `no step called ${title}`);
  return at + 1;
}

/** One line for each thread and reply, indented, to compare a whole feed at once. */
function outline(threads: readonly ThreadView[], depth = 0): string[] {
  return threads.flatMap((t) => {
    const who = t.item?.name ?? t.missing?.name ?? "?";
    const what = t.item === undefined ? "(not here)" : `${t.item.text}${t.item.edited ? " (edited)" : ""}`;
    const version = t.toVersion === undefined ? "" : ` (to version ${t.toVersion})`;
    const reactions = t.reactions.map((r) => ` ${r.emoji}${r.count}`).join("");
    return [`${"  ".repeat(depth)}${who}: ${what}${version}${reactions}`, ...outline(t.replies, depth + 1)];
  });
}

test("the guide plays the walkthrough, and each person sees what it says", async () => {
  const identities = await sim.newIdentities(HANDLES);
  const feed = async (title: string, handle: string) =>
    outline((await sim.viewOf(await play(identities, after(title), START), handle)).feed.threads);
  const first = "Is anyone out there? This is my first post.";

  assert.deepEqual(await feed("Three people, three key pairs", PHIL), []);

  assert.deepEqual(await feed("Phil writes a post", PHIL), [`philLapsley: ${first}`]);
  let world = await play(identities, after("Phil writes a post"), START);
  assert.equal((await sim.viewOf(world, PHIL)).unpublished, 1);
  assert.match(world.last!.text, /^sig: [0-9a-f]{128}\nnntp2: 1\nauthor: /);

  world = await play(identities, after("Phil publishes"), START);
  assert.equal((await sim.viewOf(world, PHIL)).unpublished, 0);
  assert.deepEqual((await sim.viewOf(world, BRIAN)).feed.threads, [], "nobody pulls from Phil yet");

  assert.deepEqual(await feed("Brian adds Phil as a connection", BRIAN), [`philLapsley: ${first}`]);

  assert.deepEqual(await feed("Brian replies and reacts", BRIAN), [
    `philLapsley: ${first} 👍1`,
    "  brianKantor: I am. Welcome!",
  ]);
  assert.deepEqual(
    await feed("Brian replies and reacts", PHIL),
    [`philLapsley: ${first}`],
    "Phil does not pull from Brian",
  );

  assert.deepEqual(await feed("Phil adds Brian", PHIL), [`philLapsley: ${first} 👍1`, "  brianKantor: I am. Welcome!"]);

  assert.deepEqual(await feed("facetcounter-test adds Brian, and not Phil", ME), [], "Phil is a ghost");

  assert.deepEqual(await feed("facetcounter-test adds Phil", ME), [`phil: ${first} 👍1`, "  brian: I am. Welcome!"]);

  const edited = await feed("Phil edits the post", BRIAN);
  assert.match(edited[0]!, /^philLapsley: .*now I know that someone is\. \(edited\) 👍1$/);
  assert.equal(edited[1], "  brianKantor: I am. Welcome! (to version 1)");

  for (const handle of HANDLES) {
    const removed = await feed("Phil removes the post", handle);
    assert.match(removed[0]!, /^(phil|philLapsley): \(not here\) 👍1$/, handle);
    assert.match(removed[1]!, /^ {2}(brian|brianKantor): I am\. Welcome!$/, handle);
  }
});

test("the same identities play the same people each time", async () => {
  const identities = await sim.newIdentities(HANDLES);
  const a = await play(identities, 1, START);
  const b = await play(identities, STEPS.length, START);
  assert.deepEqual(
    a.people.map((p) => p.identity.publicKey),
    b.people.map((p) => p.identity.publicKey),
  );
  const view = await sim.viewOf(b, ME);
  assert.deepEqual(view.connections, ["brian", "phil"]);
  assert.equal(view.unpublished, 0);
});

test("a file changed after it was signed is left out of the feed", async () => {
  const identities = await sim.newIdentities(HANDLES);
  const world = await play(identities, after("Brian adds Phil as a connection"), START);
  const brian = sim.person(world, BRIAN);
  const copy = brian.copies.get(sim.person(world, PHIL).identity.publicKey)!;
  for (const [file, raw] of copy) {
    if (file.endsWith("/profile.txt")) continue;
    const text = new TextDecoder().decode(raw).replace("first post", "last post");
    copy.set(file, new TextEncoder().encode(text));
  }
  assert.deepEqual((await sim.viewOf(world, BRIAN)).feed.threads, []);
});

test("every step explains itself with a context that the cryptography page has", () => {
  const ids = new Set(CONTEXTS.map((c) => c.id));
  assert.equal(ids.size, CONTEXTS.length, "each context has its own id");
  for (const step of STEPS) assert.ok(ids.has(step.context), `${step.title}: no context ${step.context}`);
  for (const verb of VERBS) {
    if (verb.context !== undefined) assert.ok(ids.has(verb.context), `${verb.name}: no context ${verb.context}`);
  }
});

const fileLines = async (world: sim.World, handle: string) =>
  (await filesOf(world, handle)).map((f) => (f.replyTo === undefined ? f.text : `${f.text} -> ${f.replyTo}`));

test("the entry page's reader combines the folders it pulls, and only those", async () => {
  const world = await newMix(await sim.newIdentities(HANDLES), START);
  const feed = async (pulling: string[]) => outline((await sim.feedFrom(world, ME, pulling)).threads);

  assert.deepEqual(await feed([BRIAN, PHIL]), [
    "facetcounter-test: Hello from my own folder.",
    "  philLapsley: Hello back, from mine.",
    "brianKantor: Lunch on Friday?",
    "  facetcounter-test: I'll be there.",
    "philLapsley: Is anyone out there?",
    "  brianKantor: I am. Welcome!",
  ]);
  assert.ok(!(await feed([BRIAN])).some((line) => line.includes("philLapsley")));

  assert.deepEqual(await fileLines(world, ME), ["Hello from my own folder.", "I'll be there. -> brianKantor"]);
  assert.deepEqual(await fileLines(world, BRIAN), ["Lunch on Friday?", "I am. Welcome! -> philLapsley"]);
  assert.deepEqual(await fileLines(world, PHIL), [
    "Is anyone out there?",
    "Hello back, from mine. -> facetcounter-test",
  ]);
});

test("adding and deleting a file on the entry page changes the owner's folder alone", async () => {
  const world = await newMix(await sim.newIdentities(HANDLES), START);
  const others = async () => [await fileLines(world, BRIAN), await fileLines(world, PHIL)];
  const before = await others();
  const first = (await filesOf(world, ME))[0]!;

  await write(world, ME, "A new file.");
  erase(world, ME, first.id);

  assert.deepEqual(await others(), before);
  assert.deepEqual(await fileLines(world, ME), ["I'll be there. -> brianKantor", "A new file."]);
  const feed = outline((await sim.feedFrom(world, ME, [BRIAN, PHIL])).threads);
  assert.ok(feed.includes("facetcounter-test: A new file."));
  const gone = feed.indexOf("facetcounter-test: (not here)");
  assert.notEqual(gone, -1, "a placeholder stands for the deleted post");
  assert.equal(feed[gone + 1], "  philLapsley: Hello back, from mine.", "Phil's reply is Phil's file, and stays");
});

test("a reply on the entry page is a file in its author's folder, and shows under what it answers", async () => {
  const world = await newMix(await sim.newIdentities(HANDLES), START);
  const before = await fileLines(world, BRIAN);
  const post = (await filesOf(world, BRIAN))[0]!;

  await write(world, PHIL, "Me too.", post.key);

  assert.deepEqual(await fileLines(world, BRIAN), before);
  assert.equal((await fileLines(world, PHIL)).at(-1), "Me too. -> brianKantor");
  const feed = outline((await sim.feedFrom(world, ME, [BRIAN, PHIL])).threads);
  const top = feed.indexOf("brianKantor: Lunch on Friday?");
  assert.deepEqual(feed.slice(top + 1, top + 3), ["  facetcounter-test: I'll be there.", "  philLapsley: Me too."]);
});

test("a copy of a signed file checks with the signed words and with no others", async () => {
  const [me, other] = await Promise.all([newIdentity(), newIdentity()]);
  for (const words of ["Lunch on Friday?", "", "Two\n\nparagraphs"]) {
    const signed = await sign(me, words);
    assert.equal(await check(signed, words), true, words);
    assert.equal(await check(signed, `${words}!`), false, words);
  }
  const signed = await sign(me, "Lunch on Friday?");
  const forged = { ...signed, head: signed.head.replace(me.publicKey, other.publicKey) };
  assert.notEqual(forged.head, signed.head);
  assert.equal(await check(forged, "Lunch on Friday?"), false, "another key cannot claim it");
});

test("the verbs page names every verb there is, and says which of them change something", () => {
  const named = (verbs: readonly { name: string; changes: boolean }[]) =>
    verbs.map((v) => `${v.name} ${v.changes ? "changes" : "reads"}`);
  assert.deepEqual(named(VERBS), named(BUILT.map((v) => ({ name: `${v.thing} ${v.action}`, changes: v.changes }))));
});

test("a plan becomes an entry of the roadmap", () => {
  const text = [
    "# Ranked choice",
    "",
    "After: group-votes, private-posts",
    "",
    "Priority: low.",
    "",
    "In a [group vote](group-votes.md), a member can **rank** the options with",
    "`--rank`, and the result is worked out in rounds.",
    "",
    "## Open questions",
    "",
    "1. Which counting rule.",
  ].join("\n");
  assert.deepEqual(parsePlan("ranked-choice", "todo", text), {
    name: "ranked-choice",
    state: "todo",
    title: "Ranked choice",
    summary: "In a group vote, a member can rank the options with `--rank`, and the result is worked out in rounds.",
    after: ["group-votes", "private-posts"],
    low: true,
    theme: "Groups and community",
  });
});

test("a ready plan's summary is the paragraph under Goal, and an unlisted plan goes under the hood", () => {
  const plan = parsePlan(
    "something-new",
    "ready",
    "# Something new\n\n## Goal\n\nA user can do it.\n\n## Design\n\nHow.\n",
  );
  assert.equal(plan.summary, "A user can do it.");
  assert.deepEqual(plan.after, []);
  assert.equal(plan.low, false);
  assert.equal(plan.theme, "Under the hood");
  assert.equal(
    planUrl("https://example.com/r", plan),
    "https://example.com/r/blob/main/docs/plans/ready/something-new.md",
  );
  assert.equal(plain("See [the\nformat](../docs/format.md)  now"), "See the format now");
});

test("every plan in docs/plans/ has a title and a summary, and the site names only plans that exist", () => {
  const plans = readPlans();
  const names = new Set(plans.map((p) => p.name));
  assert.equal(names.size, plans.length, "a plan's name is in one folder only");
  for (const plan of plans) {
    assert.notEqual(plan.title, plan.name, `${plan.name} has no title`);
    assert.ok(plan.summary.length > 20, `${plan.name} has no first paragraph`);
    assert.ok(THEME_ORDER.includes(plan.theme), `${plan.name}: no heading ${plan.theme}`);
    for (const other of plan.after) assert.ok(names.has(other), `${plan.name} waits for ${other}, which is not a plan`);
  }
  for (const name of Object.keys(THEMES)) assert.ok(names.has(name), `THEMES lists ${name}, which is not a plan`);
  for (const context of CONTEXTS) {
    if (context.plan !== undefined) assert.ok(names.has(context.plan), `no plan ${context.plan}`);
  }
  for (const page of PAGES) {
    const html = fs.readFileSync(path.join(siteDir, page), "utf8");
    for (const [, name] of html.matchAll(/data-plan="([^"]*)"/g)) {
      assert.ok(names.has(name!), `${page} names ${name}, which is not a plan`);
    }
  }
});

test("the pages link to each other and load nothing from another site", () => {
  // Two pages are not in the menu. The roadmap links to the one on groups, and the signs about keys to the other.
  const inMenu = PAGES.filter((page) => page !== "groups.html" && page !== "what-happened.html");
  assert.ok(fs.readFileSync(path.join(siteDir, "roadmap.html"), "utf8").includes('href="./groups.html"'));
  assert.ok(fs.readFileSync(path.join(siteDir, "cryptography.html"), "utf8").includes('href="./what-happened.html"'));
  for (const page of PAGES) {
    const html = fs.readFileSync(path.join(siteDir, page), "utf8");
    for (const other of inMenu) assert.ok(html.includes(`href="./${other}`), `${page} does not link to ${other}`);
    for (const [, address] of html.matchAll(/(?:src|<link[^>]*href)="([^"]*)"/g)) {
      assert.ok(address!.startsWith("./"), `${page} loads ${address}`);
    }
  }
});

test("each cell of a table on the hosting page names its column, for a narrow screen", () => {
  const html = fs.readFileSync(path.join(siteDir, "hosting.html"), "utf8");
  const tables = [...html.matchAll(/<table[^]*?<\/table>/g)].map(([table]) => table);
  assert.equal(tables.length, 3);
  for (const table of tables) {
    const columns = [...table.matchAll(/<th role="columnheader" scope="col">([^<]*)<\/th>/g)].map(([, name]) => name);
    const rows = [...table.matchAll(/<tr role="row">[^]*?<\/tr>/g)].map(([row]) => row).slice(1);
    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.match(
        row,
        /<th role="rowheader" scope="row">\s*<a\s+href="https:/,
        "a host links to its own page, and other git hosts to the README",
      );
      const labels = [...row.matchAll(/<td role="cell" data-label="([^"]*)"/g)].map(([, name]) => name);
      assert.deepEqual(labels, columns.slice(1));
      assert.equal(row.match(/<td/g)?.length, labels.length);
    }
  }
});
