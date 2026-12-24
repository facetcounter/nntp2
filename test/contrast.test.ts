import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { THEMES } from "../app/web/themes/list.ts";
import { root } from "../src/config.ts";
import { contrast, mix, tooWeak } from "../src/contrast.ts";
import { looks } from "./css.ts";

const style = await fs.readFile(path.join(root, "app/web/style.css"), "utf8");
const [own] = looks(style);
/** The theme on `:root`, as test/themes.test.ts checks. */
const OWN = "catppuccin-mocha";
const themes = looks(await fs.readFile(path.join(root, "app/web/themes/themes.css"), "utf8"));

/** The first of each scheme, as `useTheme` takes it. The colours of one of them are on `:root`, and it has no block. */
const defaultLook = (scheme: "light" | "dark") => {
  const { id } = THEMES.find((t) => t.scheme === scheme)!;
  const look = themes.find((l) => l.selector === `:root[data-theme="${id}"]`) ?? (id === OWN ? own : undefined);
  assert.ok(look !== undefined, id);
  return look;
};

test("contrast is as WCAG measures it", () => {
  assert.equal(contrast("#000000", "#ffffff"), 21);
  assert.equal(contrast("#ffffff", "#000000"), 21);
  assert.equal(contrast("#cba6f7", "#CBA6F7"), 1);
  // The grey that is known for just missing 4.5 on white, and the one that just makes it.
  assert.ok(contrast("#777777", "#ffffff") < 4.5);
  assert.ok(contrast("#767676", "#ffffff") >= 4.5);
  assert.throws(() => contrast("#fff", "#000000"), /not a colour/);
});

test("colours mix in sRGB, each channel rounded", () => {
  assert.equal(mix("#000000", "#ffffff", 0), "#000000");
  assert.equal(mix("#000000", "#ffffff", 1), "#ffffff");
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mix("#ff0000", "#0000ff", 0.25), "#bf0040");
});

// Only these two. The others are there for whoever likes them: see "What everyone needs" in the accessibility skill.
for (const scheme of ["light", "dark"] as const) {
  test(`in the default ${scheme} theme, every colour the app puts on another stands out enough`, () => {
    assert.deepEqual(tooWeak(defaultLook(scheme).colours), []);
  });
}

test("a colour that is too weak is named, with what it is on", () => {
  const { colours } = defaultLook("dark");
  const weak = tooWeak({ ...colours, "--field": colours["--raised"]! });
  assert.equal(weak.length, 2);
  assert.match(weak[0]!, /^--field on --bg is 1\.\d+ to 1, under 3$/);
  assert.throws(() => tooWeak({ "--ink": "#ffffff" }), /no colour --bg/);
});

test("what is chosen is on a colour that is measured", () => {
  const chosen = [...style.matchAll(/aria-(?:pressed|current)="(?:true|page)"[^{}]*\{([^}]*)\}/g)].map(
    ([, rule]) => rule!,
  );
  const backgrounds = chosen.flatMap((rule) => /background: ([^;]+);/.exec(rule)?.[1] ?? []);
  assert.ok(backgrounds.length > 0);
  for (const background of backgrounds) assert.equal(background, "var(--raised)");
});

test("every rule takes its colour from a property, and no text has a size in pixels", () => {
  // The page of photos gives the same properties other values, in one block of its own, which the test below measures.
  const rules = style.slice(style.indexOf("}")).replace(/^\.photos-page \{\n[^}]*\}/m, "");
  assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b(?=[^{}]*;)|\brgba?\(/i);
  assert.doesNotMatch(style, /font(-size)?:[^;]*\dpx/);
  // With one, 1.5rem would no longer be the 24 pixels that a button must be.
  assert.doesNotMatch(style.slice(style.indexOf(":root {"), style.indexOf("}")), /\n {2}font/);
});

test("the page of photos has its own colours, and each that it puts on another stands out enough", () => {
  const photos = looks(style).find((l) => l.selector === ".photos-page");
  assert.ok(photos !== undefined);
  assert.equal(photos.colorScheme, "light");
  assert.deepEqual(tooWeak(photos.colours), []);
  // Every colour that a theme sets and the page puts on another, so that none comes through from the theme.
  for (const name of Object.keys(own!.colours)) {
    if (name !== "--backdrop") assert.ok(name in photos.colours, name);
  }
});
