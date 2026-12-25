/** What each host in this directory gives to `repository connect`. Node only. */
import { HostRefusal, type S3Key } from "../targets/s3.ts";
import type { S3Settings } from "../targets/target.ts";

/** The host said no, or did something else than expected. The message says what to do, and has no key or token in it. */
export class ConnectError extends Error {}

/** The host has a bucket of that name already, and it is someone else's. */
export class NameTaken extends ConnectError {}

export const AGAIN = "When that is put right, connect again: it goes on with the same bucket.";
/** For a key that may not do what `needs` says. */
export const mayNot = (needs: string): string =>
  `The key may not do that. It needs ${needs}, as the README says under "Connecting an account you have". ${AGAIN}`;

/** Runs `work`, and adds what to do to a refusal of the host. */
export async function advised<T>(work: () => Promise<T>, advice: (code: string | undefined) => string): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (!(e instanceof HostRefusal)) throw e;
    throw new ConnectError(`${e.message.replace(/\.$/, "")}. ${advice(e.code)}`, { cause: e });
  }
}

/** Where a bucket is, but for the name of its sign-in. */
export interface Made {
  readonly settings: Pick<S3Settings, "endpoint" | "region" | "bucket" | "publicRead">;
  /** The `files+https` address that people read it at. */
  readonly location: string;
}

export interface Connection {
  /** Asks the host who is signed in. Throws when nobody is. */
  who(): Promise<string>;
  /**
   * Makes the bucket called `name`, unless this account has it already. Throws `NameTaken` when another has.
   * A host that makes the key for it calls `keep` with one as soon as it has it, unless `hasKey`.
   */
  make(name: string, keys: { readonly hasKey: boolean; keep(key: S3Key): Promise<void> }): Promise<Made>;
  /** Lets anyone read the bucket that `make` gave. */
  open(name: string): Promise<void>;
}

/** How long to wait before each time that something is looked at again, in milliseconds. An object, so that a test can set it. */
export const patience: { waits: readonly number[] } = { waits: [1000, 2000, 4000, 8000, 15_000] };

/** Runs `look` until it gives something, or the waits are over. */
export async function waitFor<T>(look: () => Promise<T | undefined>): Promise<T | undefined> {
  for (const wait of [0, ...patience.waits]) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const found = await look();
    if (found !== undefined) return found;
  }
  return undefined;
}
