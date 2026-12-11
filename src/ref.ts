import { PUBLIC_KEY } from "./keys.ts";

/**
 * A reference to content: `<public key>/<contentid>`, or with `/<version>` to
 * point at one version. Without a version it means the latest.
 */
export interface Ref {
  /** The author's public key. */
  readonly author: string;
  readonly id: string;
  readonly version?: number;
}

/** A content id: 32 lowercase hex characters. */
export const ID = /^[0-9a-f]{32}$/;
/** A version: a whole number from 1, with no leading zero. */
export const VERSION = /^[1-9][0-9]*$/;

/** Parses a reference. Returns undefined if it is not well formed. */
export function parseRef(text: string): Ref | undefined {
  const [author, id, version, ...extra] = text.split("/");
  if (author === undefined || id === undefined || extra.length > 0) return undefined;
  if (!PUBLIC_KEY.test(author) || !ID.test(id)) return undefined;
  if (version === undefined) return { author, id };
  if (!VERSION.test(version)) return undefined;
  const n = Number(version);
  return Number.isSafeInteger(n) ? { author, id, version: n } : undefined;
}

export function formatRef(ref: Ref): string {
  const base = `${ref.author}/${ref.id}`;
  return ref.version === undefined ? base : `${base}/${ref.version}`;
}
