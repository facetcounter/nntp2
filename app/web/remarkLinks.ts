/** Marks each link to an item in the words of another, and the paragraphs that such a link has to itself. */
import { linkedBy } from "../../src/links.ts";
import { formatRef } from "../../src/ref.ts";

/**
 * The properties that a link to an item and a card have in what is drawn, each
 * with the item: `<public key>/<contentid>`. Nothing that an author writes can set them.
 */
export const LINK_PROPERTY = "dataItem";
export const CARD_PROPERTY = "dataCard";

/** The most cards that one item shows. The links after them are links in the words. */
export const MAX_CARDS = 5;

/** As much of a node of parsed Markdown as this needs. */
interface MarkdownNode {
  readonly type: string;
  readonly url?: string;
  readonly children?: readonly MarkdownNode[];
  data?: { readonly hName?: string; readonly hProperties: Readonly<Record<string, string>> };
}

/** `items` are those that the reader can say something of. A link to any other is its words. */
export function remarkLinks({ items }: { readonly items: ReadonlySet<string> }) {
  return (tree: MarkdownNode): void => {
    if (items.size === 0) return;
    let cards = 0;
    const named = (node: MarkdownNode): string | undefined => {
      const ref = node.type === "link" ? linkedBy(node.url!) : undefined;
      const item = ref && formatRef(ref);
      return item !== undefined && items.has(item) ? item : undefined;
    };
    const mark = (node: MarkdownNode): void => {
      const item = named(node);
      if (item !== undefined) node.data = { hProperties: { [LINK_PROPERTY]: item } };
      const [only, ...more] = node.children ?? [];
      const alone = node.type === "paragraph" && more.length === 0 && only !== undefined ? named(only) : undefined;
      if (alone !== undefined && cards < MAX_CARDS) {
        cards++;
        // No `p`, which cannot hold what a card does. The words stay, for a card that has none of its own.
        node.data = { hName: "div", hProperties: { [CARD_PROPERTY]: alone } };
        return;
      }
      for (const child of node.children ?? []) mark(child);
    };
    mark(tree);
  };
}
