/** Markdown to React elements, the same way in the page and in the worker that tries a text first. */
import ReactMarkdown, { type Options } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { remarkLinks } from "./remarkLinks.ts";
import { remarkTags } from "./remarkTags.ts";

/** Parses `text` now, and not when React draws what this returns. `tags` are those of the item: each that the text links to is added to `linked`. `items` are those that a link can lead to. */
export function parse(
  text: string,
  options: Pick<Options, "components" | "urlTransform"> = {},
  tags: readonly string[] = [],
  linked = new Set<string>(),
  items: ReadonlySet<string> = new Set(),
) {
  // The component has no hooks, so it can be called where there is no React.
  return ReactMarkdown({
    ...options,
    // The tags before the breaks, which cut up the text that a tag is found in.
    remarkPlugins: [remarkGfm, [remarkLinks, { items }], [remarkTags, { tags, linked }], remarkBreaks],
    children: text,
  });
}
