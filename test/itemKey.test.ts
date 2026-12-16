import assert from "node:assert/strict";
import { test } from "node:test";
import { everyVersion, versionOf, sameItem } from "../app/web/itemKey.ts";
import type { ItemView } from "../src/views.ts";

test("an item's key is its version after what every version of it shares", () => {
  const item = { key: "brian/1/12" } as ItemView;
  assert.equal(everyVersion(item), "brian/1");
  assert.equal(versionOf(item), 12);
});

test("two refs name the same item in any version, or with none", () => {
  assert.equal(sameItem("a/post/1", "a/post/2"), true);
  assert.equal(sameItem("a/post", "a/post/2"), true);
  assert.equal(sameItem("a/post/1", "a/other/1"), false);
  assert.equal(sameItem("a/post/1", "b/post/1"), false);
});
