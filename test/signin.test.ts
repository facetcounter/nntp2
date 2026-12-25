/** Keeping a token or a key: what is written, what is refused, and that no value comes back in any way. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, afterEach, before, test, type TestContext } from "node:test";
import { parseEnv } from "node:util";
import { handleApi, isOwnOrigin } from "../app/api.ts";
import { loadSecrets } from "../src/config.ts";
import { destinationOf } from "../src/destination.ts";
import { forgejo } from "../src/hosts/forgejo.ts";
import { HostError } from "../src/hosts/host.ts";
import { push, quietEnv } from "../src/git.ts";
import { openTarget } from "../src/own/target.ts";
import { VERBS } from "../src/verbs/index.ts";
import { signInList, signInSet } from "../src/verbs/signin.ts";
import { methodOf, type Paths, Refused } from "../src/verbs/verb.ts";
import { type Code, git, newUser, notOnWindows, ownCode, running, setUpUser, tempDir } from "./helpers.ts";

/** A value that can be recognised wherever it turns up. */
const TOKEN = "Recognise-Me#=1";
const SECRET = "Recognise-Me/too+2";
const FOUND = /recognise-me/i;

const ours = (name: string) => name.startsWith("NNTP2_");
const kept = Object.fromEntries(Object.entries(process.env).filter(([name]) => ours(name)));
const clear = () => {
  for (const name of Object.keys(process.env).filter(ours)) delete process.env[name];
};
before(clear);
afterEach(clear);
after(() => Object.assign(process.env, kept));

/** A user who has nothing yet, with the code in a directory of its own. */
function nobody(startEnv: NodeJS.ProcessEnv = {}, text?: string) {
  const root = tempDir("code");
  const meDir = path.join(tempDir("ws"), "me");
  const file = path.join(root, ".env");
  if (text !== undefined) fs.writeFileSync(file, text);
  const paths = {
    meDir,
    keyFile: path.join(meDir, "identity.key"),
    connectionsDir: tempDir("connections"),
    root,
    startEnv,
  };
  return { paths, file, read: () => ({ ...parseEnv(fs.readFileSync(file, "utf8")) }) };
}
const set = async (paths: Paths, given: unknown) => signInSet.run(paths, signInSet.input(given));
const list = (paths: Paths) => signInList.run(paths);

test("a token and a key are kept before the user is set up, and listed by name alone", async () => {
  const { paths, read } = nobody();
  assert.deepEqual(await list(paths), { signIns: [] });
  await set(paths, { host: "github.com", token: ` ${TOKEN}\n` });
  await set(paths, { host: "codeberg.org", token: TOKEN });
  await set(paths, { keyId: "id", secret: SECRET });
  const all = await set(paths, { name: "WORK", keyId: "id2", secret: SECRET });
  const values = {
    NNTP2_GITHUB_TOKEN: TOKEN,
    NNTP2_HOST_TOKENS: `codeberg.org=${TOKEN}`,
    NNTP2_S3_KEY_ID: "id",
    NNTP2_S3_SECRET: SECRET,
    NNTP2_WORK_KEY_ID: "id2",
    NNTP2_WORK_SECRET: SECRET,
  };
  assert.deepEqual(read(), values);
  assert.deepEqual({ ...process.env, ...values }, { ...process.env }, "they work at once");
  assert.deepEqual(all, {
    signIns: [
      { host: "github.com", lines: ["NNTP2_GITHUB_TOKEN"], from: ".env" },
      { host: "codeberg.org", lines: ["NNTP2_HOST_TOKENS"], from: ".env" },
      { name: "S3", lines: ["NNTP2_S3_KEY_ID", "NNTP2_S3_SECRET"], from: ".env" },
      { name: "WORK", lines: ["NNTP2_WORK_KEY_ID", "NNTP2_WORK_SECRET"], from: ".env" },
    ],
  });
  assert.deepEqual(await list(paths), all);
  assert.equal(fs.existsSync(paths.meDir), false);
});

test("one host of three changes, and the other two stay", async () => {
  const { paths, read } = nobody({}, "NNTP2_HOST_TOKENS=a.example=1=1 codeberg.org=old  b.example=2\n");
  await set(paths, { host: "codeberg.org", token: TOKEN });
  assert.equal(read()["NNTP2_HOST_TOKENS"], `a.example=1=1 codeberg.org=${TOKEN} b.example=2`);
});

test("one that is set in the environment is listed as such, and refused by name", async () => {
  const startEnv = { NNTP2_GITHUB_TOKEN: "x", NNTP2_S3_SECRET: "" };
  process.env["NNTP2_GITHUB_TOKEN"] = "x";
  const { paths, file } = nobody(startEnv);
  assert.deepEqual(await list(paths), {
    signIns: [{ host: "github.com", lines: ["NNTP2_GITHUB_TOKEN"], from: "environment" }],
    fixed: ["NNTP2_GITHUB_TOKEN", "NNTP2_S3_SECRET"],
  });
  await assert.rejects(
    set(paths, { host: "github.com", token: TOKEN }),
    /NNTP2_GITHUB_TOKEN is set in the environment/,
  );
  await assert.rejects(set(paths, { keyId: "id", secret: SECRET }), /NNTP2_S3_SECRET is set in the environment/);
  assert.equal(fs.existsSync(file), false);
});

test("what cannot be a value is refused with the name of its line, and nothing is written", async () => {
  const { paths, file } = nobody();
  const bad = [
    "",
    "  ",
    "Recognise-Me x",
    "Recognise-Me\nx",
    "Recognise-Me'",
    'Recognise-Me"',
    "Recognise-Me`",
    "Recognise-Me\u00e9",
    "Recognise-Me\0",
  ];
  for (const value of bad) {
    for (const [given, line] of [
      [{ host: "github.com", token: value }, "NNTP2_GITHUB_TOKEN"],
      [{ host: "codeberg.org", token: value }, "NNTP2_HOST_TOKENS"],
      [{ keyId: value, secret: "x" }, "NNTP2_S3_KEY_ID"],
      [{ name: "WORK", keyId: "x", secret: value }, "NNTP2_WORK_SECRET"],
    ] as const) {
      await assert.rejects(set(paths, given), (e) => {
        return e instanceof Refused && e.message.includes(line) && !FOUND.test(e.message);
      });
    }
  }
  // A host or a name can be a value in the wrong place, so neither is repeated.
  for (const given of [
    { host: "Recognise-Me", token: "x" },
    { host: "Codeberg.org", token: "x" },
    { host: "codeberg.org:443", token: "x" },
    { host: "https://codeberg.org", token: "x" },
    { host: "", token: "x" },
    { name: "recognise-me", keyId: "x", secret: "x" },
    { host: "codeberg.org", token: "x", keyId: "x" },
    { host: "codeberg.org", token: 1 },
    { secret: "x" },
    {},
    "x",
  ]) {
    await assert.rejects(set(paths, given), (e) => e instanceof Refused && !FOUND.test(e.message));
  }
  assert.equal(fs.existsSync(file), false);
});

test("the user's own private key is refused, and another 64 hex characters are kept", async () => {
  const user = await newUser("philLapsley");
  const { paths, file, read } = nobody();
  const phil = { ...paths, meDir: user.me, keyFile: user.keyFile };
  const own = fs.readFileSync(user.keyFile, "utf8").trim();
  for (const given of [
    { host: "codeberg.org", token: own },
    { keyId: "id", secret: ` ${own.toUpperCase()}\n` },
    { keyId: own, secret: "x" },
  ]) {
    await assert.rejects(set(phil, given), (e) => {
      return e instanceof Refused && /your own private key/.test(e.message) && !e.message.toLowerCase().includes(own);
    });
  }
  assert.equal(fs.existsSync(file), false);
  await set(phil, { keyId: "id", secret: "ab".repeat(32) });
  assert.equal(read()["NNTP2_S3_SECRET"], "ab".repeat(32));
});

test("tokens for hosts that cannot be read are mended by hand, and are named in the list", async () => {
  const text = "NNTP2_HOST_TOKENS=Recognise-Me\n";
  const { paths, file } = nobody({}, text);
  await assert.rejects(set(paths, { host: "codeberg.org", token: TOKEN }), (e) => {
    return e instanceof Refused && /NNTP2_HOST_TOKENS.*by hand/.test(e.message) && !FOUND.test(e.message);
  });
  assert.equal(fs.readFileSync(file, "utf8"), text);
  process.env["NNTP2_HOST_TOKENS"] = "Recognise-Me";
  const { signIns, problem } = await list(paths);
  assert.deepEqual(signIns, []);
  assert.match(problem!, /NNTP2_HOST_TOKENS/);
  assert.doesNotMatch(problem!, FOUND);
  await set(paths, { host: "github.com", token: TOKEN });
});

/** Before a test puts another in its place. */
const REAL_FETCH = globalThis.fetch;

/** Runs the API at `paths` while `use` runs, with the check of the origin that the server makes. */
async function withApi(
  paths: Paths & { root: string },
  use: (
    ask: (method: string, route: string, body?: unknown, origin?: string) => Promise<{ code: number; text: string }>,
  ) => Promise<void>,
) {
  let port = 0;
  const server = http.createServer((req, res) => {
    if (!isOwnOrigin(req, port)) res.writeHead(403).end("not this app's page");
    else void handleApi(req, res, paths, running({ root: paths.root }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
  try {
    await use(async (method, route, body, origin) => {
      const answer = await REAL_FETCH(`http://127.0.0.1:${port}/api/${route}`, {
        method,
        ...(origin === undefined ? {} : { headers: { origin } }),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { code: answer.status, text: await answer.text() };
    });
  } finally {
    server.close();
  }
}

/** Every host answers with what it was sent, and refuses it. */
function hostsThatRepeat(t: TestContext): string[] {
  const sent: string[] = [];
  t.mock.method(globalThis, "fetch", (url: URL | string, init?: RequestInit) => {
    const said = new Headers(init?.headers).get("authorization") ?? "";
    sent.push(said);
    const body = String(url).includes("codeberg.org")
      ? JSON.stringify({ message: `not allowed: ${said}` })
      : `<Error><Code>InvalidAccessKeyId</Code><Message>no such key: ${said}</Message></Error>`;
    return Promise.resolve(new Response(body, { status: 403 }));
  });
  return sent;
}

test("no route gives a value back, also when a host refuses it and repeats it", async (t) => {
  const user = await setUpUser("philLapsley");
  const { paths } = nobody();
  const phil = { ...paths, meDir: user.me, keyFile: user.keyFile };
  const said: string[] = [];
  for (const how of ["log", "error", "warn", "info"] as const) {
    t.mock.method(console, how, (...all: unknown[]) => void said.push(all.join(" ")));
  }
  const sent = hostsThatRepeat(t);
  await withApi(phil, async (ask) => {
    const kept = await ask("POST", "sign-in/set", { host: "codeberg.org", token: TOKEN });
    assert.equal(kept.code, 200, kept.text);
    assert.equal((await ask("POST", "sign-in/set", { keyId: "Recognise-Me-id", secret: SECRET })).code, 200);
    const answers = [kept.text, (await ask("POST", "sign-in/set", { host: "codeberg.org", token: `${TOKEN} x` })).text];
    for (const verb of VERBS.filter((v) => methodOf(v) === "GET")) {
      answers.push((await ask("GET", `${verb.thing}/${verb.action}`)).text);
    }
    // One who is not set up yet makes a repository, and then sets up a bucket.
    await withApi(paths, async (askNobody) => {
      const made = await askNobody("POST", "repository/create", { name: "philLapsley-nntp2", host: "codeberg.org" });
      assert.match(made.text, /not allowed: token …/);
      const bucket = { endpoint: "https://s3.example.com", region: "auto", bucket: "b" };
      const init = await askNobody("POST", "repository/init", {
        location: "files+https://pub.example.com/",
        ...bucket,
      });
      assert.match(init.text, /InvalidAccessKeyId/);
      answers.push(made.text, init.text);
    });
    for (const text of [...answers, ...said]) assert.doesNotMatch(text, FOUND);
  });
  assert.ok(sent.some((header) => header.includes(TOKEN)) && sent.some((header) => header.includes("Recognise-Me-id")));
});

test("every error of a Forgejo host leaves the token out", async (t) => {
  for (const [status, headers] of [
    [302, { location: `https://elsewhere.example/${TOKEN}` }],
    [401, {}],
    [403, {}],
    [500, {}],
  ] as const) {
    t.mock.method(globalThis, "fetch", () =>
      Promise.resolve(new Response(JSON.stringify({ message: `bad ${TOKEN}` }), { status, headers })),
    );
    await assert.rejects(forgejo("codeberg.org", "Codeberg", TOKEN).account(), (e: Error) => !FOUND.test(e.message));
  }
});

test("an answer of a host that is not JSON is named as such, with no part of it", async (t) => {
  // Node quotes the start of what it could not read.
  t.mock.method(globalThis, "fetch", () => Promise.resolve(new Response(`token ${TOKEN}`, { status: 200 })));
  const host = forgejo("codeberg.org", "Codeberg", TOKEN);
  for (const asked of [() => host.account(), () => host.find("phil/nntp2")]) {
    await assert.rejects(asked(), (e: Error) => {
      assert.match(e.message, /codeberg\.org did not answer as a Forgejo server does/);
      return e instanceof HostError && !/reco|"token/i.test(e.message);
    });
  }
});

test("a request from another origin is refused, and writes nothing", async () => {
  const { paths, file } = nobody();
  await withApi(paths, async (ask) => {
    const answer = await ask("POST", "sign-in/set", { host: "codeberg.org", token: TOKEN }, "https://evil.example");
    assert.equal(answer.code, 403);
  });
  assert.equal(fs.existsSync(file), false);
});

test(
  "a push in the same process has the new token, and what git's host repeats of it is left out",
  notOnWindows("the stand-in for a program of git's is a shell script"),
  async (t) => {
    const user = await setUpUser("philLapsley");
    const { paths } = nobody();
    const seen = path.join(tempDir("seen"), "token");
    // In place of git's own for HTTPS: it asks git for the token, as that does, and the host says it again.
    const helper = path.join(tempDir("bin"), "git-remote-https");
    fs.writeFileSync(
      helper,
      `#!/bin/sh\nprintf 'protocol=https\\nhost=git.example.org\\n\\n' | git credential fill > '${seen}'\n` +
        `echo "remote: refused $(cat '${seen}')" >&2\nexit 1\n`,
      { mode: 0o755 },
    );
    git(user.me, "remote", "set-url", "origin", "https://git.example.org/phil/nntp2.git");
    process.env["GIT_EXEC_PATH"] = execPathWith(helper);
    t.after(() => delete process.env["GIT_EXEC_PATH"]);
    // The token of another host is the start of this one.
    const longer = `${TOKEN}-and-its-end`;
    await set(paths, { host: "a.example.org", token: TOKEN });
    await set(paths, { host: "git.example.org", token: longer });
    assert.equal(Object.values(quietEnv()).includes(longer), true);
    await assert.rejects(push(user.me, git(user.me, "rev-parse", "HEAD").trim()), (e: Error) => {
      return /refused[^]*password=…/.test(e.message) && !FOUND.test(e.message) && !e.message.includes("and-its-end");
    });
    assert.match(fs.readFileSync(seen, "utf8"), new RegExp(`password=${longer}`));
  },
);

/** Git's own programs, with `helper` in place of the one that has its name. */
function execPathWith(helper: string): string {
  const own = git(tempDir("x"), "--exec-path").trim();
  const dir = path.dirname(helper);
  for (const name of fs.readdirSync(own)) {
    if (name !== path.basename(helper)) fs.symlinkSync(path.join(own, name), path.join(dir, name));
  }
  return dir;
}

test("a bucket opens with the key that was just kept, and says what to run without one", async () => {
  const { paths } = nobody();
  const settings = {
    kind: "s3",
    endpoint: "https://s3.example.com",
    region: "auto",
    bucket: "b",
    prefix: "",
    signIn: "WORK",
    publicRead: false,
  } as const;
  await assert.rejects(openTarget(settings, "/nowhere"), /NNTP2_WORK_KEY_ID.*nntp2 sign-in set --bucket WORK/);
  await set(paths, { name: "WORK", keyId: "id", secret: SECRET });
  await openTarget(settings, "/nowhere");
});

test("the place says which sign-in it uses", () => {
  const https = { location: "https://codeberg.org/phil/nntp2.git" };
  assert.deepEqual(destinationOf(https, new Set(["codeberg.org"])).signInOf, { host: "codeberg.org" });
  assert.equal("signInOf" in destinationOf(https, new Set(["github.com"])), false);
});

/** Runs the command of the code at `code`, with `input` on standard input. */
function nntp2(code: Code, input: string, args: readonly string[], env: Record<string, string> = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(code.root, "src/cli.ts"), ...args], {
    env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: "/nowhere/me", NNTP2_CONNECTIONS_DIR: "/nowhere/c", ...env },
    input,
    encoding: "utf8",
  });
  return { status, out: stdout, err: stderr };
}

test("the command reads the values from standard input, prints none, and the next run has them", () => {
  const code = ownCode();
  const file = path.join(code.root, ".env");
  const runs = [
    nntp2(code, `${TOKEN}\n`, ["sign-in", "set", "codeberg.org"]),
    nntp2(code, `Recognise-Me-id\r\n${SECRET}\r\n\r\n`, ["sign-in", "set", "--bucket"]),
    nntp2(code, `Recognise-Me-id\n${SECRET}`, ["sign-in", "set", "--bucket", "WORK", "--json"]),
  ];
  for (const { status, err } of runs) assert.equal(status, 0, err);
  assert.match(runs[0]!.out, /Kept the token for codeberg\.org/);
  assert.deepEqual(
    { ...parseEnv(fs.readFileSync(file, "utf8")) },
    {
      NNTP2_HOST_TOKENS: `codeberg.org=${TOKEN}`,
      NNTP2_S3_KEY_ID: "Recognise-Me-id",
      NNTP2_S3_SECRET: SECRET,
      NNTP2_WORK_KEY_ID: "Recognise-Me-id",
      NNTP2_WORK_SECRET: SECRET,
    },
  );
  const listed = nntp2(code, "", ["sign-in", "list"]);
  assert.match(listed.out, /the token for codeberg\.org: in \.env, as NNTP2_HOST_TOKENS\n/);
  assert.match(listed.out, /the key WORK: in \.env, as NNTP2_WORK_KEY_ID and NNTP2_WORK_SECRET\n/);
  const json = nntp2(code, "", ["sign-in", "list", "--json"]);
  assert.deepEqual(JSON.parse(json.out), JSON.parse(runs[2]!.out));

  const before = fs.readFileSync(file, "utf8");
  const refused = [
    [2, nntp2(code, "", ["sign-in", "set", "codeberg.org"])],
    [2, nntp2(code, `${TOKEN}\nmore\n`, ["sign-in", "set", "codeberg.org"])],
    [2, nntp2(code, "Recognise-Me-id\n", ["sign-in", "set", "--bucket"])],
    [2, nntp2(code, TOKEN, ["sign-in", "set"])],
    [2, nntp2(code, TOKEN, ["sign-in", "set", "codeberg.org", TOKEN])],
    [2, nntp2(code, TOKEN, ["sign-in", "set", TOKEN])],
    [2, nntp2(code, `${TOKEN} x`, ["sign-in", "set", "codeberg.org"])],
    [1, nntp2(code, TOKEN, ["sign-in", "set", "github.com"], { NNTP2_GITHUB_TOKEN: "x" })],
  ] as const;
  for (const [status, run] of refused) assert.equal(run.status, status, run.err);
  assert.equal(fs.readFileSync(file, "utf8"), before);
  for (const { out, err } of [...runs, listed, json, ...refused.map(([, run]) => run)]) {
    assert.doesNotMatch(out + err, FOUND);
  }
});

test(
  "on a terminal the command asks, and shows nothing of what is typed",
  notOnWindows("script makes the terminal"),
  async () => {
    const code = ownCode();
    const command = [process.execPath, path.join(code.root, "src/cli.ts"), "sign-in", "set", "--bucket"];
    // The one on Linux takes the command as one text.
    const args =
      process.platform === "linux"
        ? ["-qec", command.map((part) => `'${part}'`).join(" "), "/dev/null"]
        : ["-q", "/dev/null", ...command];
    // Through cat, because the one on macOS does not take a socket, which is what Node gives.
    const child = spawn("sh", ["-c", 'cat | script "$@"', "sh", ...args], {
      env: { PATH: process.env["PATH"] ?? "", NNTP2_ME_DIR: "/nowhere/me", NNTP2_CONNECTIONS_DIR: "/nowhere/c" },
    });
    let shown = "";
    const answers = [
      ["Key id: ", "Recognise-Me-id\r"],
      ["Secret: ", `${SECRET}\r`],
    ] as const;
    let next = 0;
    child.stdout.on("data", (some: Buffer) => {
      shown += some.toString();
      const answer = answers[next];
      if (answer === undefined || !shown.includes(answer[0])) return;
      next++;
      child.stdin.write(answer[1]);
      if (next === answers.length) child.stdin.end();
    });
    await new Promise((resolve) => child.once("close", resolve));
    assert.match(shown, /Key id: [^]*Secret: [^]*Kept the key S3/);
    assert.doesNotMatch(shown, FOUND);
    assert.equal(parseEnv(fs.readFileSync(path.join(code.root, ".env"), "utf8"))["NNTP2_S3_SECRET"], SECRET);
  },
);

test("the path of a key file is kept, and listed by its name alone", async () => {
  const { paths, read } = nobody();
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const account = { type: "service_account", project_id: "p", client_email: SECRET, private_key: pem };
  // A space and a letter of another language are ordinary in a path.
  const file = path.join(tempDir("keys"), "Schlüssel 1.json");
  fs.writeFileSync(file, JSON.stringify(account));
  await set(paths, { host: "github.com", token: TOKEN });
  const all = await set(paths, { firebase: "FIREBASE", keyFile: ` "${file}" ` });
  assert.deepEqual(all.signIns, [
    { host: "github.com", lines: ["NNTP2_GITHUB_TOKEN"], from: ".env" },
    { firebase: "FIREBASE", lines: ["NNTP2_FIREBASE_KEY_FILE"], from: ".env" },
  ]);
  assert.equal(read()["NNTP2_FIREBASE_KEY_FILE"], file);
  const again: NodeJS.ProcessEnv = {};
  loadSecrets(path.join(paths.root, ".env"), again);
  assert.equal(again["NNTP2_FIREBASE_KEY_FILE"], file, "an app that starts again has it");
});

test("what is no key file is refused, with nothing of what is in it or of its path", async () => {
  const { paths, file } = nobody();
  const dir = tempDir("recognise-me");
  const write = (name: string, text: string) => {
    fs.writeFileSync(path.join(dir, name), text);
    return path.join(dir, name);
  };
  const { privateKey } = generateKeyPairSync("ed25519");
  const other = privateKey.export({ type: "pkcs8", format: "pem" });
  const account = { type: "service_account", project_id: "p", client_email: SECRET };
  for (const [keyFile, says] of [
    [path.join(dir, "gone"), /no file at that path/],
    [dir, /cannot be read|too large|not the key file/],
    [write("text", SECRET), /not the key file/],
    [write("user", JSON.stringify({ type: "authorized_user", secret: SECRET })), /not the key file/],
    [write("bad", JSON.stringify({ ...account, private_key: SECRET })), /cannot be read/],
    [write("kind", JSON.stringify({ ...account, private_key: other })), /not the key file/],
    ["recognise-me.json", /whole path/],
    ["", /nothing was given/],
  ] as const) {
    await assert.rejects(set(paths, { firebase: "FIREBASE", keyFile }), (e) => {
      return e instanceof Refused && says.test(e.message) && !FOUND.test(e.message);
    });
  }
  await assert.rejects(set(paths, { firebase: "no", keyFile: file }), /capital letters/);
  assert.equal(fs.existsSync(file), false);
});

test("the command takes the path of a key file from where it is run", () => {
  const code = ownCode();
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const private_key = privateKey.export({ type: "pkcs8", format: "pem" });
  const account = { type: "service_account", project_id: "p", client_email: SECRET, private_key };
  const keyFile = path.join(tempDir("keys"), "key.json");
  fs.writeFileSync(keyFile, JSON.stringify(account));
  const runs = [
    nntp2(code, "", ["sign-in", "set", "--key-file", path.relative(process.cwd(), keyFile), "WORK"]),
    nntp2(code, "", ["sign-in", "list"]),
  ];
  for (const { status, err } of runs) assert.equal(status, 0, err);
  assert.deepEqual(
    { ...parseEnv(fs.readFileSync(path.join(code.root, ".env"), "utf8")) },
    { NNTP2_WORK_KEY_FILE: keyFile },
  );
  assert.match(runs[1]!.out, /the key file WORK for Firebase Hosting: in \.env, as NNTP2_WORK_KEY_FILE\n/);
  const refused = [
    [2, nntp2(code, TOKEN, ["sign-in", "set", "--key-file", keyFile, "--bucket"])],
    [1, nntp2(code, "", ["sign-in", "set", "--key-file", keyFile + "x"])],
    [2, nntp2(code, "", ["repository", "init"])],
    [1, nntp2(code, "", ["repository", "init", "--firebase"])],
  ] as const;
  for (const [status, run] of refused) assert.equal(run.status, status, run.err);
  assert.match(refused[3][1].err, /NNTP2_FIREBASE_KEY_FILE.*--key-file/);
  for (const { out, err } of [...runs, ...refused.map(([, run]) => run)]) assert.doesNotMatch(out + err, FOUND);
});
