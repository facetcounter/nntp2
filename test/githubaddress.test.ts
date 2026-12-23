import assert from "node:assert/strict";
import { test } from "node:test";
import {
  gitAddress,
  gitHost,
  githubRepository,
  ownAddresses,
  publicAddress,
  readingAddress,
  readWho,
  sameAddress,
} from "../src/githubaddress.ts";

const HTTPS = "https://github.com/philLapsley/philLapsley-nntp2.git";
const SSH = "git@github.com:philLapsley/philLapsley-nntp2.git";
const WEB = "https://github.com/philLapsley/philLapsley-nntp2";

test("two addresses are the same when people read one repository at both", () => {
  const https = "https://github.com/philLapsley/philLapsley-nntp2.git";
  for (const same of [
    https,
    "git@github.com:philLapsley/philLapsley-nntp2.git",
    "ssh://git@github.com/PHILLAPSLEY/phillapsley-nntp2",
    "https://token@github.com/philLapsley/philLapsley-nntp2",
  ]) {
    assert.ok(sameAddress(https, same), same);
  }
  assert.ok(sameAddress("https://name:secret@example.com/a.git", "https://example.com/a.git"));
  for (const [a, b] of [
    [https, "https://github.com/philLapsley/other.git"],
    [https, "https://codeberg.org/philLapsley/philLapsley-nntp2.git"],
    ["https://example.com/a.git", "https://example.com/A.git"],
    // Nothing says where either is read over HTTPS.
    ["git@example.com:a.git", "git@example.com:b.git"],
  ] as const) {
    assert.ok(!sameAddress(a, b), `${a} ${b}`);
  }
});

test("every form of a repository's address names it, and only a web address is changed", () => {
  const web = [
    HTTPS,
    WEB,
    `${WEB}/`,
    `${WEB}/tree/main`,
    `${WEB}?tab=readme`,
    `${WEB}#top`,
    WEB.replace("https://", ""),
  ];
  for (const address of [...web, WEB.replace("https", "http"), WEB.replace("github", "www.github")]) {
    assert.deepEqual(githubRepository(address), { account: "philLapsley", name: "philLapsley-nntp2" }, address);
    assert.equal(gitAddress(address), HTTPS, address);
  }
  for (const address of [SSH, "ssh://git@github.com/philLapsley/philLapsley-nntp2.git"]) {
    assert.deepEqual(githubRepository(address), { account: "philLapsley", name: "philLapsley-nntp2" }, address);
    assert.equal(gitAddress(address), address);
  }
});

test("an address that is not a repository on GitHub names none, and stays as it is", () => {
  for (const address of [
    "https://gitlab.com/a/b.git",
    "https://github.com.example.com/a/b",
    "https://example.com/github.com/a/b",
    "https://github.com/philLapsley",
    "https://github.com/a/..",
    "https://github.com/a/.git",
    "git@github.com-work:a/b.git",
    "/srv/git/phil",
    "../phil",
    "",
  ]) {
    assert.equal(githubRepository(address), undefined, address);
    assert.equal(gitAddress(address), address);
  }
});

test("what someone types is an account, an address or neither", () => {
  for (const text of ["philLapsley", "@philLapsley", " philLapsley ", "https://github.com/philLapsley/"]) {
    assert.deepEqual(readWho(text), { account: "philLapsley" }, text);
  }
  for (const text of [WEB, "philLapsley/philLapsley-nntp2"]) assert.deepEqual(readWho(text), { location: HTTPS }, text);
  for (const text of [SSH, "/srv/git/phil", "https://gitlab.com/a/b.git"]) {
    assert.deepEqual(readWho(text), { location: text }, text);
  }
  for (const text of ["", " ", "phil lapsley", "phil.example", "-x", "x?y=z"])
    assert.equal(readWho(text), undefined, text);
});

test("the address to read someone at has no user name or password, but for the user name that SSH needs", () => {
  const other = "https://gitlab.com/a/b.git";
  for (const user of ["made-up-user", "made-up-user:made-up-password", ":made-up-password", "a:b@c"]) {
    assert.equal(readingAddress(HTTPS.replace("//", `//${user}@`)), HTTPS, user);
    assert.equal(readingAddress(`${WEB.replace("//", `//${user}@`)}/issues`), HTTPS, user);
    assert.equal(readingAddress(other.replace("//", `//${user}@`)), other, user);
    assert.deepEqual(readWho(` ${other.replace("//", `//${user}@`)} `), { location: other }, user);
  }
  assert.deepEqual(readWho("https://made-up-user@github.com/philLapsley"), { account: "philLapsley" });
  const ssh = "ssh://git@gitlab.com:22/a/b.git";
  assert.equal(readingAddress(ssh.replace("git@", "git:made-up-password@")), ssh);
  for (const address of [
    ssh,
    SSH,
    "git@gitlab.com:a/b.git",
    "https://gitlab.com/a/b@c",
    "/srv/a@b",
    "file:///srv/a@b",
  ]) {
    assert.equal(readingAddress(address), address);
  }
});

test("the address people read you at is the one over HTTPS, and has no user or password in it", () => {
  for (const address of [SSH, "ssh://git@github.com/philLapsley/philLapsley-nntp2.git", HTTPS, WEB, `${WEB}/issues`]) {
    assert.equal(publicAddress(address), HTTPS, address);
  }
  for (const user of ["philLapsley", "x-access-token:ghp_secret", "a:b@c"]) {
    assert.equal(publicAddress(HTTPS.replace("//", `//${user}@`)), HTTPS);
    assert.equal(publicAddress(`https://${user}@gitlab.com/a/b.git`), "https://gitlab.com/a/b.git");
  }
  for (const address of [
    "git@gitlab.com:a/b.git",
    "gitlab.com:a/b.git",
    "ssh://git@gitlab.com/a/b.git",
    "SSH://gitlab.com:22/a/b.git",
    "git+ssh://git@gitlab.com/a/b.git",
    "git@github.com-work:a/b.git",
  ]) {
    assert.equal(publicAddress(address), undefined, address);
  }
  for (const address of [
    "https://gitlab.com/a/b.git",
    "http://localhost:3000/a/b.git",
    "/srv/git/phil",
    "/srv/a:b",
    "../phil",
    "file:///srv/git/phil",
    "C:\\git\\phil",
    "C:/git/phil",
  ]) {
    assert.equal(publicAddress(address), address);
  }
});

test("your two addresses come from the one you give, or from both", () => {
  const other = "https://gitlab.com/a/b.git";
  const otherSsh = "git@gitlab.com:a/b.git";
  assert.deepEqual(ownAddresses(HTTPS), { location: HTTPS });
  assert.deepEqual(ownAddresses(WEB), { location: HTTPS }, "a page is not an address to push to");
  assert.deepEqual(ownAddresses(SSH), { location: HTTPS, push: SSH });
  assert.deepEqual(ownAddresses(HTTPS, SSH), { location: HTTPS, push: SSH });
  assert.deepEqual(ownAddresses(other, otherSsh), { location: other, push: otherSsh });
  assert.deepEqual(ownAddresses(other, other), { location: other });
  assert.throws(
    () => ownAddresses(otherSsh),
    /^Error: People read you over HTTPS\. Give that address, and this one as/,
  );

  const secret = "https://x-access-token:ghp_secret@github.com/a/b.git";
  for (const [given, push] of [[secret], [HTTPS, secret], ["ssh://git:ghp_secret@gitlab.com/a/b.git"]]) {
    assert.throws(
      () => ownAddresses(given!, push),
      (e) => e instanceof Error && /has a password in it/.test(e.message) && !e.message.includes("ghp_secret"),
    );
  }
});

test("the host of an address is the one git reaches, over HTTPS or SSH, and of nothing else", () => {
  const cases: [string, string | undefined][] = [
    ["https://codeberg.org/philLapsley/philLapsley-nntp2.git", "codeberg.org"],
    ["https://Codeberg.ORG/philLapsley/philLapsley-nntp2.git", "codeberg.org"],
    ["https://git.example.org:8443/phil/x.git", "git.example.org:8443"],
    ["git@codeberg.org:philLapsley/philLapsley-nntp2.git", "codeberg.org"],
    ["codeberg.org:philLapsley/philLapsley-nntp2.git", "codeberg.org"],
    ["ssh://git@codeberg.org/philLapsley/philLapsley-nntp2.git", "codeberg.org"],
    ["ssh://git@codeberg.org:2222/philLapsley/philLapsley-nntp2.git", "codeberg.org"],
    ["http://codeberg.org/philLapsley/philLapsley-nntp2.git", undefined],
    ["/srv/git/phil", undefined],
    ["files+https://example.org/phil/", undefined],
  ];
  for (const [address, host] of cases) assert.equal(gitHost(address), host, address);
});
