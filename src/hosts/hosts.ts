/**
 * The git hosts that `repository create` can make a repository on, by the
 * name of the host. Any other host has no entry: the user makes the
 * repository there and gives its URL. Node only.
 */
import { hostTokens } from "../git.ts";
import { forgejo } from "./forgejo.ts";
import { github } from "./github.ts";
import type { GitHost } from "./host.ts";

/** The hosts that can make a repository, the default first. */
export const MAKERS = ["github.com", "codeberg.org"] as const;
export type Maker = (typeof MAKERS)[number];

export const isMaker = (host: string): host is Maker => (MAKERS as readonly string[]).includes(host);

/** The host `host`, signed in with its token in `env` when it uses one. */
export function makerNamed(host: Maker, env: NodeJS.ProcessEnv = process.env): GitHost {
  return host === "github.com" ? github : forgejo(host, "Codeberg", hostTokens(env).get(host));
}
