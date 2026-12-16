/**
 * Makes the app's themes out of terminal colour schemes.
 *
 *     npm run themes
 *
 * It copies https://github.com/mbadolato/iTerm2-Color-Schemes at one commit,
 * which is the only time the network is used, and writes `themes.css` and
 * `list.ts` in `app/web/themes/`. It writes neither if a scheme is missing,
 * has another licence than the one given here, or is too weak to read. What
 * it copies is data: only colours are read from it, and no name.
 *
 * To add a theme, add it to `SOURCES`, run this, and add its project and
 * licence to `app/web/themes/NOTICE.md`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { root } from "../src/config.ts";
import { type Colours, contrast, mix, tooWeak } from "../src/contrast.ts";

const SOURCE = "https://github.com/mbadolato/iTerm2-Color-Schemes";
const COMMIT = "5783badbcf8c662f26d30673d27831003d1db51f";

interface Source {
  /** What the collection calls it, and what the app does. */
  readonly name: string;
  readonly scheme: "light" | "dark";
  /** An SPDX identifier, as the collection's `licenses.yml` has it. */
  readonly licence: string;
}
const light = (name: string, licence = "MIT"): Source => ({ name, scheme: "light", licence });
const dark = (name: string, licence = "MIT"): Source => ({ name, scheme: "dark", licence });

/** The look on `:root` in app/web/style.css, with more colours than a terminal scheme has. No block is written for it. */
const OWN = "Catppuccin Mocha";

/** In the order the app lists them. The first of each scheme is the default. */
export const SOURCES: readonly Source[] = [
  light("GitHub Light Default"),
  light("GitHub Light High Contrast"),
  light("Xcode Light hc", "ISC"),
  light("Nvim Light", "Apache-2.0"),
  light("Zenbones"),
  light("Vimbones"),
  light("Neobones Light"),
  light("Breadog", "0BSD"),
  light("Clear Paper"),
  light("Shuimo Day"),
  light("Zacess Warm Light"),
  light("Lumina Dusk Light"),
  dark(OWN),
  dark("TokyoNight Night", "Apache-2.0"),
  dark("GitHub Dark Default"),
  dark("GitHub Dark High Contrast"),
  dark("Everforest Dark Hard"),
  dark("Kanagawa Dragon"),
  dark("Ayu Mirage"),
  dark("Iceberg Dark"),
  dark("Aura"),
  dark("Nvim Dark", "Apache-2.0"),
  dark("Synthwave Everything"),
  dark("Vesper"),
];

/** A terminal scheme: its background, its foreground and its 16 numbered colours. */
export interface Terminal {
  readonly background: string;
  readonly foreground: string;
  readonly palette: readonly string[];
}

/** Reads a scheme in Ghostty's format. A line that is not one of the colours wanted is left out. */
export function readTerminal(text: string): Terminal {
  const found = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^(?:palette = (\d{1,2})=|(background|foreground) = )(#[0-9a-f]{6})$/i.exec(line);
    if (m !== null) found.set(m[1] ?? m[2]!, m[3]!.toLowerCase());
  }
  const colour = (name: string): string => {
    const value = found.get(name);
    if (value === undefined) throw new Error(`no colour ${name}`);
    return value;
  };
  return {
    background: colour("background"),
    foreground: colour("foreground"),
    palette: Array.from({ length: 16 }, (_, n) => colour(String(n))),
  };
}

/**
 * The app's colours from a terminal scheme, by one rule for every theme.
 * Throws when they are too weak to read.
 */
export function coloursFrom({ background, foreground, palette }: Terminal, scheme: "light" | "dark"): Colours {
  const raised = (share: number) => mix(background, foreground, share);
  const tint = (colour: string) => mix(background, colour, 0.12);
  const card = raised(0.04);
  /** Colour `n`, or its bright form when that is too weak on the page, on a card, or on its own `tint`. */
  const readable = (n: number, tinted = false): string => {
    const strong = (colour: string) =>
      [background, card, ...(tinted ? [tint(colour)] : [])].every((on) => contrast(colour, on) >= 4.5);
    return strong(palette[n]!) ? palette[n]! : palette[n + 8]!;
  };
  const [err, pub, warn, accent, ghost] = [readable(1, true), readable(2), readable(3, true), readable(4), readable(5)];
  const colours = {
    "--bg": background,
    "--card": card,
    "--raised": raised(0.15),
    "--line": raised(0.25),
    "--field": raised(0.6),
    "--ink": foreground,
    "--muted": raised(0.75),
    "--accent": accent,
    "--on-accent": background,
    "--public": pub,
    "--ghost": ghost,
    "--warn": warn,
    "--warn-bg": tint(warn),
    "--err": err,
    "--err-bg": tint(err),
    "--backdrop": `rgb(0 0 0 / ${scheme === "dark" ? 0.7 : 0.4})`,
  };
  const weak = tooWeak(colours);
  if (weak.length > 0) throw new Error(weak.join("; "));
  return colours;
}

/** The licence that `licenses.yml` gives a scheme. */
export function licenceOf(name: string, licenses: string): string | undefined {
  const lines = licenses.split(/\r?\n/);
  const at = lines.findIndex((l) => l === `${name}:` || l === `'${name}':`);
  return at === -1 ? undefined : /^ {2}license: (\S+)$/.exec(lines[at + 1] ?? "")?.[1];
}

const idOf = (name: string) => name.toLowerCase().replaceAll(" ", "-");

function git(...args: string[]): void {
  const { status, stderr } = spawnSync("git", args, { encoding: "utf8" });
  if (status !== 0) throw new Error(`git ${args.join(" ")}: ${stderr.trim()}`);
}

async function write(): Promise<void> {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "nntp2-themes-"));
  try {
    git("init", "--quiet", temp);
    git("-C", temp, "fetch", "--quiet", "--depth", "1", SOURCE, COMMIT);
    // Only what is read. The rest is thousands of files for other terminals.
    git("-C", temp, "checkout", "--quiet", COMMIT, "--", "ghostty", "licenses.yml");
    const licenses = await fs.readFile(path.join(temp, "licenses.yml"), "utf8");

    const note = `Written by scripts/themes.ts from ${SOURCE}, commit ${COMMIT}. Do not edit it. See NOTICE.md.`;
    const blocks: string[] = [];
    for (const { name, scheme, licence } of SOURCES) {
      const found = licenceOf(name, licenses);
      if (found !== licence) throw new Error(`${name}: the licence there is ${found ?? "not given"}, not ${licence}`);
      const text = await fs.readFile(path.join(temp, "ghostty", name), "utf8");
      if (name === OWN) continue;
      try {
        const colours = Object.entries(coloursFrom(readTerminal(text), scheme));
        const lines = [`color-scheme: ${scheme};`, ...colours.map(([property, value]) => `${property}: ${value};`)];
        blocks.push(`:root[data-theme="${idOf(name)}"] {\n${lines.map((l) => `  ${l}\n`).join("")}}\n`);
      } catch (e) {
        throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
    }
    const list = SOURCES.map(
      ({ name, scheme }) =>
        `  { id: ${JSON.stringify(idOf(name))}, name: ${JSON.stringify(name)}, scheme: "${scheme}" },`,
    );

    const to = path.join(root, "app/web/themes");
    await fs.mkdir(to, { recursive: true });
    await fs.writeFile(path.join(to, "themes.css"), `/* ${note} */\n${blocks.join("")}`);
    await fs.writeFile(
      path.join(to, "list.ts"),
      `/** ${note} */
export interface Theme {
  readonly id: string;
  readonly name: string;
  readonly scheme: "light" | "dark";
}

/** The first of each scheme is the default. */
export const THEMES: readonly Theme[] = [
${list.join("\n")}
];
`,
    );
    console.log(`${SOURCES.length} themes in ${path.relative(root, to)}`);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

if (import.meta.main) await write();
