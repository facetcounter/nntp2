/**
 * The application's configuration, read once from the `config/` directory of
 * this repository. Only the command-line tool, the app's server and the
 * scripts import this. Everything else takes paths as arguments, so it can
 * also run in a browser.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/** The root of the code repository. Relative paths in config start here. */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The environment as this process was given it, before anything here adds to
 * it. The app starts again with this one: a secret from `.env` would otherwise
 * win over the file after the user changed it.
 */
export const startEnv: Readonly<NodeJS.ProcessEnv> = { ...process.env };

// The config module looks in ./config under the current directory unless told
// otherwise, which would tie the tool to being run from the repository root.
process.env["NODE_CONFIG_DIR"] ??= path.join(root, "config");
const { default: raw } = await import("config");

/** What `.env` may hold. Settings that are not secrets go in `config/`. */
const SECRETS = ["NNTP2_GITHUB_TOKEN"] as const;

/**
 * Puts the secrets in `file` into `env`, if the file is there. One that is
 * already in `env` wins, even when empty. They are kept out of `Config`,
 * which gets printed and passed around.
 */
export function loadSecrets(file: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!fs.existsSync(file)) return;
  const values = parseEnv(fs.readFileSync(file, "utf8"));
  for (const name of SECRETS) {
    const value = values[name];
    if (value !== undefined) env[name] ??= value;
  }
}

loadSecrets(path.join(root, ".env"));

/** Expands a leading `~` and makes a path absolute, relative to `base`. */
export function resolvePath(base: string, p: string): string {
  const inHome = p.startsWith("~/") || (process.platform === "win32" && p.startsWith("~\\"));
  if (p === "~" || inHome) p = path.join(os.homedir(), p.slice(1));
  return path.resolve(base, p);
}

/** `p` with every symbolic link followed, as far as it exists, and in the case it has on disk. */
function realPath(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    const parent = path.dirname(p);
    return parent === p ? p : path.join(realPath(parent), path.basename(p));
  }
}

/** Whether `p` is `dir` or somewhere under it. */
function holds(dir: string, p: string): boolean {
  const rel = path.relative(dir, p);
  return rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

/**
 * Throws when keeping copies in `dir`, the directory that the setting `name`
 * gives as `text`, could delete something else: `what` says how. `dir` may not
 * be, hold or be inside the content repository, the code or any of `others`,
 * or hold the key file. The one directory allowed inside the code is
 * `standard`, the default, which git ignores.
 */
function checkCopiesDir(
  setting: { readonly name: string; readonly text: string; readonly standard: string; readonly what: string },
  dir: string,
  meDir: string,
  keyFile: string,
  others: readonly (readonly [what: string, dir: string])[] = [],
): void {
  const refuse = (how: string, what: string, p: string) => {
    throw new Error(
      `bad ${setting.name} ${JSON.stringify(setting.text)}: ${dir} ${how} ${what}, ${p}, and ${setting.what}. ` +
        "Leave the setting out, or use a directory elsewhere that holds nothing else.",
    );
  };
  // As they are written, and where they lead.
  for (const at of [(p: string) => p, realPath]) {
    const [d, key, code] = [at(dir), at(keyFile), at(root)];
    const apart = [["your content repository", meDir] as const, ...others];
    for (const [what, p] of apart) if (holds(d, at(p))) refuse("is or holds", what, p);
    if (holds(d, key)) refuse("is or holds", "your key file", keyFile);
    if (holds(d, code)) refuse("is or holds", "the nntp2 code", root);
    for (const [what, p] of apart) if (holds(at(p), d)) refuse("is inside", what, p);
    if (holds(code, d) && d !== path.join(code, setting.standard)) refuse("is inside", "the nntp2 code", root);
  }
}

export interface Config {
  /** Your own content repository. */
  readonly meDir: string;
  /** Holds a copy of each connection's repository, and nothing else. */
  readonly connectionsDir: string;
  /** Holds a copy of each ghost's repository that the user asked to read. */
  readonly ghostsDir: string;
  /** Holds a copy of the repository of each person in a group of the user's who is not a connection. */
  readonly membersDir: string;
  /** Your private signing key. Kept in `meDir`, and ignored by git there. */
  readonly keyFile: string;
  /**
   * The branch of every content repository to publish to and read from.
   * Absent: each repository's own default branch.
   */
  readonly branch?: string;
}

/** A branch name that is also safe as a directory name and in a URL. */
const BRANCH = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Checks a branch name from the configuration or a script. Empty means none. */
export function branchName(text: string): string | undefined {
  if (text === "") return undefined;
  if (!BRANCH.test(text))
    throw new Error(`bad branch ${JSON.stringify(text)}: use lowercase letters, digits and hyphens`);
  return text;
}

const meDir = resolvePath(root, raw.get<string>("me.dir"));

const branch = branchName(raw.get<string>("branch"));

// The key is part of your identity, so it stays with your content
// repository: a relative path starts there, not at the code repository.
const keyFile = resolvePath(meDir, raw.get<string>("identity.keyFile"));

const connectionsDir = resolvePath(root, raw.get<string>("connections.dir"));
checkCopiesDir(
  {
    name: "connections.dir",
    text: raw.get<string>("connections.dir"),
    standard: "connections",
    what: "a fetch would delete what is there",
  },
  connectionsDir,
  meDir,
  keyFile,
);

const ghostsDir = resolvePath(root, raw.get<string>("ghosts.dir"));
checkCopiesDir(
  {
    name: "ghosts.dir",
    text: raw.get<string>("ghosts.dir"),
    standard: "ghosts",
    what: "the copies of ghosts are written and deleted there",
  },
  ghostsDir,
  meDir,
  keyFile,
  [["your connections directory", connectionsDir]],
);

const membersDir = resolvePath(root, raw.get<string>("members.dir"));
checkCopiesDir(
  {
    name: "members.dir",
    text: raw.get<string>("members.dir"),
    standard: "members",
    what: "a fetch writes and deletes copies there",
  },
  membersDir,
  meDir,
  keyFile,
  [
    ["your connections directory", connectionsDir],
    ["your ghosts directory", ghostsDir],
  ],
);

export const config: Config = {
  ...(branch === undefined ? {} : { branch }),
  meDir,
  connectionsDir,
  ghostsDir,
  membersDir,
  keyFile,
};

// The settings below are for the app's server and the scripts. They are
// functions, so that a bad one stops only what uses it, and not every command.

function portNumber(name: string): number {
  const value = raw.get<unknown>(name);
  const port = Number(value);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`bad ${name} ${JSON.stringify(value)}`);
  return port;
}

/** The port the local app listens on. */
export function appPort(): number {
  return portNumber("port");
}

/** The port the walkthrough starts the first user's app on. */
export function walkthroughPort(): number {
  return portNumber("walkthrough.port");
}

/** Where Chrome is, for the walkthrough. Absent: look in the usual places. */
export function chromeSetting(): string | undefined {
  const file = raw.get<string>("walkthrough.chrome");
  return file === "" ? undefined : resolvePath(root, file);
}

/** The folder that holds a log of each walkthrough run. */
export function walkthroughLogDir(): string {
  return resolvePath(root, raw.get<string>("walkthrough.log"));
}

/**
 * Holds a directory for each simulated user. `beside` is the directory that
 * holds the main checkout: a relative path starts there, so that every
 * worktree finds the same users.
 */
export function simulationDirIn(beside: string): string {
  return resolvePath(beside, raw.get<string>("simulation.dir"));
}

/** Holds the checkouts of each experiment. `beside` is as for `simulationDirIn`. */
export function experimentsDirIn(beside: string): string {
  return resolvePath(beside, raw.get<string>("experiments.dir"));
}
