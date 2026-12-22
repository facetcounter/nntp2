/** What to call people. */
import type { ConnectionView } from "../types.ts";

/** The start and end of a public key. */
export function shortKey(id: string): string {
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

/** A web address as people say it: without how it is read, or the `.git` at the end. Any other, such as a path, is as it is. */
export function shortAddress(location: string): string {
  const web = /^(?:files\+)?https?:\/\/(.+?)(?:\.git)?\/*$/i.exec(location);
  return web?.[1] ?? location;
}

/**
 * What you call a connection: your alias, else the handle your connection
 * recorded, else the start of their key. The feed names authors the same way.
 */
export function connectionName({ connection }: ConnectionView): string {
  return connection.alias ?? connection.handle ?? shortKey(connection.publicKey);
}
