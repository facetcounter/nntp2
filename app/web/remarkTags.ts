/** Makes a link of each tag that is written in the words of an item and that the item has. */
import { writtenTags } from "../../src/tags.ts";

/** The property that a link to a tag has in what is drawn, with the tag. Nothing that an author writes can set it. */
export const TAG_PROPERTY = "dataTag";

/** As much of a node of parsed Markdown as this needs. */
interface MarkdownNode {
  readonly type: string;
  readonly value?: string;
  children?: MarkdownNode[];
  readonly url?: string;
  readonly data?: { readonly hProperties: Readonly<Record<string, string>> };
}

/** What holds words directly. In anything else inside one, such as bold text, a mark comes before the first word. */
const BLOCKS = new Set(["paragraph", "heading", "tableCell"]);

/** A link cannot be in a link. */
const LINKS = new Set(["link", "linkReference"]);

/** `tags` are those the item has. Each one that gets a link is added to `linked`. */
export function remarkTags({ tags, linked }: { readonly tags: readonly string[]; readonly linked: Set<string> }) {
  const linkIn = (parent: MarkdownNode): void => {
    if (tags.length === 0 || parent.children === undefined || LINKS.has(parent.type)) return;
    const nodes = parent.children;
    /** Whether what is beside a text ends a word: the edge of a block, or a new line. */
    const ends = (beside: MarkdownNode | undefined) =>
      beside === undefined ? BLOCKS.has(parent.type) : beside.type === "break";
    parent.children = nodes.flatMap((node, i) => {
      if (node.type !== "text") {
        linkIn(node);
        return [node];
      }
      const text = node.value!;
      const parts: MarkdownNode[] = [];
      let from = 0;
      for (const { tag, start, end } of writtenTags(text)) {
        if (!tags.includes(tag)) continue;
        // `#bread` with a code span or bold text right against it is another word, and no tag.
        if (start === 0 && !ends(nodes[i - 1])) continue;
        if (!/\s/.test(text.slice(end)) && !ends(nodes[i + 1])) continue;
        if (start > from) parts.push({ type: "text", value: text.slice(from, start) });
        parts.push({
          type: "link",
          url: "",
          data: { hProperties: { [TAG_PROPERTY]: tag } },
          children: [{ type: "text", value: text.slice(start, end) }],
        });
        linked.add(tag);
        from = end;
      }
      if (from === 0) return [node];
      if (from < text.length) parts.push({ type: "text", value: text.slice(from) });
      return parts;
    });
  };
  return linkIn;
}
