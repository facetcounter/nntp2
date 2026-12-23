/**
 * The place a user publishes to, in the same four things whatever kind it is.
 * Worked out from addresses alone, so it uses no network and runs no program.
 * Runs in a browser.
 */
import { gitHost, githubRepository, isSsh, type OwnAddresses, publicAddress } from "./githubaddress.ts";
import { filesAt, isStatic } from "./staticaddress.ts";
import type { TargetSettings } from "./targets/target.ts";
import type { Destination } from "./views.ts";

/** How a push to `to` is signed in. `tokens` are the hosts that `.env` has a token for. */
export function signInFor(to: string, tokens: ReadonlySet<string>): Destination["signIn"] {
  const host = githubRepository(to) === undefined ? gitHost(to) : "github.com";
  if (host !== undefined && tokens.has(host)) return "token";
  if (isSsh(to)) return "ssh";
  return isWeb(to) ? "git" : "none";
}

const SIGNS_IN: Readonly<Record<Destination["signIn"], string>> = {
  token: "the token in .env",
  ssh: "an SSH key",
  git: "the sign-in that git has on this computer",
  key: "a key in .env",
  none: "nothing",
};

/**
 * Describes the place that `origin` in the user's content repository names, and
 * `push`, when this computer pushes to another address. Nothing in the result
 * holds a password or a token, or a user name from an address. The user that
 * `sftp` signs in as is a setting, and is shown. `target` is where the files go when
 * `origin` is a static host.
 */
export function destinationOf(
  { location: origin, push }: OwnAddresses,
  tokens: ReadonlySet<string>,
  target?: TargetSettings,
): Destination {
  if (isStatic(origin)) return staticDestination(origin, target);
  const to = push ?? origin;
  const signIn = signInFor(to, tokens);
  // Git uses a token over HTTPS only, also for an SSH address.
  const over = signIn === "token" || isWeb(to) ? " over HTTPS" : signIn === "ssh" ? " over SSH" : "";
  const readAt = publicAddress(origin);
  return {
    name: nameOf(to),
    ...(readAt === undefined ? {} : { readAt }),
    publishesWith: `git push${over}, to ${bare(to)}`,
    signIn,
    signsInWith: SIGNS_IN[signIn],
  };
}

function staticDestination(location: string, target: TargetSettings | undefined): Destination {
  const signIn = target?.kind === "s3" ? "key" : target?.kind === "sftp" ? "ssh" : "none";
  return {
    name: hostOf(location),
    readAt: location,
    publishesWith:
      target === undefined
        ? "nothing: the settings that say where your files go are missing"
        : target.kind === "directory"
          ? `copying files, to ${target.directory}`
          : target.kind === "sftp"
            ? `sftp, as ${target.user}, to ${target.folder} on ${target.host}`
            : `an upload, to the bucket ${target.bucket} at ${new URL(target.endpoint).host}`,
    signIn,
    signsInWith: SIGNS_IN[signIn],
  };
}

function hostOf(location: string): string {
  try {
    return new URL(filesAt(location)!).host;
  } catch {
    return location;
  }
}

const isWeb = (address: string): boolean => /^https?:\/\//i.test(address);

/** What people call the host: "GitHub", or its name on the network. */
function nameOf(address: string): string {
  if (githubRepository(address) !== undefined) return "GitHub";
  if (!isWeb(address) && !isSsh(address)) return "A repository on this computer";
  return /^[^/:]+/.exec(bare(address))?.[0] ?? address;
}

/** The host and the path of `address`, with no protocol and nothing about who signs in. */
function bare(address: string): string {
  if (isWeb(address) || isSsh(address)) {
    return address.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^[^/?#]*@/, "");
  }
  return publicAddress(address) ?? address;
}
