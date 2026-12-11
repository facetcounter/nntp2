/**
 * The feed: what the reader shows, built from items already read and
 * verified. No Node code, so the browser reader can use it too.
 */
import { type Item, isReaction, reactionEmoji } from "./item.ts";
import type { Profile } from "./profile.ts";
import { formatRef, type Ref } from "./ref.ts";
import type { Feed, ItemView, MissingView, ReactionView, ThreadView } from "./views.ts";

export type { Feed, ItemView, MissingView, ReactionView, ThreadView };

/**
 * What you call each author: your own handle for yourself, and for each
 * connection your alias, else the handle in your `connection` line. Never
 * the handle a stranger's profile claims. See "Trust" in the README.
 */
export function feedNames(own: Profile): Map<string, string> {
  const names = new Map<string, string>();
  for (const c of own.connections) {
    const name = c.alias ?? c.handle;
    if (name !== undefined && !names.has(c.publicKey)) names.set(c.publicKey, name);
  }
  if (own.handle !== undefined) names.set(own.publicKey, own.handle);
  return names;
}

/** One piece of content: the highest and lowest versions of it you have. */
interface Content {
  latest: Item;
  earliest: Item;
}

/** `<public key>/<contentid>`: one piece of content, whatever the version. */
function contentKey(ref: Ref): string {
  return `${ref.author}/${ref.id}`;
}

/**
 * Builds the feed as threads. Each piece of content shows its highest
 * version. A post, which has no `ref`, starts a thread. A reply sits under
 * the content its first `ref` names. A reaction is counted on the content
 * its `ref` names and never shown as a reply. Content that responses refer
 * to and that is not here becomes a placeholder, which starts a thread of
 * its own. Threads are newest first: a post by the time the author claims
 * for the first version you have, a placeholder by its earliest response.
 */
export function buildFeed(items: readonly Item[], me: string, names: ReadonlyMap<string, string>): Feed {
  const byContent = new Map<string, Content>();
  for (const item of items) {
    const id = contentKey(item.key);
    const seen = byContent.get(id);
    if (seen === undefined) {
      byContent.set(id, { latest: item, earliest: item });
      continue;
    }
    if (item.key.version > seen.latest.key.version) seen.latest = item;
    if (item.key.version < seen.earliest.key.version) seen.earliest = item;
  }

  /** Content shown in a thread: everything but reactions. */
  const shown = new Map<string, Content>();
  /** For each piece of content, the replies to it. */
  const children = new Map<string, string[]>();
  /** For each piece of content, each emoji and the public keys that added it. */
  const reactions = new Map<string, Map<string, Set<string>>>();
  /** For each piece of content, when its earliest response was made. */
  const firstResponse = new Map<string, number>();

  for (const [id, content] of byContent) {
    const { latest, earliest } = content;
    if (isReaction(latest)) {
      const target = contentKey(latest.refs[0]!);
      const emoji = reactionEmoji(latest);
      const byEmoji = reactions.get(target) ?? new Map<string, Set<string>>();
      reactions.set(target, byEmoji);
      const who = byEmoji.get(emoji) ?? new Set<string>();
      byEmoji.set(emoji, who);
      who.add(latest.key.author);
    } else {
      shown.set(id, content);
      if (latest.refs.length === 0) continue;
      const target = contentKey(latest.refs[0]!);
      children.set(target, [...(children.get(target) ?? []), id]);
    }
    const target = contentKey(latest.refs[0]!);
    const at = Date.parse(earliest.created);
    firstResponse.set(target, Math.min(firstResponse.get(target) ?? at, at));
  }

  const visited = new Set<string>();
  const roots: { at: number; key: string; thread: ThreadView }[] = [];

  const reactionViews = (id: string): ReactionView[] =>
    [...(reactions.get(id) ?? new Map<string, Set<string>>())]
      .map(([emoji, who]) => ({
        emoji,
        count: who.size,
        mine: who.has(me),
        names: [...who].flatMap((key) => names.get(key) ?? []).sort(),
      }))
      .sort((a, b) => b.count - a.count || compare(a.emoji, b.emoji));

  /** The thread under `id`. `above` holds `id` and everything above it, so a loop is not followed. */
  const thread = (id: string, above: ReadonlySet<string>, shownVersion?: number): ThreadView => {
    visited.add(id);
    const content = shown.get(id);
    const replies = (children.get(id) ?? [])
      .filter((child) => !above.has(child))
      .map((child) => shown.get(child)!)
      .sort((a, b) => Date.parse(a.earliest.created) - Date.parse(b.earliest.created) || compare(contentKey(a.latest.key), contentKey(b.latest.key)))
      .map((child) => {
        const key = contentKey(child.latest.key);
        return thread(key, new Set([...above, key]), content?.latest.key.version);
      });
    const base = { replies, reactions: reactionViews(id) };
    if (content === undefined) {
      const [author] = id.split("/") as [string];
      const name = names.get(author);
      return { missing: { ref: id, author, ...(name === undefined ? {} : { name }) }, ...base };
    }
    const toVersion = content.latest.refs[0]?.version;
    const other = shownVersion !== undefined && toVersion !== undefined && toVersion !== shownVersion;
    return {
      item: view(content.latest, content.earliest.created, me, names),
      ...(other ? { toVersion } : {}),
      ...base,
    };
  };

  for (const [id, { latest, earliest }] of shown) {
    if (latest.refs.length > 0) continue;
    roots.push({ at: Date.parse(earliest.created), key: id, thread: thread(id, new Set([id])) });
  }
  for (const id of new Set([...children.keys(), ...reactions.keys()])) {
    if (shown.has(id)) continue;
    roots.push({ at: firstResponse.get(id)!, key: id, thread: thread(id, new Set([id])) });
  }
  // What is left is replies in a loop, which no post or placeholder leads to.
  // The earliest of each loop starts a thread.
  const left = [...shown]
    .filter(([id]) => !visited.has(id))
    .sort(([a, x], [b, y]) => Date.parse(x.earliest.created) - Date.parse(y.earliest.created) || compare(a, b));
  for (const [id, { earliest }] of left) {
    if (visited.has(id)) continue;
    roots.push({ at: Date.parse(earliest.created), key: id, thread: thread(id, new Set([id])) });
  }

  roots.sort((a, b) => b.at - a.at || compare(a.key, b.key));
  return { threads: roots.map((r) => r.thread) };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function view(item: Item, created: string, me: string, names: ReadonlyMap<string, string>): ItemView {
  const name = names.get(item.key.author);
  const text = asText(item);
  return {
    key: formatRef(item.key),
    author: item.key.author,
    ...(name === undefined ? {} : { name }),
    mine: item.key.author === me,
    created,
    edited: item.key.version !== 1,
    type: item.type,
    ...(item.title === undefined ? {} : { title: item.title }),
    ...(text === undefined ? {} : { text }),
  };
}

/** The types shown as text. Markdown is shown as it is written, not rendered. */
const TEXT_TYPES = new Set(["text/markdown", "text/plain"]);

/** The body as text, if the type is a text type and the body is valid UTF-8. */
function asText(item: Item): string | undefined {
  const type = item.type.split(";")[0]!.trim().toLowerCase();
  if (!TEXT_TYPES.has(type)) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(item.body);
  } catch {
    return undefined;
  }
}
