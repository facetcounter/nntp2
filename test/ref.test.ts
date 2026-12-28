import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRef, parseRef } from "../src/ref.ts";

const author = "a".repeat(64);
const id = "b".repeat(32);

test("a ref without a version means the latest", () => {
  assert.deepEqual(parseRef(`${author}/${id}`), { author, id });
});

test("a ref can point at one version", () => {
  assert.deepEqual(parseRef(`${author}/${id}/12`), { author, id, version: 12 });
});

test("formatRef is the inverse of parseRef", () => {
  for (const text of [`${author}/${id}`, `${author}/${id}/1`, `${author}/${id}/12`]) {
    const ref = parseRef(text);
    assert.ok(ref);
    assert.equal(formatRef(ref), text);
  }
});

test("malformed refs are rejected", () => {
  const bad = [
    "",
    author,
    `${author}/`,
    `${author}/${id}/`,
    `${author}/${id}/0`,
    `${author}/${id}/01`,
    `${author}/${id}/-1`,
    `${author}/${id}/1.5`,
    `${author}/${id}/1/2`,
    `${author}/${id}/99999999999999999999`,
    `${author.toUpperCase()}/${id}`,
    `${author.slice(1)}/${id}`,
    // The key of a sealed text rests on a public key being exactly 64 characters. See `postKey` in src/seal.ts.
    `0${author}/${id}/1`,
    `00${author}/${id}/1`,
    `${author}/${id}0`,
  ];
  for (const text of bad) {
    assert.equal(parseRef(text), undefined, JSON.stringify(text));
  }
});
