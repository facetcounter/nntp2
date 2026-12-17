import type { Connections, Groups } from "../types.ts";
import { connectionName } from "./names.ts";

/** When anything was last fetched, or undefined if nothing ever was. */
export function lastFetched(list: Connections): string | undefined {
  return list.connections
    .flatMap((c) => c.fetchedAt ?? [])
    .reduce<string | undefined>((a, b) => (a === undefined || Date.parse(b) > Date.parse(a) ? b : a), undefined);
}

/**
 * The connections with what the last fetch warned about. Only the fetch
 * itself knows that someone could not be reached, so a read that comes after
 * it does not say so. A warning goes once that person's copy is newer.
 */
export function withFetchWarnings(list: Connections, fetched: Connections | undefined): Connections {
  if (fetched === undefined) return list;
  return {
    ...list,
    connections: list.connections.map((c) => {
      const then = fetched.connections.find((f) => f.connection.publicKey === c.connection.publicKey);
      if (then === undefined || then.fetchedAt !== c.fetchedAt) return c;
      return {
        ...c,
        warnings: [...new Set([...then.warnings, ...c.warnings])],
        ...(then.unreachable && { unreachable: true }),
        ...(then.elsewhere && { elsewhere: then.elsewhere }),
      };
    }),
  };
}

/** How a fetch came out, in words. */
export function fetchResult(fetched: Connections): string {
  if (fetched.connections.length === 0) return "You have no connections to fetch from.";
  const missed = fetched.connections.filter((c) => c.unreachable).map(connectionName);
  if (missed.length === 0) return "Fetched from all your connections.";
  return `Fetched. Could not reach ${new Intl.ListFormat(undefined, { type: "conjunction" }).format(missed)}.`;
}

/** What a fetch brought from other people, in words. `before` is undefined when nobody had looked at the groups. */
export function newMessages(before: Groups | undefined, { groups }: Groups): string {
  if (before === undefined) return "Fetched your messages.";
  const keys = ({ groups }: Groups) =>
    groups
      .flatMap((g) => g.messages)
      .filter((m) => !m.mine)
      .map((m) => m.key);
  const had = new Set(keys(before));
  const count = keys({ groups }).filter((key) => !had.has(key)).length;
  return count === 0 ? "There are no new messages." : `New messages: ${count.toLocaleString()}.`;
}
