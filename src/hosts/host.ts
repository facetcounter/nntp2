/**
 * A git host that nntp2 can make the user's content repository on. Each one
 * gives the same three things: the account that is signed in, finding a
 * repository and making one. Any other host works too: the user makes the
 * repository there and gives its URL. Node only.
 */

/** The host could not be asked, or said no. The message says what to do. */
export class HostError extends Error {}

/** A repository on a host. */
export interface Hosted {
  /** Its git URL, over SSH or HTTPS as the user chose for that host. */
  readonly location: string;
  /** The address to push to, when it is another: the SSH one, when `location` is the one people read. */
  readonly push?: string;
  readonly isPublic: boolean;
}

export interface GitHost {
  /** Its name, as the user sees it in a message, such as "GitHub". */
  readonly name: string;
  /** The name of the account that is signed in. Throws a `HostError` when there is none. */
  account(): Promise<string>;
  /** The repository `<account>/<name>`, or undefined if the host has none. */
  find(fullName: string): Promise<Hosted | undefined>;
  /** Makes `<account>/<name>`, public and with nothing in it. */
  create(fullName: string): Promise<void>;
}
