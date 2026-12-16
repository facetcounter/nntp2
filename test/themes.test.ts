import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { THEMES } from "../app/web/themes/list.ts";
import { coloursFrom, licenceOf, readTerminal, SOURCES } from "../scripts/themes.ts";
import { root } from "../src/config.ts";
import { contrast, mix, tooWeak } from "../src/contrast.ts";
import { looks } from "./css.ts";

const read = (name: string) => fs.readFile(path.join(root, "app/web", name), "utf8");
const own = looks(await read("style.css")).find((l) => l.selector === ":root")!;
const written = looks(await read("themes/themes.css"));
const blockOf = (id: string) => written.find((l) => l.selector === `:root[data-theme="${id}"]`);

test("there are twelve light themes and twelve dark, as the script lists them", () => {
  for (const scheme of ["light", "dark"]) assert.equal(THEMES.filter((t) => t.scheme === scheme).length, 12);
  assert.deepEqual(
    THEMES.map(({ name, scheme }) => ({ name, scheme })),
    SOURCES.map(({ name, scheme }) => ({ name, scheme })),
  );
  assert.equal(new Set(THEMES.map((t) => t.id)).size, 24);
});

test("each theme has every colour the app uses, and stands out enough", () => {
  assert.equal(written.length, 23);
  assert.deepEqual(Object.keys(own.colours).length, 16);
  for (const { id, scheme } of THEMES) {
    const look = id === "catppuccin-mocha" ? own : blockOf(id);
    assert.ok(look !== undefined, id);
    assert.equal(look.colorScheme, scheme, id);
    assert.deepEqual(Object.keys(look.colours).sort(), Object.keys(own.colours).sort(), id);
    assert.deepEqual(tooWeak(look.colours), [], id);
  }
  assert.equal(blockOf("catppuccin-mocha"), undefined, "its colours are the ones on :root");
});

test("each theme is named in the notice, and each licence is there in full", async () => {
  const notice = await read("themes/NOTICE.md");
  const rows = notice.split("\n").filter((l) => l.startsWith("| "));
  for (const { name, licence } of SOURCES) {
    const row = rows.find((r) => r.split("|")[1]!.trim().split(", ").includes(name));
    assert.ok(row?.includes(`| ${licence} |`), name);
    assert.ok(notice.includes(`\n## ${licence}\n`), licence);
  }
});

/** A small scheme: grey, with black text, and a palette of `colour` but for what `change` says. */
const small = (change: Record<number, string> = {}, colour = "#000080") => ({
  background: "#ffffff",
  foreground: "#000000",
  palette: Array.from({ length: 16 }, (_, n) => change[n] ?? colour),
});

test("the colours come from a scheme by one rule", () => {
  const colours = coloursFrom(small({ 1: "#800000", 2: "#004000", 3: "#403000" }), "light");
  assert.deepEqual(colours, {
    "--bg": "#ffffff",
    "--card": "#f5f5f5",
    "--raised": "#d9d9d9",
    "--line": "#bfbfbf",
    "--field": "#666666",
    "--ink": "#000000",
    "--muted": "#404040",
    "--accent": "#000080",
    "--on-accent": "#ffffff",
    "--public": "#004000",
    "--ghost": "#000080",
    "--warn": "#403000",
    "--warn-bg": mix("#ffffff", "#403000", 0.12),
    "--err": "#800000",
    "--err-bg": mix("#ffffff", "#800000", 0.12),
    "--backdrop": "rgb(0 0 0 / 0.4)",
  });
  const night = { background: "#000000", foreground: "#ffffff", palette: Array<string>(16).fill("#c0c0ff") };
  assert.equal(coloursFrom(night, "dark")["--backdrop"], "rgb(0 0 0 / 0.7)");
});

test("the bright form is taken when a colour is too weak, also only on its own tint", () => {
  assert.equal(coloursFrom(small({ 4: "#8080ff", 12: "#0000a0" }), "light")["--accent"], "#0000a0");
  // Strong enough on the page and on a card, and too weak on a background with some of itself in it.
  const red = "#d02020";
  for (const on of ["#ffffff", "#f5f5f5"]) assert.ok(contrast(red, on) >= 4.5);
  assert.ok(contrast(red, mix("#ffffff", red, 0.12)) < 4.5);
  assert.equal(coloursFrom(small({ 1: red, 9: "#800000" }), "light")["--err"], "#800000");
  assert.equal(coloursFrom(small({ 4: red, 12: "#800000" }), "light")["--accent"], red, "there is no tint of it");
});

test("a scheme with both forms too weak is refused, and so is one whose text is", () => {
  assert.throws(() => coloursFrom(small({ 4: "#8080ff", 12: "#9090ff" }), "light"), /--accent on --bg is 2\.75 to 1/);
  assert.throws(() => coloursFrom({ ...small(), foreground: "#999999" }, "light"), /--ink on --bg/);
});

test("only colours are read from a scheme, and one that is missing is said", () => {
  const palette = Array.from({ length: 16 }, (_, n) => `palette = ${n}=#0000${n.toString(16).padStart(2, "0")}`);
  const rest = [
    "background = #FFFFFF",
    "foreground = #000000",
    "cursor-color = #123456",
    "background = red; } body { display: none",
    "palette = 1=url(https://example.com)",
    "# a note",
  ];
  const terminal = readTerminal([...palette, ...rest].join("\n"));
  assert.equal(terminal.background, "#ffffff");
  assert.equal(terminal.palette[1], "#000001");
  assert.equal(terminal.palette[15], "#00000f");
  assert.throws(() => readTerminal(palette.join("\n")), /no colour background/);
  assert.throws(() => readTerminal([...palette.slice(1), ...rest].join("\n")), /no colour 0/);
});

test("a licence is the one under the scheme's own name", () => {
  const licenses = "Aura:\n  license: MIT\n  source: ''\n'1K':\n  license: unknown\nAura Dark:\n  source: ''\n";
  assert.equal(licenceOf("Aura", licenses), "MIT");
  assert.equal(licenceOf("1K", licenses), "unknown");
  assert.equal(licenceOf("Aura Dark", licenses), undefined);
  assert.equal(licenceOf("Vesper", licenses), undefined);
});
