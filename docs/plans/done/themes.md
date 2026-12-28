# Themes

## Goal

The user chooses a light or a dark look for the app, or lets it follow the
system. Those who want more can pick from two dozen themes that come with the
app: well-known terminal colour schemes, with nothing to download.

Build [preferences](preferences.md) first, because the choice is a section of
the page it makes. Build [accessibility](accessibility.md) first too: it adds
the `--field` colour and the contrast test, and every theme has to have the
one and pass the other.

## Design

### The choice

1. Preferences gets a section, "Look". It needs no identity, so it shows at
   every setup step.
2. It starts with three radio buttons: "Match the system", "Light" and
   "Dark". "Match the system" is the choice until the user makes another.
3. Under them is a closed `details`, "More themes", with two `select`s:
   "Light theme" and "Dark theme". Each lists its own twelve by name, with
   the default first. There are two because "Match the system" needs one of
   each.
4. Light is GitHub Light Default and dark is Catppuccin Mocha until the user
   picks others. Mocha is the look the app has now.
5. A choice applies at once, with no reload. Picking a theme for the look that
   is not showing changes nothing on the page yet, so the section says which
   theme is showing now.
6. A theme changes colour only. Fonts, spacing and layout are the same in
   all of them, so there is one layout to test.

### The themes

| Light | Licence | Dark | Licence |
|-------|---------|------|---------|
| GitHub Light Default | MIT | Catppuccin Mocha | MIT |
| GitHub Light High Contrast | MIT | TokyoNight Night | Apache-2.0 |
| Xcode Light hc | ISC | GitHub Dark Default | MIT |
| Nvim Light | Apache-2.0 | GitHub Dark High Contrast | MIT |
| Zenbones | MIT | Everforest Dark Hard | MIT |
| Vimbones | MIT | Kanagawa Dragon | MIT |
| Neobones Light | MIT | Ayu Mirage | MIT |
| Breadog | 0BSD | Iceberg Dark | MIT |
| Clear Paper | MIT | Aura | MIT |
| Shuimo Day | MIT | Nvim Dark | Apache-2.0 |
| Zacess Warm Light | MIT | Synthwave Everything | MIT |
| Lumina Dusk Light | MIT | Vesper | MIT |

1. They come from [iTerm2-Color-Schemes](https://github.com/mbadolato/iTerm2-Color-Schemes),
   commit `5783badbcf8c662f26d30673d27831003d1db51f`, in its `ghostty/`
   directory. The licences are those in its `licenses.yml`.
2. Each one passes the contrast test with its colours as published. Do not
   add a theme that has to be changed to pass. This is why Dracula, Nord,
   Solarized, Gruvbox, Rose Pine and Catppuccin Latte are not here.
3. Do not add a theme whose licence is `unknown` or `nonfree` there. The
   Modus themes pass but are under the GPL, and this repository has not
   chosen a licence, so they are left out too.

### From a terminal scheme to the app's colours

A scheme has a background, a foreground and 16 numbered colours. The app's
properties come from them by one rule for every theme:

| Property | Value |
|----------|-------|
| `--bg`, `--on-accent` | background |
| `--ink` | foreground |
| `--accent` | colour 4, blue |
| `--public` | colour 2, green |
| `--warn` | colour 3, yellow |
| `--err` | colour 1, red |
| `--card` | background with 4% of the foreground mixed in |
| `--raised` | the same with 15% |
| `--line` | the same with 25% |
| `--field` | the same with 60% |
| `--muted` | the same with 75% |
| `--warn-bg`, `--err-bg` | background with 12% of `--warn` or `--err` |
| `--backdrop` | black at 70% for a dark theme, and at 40% for a light one |

1. When one of the four numbered colours is too weak on the surfaces it is
   used on, take the scheme's own bright form of it, eight higher. Five
   themes need that for one colour each: GitHub Light Default and Kanagawa
   Dragon for red, Lumina Dusk Light for yellow, Neobones Light for green,
   and Synthwave Everything for blue.
2. Mixes are in sRGB, each channel rounded, and written out as hex. The
   contrast test then reads plain values.
3. Catppuccin Mocha is the exception. It keeps the values on `:root` in
   `app/web/style.css`, which are from Catppuccin's own palette and are the
   same as the site's. The terminal scheme has no mauve, so the rule would
   change the look the app has now.

### Where the code goes

| File | What it gets |
|------|--------------|
| `scripts/themes.ts` | New. Holds the list, the commit and the rule. `npm run themes` clones the collection, as `scripts/web-guides.ts` does, and writes the next two files. It stops, and writes nothing, if a scheme is missing, has a licence that is not in the table, or fails the contrast test |
| `app/web/themes/themes.css` | Written by the script: a block for each theme but Mocha, `:root[data-theme="<id>"]`, with `color-scheme` and every colour |
| `app/web/themes/list.ts` | Written by the script: `THEMES`, each with its `id`, `name` and `scheme`, which is `light` or `dark`. Mocha is in it |
| `app/web/themes/NOTICE.md` | Written by hand: for each theme, its project, its copyright line and its licence, and the text of each licence. The licences ask for this |
| `app/web/useTheme.ts` | The hook, and `chooseTheme`, below |
| `app/web/Look.tsx` | The section, which `Preferences.tsx` shows |

1. The script treats what it downloads as data. It reads only lines that are
   `palette = <n>=#<6 hex digits>`, `background = #<6 hex digits>` or
   `foreground = #<6 hex digits>`, and writes only those colours, its own
   mixes, and the names in its own list.
2. It is run by a developer who changes the list, and never by the app.
   Nothing about themes uses the network while the app runs.
3. Add the two written files to `.prettierignore`.

### Keeping it and applying it

1. Three keys in `localStorage`, through `useStored`: `look`, which is
   `light` or `dark`, or absent to match the system; `light-theme` and
   `dark-theme`, each an id, or absent for the default. They are the same
   for every identity, as `git-mode` is.
2. `chooseTheme(kept, systemIsDark)` is a plain function that gives the theme
   to show. An id that is not in `THEMES`, or is of the other scheme, gives
   the default. A later version may drop a theme that someone chose.
3. `useTheme` reads the three keys and the system's setting, which it gets
   from `matchMedia("(prefers-color-scheme: dark)")` with
   `useSyncExternalStore`, so a change of the system's setting shows at once.
   `App` calls it, and it sets `data-theme` on the root element in a
   `useLayoutEffect`. Mocha's id matches no block, so `:root` applies.
4. The `meta` in `app/web/index.html` becomes `light dark`. An inline script
   straight after it, inside `try`, sets it to `light` or `dark` when `look`
   says so. Without this, the empty page shows in the wrong scheme before the
   modules load. It is the only script in the page that is not a module, and
   it knows nothing of themes.

## Steps

1. `scripts/themes.ts`, `npm run themes`, and the two files it writes. Check
   that a second run changes nothing.
2. `NOTICE.md`, with the copyright line copied from each project's own
   licence file.
3. `chooseTheme` and its test, then `useTheme`, then the call in `App`.
4. The `meta` and the inline script.
5. `Look.tsx`, and its place on the Preferences page.
6. Look at the feed, the profile, an open dialog, a warning and an error in
   all 24.

## Tests

1. The contrast test from [accessibility](accessibility.md) runs over `:root`
   and every block in `themes.css`. Weaken one colour and see it fail.
2. `test/themes.test.ts`, with Node's runner: there are twelve light and
   twelve dark; each theme but Mocha has a block, with every colour that
   `:root` has; `color-scheme` in the block is the theme's `scheme`; and each
   theme is named in `NOTICE.md`.
3. The same file tests the script's rule on a small scheme written in the
   test: each property, the bright form taken when the normal one is weak, a
   refusal when both are, and a line that is not a colour left out.
4. `app/web/useTheme.test.ts`, with Vitest and a stand-in for `matchMedia`:
   nothing kept follows the system, and follows it again when it changes;
   `look` wins over the system; an unknown id, and a dark id under
   `light-theme`, give the default; another tab's change shows here.
5. `app/web/Look.test.tsx`: each control is found by its label, choosing
   applies at once, and the section names the theme that is showing.
6. By hand, with `npm start`: a reload keeps the choice with no flash of the
   other scheme, in both; scrollbars and checkboxes follow the theme.

## Docs and skills

1. README, "The local app": the "Look" section, and `scripts/themes.ts` in
   the file list.
2. Front-end skill, "Words and looks", rule 1: the themes, where their values
   come from, that a new colour goes on `:root` and into the script's rule
   together, and that only Mocha has to match `site/style.css`. "Not built
   yet" loses its line about themes.
3. Web-platform skill, "Motion, colour and size", rule 2: `color-scheme` is
   set by each theme.
4. A rule in the front-end skill on adding a theme: run the script, never
   change a published colour, and only with a known licence that the table
   allows.

## Not in this plan

1. Adding a theme of one's own, by pasting a terminal scheme or as a file.
2. Downloading more themes from the app.
3. Themes for the site, which keeps its one look.

## Done when

With nothing chosen, the app follows the system between GitHub Light Default
and Catppuccin Mocha. Any of the 24 can be picked on the Preferences page and
survives a reload, and `npm run check` passes.

## Result

Built as planned. `scripts/themes.ts`, `app/web/themes/`, `app/web/useTheme.ts`
and `app/web/Look.tsx` are new. The five themes that take a bright colour are
the five this plan names. These are not in the plan:

1. `app/web/main.tsx` draws the page with `flushSync`. Without it the browser
   could paint the colours on `:root`, which are dark, before the theme is on.
2. The default of each scheme is kept as no choice at all, so someone who
   never picked a theme gets a new default if there is one.
3. `test/css.ts` reads the colours out of a stylesheet, for this and for the
   contrast test.

It was looked at in Chrome: the feed, an open dialog, a warning, an error and
the Preferences page in all 24, and a reload with the system light and dark
and the choice the other way, where no frame had the wrong scheme.
