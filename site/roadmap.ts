/**
 * The roadmap on the site, made from the files in `docs/plans/`. This file turns
 * one plan into one entry and says which heading it goes under. It reads no
 * files itself: `scripts/site.ts` does that when the site is built.
 */

/** The folder a plan is in: `done`, `ready`, `reviews` or `todo`. */
export type State = "done" | "ready" | "reviews" | "todo";
export const STATES: readonly State[] = ["done", "ready", "reviews", "todo"];

/** What the site calls each folder. */
export const STATE_NAME: Record<State, string> = {
  done: "Built",
  ready: "Ready to build",
  reviews: "Review needed",
  todo: "Idea",
};

export interface Plan {
  /** The file's name without `.md`. It stays the same in every folder. */
  readonly name: string;
  readonly state: State;
  readonly title: string;
  /** The plan's first paragraph, as plain text. Backticks are kept. */
  readonly summary: string;
  /** The plans that must be built first, from the `After:` line. */
  readonly after: readonly string[];
  /** Whether the plan has `Priority: low`. */
  readonly low: boolean;
  readonly theme: string;
}

/** The headings of the roadmap, in the order they are shown. */
export const THEME_ORDER: readonly string[] = [
  "Writing and reading",
  "Identity and connections",
  "Privacy",
  "Groups and community",
  "Hosting and reach",
  "The app",
  "The project",
  "Under the hood",
];

/** The heading for a plan that `THEMES` does not list. */
export const OTHER = "Under the hood";

/** Which heading each plan goes under, by the plan's name. */
export const THEMES: Readonly<Record<string, string>> = {
  post: "Writing and reading",
  reply: "Writing and reading",
  "edit-and-remove": "Writing and reading",
  "discard-unpublished": "Writing and reading",
  media: "Writing and reading",
  "render-markdown": "Writing and reading",
  "item-links": "Writing and reading",
  "links-in-private-items": "Writing and reading",
  "tags-in-messages": "Writing and reading",
  "reader-wide-search": "The app",
  "hosting-tabs": "The app",
  mentions: "Writing and reading",
  "reactions-to-messages": "Writing and reading",
  "emoji-in-the-box": "The app",
  acknowledgements: "Writing and reading",
  "trustworthy-items": "Writing and reading",
  "web-annotations": "Writing and reading",
  "photo-feed": "Writing and reading",
  "photo-albums": "Writing and reading",
  recipes: "Writing and reading",

  "keygen-and-profile": "Identity and connections",
  "new-key": "Identity and connections",
  "existing-identity": "Identity and connections",
  init: "Identity and connections",
  publish: "Identity and connections",
  "publish-first-profile": "Identity and connections",
  connect: "Identity and connections",
  "connection-line": "Identity and connections",
  "easier-connections": "Identity and connections",
  "share-connection": "Identity and connections",
  "two-way-connections": "Identity and connections",
  "calendar-only-follow": "Identity and connections",
  connections: "Identity and connections",
  disconnect: "Identity and connections",
  pull: "Identity and connections",
  verify: "Identity and connections",
  "publish-modes": "Identity and connections",
  "read-anonymously": "Identity and connections",
  "connections-page": "Identity and connections",
  "connection-qualifiers": "Identity and connections",
  ghosts: "Writing and reading",
  "ghosts-in-threads": "Writing and reading",
  "ghost-post-placeholder": "Writing and reading",
  "place-missing-connection-replies": "Writing and reading",

  "private-posts": "Privacy",
  "private-images": "Privacy",
  "private-posts-review": "Privacy",
  signal: "Privacy",
  "encryption-explainers": "Privacy",
  "encryption-diagrams": "Privacy",

  "group-messages": "Groups and community",
  "member-address-changes": "Groups and community",
  "group-keys": "Groups and community",
  "group-votes": "Groups and community",
  "group-votes-review": "Groups and community",
  "voter-names": "Groups and community",
  "ranked-choice": "Groups and community",
  "secret-ballots": "Groups and community",
  reputation: "Groups and community",
  "shared-authority": "Groups and community",
  tags: "Groups and community",
  "tag-list": "Groups and community",
  "group-titles": "Groups and community",
  sanitizers: "Writing and reading",
  "format-specification": "Writing and reading",
  violations: "Writing and reading",
  "post-floods": "Writing and reading",
  "imitated-app-text": "Writing and reading",
  events: "Groups and community",
  "private-events": "Groups and community",
  "private-memory": "Privacy",
  "have-the-thing": "Privacy",
  calendar: "Groups and community",
  offers: "Groups and community",
  "scheduled-offers": "Groups and community",

  "where-you-publish": "Hosting and reach",
  "git-hosts": "Hosting and reach",
  "move-host": "Hosting and reach",
  "static-hosting": "Hosting and reach",
  "browser-reader": "Hosting and reach",
  "index-json": "Hosting and reach",
  "signed-index": "Hosting and reach",
  "blob-storage": "Hosting and reach",
  "env-file": "Hosting and reach",
  site: "Hosting and reach",
  "simpler-overview": "Hosting and reach",
  "getting-started": "Hosting and reach",
  "one-line-install": "Hosting and reach",
  windows: "Hosting and reach",
  "desktop-app": "Hosting and reach",
  "without-node": "Hosting and reach",
  "key-in-the-browser": "Hosting and reach",

  "local-app": "The app",
  "app-layout": "The app",
  preferences: "The app",
  "update-app": "The app",
  themes: "The app",
  accessibility: "The app",
  "emoji-picker": "The app",
  "image-sizes": "The app",
  localization: "The app",
  "field-words": "The app",
  "two-arrangements": "The app",
  "text-size": "The app",
  "tab-update-marks": "The app",
  "columns-under-the-top": "The app",
  "pull-to-fetch": "The app",
  "return-sends-and-publishes": "The app",

  ethics: "The project",
  funding: "The project",
  "getting-users": "The project",
  "version-1": "The project",
  "release-channels": "The project",
};

/** Markdown reduced to text: a link becomes its words, and emphasis marks go. Backticks stay. */
export function plain(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reads one plan. The title is the first `# ` line. The summary is the first
 * paragraph of plain prose after it: not a heading, not the `After:` or
 * `Priority:` line, not a list and not a table.
 */
export function parsePlan(name: string, state: State, text: string): Plan {
  const lines = text.split("\n");
  const titleAt = lines.findIndex((line) => line.startsWith("# "));
  const title = titleAt === -1 ? name : plain(lines[titleAt]!.slice(2));

  const blocks = lines
    .slice(titleAt + 1)
    .join("\n")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== "");

  let after: string[] = [];
  let low = false;
  let summary = "";
  for (const block of blocks) {
    const afterLine = /^After:\s*(.*)$/.exec(block);
    if (afterLine !== null) {
      after = afterLine[1]!
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "");
      continue;
    }
    const priority = /^Priority:\s*(\w+)/.exec(block);
    if (priority !== null) {
      low = priority[1]!.toLowerCase() === "low";
      continue;
    }
    if (summary === "" && !/^(#|\d+\.\s|[-*]\s|\||```)/.test(block)) summary = plain(block);
  }
  return { name, state, title, summary, after, low, theme: THEMES[name] ?? OTHER };
}

/** The address of a plan's file on GitHub. */
export function planUrl(repo: string, plan: Pick<Plan, "name" | "state">): string {
  return `${repo}/blob/main/docs/plans/${plan.state}/${plan.name}.md`;
}
