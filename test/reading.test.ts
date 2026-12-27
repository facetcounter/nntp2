/** Reading content repositories with no sign-in, finding people on GitHub, and testing what is wrong. Nothing reaches GitHub. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { connect, findConnections, profileAt, refreshConnections } from "../src/connections.ts";
import { anonymousEnv, clone, fetchMain, ORIGIN_MAIN, quietEnv, readProblem } from "../src/git.ts";
import { readOwnProfile } from "../src/own/profile.ts";
import { FORMAT } from "../src/signed.ts";
import { troubleshoot } from "../src/troubleshoot.ts";
import type { Troubleshooting } from "../src/views.ts";
import { connectionCreate, connectionFind, connectionPull, connectionTroubleshoot } from "../src/verbs/connection.ts";
import { Refused } from "../src/verbs/verb.ts";
import {
  codeFrom,
  git,
  notOnWindows,
  publishedUser,
  publishProfile,
  type RemoteUser,
  serveGit,
  signedAt,
  tempDir,
  setUpUser,
} from "./helpers.ts";

const HTTPS = "https://github.com/philLapsley/philLapsley-nntp2.git";
const SSH = "git@github.com:philLapsley/philLapsley-nntp2.git";
const NO_SIGN_IN = /^This repository asks for a sign-in\. Content repositories must be public\.$/;

/** `value` as it is written in a gitconfig, where a `\` begins an escape. */
const inConfig = (value: string) => JSON.stringify(value);
/** A program in a gitconfig. Git runs it with sh, which takes a `\` for an escape too, and Windows takes `/`. */
const programInConfig = (file: string) => inConfig(file.replaceAll(path.sep, "/"));

/** Changes the environment until the test ends. Undefined takes a variable out. */
function setEnv(t: TestContext, set: Readonly<Record<string, string | undefined>>): void {
  const put = (values: Readonly<Record<string, string | undefined>>) => {
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  const before = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  put(set);
  t.after(() => put(before));
}

/** The address that git would use. */
const asked = (env: NodeJS.ProcessEnv, location: string) =>
  spawnSync("git", ["ls-remote", "--get-url", location], { env, encoding: "utf8" }).stdout.trim();

test("an address is read over HTTPS on GitHub and as it is written elsewhere, whatever rules the user has", () => {
  const home = tempDir("home");
  // People who use SSH often have git turn every HTTPS address into an SSH one, and the other way around.
  fs.writeFileSync(
    path.join(home, ".gitconfig"),
    '[url "git@github.com:"]\n insteadOf = https://github.com/\n[url "https://github.com/"]\n insteadOf = git@github.com:\n' +
      '[url "git@gitlab.com:"]\n insteadOf = https://gitlab.com/\n',
  );
  const env = {
    PATH: process.env["PATH"],
    HOME: home,
    GIT_CONFIG_NOSYSTEM: "1",
    NNTP2_GITHUB_TOKEN: "secret",
    NNTP2_HOST_TOKENS: "gitlab.com=secret",
  };
  for (const location of [HTTPS, SSH, SSH.replace("git@github.com:", "ssh://git@github.com/")]) {
    assert.equal(asked(anonymousEnv(location, env), location), HTTPS);
  }
  for (const location of ["git@gitlab.com:a/b.git", "https://gitlab.com/a/b.git", "/srv/git/phil"]) {
    assert.equal(asked(anonymousEnv(location, env), location), location);
  }
  for (const location of [HTTPS, "https://gitlab.com/a/b.git"]) {
    // Without PATH, which can have any word in it, such as the name of the folder that this runs in.
    const given = { ...anonymousEnv(location, env), PATH: "" };
    assert.doesNotMatch(JSON.stringify(given), /secret|NNTP2_(GITHUB|HOST)_TOKEN/);
  }
  assert.equal(env.NNTP2_GITHUB_TOKEN, "secret", "a push still has it");
});

test("a repository that asks for a sign-in fails at once, and no helper or program is asked", async (t) => {
  let requests = 0;
  const server = http.createServer((_, res) => {
    requests++;
    res.writeHead(401, { "www-authenticate": 'Basic realm="x"' }).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const dir = tempDir("ask");
  const log = path.join(dir, "log");
  const ask = path.join(dir, "ask");
  fs.writeFileSync(ask, `#!/bin/sh\necho "$1" >> '${log}'\necho username=typed\necho password=typed\n`, {
    mode: 0o755,
  });
  const config = path.join(dir, "gitconfig");
  fs.writeFileSync(
    config,
    `[core]\n askPass = ${programInConfig(ask)}\n[credential]\n helper = ${programInConfig(ask)}\n[credential "${host}"]\n helper = ${programInConfig(ask)}\n`,
  );
  setEnv(t, { GIT_ASKPASS: ask, SSH_ASKPASS: ask, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1" });

  const location = `${host}/philLapsley-nntp2.git`;
  assert.match((await readProblem(location))!, NO_SIGN_IN);
  await assert.rejects(clone(location, path.join(dir, "copy")), { message: NO_SIGN_IN });
  await assert.rejects(profileAt(location), /asks for a sign-in/);
  assert.ok(requests > 0);
  assert.equal(fs.existsSync(log), false, "nothing was asked");

  for (const env of [quietEnv(), anonymousEnv(HTTPS), anonymousEnv(location)]) {
    assert.deepEqual(
      [env["GIT_TERMINAL_PROMPT"], env["GIT_ASKPASS"], env["SSH_ASKPASS"], env["GCM_INTERACTIVE"]],
      ["0", "", "", "never"],
    );
  }
  assert.match(quietEnv({})["GIT_SSH_COMMAND"]!, /BatchMode=yes/);
});

test("the user's own SSH command is kept, and is told never to ask", () => {
  const config = path.join(tempDir("config"), "gitconfig");
  const ssh = "C:/Windows/System32/OpenSSH/ssh.exe";
  fs.writeFileSync(config, `[core]\n sshCommand = ${ssh}\n`);
  const env = { PATH: process.env["PATH"], GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1" };
  assert.ok(quietEnv(env)["GIT_SSH_COMMAND"]!.startsWith(`${ssh} -o BatchMode=yes `));
  assert.ok(anonymousEnv("git@gitlab.com:a/b.git", env)["GIT_SSH_COMMAND"]!.startsWith(`${ssh} -o BatchMode=yes `));
  assert.equal(quietEnv({ ...env, GIT_SSH_COMMAND: "mine" })["GIT_SSH_COMMAND"], "mine");
});

/** Why a test that needs `computer` is skipped on Windows. */
const STAND_IN_GITHUB =
  "the stand-in for GitHub is bash scripts, and git on Windows does not run its program for HTTPS";

/**
 * A computer on which `https://github.com/` is a directory of bare
 * repositories, with stand-ins for `gh` and `ssh` first on the path, a helper
 * that signs in, and a token. `calls` has a line for each stand-in that ran.
 */
function computer(t: TestContext) {
  const github = tempDir("github");
  const bin = tempDir("bin");
  const log = path.join(bin, "log");
  fs.writeFileSync(log, "");
  const script = (dir: string, name: string, body: string) => {
    fs.rmSync(path.join(dir, name), { force: true });
    fs.writeFileSync(path.join(dir, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  };
  // Git's own programs, but for the one that speaks HTTPS. Windows runs no such
  // stand-in, and may not allow the links, so a test that runs there uses `web` alone.
  const windows = process.platform === "win32";
  const programs = tempDir("programs");
  const real = spawnSync("git", ["--exec-path"], { encoding: "utf8" }).stdout.trim();
  for (const name of windows ? [] : fs.readdirSync(real))
    fs.symlinkSync(path.join(real, name), path.join(programs, name));
  // Git gives it the address, then says what it wants on standard input.
  script(
    programs,
    "git-remote-https",
    `echo "https $2 token=$NNTP2_GITHUB_TOKEN$NNTP2_HOST_TOKENS$NNTP2_HOST_TOKEN_0" >> '${log}'
     while read -r line; do
       case "$line" in
         capabilities) printf 'connect\\n\\n' ;;
         "connect git-upload-pack")
           repository='${github}'/"\${2#https://github.com/}"
           # What git says when GitHub answers 401, as it does for a repository that is not there.
           [ -e "$repository" ] || { echo "fatal: could not read Username for 'https://github.com': terminal prompts disabled" >&2; exit 128; }
           echo
           exec git upload-pack "$repository" ;;
       esac
     done`,
  );
  for (const name of ["gh", "ssh", "helper"]) script(bin, name, `echo "${name} $*" >> '${log}'; exit 1`);
  const config = path.join(bin, "gitconfig");
  fs.writeFileSync(config, `[credential]\n helper = ${programInConfig(path.join(bin, "helper"))}\n`);
  setEnv(t, {
    PATH: `${bin}${path.delimiter}${process.env["PATH"]}`,
    ...(windows ? {} : { GIT_EXEC_PATH: programs }),
    GIT_SSH_COMMAND: undefined,
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_NOSYSTEM: "1",
    NNTP2_GITHUB_TOKEN: "ghp_secret",
    NNTP2_HOST_TOKENS: "codeberg.org=cb_secret",
  });
  const web = t.mock.method(globalThis, "fetch", () => Promise.reject(new TypeError("fetch failed")));
  return {
    web,
    calls: () =>
      fs
        .readFileSync(log, "utf8")
        .split("\n")
        .filter((l) => l !== ""),
    /** Puts `user` on this GitHub as one of `philLapsley`'s repositories. */
    host: (user: Pick<RemoteUser, "url">, name: string) => {
      fs.mkdirSync(path.join(github, "philLapsley"), { recursive: true });
      fs.symlinkSync(user.url, path.join(github, "philLapsley", `${name}.git`));
    },
    /** Has GitHub's API list these repositories, or say that there is no such account. */
    list: (...names: string[]) =>
      web.mock.mockImplementation(((url: string) =>
        Promise.resolve(
          url.includes("users/nobody/")
            ? new Response("", { status: 404 })
            : Response.json(names.map((name) => ({ full_name: `philLapsley/${name}` }))),
        )) as unknown as typeof fetch),
  };
}

async function me() {
  const user = await setUpUser("brianKantor");
  const own = async () => (await readOwnProfile(user.me, user.identity.publicKey))!;
  return { ...user, own, dir: tempDir("connections") };
}

test(
  "an SSH address on GitHub is found, copied and fetched with no sign-in, and is recorded as given",
  notOnWindows(STAND_IN_GITHUB),
  async (t) => {
    const phil = await publishedUser("philLapsley");
    const { me: meDir, identity, own, dir } = await me();
    const { host, calls } = computer(t);
    host(phil, "philLapsley-nntp2");

    const { found } = await findConnections(await own(), SSH);
    assert.equal(found[0]!.publicKey, phil.identity.publicKey);
    const added = await connect(meDir, identity, dir, { location: SSH });
    assert.deepEqual([added.connection.location, added.warnings], [SSH, []]);
    await publishProfile(phil, "philLapsley", "New");
    const { connections } = await refreshConnections(dir, (await own()).connections);
    assert.deepEqual([connections[0]!.unreachable, connections[0]!.warnings], [undefined, []]);
    assert.equal(connections[0]!.profile?.bio, "New");
    assert.equal((await own()).connections[0]!.location, SSH);

    assert.ok(calls().length >= 3);
    // No token, and neither gh, ssh nor the helper.
    assert.deepEqual(new Set(calls()), new Set([`https ${HTTPS} token=`]));
  },
);

test("looking for a new version of nntp2 does not use the token", notOnWindows(STAND_IN_GITHUB), async (t) => {
  const code = codeFrom((dir) => fs.writeFileSync(path.join(dir, "main.ts"), "one"));
  const { host, calls } = computer(t);
  host(code, "nntp2");
  const address = "https://github.com/philLapsley/nntp2.git";
  git(code.root, "remote", "set-url", "origin", address);
  const commit = code.push("The next version", { "main.ts": "two" });
  await fetchMain(code.root);
  assert.equal(git(code.root, "rev-parse", ORIGIN_MAIN).trim(), commit);
  assert.deepEqual(new Set(calls()), new Set([`https ${address} token=`]));
});

test(
  "an SSH address on another host is tried as it is written, and with no key",
  notOnWindows(STAND_IN_GITHUB),
  async (t) => {
    const { calls } = computer(t);
    assert.notEqual(await readProblem("git@gitlab.com:philLapsley/philLapsley-nntp2.git"), undefined);
    assert.match(calls().at(-1)!, /^ssh .*-o PreferredAuthentications=none .*git@gitlab\.com/);

    const bin = tempDir("bin");
    const refuse = path.join(bin, "refuse");
    fs.writeFileSync(refuse, '#!/bin/sh\necho "git@gitlab.com: Permission denied (publickey)." >&2\nexit 255\n', {
      mode: 0o755,
    });
    setEnv(t, { GIT_SSH_COMMAND: refuse, GIT_SSH_VARIANT: "ssh" });
    assert.match((await readProblem("git@gitlab.com:philLapsley/philLapsley-nntp2.git"))!, NO_SIGN_IN);
  },
);

test("a connection that cannot be reached any more keeps its copy", async () => {
  const phil = await publishedUser("philLapsley");
  const { me: meDir, identity, own, dir } = await me();
  await connect(meDir, identity, dir, { location: phil.url });
  fs.renameSync(phil.url, `${phil.url}-gone`);
  const { connections } = await refreshConnections(dir, (await own()).connections);
  assert.deepEqual([connections[0]!.unreachable, connections[0]!.cloned], [true, true]);
  assert.equal(connections[0]!.profile?.handle, "philLapsley");
});

test("a rule of the user's own for addresses gives a connection no warning", async (t) => {
  const phil = await publishedUser("philLapsley");
  const { me: meDir, identity, dir } = await me();
  const config = path.join(tempDir("config"), "gitconfig");
  fs.writeFileSync(config, `[url "/elsewhere/"]\n insteadOf = ${inConfig(path.dirname(phil.url) + path.sep)}\n`);
  setEnv(t, { GIT_CONFIG_GLOBAL: config });
  assert.deepEqual((await connect(meDir, identity, dir, { location: phil.url })).warnings, []);
});

test("the profile at an address is read and checked, on the branch if it is there", async () => {
  const phil = await publishedUser("philLapsley");
  assert.equal((await profileAt(phil.url)).publicKey, phil.identity.publicKey);
  spawnSync("git", ["-C", phil.work, "checkout", "-q", "-b", "try"]);
  await publishProfile(phil, "philOnTry");
  spawnSync("git", ["-C", phil.work, "push", "-q", "origin", "try"]);
  assert.equal((await profileAt(phil.url, "try")).handle, "philOnTry");
  assert.equal((await profileAt(phil.url, "other")).handle, "philLapsley");

  const file = path.join(phil.work, phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("philOnTry", "forged"));
  spawnSync("git", ["-C", phil.work, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "forge"]);
  spawnSync("git", ["-C", phil.work, "push", "-q", "origin", "try"]);
  await assert.rejects(profileAt(phil.url, "try"), /no profile yet/, "one that fails its check is not there");
  await assert.rejects(profileAt(path.join(phil.url, "gone")), /could not read/);
});

test(
  "an account gives each repository named as content, with whose it is and why one cannot be added",
  notOnWindows(STAND_IN_GITHUB),
  async (t) => {
    const phil = await publishedUser("philLapsley");
    const { own, identity, me: meDir, dir } = await me();
    const { host, list, web, calls } = computer(t);
    host(phil, "philLapsley-nntp2");
    const { publicKey } = phil.identity;
    list("website", "philLapsley-nntp2", "nntp2", "gone-nntp2");

    const { account, found } = await findConnections(await own(), "@philLapsley");
    assert.equal(account, "philLapsley");
    assert.equal(web.mock.callCount(), 1);
    const [url, options] = web.mock.calls[0]!.arguments as unknown as [string, { headers: Record<string, string> }];
    assert.match(url, /^https:\/\/api\.github\.com\/users\/philLapsley\/repos/);
    assert.deepEqual(Object.keys(options.headers).sort(), ["accept", "user-agent"], "there is no sign-in");
    assert.ok(!calls().some((c) => c.startsWith("gh")));
    assert.deepEqual(found[0], { location: HTTPS, publicKey, handle: "philLapsley" });
    assert.deepEqual([found.length, found[1]!.publicKey], [2, undefined]);
    assert.match(found[1]!.problem!, /could not read.*asks for a sign-in/);

    list();
    assert.deepEqual(await findConnections(await own(), "philLapsley"), { account: "philLapsley", found: [] });
    await assert.rejects(findConnections(await own(), "nobody"), /no account called nobody/);
    await assert.rejects(findConnections(await own(), "two words"), /give a GitHub username/);

    await connect(meDir, identity, dir, { location: HTTPS });
    const again = await findConnections(await own(), HTTPS);
    assert.equal(again.account, undefined);
    assert.match(again.found[0]!.problem!, /already have a connection/);
  },
);

test("an account is read page after page", async (t) => {
  const { own } = await me();
  const { web } = computer(t);
  let pages = 0;
  web.mock.mockImplementation(() => {
    const full = Array.from({ length: 100 }, (_, i) => ({ full_name: `philLapsley/r${i}` }));
    return Promise.resolve(Response.json(++pages === 1 ? full : [{ full_name: "philLapsley/x-nntp2" }, {}]));
  });
  const { found } = await findConnections(await own(), "philLapsley");
  assert.deepEqual([pages, found.length], [2, 1]);
});

test("of an account with many content repositories, only the first twelve are read", async (t) => {
  const { own } = await me();
  const { list } = computer(t);
  const names = Array.from({ length: 13 }, (_, i) => `r${i}-nntp2`);
  list(...names);
  const { found } = await findConnections(await own(), "philLapsley");
  assert.deepEqual(
    found.map((f) => f.location),
    names.slice(0, 12).map((name) => `https://github.com/philLapsley/${name}.git`),
  );
});

test("when GitHub refuses a lookup, it says why, when to try again and that an address works, and gh is not asked", async (t) => {
  const phil = await publishedUser("philLapsley");
  const { me: meDir, keyFile, dir } = await me();
  const { web, calls } = computer(t);
  const paths = { meDir, keyFile, connectionsDir: dir };
  const find = (who = "philLapsley") => connectionFind.run(paths, { who });
  const refuses = (status: number, headers: Record<string, string> = {}, body = "") =>
    web.mock.mockImplementation(() => Promise.resolve(new Response(body, { status, headers })));
  const says = (again: string) =>
    assert.rejects(
      find(),
      (e) =>
        e instanceof Refused &&
        e.message ===
          `GitHub has answered as many lookups by account name as it will for now from this network. ${again} The address of their repository works at once: give that instead.`,
    );
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-02T15:04:00Z") });
  const reset = (time: string) => ({ "x-ratelimit-reset": String(Date.parse(time) / 1000) });
  const none = { "x-ratelimit-remaining": "0" };
  for (const status of [403, 429]) {
    refuses(status, { ...none, ...reset("2026-01-02T15:15:30Z") });
    await says("Try again in 12 minutes.");
  }
  for (const time of ["2026-01-02T15:04:20Z", "2026-01-02T15:03:00Z"]) {
    refuses(403, { ...none, ...reset(time) });
    await says("Try again in 1 minute.");
  }
  // The limit on many questions in a short time, while some of the hour's remain.
  const remain = { "x-ratelimit-remaining": "31", ...reset("2026-01-02T15:50:00Z") };
  refuses(403, { ...remain, "retry-after": "120" });
  await says("Try again in 2 minutes.");
  refuses(403, remain, '{"message":"You have exceeded a secondary rate limit."}');
  await says("Try again later.");
  for (const headers of [none, { ...none, "x-ratelimit-reset": "soon" }]) {
    refuses(403, headers);
    await says("Try again later.");
  }

  const asked = web.mock.callCount();
  assert.equal((await find(phil.url)).found[0]!.handle, "philLapsley");
  assert.equal(web.mock.callCount(), asked, "an address does not ask GitHub's API");

  for (const status of [403, 500]) {
    refuses(status, remain, '{"message":"Forbidden"}');
    await assert.rejects(
      find(),
      (e) => e instanceof Refused && e.message === `GitHub answered with the error ${status}.`,
    );
  }
  web.mock.mockImplementation(() => Promise.reject(new TypeError("fetch failed")));
  await assert.rejects(find(), /could not reach api\.github\.com/);
  assert.deepEqual(
    calls().filter((c) => c.startsWith("gh")),
    [],
  );
});

test("an alias that is their handle is not recorded, and a web address becomes the repository's", async () => {
  const phil = await publishedUser("philLapsley");
  const { me: meDir, identity, own, dir } = await me();
  await connect(meDir, identity, dir, { location: phil.url, alias: "philLapsley" });
  assert.equal((await own()).connections[0]!.alias, undefined);
  const { location } = connectionCreate.input({ location: "github.com/philLapsley/philLapsley-nntp2/issues" });
  assert.equal(location, HTTPS);
});

test("no verb that reads takes a way to sign in", () => {
  for (const given of [
    () => connectionFind.input({ who: "x", git: "cli" }),
    () => connectionPull.input({ git: "https" }),
  ]) {
    assert.throws(given, (e) => e instanceof Refused && /"git" is not a field/.test(e.message));
  }
  assert.throws(() => connectionCreate.input({ location: "x", git: "cli" }), /"git" is not a field/);
});

/** Each test's result, by its name. */
const results = ({ checks }: Troubleshooting) => Object.fromEntries(checks.map((c) => [c.name, c.result]));

test(
  "troubleshooting tests what reading needs, and nothing about a sign-in",
  notOnWindows(STAND_IN_GITHUB),
  async (t) => {
    const phil = await publishedUser("philLapsley");
    const { me: meDir, identity, own, dir, keyFile } = await me();
    const { host, web, calls } = computer(t);
    host(phil, "philLapsley-nntp2");
    const all = {
      "Git is installed": "ok",
      "GitHub can be reached": "note",
      "The address can be read without a sign-in": "ok",
      "The repository has their profile": "ok",
      "The copy on this computer is sound": "ok",
    };
    assert.deepEqual(results(await troubleshoot(dir, SSH)), all, "git reached it, so its API does not matter");
    web.mock.mockImplementation(() => Promise.resolve(Response.json({})));
    assert.deepEqual(results(await troubleshoot(dir, SSH)), { ...all, "GitHub can be reached": "ok" });

    const missing = await troubleshoot(dir, "https://github.com/philLapsley/gone-nntp2.git");
    assert.deepEqual(results(missing), {
      "Git is installed": "ok",
      "GitHub can be reached": "ok",
      "The address can be read without a sign-in": "problem",
      "The copy on this computer is sound": "ok",
    });
    const [problem] = missing.checks.filter((c) => c.result === "problem");
    assert.match(problem!.detail, NO_SIGN_IN);
    assert.match(problem!.fix!, /^Open the address in a browser while signed out\..*must be public: ask its owner\.$/);
    web.mock.mockImplementation(() => Promise.reject(new TypeError("fetch failed")));
    const offline = await troubleshoot(dir, "https://github.com/philLapsley/gone-nntp2.git");
    assert.equal(results(offline)["GitHub can be reached"], "problem");
    assert.ok(calls().every((c) => c.startsWith("https ") && c.endsWith(" token=")));

    // A git that was stopped, in the copy of someone found by name.
    await connect(meDir, identity, dir, { location: SSH });
    fs.writeFileSync(path.join(dir, "philLapsley", ".git", "index.lock"), "");
    const paths = { meDir, keyFile, connectionsDir: dir };
    const stopped = await connectionTroubleshoot.run(paths, { who: "PHILLAPSLEY" });
    assert.equal(stopped.location, SSH);
    assert.equal(results(stopped)["The copy on this computer is sound"], "problem");
    await assert.rejects(connectionTroubleshoot.run(paths, { who: "nobody" }), /no connection called nobody/);

    // Someone else's profile where theirs was.
    const [connection] = (await own()).connections;
    const other = await troubleshoot(dir, SSH, { connection: { ...connection!, publicKey: "a".repeat(64) } });
    assert.equal(results(other)["The repository has their profile"], "problem");
  },
);

test("GitHub is not tested for an address that is not on it", async () => {
  const phil = await publishedUser("philLapsley");
  const dir = tempDir("connections");
  assert.deepEqual(results(await troubleshoot(dir, phil.url)), {
    "Git is installed": "ok",
    "The address can be read without a sign-in": "ok",
    "The repository has their profile": "ok",
    "The copy on this computer is sound": "ok",
  });
  const gone = await troubleshoot(dir, path.join(phil.url, "gone"));
  assert.match(gone.checks[1]!.fix!, /^Open the address/);
});

test("troubleshooting a profile in a newer format says to update nntp2, and not to ask its owner", async () => {
  const phil = await publishedUser("philLapsley");
  const file = path.join(phil.work, phil.identity.publicKey, "profile.txt");
  fs.writeFileSync(file, await signedAt(phil.identity, FORMAT + 1, [["handle", "philLapsley"]], ""));
  git(phil.work, "commit", "-qam", "newer");
  git(phil.work, "push", "-q", "origin", "main");
  const { checks } = await troubleshoot(tempDir("connections"), phil.url);
  const check = checks.find((c) => c.name === "The repository has their profile")!;
  assert.equal(check.result, "problem");
  assert.match(check.fix!, /^Update nntp2/);
  assert.doesNotMatch(check.fix!, /owner/);
});

test("troubleshooting makes no connections directory, and says when one cannot be made", async () => {
  const phil = await publishedUser("philLapsley");
  const parent = tempDir("parent");
  const copy = async (dir: string) => (await troubleshoot(dir, phil.url)).checks.at(-1)!;
  assert.equal((await copy(path.join(parent, "a", "connections"))).result, "ok");
  assert.deepEqual(fs.readdirSync(parent), []);

  const file = path.join(parent, "file");
  fs.writeFileSync(file, "");
  for (const dir of [file, path.join(file, "connections")]) {
    const check = await copy(dir);
    assert.equal(check.result, "problem", dir);
    assert.ok(check.fix!.includes(dir));
  }
});

test("a user name and a password in the address of a connection are taken out before it is used", async (t) => {
  const phil = await publishedUser("philLapsley");
  const { me: meDir, identity, keyFile, dir } = await me();
  const server = http.createServer((req, res) => serveGit(phil.url, req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const location = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const given = location.replace("//", "//made-up-user:made-up-password@");
  const paths = { meDir, keyFile, connectionsDir: dir };

  const { found } = await connectionFind.run(paths, connectionFind.input({ who: given }));
  assert.deepEqual([found[0]!.location, found[0]!.publicKey], [location, phil.identity.publicKey]);
  const tested = await connectionTroubleshoot.run(paths, connectionTroubleshoot.input({ who: given }));
  assert.equal(tested.location, location);
  await assert.rejects(
    async () => connectionCreate.run(paths, connectionCreate.input({ location: `${given}gone` })),
    (e) => e instanceof Refused && /could not copy/.test(e.message) && !e.message.includes("made-up"),
  );

  const { connections } = await connectionCreate.run(paths, connectionCreate.input({ location: given }));
  assert.deepEqual([connections[0]!.connection.location, connections[0]!.warnings], [location, []]);
  const profile = fs.readFileSync(path.join(meDir, identity.publicKey, "profile.txt"), "utf8");
  assert.ok(profile.includes(` location=${location} `));
  assert.doesNotMatch(profile, /made-up/);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, "philLapsley", ".git", "config"), "utf8"), /made-up/);
});
