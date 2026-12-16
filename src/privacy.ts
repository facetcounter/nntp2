/**
 * What the command and the app both say about what is private, and how they
 * divide what is not published. Words and types only, so that a page can use it.
 */
import type { Change, ItemView, PublishState, ReaderView } from "./views.ts";

/** Shown before a private post is signed, and before one is published. */
export const PRIVATE_WARNING =
  "Only the people you chose can open this. It stays encrypted in public for good. " +
  "If one of their keys ever leaks, it can be read. They can also copy it.";

/** Shown before a publish that commits something. It writes the index, which is not in the list of changes. */
export const INDEX_NOTE = "The list of what you publish is updated too.";

/** What to say where the user chose nobody. */
export const ONLY_YOU = "Only you can read this.";

/** What to call some people, in a list. One with no name is the start of their key. */
export function readerNames(readers: readonly ReaderView[]): string {
  const names = readers.map((r) => (r.me ? "you" : (r.name ?? `${r.publicKey.slice(0, 8)}…`)));
  // You first, as in "for you and Phil".
  const sorted = [...names.filter((n) => n === "you"), ...names.filter((n) => n !== "you")];
  return new Intl.ListFormat("en").format(sorted);
}

/** Who can read a private item, as its author says: a file cannot prove it. Undefined for a public one. */
export function whoCanRead(item: ItemView): string | undefined {
  if (item.private === undefined) return undefined;
  const { to } = item.private;
  if (item.mine) return to.length === 0 ? ONLY_YOU : `You sent this to ${readerNames(to)}.`;
  const author = item.name ?? `${item.author.slice(0, 8)}…`;
  return `${author} says this is for ${readerNames(to)}.`;
}

/** The two halves of what is not published. Each has a warning of its own. */
export type Section = "public" | "private";

/** What one section holds: its changes, and how many commits that are not pushed changed something in it. */
export interface SectionState {
  readonly changes: readonly Change[];
  readonly unpushed: number;
  readonly empty: boolean;
}

export function sectionOf(state: PublishState, section: Section): SectionState {
  const changes = state.changes.filter((c) => c.private === (section === "private"));
  const unpushed = section === "private" ? state.unpushedPrivate : state.unpushedPublic;
  return { changes, unpushed, empty: changes.length === 0 && unpushed === 0 };
}
