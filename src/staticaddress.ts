/**
 * The address of a static host: `files+https://<address>/`, where a user's
 * files are plain files over HTTPS and not in a git repository. See "A static
 * host" in docs/format.md. Runs in a browser.
 */

const START = "files+https://";

/** An address that cannot be one of a static host, although it starts as one. The message says why. */
export class BadAddress extends Error {}

/** Whether `location` is that of a static host, well formed or not. Any other address is for git. */
export const isStatic = (location: string): boolean => /^files\+/i.test(location);

/**
 * The HTTPS address that the files are under, with `/` at the end, for the
 * `location` of a static host. Undefined for an address that is for git.
 * Throws `BadAddress` for one that starts as a static host's and is malformed.
 */
export function filesAt(location: string): string | undefined {
  if (!isStatic(location)) return undefined;
  if (!location.startsWith(START)) throw new BadAddress(`the address of a static host starts with ${START}`);
  if (/[\s?#\\]/.test(location))
    throw new BadAddress('the address of a static host has no space, "?", "#" or "\\" in it');
  if (/^[^/]*@/.test(location.slice(START.length))) {
    throw new BadAddress("the address of a static host has no user name or password in it, because it is published");
  }
  if (!location.endsWith("/")) throw new BadAddress('the address of a static host ends with "/"');
  try {
    // Without the prefix, so that the parser knows the scheme, and writes the host and the path in one way.
    return new URL(location.slice("files+".length)).href;
  } catch {
    throw new BadAddress(`${location} is not an address`);
  }
}

/** Said when only the address is given. It does not tell whose files to read there. */
export const NEEDS_KEY =
  "This address does not say whose it is. Give their whole connection line, which has their public key too.";

/** Said of someone who is not a connection. Their copies are clones, and what looks for a reply asks git. */
export const ONLY_CONNECTIONS = "This is a static host, and nntp2 reads only connections there so far.";
