import assert from "node:assert/strict";
import { test } from "node:test";
import { ownAddresses, readingAddress, readWho, sameAddress } from "../src/githubaddress.ts";
import { BadAddress, filesAt, isStatic } from "../src/staticaddress.ts";

const GOOD = "files+https://pub.example.com/people/";

test("the address of a static host gives the HTTPS address of its files", () => {
  assert.equal(filesAt(GOOD), "https://pub.example.com/people/");
  assert.equal(filesAt("files+https://pub.example.com:8443/"), "https://pub.example.com:8443/");
  assert.equal(
    filesAt("files+https://pub.example.com/a@b/"),
    "https://pub.example.com/a@b/",
    "@ in a path is no sign-in",
  );
});

test("a git address is never taken for a static host's, or the other way round", () => {
  for (const git of [
    "https://github.com/philLapsley/philLapsley-nntp2.git",
    "https://pub.example.com/people/",
    "git@github.com:philLapsley/philLapsley-nntp2.git",
    "ssh://git@example.com/files+https/",
    "/home/phil/files+https/",
    "C:\\files",
  ]) {
    assert.equal(isStatic(git), false, git);
    assert.equal(filesAt(git), undefined, git);
  }
});

test("an address that is malformed is refused, and not given to git", () => {
  for (const bad of [
    "files+https://pub.example.com/people",
    "files+https://pub.example.com",
    "files+http://pub.example.com/",
    "files+ssh://pub.example.com/",
    "FILES+HTTPS://pub.example.com/",
    "files+https:pub.example.com/",
    "files+https:///",
    "files+https://phil@pub.example.com/",
    "files+https://phil:secret@pub.example.com/",
    "files+https://pub.example.com/?a=/",
    "files+https://pub.example.com/#/",
    "files+https://pub.example.com/a b/",
    "files+https://pub.example.com\\@example.org/",
  ]) {
    assert.equal(isStatic(bad), true, bad);
    assert.throws(() => filesAt(bad), BadAddress, bad);
  }
});

test("a static host's address is compared, read and refused beside those of git", () => {
  assert.equal(sameAddress(GOOD, "files+https://PUB.example.com/people/"), true);
  assert.equal(sameAddress(GOOD, "files+https://pub.example.com/others/"), false);
  assert.equal(sameAddress(GOOD, "https://pub.example.com/people/"), false);
  assert.equal(readingAddress("files+https://phil:secret@pub.example.com/people/"), GOOD);
  assert.deepEqual(readWho(GOOD), { location: GOOD });
  assert.deepEqual(ownAddresses(GOOD), { location: GOOD });
  assert.throws(() => ownAddresses(GOOD.slice(0, -1)), BadAddress);
  assert.throws(() => ownAddresses("https://example.com/phil.git", GOOD), /no address to push to/);
  assert.throws(() => ownAddresses(GOOD, "https://example.com/phil.git"), /no address to push to/);
});
