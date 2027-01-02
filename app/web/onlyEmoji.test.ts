import { expect, test } from "vitest";
import { onlyEmoji } from "./onlyEmoji.ts";

test.each([
  ["one", "👍"],
  ["two", "👍🎉"],
  ["three", "👍🎉🍞"],
  ["a heart, which has a second character to be one", "❤️❤️❤️"],
  ["skin tones", "👍🏽👋🏿👩🏻‍🍳"],
  ["flags", "🇳🇱🇧🇪🏴󠁧󠁢󠁳󠁣󠁴󠁿"],
  ["families", "👨‍👩‍👧‍👦👨‍👩‍👧👩‍❤️‍👩"],
  ["a key", "1️⃣"],
  ["white space between and around them", " 👍 🎉\n\n🍞\n"],
])("%s", (_, text) => expect(onlyEmoji(text)).toBe(true));

test.each([
  ["four", "👍👍👍👍"],
  ["four with white space", "👍 👍\n👍 👍"],
  ["four flags", "🇳🇱🇳🇱🇳🇱🇳🇱"],
  ["nothing", ""],
  ["white space alone", " \n"],
  ["a word with one", "yes 👍"],
  ["one with a mark after it", "👍!"],
  ["digits and signs, which can be part of an emoji", "1#*"],
  ["signs that show as text", "©™"],
  ["a tag", "👍 #bread"],
  ["Markdown around one", "**👍**"],
])("not %s", (_, text) => expect(onlyEmoji(text)).toBe(false));
