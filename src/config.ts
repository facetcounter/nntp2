/**
 * The application's configuration, read once from the `config/` directory of
 * this repository. Only the command-line tool imports this. Everything else
 * takes paths as arguments, so it can also run in a browser.
 */
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The root of the code repository. Relative paths in config start here. */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The config module looks in ./config under the current directory unless told
// otherwise, which would tie the tool to being run from the repository root.
process.env["NODE_CONFIG_DIR"] ??= path.join(root, "config");
const { default: raw } = await import("config");

/** Expands a leading `~` and makes a path absolute, relative to `base`. */
export function resolvePath(base: string, p: string): string {
  if (p === "~" || p.startsWith("~/")) p = path.join(os.homedir(), p.slice(1));
  return path.resolve(base, p);
}

export interface Config {
  /** Your own content repository. */
  readonly meDir: string;
  /** Holds a copy of each connection's repository, and nothing else. */
  readonly connectionsDir: string;
  /** Your private signing key. Kept in `meDir`, and ignored by git there. */
  readonly keyFile: string;
}

const meDir = resolvePath(root, raw.get<string>("me.dir"));

export const config: Config = {
  meDir,
  connectionsDir: resolvePath(root, raw.get<string>("connections.dir")),
  // The key is part of your identity, so it stays with your content
  // repository: a relative path starts there, not at the code repository.
  keyFile: resolvePath(meDir, raw.get<string>("identity.keyFile")),
};
