import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRef, parseRef } from "../src/ref.ts";

const user = "a".repeat(64);
const id = "b".repeat(32);

test("a ref without a version means the latest", () => {
  assert.deepEqual(parseRef(`${user}/${id}`), { user, id });
});

test("a ref can point at one version", () => {
  assert.deepEqual(parseRef(`${user}/${id}/12`), { user, id, version: 12 });
});

test("formatRef is the inverse of parseRef", () => {
  for (const text of [`${user}/${id}`, `${user}/${id}/1`, `${user}/${id}/12`]) {
    const ref = parseRef(text);
    assert.ok(ref);
    assert.equal(formatRef(ref), text);
  }
});

test("malformed refs are rejected", () => {
  const bad = [
    "",
    user,
    `${user}/`,
    `${user}/${id}/`,
    `${user}/${id}/0`,
    `${user}/${id}/01`,
    `${user}/${id}/-1`,
    `${user}/${id}/1.5`,
    `${user}/${id}/1/2`,
    `${user}/${id}/99999999999999999999`,
    `${user.toUpperCase()}/${id}`,
    `${user.slice(1)}/${id}`,
    `${user}/${id}0`,
  ];
  for (const text of bad) {
    assert.equal(parseRef(text), undefined, JSON.stringify(text));
  }
});
