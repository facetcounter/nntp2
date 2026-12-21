/**
 * How well one colour stands out on another, as WCAG 2.2 measures it. It
 * uses no Node modules. Colours are six hex digits after a `#`.
 */

/** Red, green and blue, each from 0 to 255. */
type Channels = readonly [number, number, number];

function channels(hex: string): Channels {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a colour as #rrggbb: ${hex}`);
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Channels;
}

/** `base` with `share` of `other` in it, from 0 to 1, mixed in sRGB with each channel rounded. */
export function mix(base: string, other: string, share: number): string {
  const [from, to] = [channels(base), channels(other)];
  const mixed = from.map((c, i) => Math.round(c + (to[i]! - c) * share));
  return `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** https://www.w3.org/TR/WCAG22/#dfn-relative-luminance */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as unknown as Channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** From 1, for a colour on itself, to 21, for black on white. The order of the two does not matter. */
export function contrast(one: string, other: string): number {
  const [a, b] = [luminance(one), luminance(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The colours of a look by property, such as `--ink`. */
export type Colours = Readonly<Record<string, string>>;

/** Each pair that the page puts together: a colour, what it is on, and the least contrast level AA allows. */
const PAIRS: readonly (readonly [ink: string, on: readonly string[], least: number])[] = [
  ["--ink", ["--bg", "--card", "--raised", "--warn-bg"], 4.5],
  ["--muted", ["--bg", "--card"], 4.5],
  ["--accent", ["--bg", "--card"], 4.5],
  ["--public", ["--bg", "--card"], 4.5],
  ["--ghost", ["--bg", "--card"], 4.5],
  ["--warn", ["--bg", "--card", "--warn-bg"], 4.5],
  ["--err", ["--bg", "--card", "--err-bg"], 4.5],
  ["--on-accent", ["--accent"], 4.5],
  ["--field", ["--bg", "--card"], 3],
];

/** How much of `--accent` is behind something chosen, in app/web/style.css. */
const CHOSEN = 0.2;

/** Every pair in `colours` that is too weak, in words. None, when the look passes. */
export function tooWeak(colours: Colours): string[] {
  const colour = (name: string): string => {
    const value = colours[name];
    if (value === undefined) throw new Error(`no colour ${name}`);
    return value;
  };
  const weak: string[] = [];
  const measure = (ink: string, on: string, background: string, least: number) => {
    const found = contrast(colour(ink), background);
    // Cut and not rounded, so that 4.499 is not reported as 4.5.
    if (found < least) weak.push(`${ink} on ${on} is ${Math.floor(found * 100) / 100} to 1, under ${least}`);
  };
  for (const [ink, surfaces, least] of PAIRS) for (const on of surfaces) measure(ink, on, colour(on), least);
  for (const on of ["--bg", "--card"]) {
    measure("--ink", `${CHOSEN * 100}% --accent on ${on}`, mix(colour(on), colour("--accent"), CHOSEN), 4.5);
  }
  return weak;
}
