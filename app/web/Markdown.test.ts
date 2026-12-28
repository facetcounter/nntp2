import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fireEvent, render as draw, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { imageMarkdown } from "../../src/image.ts";
import { Markdown, safeUrl } from "./Markdown.ts";
import type { LinkView } from "../types.ts";
import { parse } from "./parse.ts";
import { isQuick, SHORT } from "./quick.ts";
import { BRIAN, MONDAY, PHIL, show } from "./testing.tsx";

vi.mock("./quick.ts", { spy: true });
vi.mock("./parse.ts", { spy: true });
vi.mock("./api.ts");

const render = (text: string, item: { author?: string; files?: string[]; tags?: string[]; version?: string } = {}) =>
  renderToStaticMarkup(createElement(Markdown, { text, ...item }));

test("Markdown is rendered, and a single line break is kept", () => {
  expect(render("**bold** and *soft* and `code`")).toMatch(
    /<strong>bold<\/strong> and <em>soft<\/em> and <code>code<\/code>/,
  );
  expect(render("- one\n- two")).toMatch(/<ul>\s*<li>one<\/li>\s*<li>two<\/li>\s*<\/ul>/);
  expect(render("one\ntwo")).toMatch(/one<br\/>\s*two/);
  expect(render("# Big"), "smaller than the post's title").toMatch(/<h4>Big<\/h4>/);
  expect(render("| a |\n|---|\n| b |")).toMatch(/<table>.*<td>b<\/td>/s);
  expect(render("```\nif (a < b)\n```")).toMatch(/<pre><code>if \(a &lt; b\)/);
});

test("HTML in a post is text, never HTML", () => {
  for (const html of [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "a <b onclick=x>b</b>",
    "<iframe src=//x></iframe>",
    "<style>*{}</style>",
  ]) {
    const out = render(html);
    expect(out, html).not.toMatch(/<(script|img|b|iframe|style)\b/);
    expect(out, html).toMatch(/&lt;/);
  }
});

test("only whole web and mail addresses become links", () => {
  expect(render("[x](https://a.example/b)")).toMatch(
    /<a href="https:\/\/a\.example\/b"[^>]*rel="noopener noreferrer nofollow"/,
  );
  expect(render("see https://a.example")).toMatch(/<a href="https:\/\/a\.example\/"/);
  expect(safeUrl("mailto:a@b.example")).toBe("mailto:a@b.example");
  for (const bad of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " java\nscript:alert(1)",
    "data:text/html,x",
    "file:///etc/passwd",
    "/api/identity/show",
    "//a.example",
    "#x",
    "vbscript:x",
  ]) {
    expect(safeUrl(bad), bad).toBe("");
  }
  expect(render("[x](javascript:alert(1)) [y](/api/identity/show) [z](&#106;avascript:alert(1))")).not.toMatch(/<a\b/);
});

const TAG_LINK = '<a href="#/tag/bread">';

test("a tag in the words is a link to its page only when the item has it", () => {
  const tags = ["bread", "rye"];
  expect(render("Proving #Bread, (#rye) and #oat.", { tags })).toBe(
    '<div class="markdown"><p>Proving <a href="#/tag/bread">#Bread</a>, (<a href="#/tag/rye">#rye</a>) and #oat.</p></div>',
  );
  expect(render("#bread")).not.toMatch(/<a\b/);
  for (const text of [
    "one\n#bread\ntwo",
    "- #bread",
    "# #bread",
    "> #bread",
    "**well, #bread it is**",
    "a  \n#bread",
  ]) {
    expect(render(text, { tags: ["bread"] }), text).toContain(`${TAG_LINK}#bread</a>`);
  }
});

test("a tag that nothing in the text links to is under it", () => {
  const row = '<p class="small tags" data-testid="tags">Tags: <a href="#/tag/bread">#bread</a></p>';
  for (const text of [
    "Proving",
    "`#bread`",
    "```\n#bread\n```",
    "[about #bread now](https://a.example)",
    "*#bread*",
    "#bread`x`",
    "#bread*x*",
    "`x`#bread",
  ]) {
    const out = render(text, { tags: ["bread"] });
    expect(out, text).toContain(row);
    expect(out.split(TAG_LINK), text).toHaveLength(2);
  }
  expect(render("#rye #oat", { tags: ["bread", "rye", "oat"] })).toContain(row);
  // Too long to be formatted, so nothing in it is a link.
  expect(render(`#bread ${"a".repeat(50_000)}`, { tags: ["bread"] })).toContain(row);
  expect(render("Proving")).not.toContain("Tags:");
});

test("no address that an author writes leads to a page of this app", () => {
  for (const text of ["[x](#/tag/bread)", "[x][y]\n\n[y]: #/tag/bread", "<#/tag/bread>", "![x](#/tag/bread)"]) {
    expect(render(text, { tags: [] }), text).not.toMatch(/<a\b/);
  }
});

test("an image is a link to it, and is not loaded", () => {
  const out = render("![a cat](https://a.example/cat.png)");
  expect(out).not.toMatch(/<img/);
  expect(out).toMatch(/<a href="https:\/\/a\.example\/cat\.png"[^>]*>\[image: a cat\]<\/a>/);
  expect(render("![x](data:image/svg+xml,y)")).not.toMatch(/<a\b|<img/);
});

test("a long text is shown as it is written until it is found to be quick, and for good when it is not", async () => {
  const long = (word: string) => `*${word}* `.repeat(SHORT);
  const answer = Promise.withResolvers<boolean>();
  vi.mocked(isQuick).mockReturnValueOnce(answer.promise);
  const { container, rerender } = draw(createElement(Markdown, { text: long("a") }));
  expect(isQuick).toHaveBeenCalledExactlyOnceWith(long("a"));
  expect(container.querySelector("em")).toBeNull();
  expect(container.textContent).toBe(long("a"));
  answer.resolve(true);
  await waitFor(() => expect(container.querySelector("em")).not.toBeNull());

  const slow = Promise.resolve(false);
  vi.mocked(isQuick).mockReturnValueOnce(slow);
  rerender(createElement(Markdown, { text: long("b") }));
  expect(container.querySelector("em"), "the answer for one text is not taken for another").toBeNull();
  await slow;
  expect(container.textContent).toBe(long("b"));
});

test("a short text is formatted at once, and one that is too long never is", async () => {
  const { container, rerender } = draw(createElement(Markdown, { text: "*a*" }));
  expect(container.querySelector("em")).not.toBeNull();
  expect(isQuick).not.toHaveBeenCalled();
  const quick = Promise.resolve(true);
  vi.mocked(isQuick).mockReturnValueOnce(quick);
  rerender(createElement(Markdown, { text: "*a* ".repeat(20_000) }));
  await quick;
  expect(container.querySelector("em")).toBeNull();
});

test("an image is loaded only from this app, and only when the item names its file", () => {
  const author = "a".repeat(64);
  const name = `${"b".repeat(64)}.png`;
  const other = `${"c".repeat(64)}.png`;
  const item = { author, files: [name] };
  expect(render(`![a cat](files/${name})`, item)).toMatch(
    new RegExp(`<img src="/api/file/get/${author}/${name}" alt="a cat"`),
  );

  for (const url of [
    `files/${other}`,
    `/api/file/get/${author}/${name}`,
    `files/../${name}`,
    `https://a.example/files/${name}`,
    `//a.example/${name}`,
    "data:image/png,x",
  ]) {
    const out = render(`![a cat](${url})`, item);
    expect(out, url).not.toMatch(/<img/);
    expect(out, url).toMatch(/\[image: a cat\]/);
  }
  expect(render(`![a cat](files/${name})`), "an item that names no file").not.toMatch(/<img/);
  expect(render(`[a cat](files/${name})`, item), "a link is not an image").not.toMatch(/<img|<a\b/);
});

test("an image that cannot be loaded is its description", () => {
  const name = `${"b".repeat(64)}.png`;
  const drawImage = (alt: string) =>
    draw(createElement(Markdown, { text: `![${alt}](files/${name})`, author: BRIAN, files: [name] })).container;
  for (const [alt, shown] of [
    ["a cat", "[image: a cat]"],
    ["", "[image: no description]"],
  ] as const) {
    const page = drawImage(alt);
    expect(page.textContent).toBe("");
    fireEvent.error(page.querySelector("img")!);
    expect(page.querySelector("img")).toBeNull();
    expect(page.textContent).toBe(shown);
  }
});

test("a text that cannot be drawn is shown as it is written, with its tags, until it is edited", () => {
  // React reports each error that it catches.
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(parse).mockImplementation(() => {
    throw new Error("cannot be drawn");
  });
  try {
    const { container, rerender } = draw(createElement(Markdown, { text: "*a* #bread", tags: ["bread"] }));
    expect(container.querySelector("p.text")!.textContent).toBe("*a* #bread");
    expect(container.querySelector('[data-testid="tags"]')!.textContent).toBe("Tags: #bread");
    // A spy that is reset does what the real one does.
    vi.mocked(parse).mockReset();
    rerender(createElement(Markdown, { text: "*b*" }));
    expect(container.querySelector("em")!.textContent).toBe("b");
  } finally {
    vi.mocked(parse).mockReset();
    report.mockRestore();
  }
});

test("an image of a private item is asked for with the version that names it, and with nothing else of it", () => {
  const author = "a".repeat(64);
  const name = `${"b".repeat(64)}.sealed`;
  const item = { author, files: [name], version: `${"1".repeat(32)}/2` };
  const text = `![a cat](files/${name})`;
  expect(render(text, item)).toContain(`<img src="/api/file/get/${author}/${name}/${"1".repeat(32)}/2" alt="a cat"`);
  // One that the item does not name, one of no known version, and one of a ghost, whose files the server has not got.
  const ghost = { files: item.files, version: item.version };
  for (const other of [{ ...item, files: [] }, { author, files: [name] }, ghost]) {
    const out = render(text, other);
    expect(out).not.toMatch(/<img/);
    expect(out).toContain("[image: a cat]");
  }
  // A plain image is asked for as before: the server refuses an item for it.
  const plain = `${"b".repeat(64)}.png`;
  expect(render(`![a cat](files/${plain})`, { ...item, files: [plain] })).toContain(`/${plain}" alt="a cat"`);
});

test("a description shows as it was typed", () => {
  const name = `${"b".repeat(64)}.png`;
  const alt = "Phil's *big* [cat](https://a.example) <b> & `dog` \\ _x_ ~~y~~";
  const out = render(imageMarkdown(name, alt));
  const shown = out
    .replace(/<[^>]*>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
  expect(shown.trim()).toBe(`[image: ${alt}]`);
});

const refTo = (n: number) => `${PHIL}/${String(n).padStart(32, "0")}`;
const linkTo = (n: number, words = `words ${n}`) => `[${words}](nntp2:${refTo(n)})`;
const here = (n: number, start = `The text of ${n}`): LinkView => ({
  ref: refTo(n),
  author: PHIL,
  name: "phil",
  item: { kind: "post", created: MONDAY, start },
});
const draws = (text: string, links: readonly LinkView[]) =>
  show(createElement(Markdown, { text, links, author: BRIAN })).container;
const cards = (page: HTMLElement) => [...page.querySelectorAll('[data-testid="item-card"]')];

test("a link to an item in a sentence is a link to where it opens, or says why it is none", () => {
  const links: LinkView[] = [
    here(1),
    { ref: refTo(2), author: PHIL, missing: { located: true } },
    { ref: refTo(3), author: PHIL, private: true },
    { ...here(4), item: { ...here(4).item!, foundOnly: true } },
  ];
  const page = draws(
    `See ${linkTo(1, "*this* one")}, ${linkTo(2)}, ${linkTo(3)}, ${linkTo(4)} and ${linkTo(5)}.`,
    links,
  );
  expect(page.textContent).toBe("See this one, words 2 (not here), words 3 (private), words 4 (not here) and words 5.");
  expect([...page.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([`#/item/${refTo(1)}`]);
  expect(page.querySelector("a em")).not.toBeNull();
  expect(cards(page)).toEqual([]);
});

test("a link alone in its paragraph is a card, also in a list, and the sixth is a link in the words", () => {
  const links = [1, 2, 3, 4, 5, 6].map((n) => here(n));
  const text = [`Words:`, linkTo(1), `- ${linkTo(2)}`, `> ${linkTo(3)}`, linkTo(4), linkTo(5), linkTo(6)].join("\n\n");
  const page = draws(text, links);
  expect(cards(page)).toHaveLength(5);
  expect(cards(page)[0]!.textContent).toContain("The text of 1");
  expect(cards(page)[0]!.textContent, "the item's own words, and not the link's").not.toContain("words 1");
  expect(page.querySelector(`p > a[href="#/item/${refTo(6)}"]`)!.textContent).toBe("words 6");
  expect(cards(draws(`${linkTo(1)} ${linkTo(2)}\n\n# ${linkTo(3)}`, links))).toEqual([]);
});

test("a card shows no card inside it", () => {
  const page = draws(linkTo(1), [here(1, linkTo(2)), here(2)]);
  expect(cards(page)).toHaveLength(1);
  expect(page.querySelectorAll("a")).toHaveLength(1);
});

test("without what its links name, an item shows their words, and any other nntp2 address is no link", () => {
  expect(render(linkTo(1))).toBe('<div class="markdown"><p><span>words 1</span></p></div>');
  const links = [here(1)];
  for (const address of [`${refTo(1)}/1`, `//${refTo(1)}`, PHIL]) {
    const page = draws(`[x](nntp2:${address})`, links);
    expect(page.querySelector("a"), address).toBeNull();
    expect(page.textContent).toBe("x");
  }
  expect(draws("[x](https://a.example/b)", links).querySelector("a")!.href).toBe("https://a.example/b");
  expect(safeUrl(`nntp2:${refTo(1)}`)).toBe("");
});
