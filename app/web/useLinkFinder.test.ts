import { expect, test } from "vitest";
import { linksIn } from "../../src/links.ts";
import { linkFor, opensFinder } from "./useLinkFinder.ts";

/** Whether typing the last character before `|` in `shown` opens the finder. */
function opens(shown: string): boolean {
  const at = shown.indexOf("|");
  const now = shown.replace("|", "");
  return opensFinder(now.slice(0, at - 1) + now.slice(at), now, at);
}

test("the second bracket of two opens the finder, and nothing else does", () => {
  for (const text of ["[[|", "see [[| for more", "one\n\n[[|", "`code` [[|", "```\ncode\n```\n[[|"]) {
    expect(opens(text), text).toBe(true);
  }
  for (const text of ["[|", "see [|", "[ [|", "[[[|", "[[a|", "[|["]) {
    expect(opens(text), text).toBe(false);
  }
});

test("two brackets in code open nothing", () => {
  for (const text of ["```\n[[|", "```sh\nif [[| -f a ]]\n```", "~~~\na\n\n[[|", "> ```\n> [[|", "see `[[|`"]) {
    expect(opens(text), text).toBe(false);
  }
});

test("brackets that were there, or came with others, open nothing", () => {
  expect(opensFinder("[[a", "[[", 2), "what stood after them was taken out").toBe(false);
  expect(opensFinder("", "[[", 2), "they were pasted").toBe(false);
  expect(opensFinder("[[", "[[", 2), "nothing was typed").toBe(false);
});

const REF = `${"b".repeat(64)}/${"1".repeat(32)}`;

/** `shown` with a link put at `|`, or from `|` to `|`, and what the format says of that link. */
function put(shown: string) {
  const [before = "", middle = "", after] = shown.split("|");
  const [start, end] = [before.length, after === undefined ? before.length : before.length + middle.length];
  const text = shown.replaceAll("|", "");
  const link = linkFor(text, start, end, "words", REF);
  const now = text.slice(0, start) + link.put + text.slice(end);
  expect(now.slice(start + link.from, start + link.to)).toBe("words");
  return { now, alone: linksIn(now).map((l) => l.alone) };
}
const LINK = `[words](nntp2:${REF})`;

test("a link in a sentence stays in it", () => {
  expect(put("See | there.")).toEqual({ now: `See ${LINK} there.`, alone: [false] });
  expect(put("See |[[| there.")).toEqual({ now: `See ${LINK} there.`, alone: [false] });
});

test("a link on an empty line is alone in its paragraph, whatever is on the lines around it", () => {
  expect(put("|")).toEqual({ now: LINK, alone: [true] });
  expect(put("One\n\n|")).toEqual({ now: `One\n\n${LINK}`, alone: [true] });
  expect(put("One\n|")).toEqual({ now: `One\n\n${LINK}`, alone: [true] });
  expect(put("One\n|[[|\nTwo")).toEqual({ now: `One\n\n${LINK}\n\nTwo`, alone: [true] });
  expect(put("|\n\nTwo")).toEqual({ now: `${LINK}\n\nTwo`, alone: [true] });
});

test("a mark before the link does not make it an image or take its bracket", () => {
  expect(put("Look!|")).toEqual({ now: `Look! ${LINK}`, alone: [false] });
  expect(put("a\\|")).toEqual({ now: `a\\ ${LINK}`, alone: [false] });
});
