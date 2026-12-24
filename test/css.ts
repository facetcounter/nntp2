/** Reads the colours of each look out of a stylesheet. */
export interface Look {
  /** `:root`, or `:root[data-theme="<id>"]`. */
  readonly selector: string;
  readonly colorScheme: string | undefined;
  /** Each custom property that is a colour, such as `--ink`. */
  readonly colours: Readonly<Record<string, string>>;
}

export function looks(css: string): Look[] {
  return [...css.matchAll(/^(:root\S*|\.photos-page) \{\n([^}]*)\}/gm)].map(([, selector, body]) => ({
    selector: selector!,
    colorScheme: /^ {2}color-scheme: (.+);$/m.exec(body!)?.[1],
    colours: Object.fromEntries(
      [...body!.matchAll(/^ {2}(--[\w-]+): (#[0-9a-f]{6}|rgb\([^)]*\));$/gm)].map(([, name, value]) => [name!, value!]),
    ),
  }));
}
