/**
 * The place a user publishes to, in the same four things whatever kind it is.
 * Worked out from addresses alone, so it uses no network and runs no program.
 * Runs in a browser.
 */
import { gitHost, githubRepository, isSsh, type OwnAddresses, publicAddress } from "./githubaddress.ts";
import { filesAt, isStatic } from "./staticaddress.ts";
import { guestHostAt } from "./guests/hosts.ts";
import { isSite, profileOf, type SiteSettings, type TargetSettings } from "./targets/target.ts";
import type { Destination, SignInOf } from "./views.ts";

/** The host whose token signs in a push to `to`, or undefined when `to` is on no git host. */
export const hostFor = (to: string): string | undefined =>
  githubRepository(to) === undefined ? gitHost(to) : "github.com";

/** The names of the lines in `.env` that hold the sign-in `of`. One line has the tokens of every host but GitHub. */
export const linesFor = (of: SignInOf): readonly string[] =>
  "host" in of
    ? [of.host === "github.com" ? "NNTP2_GITHUB_TOKEN" : "NNTP2_HOST_TOKENS"]
    : "firebase" in of
      ? [`NNTP2_${of.firebase}_KEY_FILE`]
      : [`NNTP2_${of.name}_KEY_ID`, `NNTP2_${of.name}_SECRET`];

/**
 * What to do for a sign-in that is missing or was refused, as the end of a message that the page shows beside the form
 * for it.
 */
export const howToSignIn = (of: SignInOf): string =>
  "host" in of
    ? `Run "nntp2 sign-in set ${of.host}", or give it to the app where it asks for the token.`
    : "firebase" in of
      ? `Run "nntp2 sign-in set --key-file <path> ${of.firebase}", or give it to the app where it asks for the key file.`
      : `Run "nntp2 sign-in set --bucket ${of.name}", or give it to the app where it asks for the key.`;

/** How a push to `to` is signed in. `tokens` are the hosts that `.env` has a token for. */
export function signInFor(to: string, tokens: ReadonlySet<string>): Destination["signIn"] {
  const host = hostFor(to);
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
    ...(signIn === "token" ? { signInOf: { host: hostFor(to)! } } : {}),
  };
}

/** What people call each host that takes a whole site at once. */
export const SITE_HOSTS: Readonly<Record<SiteSettings["kind"], string>> = {
  firebase: "Firebase Hosting",
};

/** What signs in to the site that `target` names. */
export const signInOfSite = ({ signIn }: Pick<SiteSettings, "signIn">): SignInOf => ({ firebase: signIn });

function siteDestination(location: string, target: SiteSettings): Destination {
  return {
    name: SITE_HOSTS[target.kind],
    readAt: location,
    publishesWith: `an upload of the whole site, to ${hostOf(location)} at ${SITE_HOSTS[target.kind]}`,
    signIn: "key",
    signsInWith: "a key file, whose path is in .env",
    signInOf: signInOfSite(target),
  };
}

function staticDestination(location: string, target: TargetSettings | undefined): Destination {
  if (target !== undefined && isSite(target)) return siteDestination(location, target);
  const profile = target?.kind === "s3" ? profileOf(target.signIn) : undefined;
  const host = target?.kind === "s3" && target.sharedBy === undefined ? guestHostAt(target.endpoint) : undefined;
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
    signsInWith: profile === undefined ? SIGNS_IN[signIn] : `the profile ${profile} of Amazon's command-line tool`,
    ...(target?.kind === "s3" && profile === undefined ? { signInOf: { name: target.signIn } } : {}),
    ...(target?.kind === "s3" && target.sharedBy !== undefined ? { sharedBy: target.sharedBy } : {}),
    ...(target?.kind === "s3" && host !== undefined
      ? { shareable: { host, bucket: target.bucket, region: target.region } }
      : {}),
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
