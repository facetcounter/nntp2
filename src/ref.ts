/**
 * A reference to content: `<userid>/<contentid>`, or with `/<version>` to
 * point at one version. Without a version it means the latest.
 */
export interface Ref {
  readonly user: string;
  readonly id: string;
  readonly version?: number;
}

const USER = /^[0-9a-f]{64}$/;
const ID = /^[0-9a-f]{32}$/;
const VERSION = /^[1-9][0-9]*$/;

/** Parses a reference. Returns undefined if it is not well formed. */
export function parseRef(text: string): Ref | undefined {
  const [user, id, version, ...extra] = text.split("/");
  if (user === undefined || id === undefined || extra.length > 0) return undefined;
  if (!USER.test(user) || !ID.test(id)) return undefined;
  if (version === undefined) return { user, id };
  if (!VERSION.test(version)) return undefined;
  const n = Number(version);
  return Number.isSafeInteger(n) ? { user, id, version: n } : undefined;
}

export function formatRef(ref: Ref): string {
  const base = `${ref.user}/${ref.id}`;
  return ref.version === undefined ? base : `${base}/${ref.version}`;
}
