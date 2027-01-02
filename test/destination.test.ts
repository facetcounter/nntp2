/** Where the user publishes: how it is described, and testing it. Nothing reaches a real host. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { destinationOf } from "../src/destination.ts";
import { ownStatus } from "../src/own/repository.ts";
import { identityCreate, identitySet } from "../src/verbs/identity.ts";
import { repositoryInit, repositoryPublish, repositoryTest } from "../src/verbs/repository.ts";
import type { Paths } from "../src/verbs/verb.ts";
import type { Troubleshooting } from "../src/views.ts";
import { git, type NewUser, newUser, setUpUser, tempDir } from "./helpers.ts";

const HTTPS = "https://github.com/philLapsley/philLapsley-nntp2.git";
const SSH = "git@github.com:philLapsley/philLapsley-nntp2.git";

test("GitHub is described over HTTPS, over SSH and with a token, always read at the same address", () => {
  const github = { name: "GitHub", readAt: HTTPS };
  const web = "git push over HTTPS, to github.com/philLapsley/philLapsley-nntp2.git";
  const ssh = "git push over SSH, to github.com:philLapsley/philLapsley-nntp2.git";
  const git = "the sign-in that git has on this computer";
  assert.deepEqual(destinationOf({ location: HTTPS }, new Set()), {
    ...github,
    publishesWith: web,
    signIn: "git",
    signsInWith: git,
  });
  for (const addresses of [{ location: HTTPS, push: SSH }, { location: SSH }]) {
    assert.deepEqual(destinationOf(addresses, new Set()), {
      ...github,
      publishesWith: ssh,
      signIn: "ssh",
      signsInWith: "an SSH key",
    });
    const { signsInWith, publishesWith } = destinationOf(addresses, new Set(["github.com"]));
    assert.equal(signsInWith, "the token in .env");
    assert.match(publishesWith, /^git push over HTTPS/, "git uses a token over HTTPS only");
  }
});

test("another host has its own name, and the token is never for it", () => {
  const location = "https://gitlab.com/phil/x.git";
  assert.deepEqual(destinationOf({ location }, new Set(["github.com"])), {
    name: "gitlab.com",
    readAt: location,
    publishesWith: "git push over HTTPS, to gitlab.com/phil/x.git",
    signIn: "git",
    signsInWith: "the sign-in that git has on this computer",
  });
  const two = destinationOf({ location, push: "ssh://git@gitlab.com:22/phil/x.git" }, new Set(["github.com"]));
  assert.deepEqual([two.name, two.readAt, two.signIn], ["gitlab.com", location, "ssh"]);
  assert.equal(two.publishesWith, "git push over SSH, to gitlab.com:22/phil/x.git");
  assert.equal(destinationOf({ location: "git@gitlab.com:phil/x.git" }, new Set()).readAt, undefined);
});

test("another host with a token of its own signs in with it over HTTPS, also for an SSH address", () => {
  const location = "https://codeberg.org/philLapsley/philLapsley-nntp2.git";
  for (const push of [undefined, "ssh://git@codeberg.org/philLapsley/philLapsley-nntp2.git"]) {
    const one = destinationOf({ location, ...(push === undefined ? {} : { push }) }, new Set(["codeberg.org"]));
    assert.deepEqual(
      [one.name, one.readAt, one.signIn, one.signsInWith],
      ["codeberg.org", location, "token", "the token in .env"],
    );
    assert.match(one.publishesWith, /^git push over HTTPS, to /);
  }
  assert.equal(destinationOf({ location }, new Set(["evilcodeberg.org", "github.com"])).signIn, "git");
});

test("no user name and no password is in the description, whatever was typed into git's settings", async () => {
  const user = await newUser("philLapsley");
  for (const host of ["github.com", "gitlab.com"]) {
    for (const protocol of ["https", "ssh"]) {
      const typed = `${protocol}://made-up-user:made-up-password@${host}/phil/x.git`;
      git(user.me, "remote", "set-url", "origin", typed);
      git(user.me, "remote", "set-url", "--push", "origin", typed);
      const { destination } = await ownStatus(user.me, user.keyFile);
      assert.ok(destination);
      assert.doesNotMatch(JSON.stringify(destination), /made-up/);
    }
  }
});

const pathsOf = ({ me, keyFile }: NewUser): Paths => ({ meDir: me, keyFile, connectionsDir: tempDir("connections") });
const tested = async (paths: Paths) => repositoryTest.run(paths, repositoryTest.input({}));
const results = ({ checks }: Troubleshooting) => checks.map((c) => [c.name, c.result]);
const READ = "Anyone can read it";
const WRITE = "You can publish to it";
const NEWER = "Nothing there is newer";
const WAITS = "Not everything is published";
const FINE = [READ, WRITE, NEWER].map((name) => [name, "ok"]);
const branches = (url: string) => git(url, "for-each-ref", "--format=%(refname)").trim();

test("a place that works passes every check and gets no new branch, and a commit not pushed is a note", async () => {
  const user = await setUpUser("philLapsley");
  const was = branches(user.url);
  const found = await tested(pathsOf(user));
  assert.deepEqual([found.location, results(found)], [user.url, FINE]);
  assert.equal(branches(user.url), was);

  git(user.me, "commit", "-q", "--allow-empty", "-m", "not pushed");
  const waits = await tested(pathsOf(user));
  assert.deepEqual(results(waits), [...FINE, [WAITS, "note"]]);
  assert.equal(waits.checks[3]!.detail, "1 commit not sent.");
});

test("it works at each step of setting up, before anything is committed", async () => {
  const meDir = path.join(tempDir("ws"), "me");
  const paths = { meDir, keyFile: path.join(meDir, "identity.key"), connectionsDir: tempDir("connections") };
  await assert.rejects(tested(paths), /there is no content repository/);
  const url = tempDir("remote");
  git(url, "init", "-q", "--bare", "-b", "main");
  await repositoryInit.run(paths, { location: url });
  assert.deepEqual(results(await tested(paths)), FINE);
  await identityCreate.run(paths, undefined);
  await identitySet.run(paths, { handle: "philLapsley" });
  assert.deepEqual(results(await tested(paths)), [...FINE, [WAITS, "note"]]);
  assert.equal(git(meDir, "for-each-ref"), "", "there is still no commit");
  assert.equal(branches(url), "");
  await repositoryPublish.run(paths, { confirm: true, only: "profile" });
  assert.deepEqual(results(await tested(paths)), FINE);
});

test("each address that is wrong fails its own check", async () => {
  const user = await setUpUser("philLapsley");
  const gone = path.join(tempDir("nothing"), "gone");
  git(user.me, "remote", "set-url", "--push", "origin", gone);
  const push = await tested(pathsOf(user));
  assert.deepEqual(results(push), [FINE[0], [WRITE, "problem"], FINE[2]]);
  assert.match(push.checks[1]!.fix!, /Check that the address you push to is right.*git remote get-url --push origin/);

  git(user.me, "remote", "set-url", "origin", gone);
  git(user.me, "remote", "set-url", "--push", "origin", user.url);
  const read = await tested(pathsOf(user));
  assert.deepEqual(results(read), [[READ, "problem"], FINE[1]], "what is newer there cannot be told");
  assert.match(read.checks[0]!.fix!, /while signed out/);
});

test("a commit from another computer is a note in the last check, also when it was fetched", async () => {
  const user = await setUpUser("philLapsley");
  const other = path.join(tempDir("other"), "me");
  git(user.me, "clone", "-q", user.url, other);
  git(other, "commit", "-q", "--allow-empty", "-m", "elsewhere");
  git(other, "push", "-q");
  const newer = [FINE[0], FINE[1], [NEWER, "note"]];
  assert.deepEqual(results(await tested(pathsOf(user))), newer);
  git(user.me, "fetch", "-q");
  const fetched = await tested(pathsOf(user));
  assert.deepEqual(results(fetched), newer);
  assert.match(fetched.checks[2]!.detail, /The next publish from this one gets that first\./);
  assert.equal(fetched.checks[2]!.fix, undefined);
});

test("an SSH address alone cannot be read by anyone, and no address at all is refused", async () => {
  const user = await setUpUser("philLapsley");
  git(user.me, "remote", "set-url", "origin", "ssh://git:made-up-password@localhost:1/x.git");
  const found = await tested(pathsOf(user));
  assert.deepEqual(results(found), [
    [READ, "problem"],
    [WRITE, "problem"],
  ]);
  assert.match(found.checks[0]!.fix!, /git remote set-url origin <the HTTPS address>/);
  assert.doesNotMatch(JSON.stringify(found), /made-up/);
  git(user.me, "remote", "remove", "origin");
  await assert.rejects(tested(pathsOf(user)), /has no origin/);
  assert.ok(fs.existsSync(user.keyFile));
});

test("a web server with SFTP is described with sftp, the user and the host, and an SSH key signs in", () => {
  const target = {
    kind: "sftp",
    host: "ssh.example.com",
    port: 22,
    user: "brianKantor",
    folder: "example.com/nntp2",
  } as const;
  assert.deepEqual(destinationOf({ location: "files+https://example.com/nntp2/" }, new Set(["github.com"]), target), {
    name: "example.com",
    readAt: "files+https://example.com/nntp2/",
    publishesWith: "sftp, as brianKantor, to example.com/nntp2 on ssh.example.com",
    signIn: "ssh",
    signsInWith: "an SSH key",
  });
});

test("a bucket of the user's own can be shared at Amazon and Backblaze alone, and one that is shared with them nowhere", () => {
  const at = (endpoint: string, more: { sharedBy?: string } = {}) => {
    const target = { kind: "s3", endpoint, region: "eu-west-1", bucket: "phils", prefix: "", signIn: "S3", publicRead: false, ...more } as const; // prettier-ignore
    return destinationOf({ location: "files+https://phils.example.com/" }, new Set(), target).shareable;
  };
  assert.deepEqual(at("https://s3.eu-west-1.amazonaws.com"), { host: "aws", bucket: "phils", region: "eu-west-1" });
  assert.equal(at("https://s3.us-west-004.backblazeb2.com")?.host, "backblaze");
  assert.equal(at("https://s3.eu-west-1.amazonaws.com", { sharedBy: "" }), undefined);
  assert.equal(at("https://x.r2.cloudflarestorage.com"), undefined);
  assert.equal(at("https://amazonaws.com.example.com"), undefined);
});
