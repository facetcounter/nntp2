/**
 * The feed: what the reader shows, built from items already read and
 * verified. No Node code, so the browser reader can use it too.
 */
import type { Item } from "./item.ts";
import type { Profile } from "./profile.ts";
import { formatRef } from "./ref.ts";
import type { Feed, ItemView } from "./views.ts";

export type { Feed, ItemView };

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

/**
 * Builds the feed: for each piece of content, its highest version, and of
 * those only the posts, which have no `ref`, newest first by the time the
 * author claims for the first version you have.
 */
export function buildFeed(items: readonly Item[], me: string, names: ReadonlyMap<string, string>): Feed {
  const byContent = new Map<string, { latest: Item; earliest: Item }>();
  for (const item of items) {
    const id = `${item.key.author}/${item.key.id}`;
    const seen = byContent.get(id);
    if (seen === undefined) {
      byContent.set(id, { latest: item, earliest: item });
      continue;
    }
    if (item.key.version > seen.latest.key.version) seen.latest = item;
    if (item.key.version < seen.earliest.key.version) seen.earliest = item;
  }
  const posts = [...byContent.values()]
    .filter(({ latest }) => latest.refs.length === 0)
    .map(({ latest, earliest }) => view(latest, earliest.created, me, names))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { posts };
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
