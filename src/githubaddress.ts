/**
 * The addresses of repositories: those on GitHub in the forms people copy them
 * in, the one people read you at and the one you push to, and what someone may
 * type to say whom they want to read. Runs in a browser.
 */
import { addressWord, inTurnLines, type Shell, shellWord } from "./shell.ts";
import { filesAt, isStatic } from "./staticaddress.ts";

export interface GitHubRepository {
  /** The user or organisation it belongs to. */
  readonly account: string;
  readonly name: string;
}

const ACCOUNT = "[A-Za-z0-9][A-Za-z0-9_-]{0,38}";
const NAME = "[A-Za-z0-9._-]{1,100}";
/** An address in a browser, with or without its start, of the repository or of any page in it. */
const WEB = new RegExp(`^(?:https?://)?(?:www\\.)?github\\.com/(${ACCOUNT})/(${NAME})(?:[/?#].*)?$`, "i");
const SSH = new RegExp(`^(?:ssh://)?git@github\\.com[:/](${ACCOUNT})/(${NAME})/?$`, "i");
/** `@<account>`, the address of an account's page, or the name alone. */
const ACCOUNT_ONLY = new RegExp(`^(?:@|(?:https?://)?(?:www\\.)?github\\.com/)?(${ACCOUNT})/?$`, "i");
const SHORT = new RegExp(`^(${ACCOUNT})/(${NAME})$`);

function repository(match: RegExpExecArray | null): GitHubRepository | undefined {
  const name = match?.[2]!.replace(/\.git$/i, "");
  return match === null || !name || /^\.+$/.test(name) ? undefined : { account: match[1]!, name };
}

/** The repository on GitHub that `address` names, or undefined when it names none. */
export function githubRepository(address: string): GitHubRepository | undefined {
  return repository(WEB.exec(address)) ?? repository(SSH.exec(address));
}

export const httpsAddress = ({ account, name }: GitHubRepository) => `https://github.com/${account}/${name}.git`;

/**
 * The address to give git for `address`. The address of a page on GitHub
 * becomes that of its repository. Any other stays as it is.
 */
export function gitAddress(address: string): string {
  const found = repository(WEB.exec(address));
  return found === undefined ? address : httpsAddress(found);
}

/**
 * `address` with no user name or password in it. One over SSH keeps its user
 * name, such as `git`, because SSH needs it and it is no secret.
 */
function withoutSignIn(address: string): string {
  return isSsh(address)
    ? address.replace(/^([a-z0-9+.-]+:\/\/[^/?#:@]*):[^/?#]*@/i, "$1@")
    : address.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/?#]*@/i, "$1");
}

/**
 * The address to read someone else at, for one that was typed or pasted: as
 * `gitAddress` gives it, and with no sign-in, which reading never uses. A
 * connection's address is published, and a token in it would be too.
 */
export const readingAddress = (address: string) => gitAddress(withoutSignIn(address));

/** Whether git reaches `address` over SSH: `ssh://…`, or `<user>@<host>:<path>` with or without the user. */
export function isSsh(address: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(address)) return /^(git\+)?ssh(\+git)?:/i.test(address);
  // Not `C:\`, a path on Windows, or `<helper>::<address>`.
  return /^[^/:]+:(?!:)/.test(address) && !/^[a-z]:[\\/]/i.test(address);
}

/** A host in `NNTP2_HOST_TOKENS`: a name such as `codeberg.org`, in lower case, with no port, user or path. */
export const TOKEN_HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * The name of the host that git reaches `address` at, in lower case, such as
 * `codeberg.org`: over HTTPS with its port when it is not 443, and over SSH
 * without its port, which is SSH's. Undefined for any other address.
 */
export function gitHost(address: string): string | undefined {
  if (/^https:\/\//i.test(address)) {
    try {
      return new URL(address).host.toLowerCase();
    } catch {
      return undefined;
    }
  }
  if (!isSsh(address)) return undefined;
  const found = /^[a-z0-9+.-]+:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(address) ?? /^(?:[^/:@]*@)?([^/:]+):/.exec(address);
  return found?.[1]?.toLowerCase();
}

/**
 * The address people read, with no sign-in, for a repository that you reach at
 * `address`. Undefined for an SSH address on a host other than GitHub, because
 * the public one cannot be known from it. Never holds a user name or a password.
 */
export function publicAddress(address: string): string | undefined {
  const bare = withoutSignIn(address);
  const found = githubRepository(bare);
  if (found !== undefined) return httpsAddress(found);
  return isSsh(bare) ? undefined : bare;
}

/**
 * Whether people read the same repository at both addresses, as far as can be
 * told without reading them. GitHub does not tell names apart by their case.
 */
export function sameAddress(a: string, b: string): boolean {
  const plain = (address: string): string => {
    if (isStatic(address)) return oneSpelling(withoutSignIn(address));
    const found = githubRepository(withoutSignIn(address));
    return found === undefined ? (publicAddress(address) ?? address) : httpsAddress(found).toLowerCase();
  };
  return plain(a) === plain(b);
}

/** The address of a static host as the parser writes it, with its host in lower case. A malformed one stays as it is. */
function oneSpelling(address: string): string {
  try {
    return `files+${filesAt(address) ?? address}`;
  } catch {
    return address;
  }
}

/** The two addresses of your own repository. */
export interface OwnAddresses {
  /** Where people read you. */
  readonly location: string;
  /** Where this computer pushes, when it is another one. */
  readonly push?: string;
}

/**
 * Works out the two addresses from the one the user gave, and from `push` if
 * they gave the one to push to as well. Throws when people could not be given
 * the first. The message says what to do.
 */
export function ownAddresses(given: string, push?: string): OwnAddresses {
  for (const address of [given, push ?? ""]) {
    if (/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*:[^/?#]*@/i.test(address)) {
      throw new Error("That address has a password in it. Give it without one, and sign in to the host with git.");
    }
  }
  if (isStatic(given) || isStatic(push ?? "")) {
    if (push !== undefined) throw new Error("A static host has no address to push to. Say where your files are put.");
    filesAt(given);
    return { location: given };
  }
  const location = publicAddress(given);
  if (location === undefined) {
    throw new Error("People read you over HTTPS. Give that address, and this one as the address to push to.");
  }
  const to = gitAddress(push ?? given);
  return { location, ...(to === location ? {} : { push: to }) };
}

/** The commands that give the clone at `meDir`, whose `origin` is the SSH address `origin`, an address to be read at. */
export function separateAddresses(meDir: string, origin: string, shell: Shell): string {
  const [dir, address] = [shellWord(meDir, shell), addressWord(origin, shell)];
  return inTurnLines(
    [`cd ${dir}`, `git remote set-url --push origin ${address}`, "git remote set-url origin <the HTTPS address>"],
    shell,
  );
}

/** Whom someone wants to read: an account on GitHub, or the git address of a repository anywhere. */
export type Who = { readonly account: string } | { readonly location: string };

/** Reads what someone typed or pasted. Undefined when it can be neither. */
export function readWho(text: string): Who | undefined {
  const who = withoutSignIn(text.trim());
  if (who === "" || /\s/.test(who)) return undefined;
  const account = ACCOUNT_ONLY.exec(who)?.[1];
  if (account !== undefined) return { account };
  const short = repository(SHORT.exec(who));
  if (short !== undefined) return { location: httpsAddress(short) };
  // Any other address has a host or is a path, and either has one of these.
  return /[/:]/.test(who) ? { location: readingAddress(who) } : undefined;
}
