/** A code for a place: written and read back, and what is refused with no part of it in the message. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BadCode,
  codeRefused,
  type PlaceCode,
  readPlaceCode,
  sharedPlaceNote,
  writePlaceCode,
} from "../src/placecode.ts";

const ALONE: PlaceCode = {
  address: "files+https://phils.s3.eu-west-1.amazonaws.com/guests/0123456789abcdef/",
  endpoint: "https://s3.eu-west-1.amazonaws.com",
  region: "eu-west-1",
  bucket: "phils",
  prefix: "guests/0123456789abcdef/",
  keyId: "Recognise-Me-id",
  secret: "Recognise-Me/secret+1",
};
const PLACE: PlaceCode = {
  ...ALONE,
  by: `connection: key=${"a".repeat(64)} type=pull location=https://github.com/philLapsley/nntp2.git handle=philLapsley`,
};
const raw = (value: unknown) => `nntp2-place-1.${Buffer.from(JSON.stringify(value)).toString("base64url")}`;

test("a code is read back the same, with and without the one who shares", () => {
  for (const place of [PLACE, ALONE, { ...ALONE, prefix: "ü/" }]) {
    const code = writePlaceCode(place);
    assert.match(code, /^nntp2-place-1\.[A-Za-z0-9_-]+$/);
    assert.deepEqual(readPlaceCode(` ${code}\n`), place);
  }
});

test("each kind of wrong code is refused, says which, and repeats none of it", () => {
  const good = writePlaceCode(PLACE);
  for (const [code, message] of [
    ["Recognise-Me", /no code for a place/],
    [good.replace("place-1", "place-2"), /another version/],
    [good.replace("place-1.", "place-"), /damaged/],
    [good.slice(0, -9), /damaged/],
    [`${good}=`, /damaged/],
    [`nntp2-place-1.${"A".repeat(4096)}`, /longer than 4096/],
    [raw(["Recognise-Me"]), /damaged/],
    [raw(null), /damaged/],
    [raw({ ...PLACE, "Recognise-Me": "x" }), /something in it/],
    [raw({ ...PLACE, secret: undefined }), /no "secret"/],
    [raw({ ...PLACE, keyId: 7 }), /"keyId"/],
    [raw({ ...PLACE, secret: "Recognise Me" }), /"secret"/],
    [raw({ ...PLACE, address: "https://recognise-me.example/" }), /"address"/],
    [raw({ ...PLACE, address: "files+https://recognise-me.example" }), /"address"/],
    [raw({ ...PLACE, address: "files+https://recognise-me.example/\u001b/" }), /"address"/],
    [raw({ ...PLACE, endpoint: "http://localhost:9000" }), /"endpoint"/],
    [raw({ ...PLACE, endpoint: "https://recognise-me.example/x" }), /"endpoint"/],
    [raw({ ...PLACE, region: "recognise me" }), /"region"/],
    [raw({ ...PLACE, bucket: "../recognise-me" }), /"bucket"/],
    [raw({ ...PLACE, prefix: "../recognise-me/" }), /"prefix"/],
    [raw({ ...PLACE, by: "connection: key=recognise-me" }), /"by"/],
    [raw({ ...PLACE, by: `${PLACE.by}\nrecognise-me` }), /"by"/],
  ] as const) {
    assert.throws(
      () => readPlaceCode(code),
      (e: Error) => {
        assert.ok(e instanceof BadCode, String(e));
        assert.match(e.message, message);
        assert.doesNotMatch(`${e.message} ${String(e.cause)}`, /recognise.?me/i);
        return true;
      },
    );
  }
});

test("no code is written that could not be read", () => {
  assert.throws(() => writePlaceCode({ ...PLACE, bucket: "a b" }), BadCode);
  assert.throws(() => writePlaceCode({ ...PLACE, prefix: `${"x".repeat(4000)}/` }), /longer than 4096/);
});

test("whoever shares is named, or is someone", () => {
  assert.match(sharedPlaceNote(PLACE.by!), /^A place that philLapsley shares\. They pay for it/);
  assert.match(sharedPlaceNote(""), /^A place that someone shares\./);
  assert.match(
    codeRefused(PLACE.by!),
    /^philLapsley's place no longer takes your code\. Ask them for a new one, or move/,
  );
  assert.match(codeRefused(""), /^Someone's place/);
});
