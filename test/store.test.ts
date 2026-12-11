import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readItem } from "../src/item.ts";
import { editOwnItem, removeOwnVersion, writeOwnItem } from "../src/store.ts";
import { newUser } from "./helpers.ts";

const text = (s: string) => new TextEncoder().encode(s);

test("an edit of a reply keeps its type and refs, and keeps version 1", async () => {
  const user = await newUser("brianKantor");
  const to = { author: "a".repeat(64), id: "b".repeat(32), version: 3 };
  const first = await writeOwnItem(user.me, user.identity, { type: "text/plain", refs: [to], body: text("one") });
  const second = await editOwnItem(user.me, user.identity, first.id, { body: text("two") });
  assert.equal(second.version, 2);
  const dir = path.join(user.me, user.identity.publicKey, first.id);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["1.txt", "2.txt"]);
  const item = await readItem(new Uint8Array(fs.readFileSync(path.join(dir, "2.txt"))), second);
  assert.equal(item.type, "text/plain");
  assert.deepEqual(item.refs, [to]);
  assert.equal(new TextDecoder().decode(item.body), "two");
});

test("removing the last version removes the content's directory", async () => {
  const user = await newUser("brianKantor");
  const key = await writeOwnItem(user.me, user.identity, { body: text("only") });
  assert.equal(await removeOwnVersion(user.me, user.identity.publicKey, key.id, 2), false, "no version 2");
  assert.equal(await removeOwnVersion(user.me, user.identity.publicKey, key.id, 1), true);
  assert.equal(fs.existsSync(path.join(user.me, user.identity.publicKey, key.id)), false);
  await assert.rejects(editOwnItem(user.me, user.identity, key.id, { body: text("x") }), /no content/);
});
