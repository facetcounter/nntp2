---
name: site
description: Read this when you change anything in `site/`, `scripts/site.ts` or `.github/workflows/pages.yml`, or when a change to the code, the format, the walkthrough or a plan makes a page of the site wrong.
---

# The site

The site is ten pages on GitHub Pages for someone who has installed
nothing. The overview shows that posts are files their author owns, then that
a key pair is an identity no server has to vouch for. The others are the
roadmap, the cryptography, the verbs, which the menu calls "API", hosting,
contributing, groups, what happens when a key is lost or stolen, and two more
on the cryptography. The last four are not in the menu: the roadmap links to
groups, and the signs in rule 9 of "How it is built" link to the second. The
cryptography is three pages, and a second row of the header names them as
tabs on each: `cryptography.html` ("Intro: key pair") says what a key pair
is and what holding one means, `flows.html` ("Interactive diagrams") shows
each use step by step, and `cryptography-more.html` ("The details") has what
each key does for each thing a user does, and the reasons. Each ends with
the same small strip of links to the exact rules. Change the tabs and the
strip on all three together.
"Development" in the [README](../../../README.md#the-site) says how to serve
and build it.

## What it may say

1. Say only what the README, [docs/format.md](../../../docs/format.md), the
   skills and the plans say. The site is a second telling for a new reader,
   not a second source. When it needs a fact that none of them has, add the
   fact there first. The prices and limits of hosts are the exception:
   `site/hosting.html` is where they are kept, because they are facts about
   other companies and go out of date. Take each from the host's own page,
   link that page, write "Not stated" where it does not say, and give the day
   it was read. When you read one figure again, read them all, and change the
   day in both places on the page.
   "What this means" on the cryptography page is a second exception. It
   compares a private key with things a visitor already has, a Bitcoin
   wallet and the PIN of a bank card, which nothing here defines. Keep them
   to what everyone knows of them.
2. State a limit beside every claim it limits. A visitor decides what to
   trust from these pages, so "your content is yours" is followed by
   "publishing is permanent", as "Published is permanent" in the
   [content skill](../content/SKILL.md) requires of the tools.
3. Never say that removing or editing makes content gone, that a key can be
   reset or replaced, or that encryption hides more than the body.
4. Do not write in a page how far a plan has got. Link to the plan with
   `data-plan="<name>"`, and `markPlans` in `site/common.tsx` adds "Built",
   "Ready to build" or "Idea" from the folder the plan is in. A page then
   stays right when a plan moves.
5. Describe a plan that is not in `done/` as planned, in the future tense,
   and say that it can change. The groups page says in its first paragraph
   what is built: private posts, group messages, votes, and how well someone
   knows a connection.
6. Use `facetcounter-test`, `brianKantor` and `philLapsley` wherever a page
   needs people.

## When something else changes

1. When a scenario in [docs/walkthrough.md](../../../docs/walkthrough.md)
   changes, change the step in `site/steps.ts` that tells it.
2. When signing, verifying, the key file or a connection changes, change
   `site/contexts.ts`, which says what each key does for each thing a user
   does. A wrong explanation is worse than none.
   Change `site/flows.ts` as well, and when "Private items", "Encryption
   keys", "Acknowledgements", "Messages" or "Votes" in the format changes. It holds the steps of each diagram on
   `site/flows.html`, the glossary and the small diagrams. The glossary is
   also written out in `site/flows.html`, for a reader with scripts off, and
   a test holds the two together.
3. When a verb is added or renamed, change `site/verbs.ts`. A test holds it
   to the list in `src/verbs/index.ts`.
4. When a plan is added, give it a heading in `THEMES` in
   `site/roadmap.ts` if a visitor would care about it. A plan with no
   heading goes under "Under the hood".
5. The roadmap shows each plan's title and first paragraph. The
   [plans skill](../plans/SKILL.md) says how to write them.
6. When a plan that a page describes is built, move what the page says
   about it out of the future tense, and take its `plan` out of
   `site/contexts.ts`.
7. When nntp2 can publish to another kind of host, or no longer to one, change
   `site/hosting.html`. It says which hosts were not tried, so change that too
   when one is.

## How it is built

1. A page is an HTML file in `site/` that holds its own words. Text that
   needs no script is in the HTML, so the page reads with scripts off. Add
   a page to `PAGES` in `scripts/site.ts`, and to the header of every page
   unless another page links to it instead, as for groups.
2. A part that the visitor works is a React component, drawn into an
   element of the page by `mount`. Its logic is in a `.ts` file beside it
   with no React and no DOM, such as `site/sim.ts`, because `npm test` can
   run that. It runs a test of a `.tsx` file only in `app/web/`.
3. Use the format code in `src/` for anything a page signs, verifies or
   shows as a feed. The guide and the key lab then do what the tools do,
   and a change to the format shows up in them or breaks their test.
4. Import only the code that runs in a browser: `keys`, `signed`, `item`,
   `profile`, `connectionline`, `image`, `ref`, `feed` and `views`.
5. Load nothing from another site: no font, script, image or counter. A
   page about trusting no server must not report its readers to one.
   `test/site.test.ts` checks the addresses in each page.
6. Write every address in a page as a relative one, starting `./`. The site
   is served under `/nntp2/`, and `base` in `scripts/site.ts` is `./` for
   the same reason.
7. The overview opens with its title, "Why", how to install, and "What this
   isn't". "Why" and the first paragraph of "How it works" are the
   author's own words: do not reword them unasked. Each "No …" in "What this
   isn't" has an explanation that holds only facts, with its limit. The
   install steps are a short form of "Getting started" in the README, so
   change both together. Then it makes two points with a picture each, and
   stops. Put anything more on another page, because a visitor who meets a
   third loses the two.
   1. The first picture, `site/Mix.tsx`, is about ownership: taking part is
      a folder of files you own, and a reader combines the folders. Most
      visitors have only ever had an account, so every folder names its
      owner and every entry of the feed names the folder it is from. The
      feed is always that of `facetcounter`, a name the user asked for in
      this picture alone: elsewhere, follow rule 6 of "What it may say".
      The folders are tabs, and the visitor can act as each owner, which the
      folder says. It fits a screen 1280 by 800.
   2. The second, `site/Keys.tsx`, is about identity: you make two keys,
      you sign, anyone checks, and no server is asked. Connections and what
      a signature cannot show are on the cryptography page.
   Say "folder" and "file" on the overview, not "repository" and "item".
8. The site has one look, dark, in the colours of Catppuccin Mocha. Take
   every colour from a custom property on `:root` in `site/style.css`. The
   private key is always `--secret` and a public key always `--public`, each
   person has a colour of their own, and whatever the visitor can press is
   `--accent`, so a reader learns each once. Write "private key" in a page,
   not "secret key" or "secret", which can mean one that is shared.
9. Keep motion small, and put every animation inside
   `prefers-reduced-motion: no-preference` at the end of the stylesheet.
   Motion makes some people ill. Two signs are the exceptions to "small".
   The black hole, `site/Doom.tsx`, grows over the page under the pointer or a
   touch, because nobody is used to a key that cannot be reset. Put it
   everywhere the site says that a lost key is gone for good, so that a
   reader learns the sign, and nowhere else. In a page, put the words in
   `<span data-doom>`. The supernova, `site/Nova.tsx`, is the sign for the
   other danger, a private key that someone else has: a flame that blows the
   page away. Put it everywhere the site says that a copied or leaked private
   key is out for good, in `<span data-nova>`, and nowhere else. A leaked
   encryption key does not get it, because that damage has a limit. In
   `site/contexts.ts`, write `*words*` for the hole and `~words~` for the
   supernova. Each is a link to its half of `site/what-happened.html`, which
   says what is lost, what is not and what to do. Both are still inside `prefers-reduced-motion: no-preference`.
10. Give every input a `label`, and say what changed in an element with
    `role="status"`, as the [web-platform skill](../web-platform/SKILL.md)
    asks of the app.
11. Give a wide table the class `hosts`, as in `site/hosting.html`. On a
    narrow screen each row becomes a block, so nobody has to scroll sideways.
    Each `td` needs `data-label` with the name of its column, which
    `test/site.test.ts` checks, and each part of the table needs its `role`,
    because a browser can stop treating it as a table when CSS changes its
    `display`.

## Publishing

1. `.github/workflows/pages.yml` builds and publishes on every push to
   `main`. Nothing built is committed: git ignores `site/dist/`.
2. The workflow installs Node with mise, so the version comes from
   `mise.toml` and is the one `npm run check` used.
