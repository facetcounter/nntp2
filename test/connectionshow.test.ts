/** What `connection show` says about one connection: who follows whom since when, how well, and how often each answered. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { REACTION_TYPE } from "../src/item.ts";
import type { Identity } from "../src/keys.ts";
import { editOwnItem, writeOwnItem } from "../src/own/items.ts";
import { encryptionOf } from "../src/seal.ts";
import { connectionPull, connectionShow } from "../src/verbs/connection.ts";
import { bytes, follow, line, publish, push, run, three, write } from "./ghosthelpers.ts";

const keyOf = async (identity: Identity) => ({
  publicKey: identity.publicKey,
  encryptKey: (await encryptionOf(identity)).encryptKey,
});

test("connection show counts the answers each way, and says whether and since when they follow you", async () => {
  const { me, phil, brian, paths, pull } = await three();
  const show = () => run(connectionShow, paths, { name: "phil" });
  const theirs = await publish(phil, "A post of Phil's");
  const reply = await writeOwnItem(me.me, me.identity, { refs: [theirs.key], body: bytes("Yes") });
  await editOwnItem(me.me, me.identity, reply.id, { body: bytes("Yes, edited") });
  await writeOwnItem(me.me, me.identity, { type: REACTION_TYPE, refs: [theirs.key], body: bytes("👍") });
  const mine = await writeOwnItem(me.me, me.identity, { body: bytes("A post of mine") });
  const post = { ...mine, author: me.identity.publicKey };

  await write(phil, "A reply", undefined, { refs: [post] });
  await write(phil, "👍", undefined, { type: REACTION_TYPE, refs: [post] });
  await write(phil, "Private, to me", undefined, { refs: [post], readers: [await keyOf(me.identity)] });
  await write(phil, "Private, to Brian", undefined, { refs: [post], readers: [await keyOf(brian.identity)] });
  await write(phil, "To Phil's own post", theirs);
  const members = [phil, me].map((u) => ({ publicKey: u.identity.publicKey, location: u.url }));
  await write(phil, "A group message", undefined, { readers: [await keyOf(me.identity)], members });
  push(phil);
  await pull();

  const shown = await show();
  assert.equal(shown.connection.dir, "phil");
  assert.equal(shown.answered.count, 2, "a reply with two versions is one, and a reaction");
  assert.equal(shown.answers.count, 3, "a reply, a reaction and a private one that opened");
  assert.ok(shown.since !== undefined, "the line in a profile not published yet has a time");
  assert.deepEqual(shown.theirs, { follows: false });

  await follow(phil, "philLapsley", [line(brian), line(me, { trust: "4" })]);
  await pull();
  const followed = await show();
  assert.equal(followed.theirs?.follows, true);
  assert.equal(followed.theirs?.trust, 4);
  assert.ok(followed.theirs?.since !== undefined);

  // No network: the repository is gone, and what is on disk is still shown.
  fs.rmSync(phil.url, { recursive: true });
  assert.deepEqual((await show()).theirs, followed.theirs);
  fs.rmSync(path.join(paths.connectionsDir, "phil", phil.identity.publicKey, "profile.txt"));
  assert.equal((await show()).theirs, undefined, "their profile could not be read, so nobody knows");

  await assert.rejects(run(connectionShow, paths, { name: "nobody" }), /no connection called nobody/);
  await run(connectionPull, paths);
});
