# Site

## Goal

Someone who has never heard of nntp2 opens a page on GitHub Pages and
learns what it is: what people did on social platforms, with no platform.
They can try the features that exist in the page itself, see what is built
and what is next, and go on to a page about the cryptography and a page
about groups and community.

## Design

The site is three pages, built by Vite into static files and published by
a GitHub Actions workflow. Nothing in it is a second description of nntp2:
the README, the format and the plans stay the source, and the site says the
same things for a reader who installs nothing.

### Pages

1. **Overview**, `site/index.html`. What nntp2 is beside a platform: your
   identity is a key pair you hold and not a login, your content is files
   you own and can change or remove, and no server is trusted. It says the
   limits as plainly as the claims: publishing is permanent, a lost key is
   a lost identity, and connections are public. Then the guide and the
   roadmap, and links to the other two pages.
2. **Cryptography**, `site/cryptography.html`. What a key pair is, with a
   key made and a post signed in the page. Then a breakdown by what the
   user is doing: for each action, which key is used, by whom, what it
   proves and what it does not. It is the first form of
   [encryption-explainers](../todo/encryption-explainers.md), as pages.
3. **Groups and community**, `site/groups.html`. Group conversations, votes,
   reputation and shared authority, from their plans and stubs. None of it
   is built, and the page says so in its first paragraph.

### The guide

The guide on the overview runs three people, facetcounter, Brian and Phil,
through the scenarios of `docs/walkthrough.md`, in the visitor's browser.

1. It uses the real format code: `src/keys.ts`, `src/item.ts`,
   `src/profile.ts` and `src/feed.ts`. The keys are made in the page, every
   file is really signed and verified, and each person's feed is built by
   `buildFeed`. What the guide shows is then what the app does, and cannot
   drift from it.
2. `site/sim.ts` stands in for git and the disk: each person has a tree, a
   published copy of it, and a copy of each connection. It has no React, so
   `npm test` runs it.
3. The steps are a fixed script in `site/steps.ts`. The visitor presses
   "Next" and does not type. Each step links to the part of the
   cryptography page that explains it.

### The roadmap

1. The roadmap is read from `docs/plans/` when the site is built, so it is never
   written twice. `site/roadmap.ts` turns a plan file into an entry: its
   title, its first paragraph, its folder, and its `After:` and `Priority:`
   lines. `scripts/site.ts` reads the files and hands the entries to the
   page as the module `virtual:plans`.
2. `THEMES` in `site/roadmap.ts` puts each plan under a heading a visitor
   understands. A plan it does not list goes under "Under the hood".
3. The groups and cryptography pages mark each plan they mention as built,
   ready or an idea from the same entries, with `data-plan` on a link.

### Building and publishing

1. `scripts/site.ts` runs Vite with no config file, as `app/server.ts`
   does. `npm run site` serves the site with live reload, and
   `npm run site -- --build` writes `site/dist/`, which git ignores.
2. Addresses in the built pages are relative, because the site is served
   under `/nntp2/`.
3. The pages load nothing from another site: no fonts, no scripts, no
   counters.
4. `.github/workflows/pages.yml` builds on every push to `main` and
   publishes with GitHub's Pages actions. Pages is switched on once, in the
   repository's settings, with "GitHub Actions" as the source.

## Steps

1. `site/sim.ts` and its test.
2. `site/roadmap.ts` and its test, and `scripts/site.ts`.
3. The overview, with the guide and the roadmap.
4. The cryptography page.
5. The groups page.
6. The workflow, the `site` skill and the README.

## Tests

1. The guide's script runs to its end, and after the steps that the
   walkthrough describes each person's feed holds what the walkthrough says:
   Brian sees Phil's post once connected, Phil sees no reply until they add
   Brian, facetcounter sees a placeholder until they add Phil, an edit shows
   as edited, and a removed post leaves its replies under a placeholder.
2. A file changed after signing is left out of the feed.
3. A plan file becomes an entry with its title, first paragraph, `After:`
   and `Priority:`, with Markdown links reduced to their text.
4. Every plan in `docs/plans/` yields an entry with a title and a summary, and
   every name in `THEMES` and every `data-plan` in the pages is a plan that
   exists.
5. Every step's link to the cryptography page names a context that exists.

## Docs and skills

1. A new `site` skill: what the site may say, and what to change in it when
   the code or a plan changes.
2. README: the site in the table of documents and under "Implementation
   plan", and `npm run site` under "Development".
3. The plans skill: a plan's first paragraph is what the roadmap shows.
4. The encryption-explainers stub: what the site now covers.

## Done when

`npm run site -- --build` writes `site/dist/` with the three pages, `npm
run site` shows them, the guide runs from the first step to the last, and
`npm run check` passes.

## Result

Built as planned: three pages in `site/`, served and built by
`scripts/site.ts`, and published by `.github/workflows/pages.yml`.

1. `site/sim.ts` and `site/steps.ts` are the guide's world and its ten
   steps. `site/Guide.tsx` draws them.
2. `site/roadmap.ts` turns a plan into an entry, and `site/Roadmap.tsx`
   draws the entries with a filter for built, ready and ideas.
3. `site/contexts.ts` holds the breakdown of what each key does, drawn by
   `site/Contexts.tsx`. `site/KeyLab.tsx` makes a key pair, signs a post and
   checks it as the visitor changes it.
4. `site/groups.html` is words alone. Its only script marks each plan it
   names with how far the plan has got.
5. `test/site.test.ts` holds the tests. The built pages were also driven in
   Chrome by hand: every step of the guide, a changed file failing its
   check, the links between the pages, light and dark, and a narrow screen.

What differs from the plan:

1. The pages have an icon, `site/public/favicon.svg`. Without one a browser
   asks the host for `favicon.ico`.
2. The workflow has not run. Pages has to be switched on first, in the
   repository's settings under "Pages", with "GitHub Actions" as the source.

What changed after the first version was looked at:

1. The overview became one point made in one screen: `site/Mix.tsx` shows
   three repositories and the feed a reader weaves from them, and the
   visitor can stop pulling one, post, and reply. `site/mix.ts` fills it.
2. Under it, `site/Keys.tsx` takes the visitor through setting up an
   identity, signing, and making a connection. `site/trust.ts` holds the
   one decision in it. The key pair left the cryptography page, which keeps
   the breakdown.
3. The guide moved to a new verbs page, under the list in `site/verbs.ts`.
   The roadmap moved to a page of its own. The site has five pages.
4. The site has one look, dark, in place of following the system.
