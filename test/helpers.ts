/** Throwaway git repositories and users for tests. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import type http from "node:http";
import os from "node:os";
import path from "node:path";
import { test, type TestFn, type TestOptions } from "node:test";
import { pathToFileURL } from "node:url";
import type { Running } from "../app/api.ts";
import { root } from "../src/config.ts";
import { shellHere } from "../src/files.ts";
import { type Bytes, type Identity, newIdentity } from "../src/keys.ts";
import { writeProfile } from "../src/profile.ts";
import { createKeyFile } from "../src/own/keyfile.ts";
import { updateOwnProfile } from "../src/own/profile.ts";
import { publishProfile as publishOwnProfile } from "../src/own/publish.ts";

/** The names of the folders this process made. Another checkout can run its tests at the same time, so no other is deleted. */
const made: string[] = [];

/** A fresh folder in the system's temporary folder, deleted when this process ends. */
export function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `nntp2-${prefix}-`));
  made.push(path.basename(dir));
  return dir;
}

// The default is in the home directory, where the real sign-in of whoever runs the tests can be. Every command that a test
// starts with this environment gets a folder of its own.
process.env["NNTP2_HOSTING_DIR"] = tempDir("hosting");

// At the exit, and not after a test: tests share folders, and it runs whether they pass or fail.
process.on("exit", () => {
  const temporary = os.tmpdir();
  for (const name of fs.readdirSync(temporary)) {
    // A test may have renamed one, to `<name>-gone`. The end of each name is random, so no other starts with it.
    if (!made.some((own) => name.startsWith(own))) continue;
    try {
      // This deletes a link, and not what it points at.
      fs.rmSync(path.join(temporary, name), { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // Windows keeps a folder while a program has a file in it open. That is no fault of the test.
    }
  }
});

/** `file` quoted as an address that `import` takes on every system. On Windows a path such as `D:\x` is not one. */
export const importable = (file: string): string => JSON.stringify(pathToFileURL(file).href);

/** Runs `commands` in `cwd` as if they were pasted into a terminal of this system. */
export function paste(commands: string, cwd: string) {
  const [program, args]: [string, string[]] =
    shellHere() === "sh"
      ? ["sh", ["-c", commands]]
      : // Encoded, so that nothing but PowerShell itself reads the quotes.
        ["powershell.exe", ["-NoProfile", "-EncodedCommand", Buffer.from(commands, "utf16le").toString("base64")]];
  // PowerShell 7 leaves its own modules in PSModulePath, which Windows PowerShell cannot load.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PSModulePath$/i.test(name)));
  return spawnSync(program, args, { cwd, env, encoding: "utf8" });
}

/** Options for a test that needs what Windows does not have, such as `sh`: it is skipped there, with the reason. */
export const notOnWindows = (reason: string): { skip: string | false } => ({
  skip: process.platform === "win32" && reason,
});

/** Windows lets only an administrator make a link, or someone in developer mode. A "junction" to a directory needs neither. */
export const needsLinks = ((): { skip?: string } => {
  try {
    fs.symlinkSync("nowhere", path.join(tempDir("link"), "link"));
    return {};
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EPERM") throw e;
    return { skip: "this account may not make symbolic links" };
  }
})();

/** `test` for a file whose tests all need what Windows does not have. A skip a test gives of its own still holds. */
export function testsNotOnWindows(reason: string) {
  return (name: string, ...rest: [TestFn] | [TestOptions, TestFn]): void => {
    const [options, fn]: [TestOptions, TestFn] = rest.length === 1 ? [{}, rest[0]] : rest;
    void test(name, { ...options, skip: notOnWindows(reason).skip || options.skip }, fn);
  };
}

export function git(dir: string, ...args: string[]): string {
  const result = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

/** A fresh, empty content repository. */
export function emptyRepo(): string {
  const dir = tempDir("me");
  git(dir, "init", "-q");
  return dir;
}

export interface RemoteUser {
  readonly identity: Identity;
  /** A bare repository standing in for their GitHub repository. */
  readonly url: string;
  /** Their own working copy, from which they push. */
  readonly work: string;
}

/** A user who has published a profile to a bare repository. */
export async function publishedUser(handle: string): Promise<RemoteUser> {
  const identity = await newIdentity();
  const url = tempDir(`${handle}-remote`);
  git(url, "init", "-q", "--bare", "-b", "main");
  const work = tempDir(`${handle}-work`);
  git(work, "init", "-q", "-b", "main");
  git(work, "remote", "add", "origin", url);
  await publishProfile({ identity, url, work }, handle);
  return { identity, url, work };
}

/** Signs a file in any version of the format, which the code in `src/` does only for the newest. */
export async function signedAt(
  identity: Identity,
  format: number | string,
  headers: readonly (readonly [string, string])[],
  body = "",
): Promise<Bytes> {
  const all = [["nntp2", String(format)], ["author", identity.publicKey], ...headers];
  const signed = new TextEncoder().encode(`${all.map(([key, value]) => `${key}: ${value}\n`).join("")}\n${body}`);
  return new TextEncoder().encode(`sig: ${await identity.sign(signed)}\n${new TextDecoder().decode(signed)}`);
}

/** Writes, commits and pushes a new profile for the user. */
export async function publishProfile(user: RemoteUser, handle: string, bio = ""): Promise<void> {
  const dir = path.join(user.work, user.identity.publicKey);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "profile.txt"), await writeProfile(user.identity, { handle, bio }));
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", "profile");
  git(user.work, "push", "-q", "origin", "main");
}

export interface NewUser {
  readonly identity: Identity;
  /** A bare repository standing in for their new, empty GitHub repository. */
  readonly url: string;
  /** Their `me/`: a clone of `url`. */
  readonly me: string;
  readonly keyFile: string;
}

/**
 * A user who has just set up: `me/` is a clone of an empty bare repository,
 * with a key and a profile written and nothing committed yet.
 */
export async function newUser(handle: string): Promise<NewUser> {
  const url = tempDir(`${handle}-remote`);
  git(url, "init", "-q", "--bare", "-b", "main");
  const me = path.join(tempDir(`${handle}-ws`), "me");
  const result = spawnSync("git", ["clone", "-q", url, me], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const keyFile = path.join(me, "identity.key");
  const identity = await createKeyFile(me, keyFile);
  await updateOwnProfile(me, identity, { handle });
  return { identity, url, me, keyFile };
}

/** A user who is set up: as `newUser`, with the profile published. */
export async function setUpUser(handle: string): Promise<NewUser> {
  const user = await newUser(handle);
  await publishOwnProfile(user.me, user.keyFile);
  return user;
}

/** The files committed on the branch `me` is on, as the bare repository at `url` has them. */
export function remoteFiles(url: string, me: string): string[] {
  const branch = git(me, "symbolic-ref", "--short", "HEAD").trim();
  const result = spawnSync("git", ["-C", url, "ls-tree", "-r", "--name-only", branch], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.split("\n").filter((l) => l !== "") : [];
}

/** The names in a user's `files/`. */
export function files(user: NewUser): string[] {
  const dir = path.join(user.me, user.identity.publicKey, "files");
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}

/** The names of the copies in a connections directory, without what nntp2 keeps beside them. */
export const copiesIn = (dir: string): string[] =>
  fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith("."))
    .sort();

/** A copy of some code, and the repository it is updated from. */
export interface Code {
  /** The clone that is updated. */
  readonly root: string;
  /** A bare repository standing in for the one on GitHub. */
  readonly url: string;
  /** Commits `files` and pushes them to `main`. Null deletes one. Returns the commit. */
  push(subject: string, files: Readonly<Record<string, string | null>>): string;
  /** Another working copy of the same repository, to make commits in. */
  readonly work: string;
}

/** Makes a repository that holds what `fill` puts in a directory, and a clone of it on `main`. */
export function codeFrom(fill: (dir: string) => void): Code {
  const url = tempDir("code-remote");
  git(url, "init", "-q", "--bare", "-b", "main");
  const work = tempDir("code-work");
  git(work, "init", "-q", "-b", "main");
  git(work, "remote", "add", "origin", url);
  const save = (subject: string): string => {
    git(work, "add", "-A");
    git(work, "commit", "-qm", subject);
    git(work, "push", "-q", "origin", "main");
    return git(work, "rev-parse", "HEAD").trim();
  };
  fill(work);
  save("The first version");
  // By its real name, as code that runs there knows it.
  const at = path.join(fs.realpathSync(tempDir("code")), "nntp2");
  git(work, "clone", "-q", url, at);
  return {
    root: at,
    url,
    work,
    push(subject, files) {
      for (const [name, text] of Object.entries(files)) {
        const file = path.join(work, name);
        if (text === null) {
          fs.rmSync(file);
          continue;
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
      }
      return save(subject);
    },
  };
}

/**
 * A clone that holds this checkout's own code, as it is on disk, and can run
 * it. It is for what updates the copy it runs from, which must never be this one.
 */
export function ownCode(): Code {
  const code = codeFrom((dir) => {
    const files = ["package.json", "package-lock.json", "mise.toml", ".gitignore"];
    // Not all of config/: local.json points at someone's real content.
    const config = ["config/default.json", "config/custom-environment-variables.json"];
    for (const name of ["src", "app", "install", ...files, ...config]) {
      fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
    }
  });
  fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(code.root, "node_modules"), "junction");
  return code;
}

/** What the API is told about its server, for a server that runs no code of its own. */
export const running = (change: Partial<Running> = {}): Running => ({
  root: tempDir("no-code"),
  startedAt: "2026-12-07T10:00:00.000Z",
  restart: () => assert.fail("it must not restart"),
  ...change,
});

/** Answers one request for the bare repository at `dir`, over HTTP as a git host does. */
export function serveGit(dir: string, req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url!, "http://localhost");
  const backend = spawn("git", ["http-backend"], {
    env: {
      ...process.env,
      GIT_PROJECT_ROOT: dir,
      GIT_HTTP_EXPORT_ALL: "1",
      PATH_INFO: url.pathname,
      QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: req.method,
      CONTENT_TYPE: req.headers["content-type"] ?? "",
      CONTENT_LENGTH: req.headers["content-length"] ?? "",
    },
  });
  req.pipe(backend.stdin);
  const out: Buffer[] = [];
  backend.stdout.on("data", (b: Buffer) => out.push(b));
  backend.on("close", () => {
    const all = Buffer.concat(out);
    const end = all.indexOf("\r\n\r\n");
    for (const line of all.subarray(0, end).toString().split("\r\n")) {
      const colon = line.indexOf(":");
      const [name, value] = [line.slice(0, colon), line.slice(colon + 1).trim()];
      // How a program behind a server says that its answer is not a 200.
      if (name === "Status") res.statusCode = parseInt(value, 10);
      else res.setHeader(name, value);
    }
    res.end(all.subarray(end + 4));
  });
}
