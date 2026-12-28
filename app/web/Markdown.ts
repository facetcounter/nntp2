/**
 * Shows Markdown that someone else wrote. It becomes React elements, never
 * an HTML string, and HTML in the text is shown as text. See "The front end"
 * in the app skill.
 */
import {
  Component,
  createContext,
  createElement as h,
  Fragment,
  memo,
  type ReactNode,
  useContext,
  useState,
} from "react";
import type { Components } from "react-markdown";
import { FILE_NAME, SEALED_NAME } from "../../src/image.ts";
import type { LinkView } from "../types.ts";
import { ItemCard, ItemLink, LinkedItems } from "./ItemCard.tsx";
import { parse } from "./parse.ts";
import { CARD_PROPERTY, LINK_PROPERTY } from "./remarkLinks.ts";
import { TAG_PROPERTY } from "./remarkTags.ts";
import { tagPage } from "./usePage.ts";
import { useQuick } from "./useQuick.ts";

/** The address that a tag in the text around it leads to: the page of the tag, unless a page has one of its own. */
export const TagAddress = createContext<(tag: string) => string>(tagPage);

function TagLink({ tag, children }: { tag: string; children?: ReactNode }): ReactNode {
  return h("a", { href: useContext(TagAddress)(tag) }, children);
}

/** Longer text is shown as it is written. So is text that `useQuick` finds slow. */
const MAX_LENGTH = 50_000;

/**
 * The address to link to, or "" for none. Only whole web and mail addresses:
 * a relative one would point into this app, and `javascript:` would run.
 */
export function safeUrl(url: string): string {
  try {
    const { protocol, href } = new URL(url);
    return ["https:", "http:", "mailto:"].includes(protocol) ? href : "";
  } catch {
    return "";
  }
}

/** Where the server has the images in one person's `files/`. */
const FILES = "/api/file/get/";

/**
 * Where to load an image from: this app's own server, and only when the item
 * names the file in a header. An image of a private item is asked for with the
 * version that names it, which the server opens for its key. Any other image is
 * an address to link to, as `safeUrl` allows.
 */
function imageUrl(url: string, { author, files = [], version }: Omit<Shown, "text">): string {
  const name = url.startsWith("files/") ? url.slice("files/".length) : "";
  if (author !== undefined && files.includes(name)) {
    if (FILE_NAME.test(name)) return `${FILES}${author}/${name}`;
    if (SEALED_NAME.test(name) && version !== undefined) return `${FILES}${author}/${name}/${version}`;
  }
  return safeUrl(url);
}

const described = (alt: string | undefined) => `[image: ${alt || "no description"}]`;

/** An image from this app's server, or its description when it is missing or fails its check. */
function Picture({ src, alt }: { src: string; alt: string | undefined }): ReactNode {
  const [failed, setFailed] = useState(false);
  if (failed) return h("span", null, described(alt));
  return h("img", { src, alt: alt ?? "", title: alt, loading: "lazy", onError: () => setFailed(true) });
}

function link(url: string | undefined, children: ReactNode): ReactNode {
  if (!url) return h("span", null, children);
  // No opener and no referrer: the page it opens learns nothing about this one.
  return h("a", { href: url, title: url, target: "_blank", rel: "noopener noreferrer nofollow" }, children);
}

/** A heading in a post is smaller than the post's own title. */
const heading = ({ children }: { children?: ReactNode }) => h("h4", null, children);

const components: Components = {
  a: ({ node, href, children }) => {
    // Only `remarkTags` sets this. An address in the text that leads into this app is none: see `safeUrl`.
    const tag = node?.properties[TAG_PROPERTY];
    // And only `remarkLinks` this, as the one below.
    const item = node?.properties[LINK_PROPERTY];
    if (typeof item === "string") return h(ItemLink, { to: item }, children);
    return typeof tag === "string" ? h(TagLink, { tag }, children) : link(href, children);
  },
  div: ({ node, children }) => {
    const item = node?.properties[CARD_PROPERTY];
    return typeof item === "string" ? h(ItemCard, { to: item }, children) : h("div", null, children);
  },
  // Loading an image tells the site it is on who is reading, and when.
  // `imageUrl` gives an address on this server only for a file the item names.
  img: ({ src, alt }) =>
    typeof src === "string" && src.startsWith(FILES)
      ? h(Picture, { key: src, src, alt })
      : link(typeof src === "string" ? src : undefined, described(alt)),
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
};

const plain = (text: string) => h("p", { className: "text" }, text);

/** The tags of an item that nothing in its text links to, each a link to its page. */
function Tags({ tags }: { tags: readonly string[] }): ReactNode {
  if (tags.length === 0) return null;
  const links = tags.flatMap((tag) => [" ", h(TagLink, { key: tag, tag }, `#${tag}`)]);
  return h("p", { className: "small tags", "data-testid": "tags" }, "Tags:", ...links);
}

/** Shows the text as it is written if rendering it fails, so one post cannot break the page. */
// eslint-disable-next-line no-restricted-syntax -- React catches a failed render only in a class.
class Fallback extends Component<{ plain: ReactNode; children?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.plain : this.props.children;
  }
}

interface Shown {
  readonly text: string;
  /** The item's author and files, for the images it may show. */
  readonly author?: string;
  readonly files?: readonly string[];
  /** The version of the item that this is the text of, as `<contentid>/<version>`. Only an image of a private item needs it. */
  readonly version?: string;
  /** The tags it has. The rest of the `#words` in it are text. */
  readonly tags?: readonly string[];
  /** What its links to other items name. The rest of those links are their words. */
  readonly links?: readonly LinkView[];
}

/** The formatted text. Parsed again only when the item changes, and not each time the page around it does. */
const Formatted = memo(function Formatted(shown: Shown): ReactNode {
  const { text, tags = [], links = [] } = shown;
  const linked = new Set<string>();
  const options = {
    components,
    urlTransform: (url: string, key: string) => (key === "src" ? imageUrl(url, shown) : safeUrl(url)),
  };
  const items = new Map(links.map((link) => [link.ref, link]));
  const words = h("div", { className: "markdown" }, parse(text, options, tags, linked, new Set(items.keys())));
  return h(LinkedItems, { value: items }, words, h(Tags, { tags: tags.filter((tag) => !linked.has(tag)) }));
});

export function Markdown(props: Shown): ReactNode {
  const { text, tags = [] } = props;
  const quick = useQuick(text);
  // Nothing in a text that is not formatted is a link, so every tag is under it.
  const unformatted = h(Fragment, null, plain(text), h(Tags, { tags }));
  if (text.length > MAX_LENGTH || !quick) return unformatted;
  // The key gives an edited post a fresh start after a failure.
  return h(Fallback, { key: text, plain: unformatted }, h(Formatted, props));
}
