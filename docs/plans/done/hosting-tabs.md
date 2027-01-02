# Tabs in "Publishing and hosting"

## Goal

"Publishing and hosting" has two tabs. "Where you publish" has the place, its test and the
way to another place together. "Content hosting for guests" says when someone needs it, and
that most people never will.

## Design

The user decided these on 2027-01-01.

1. Both tabs are below the link that closes the page.
2. The section "Connections" leaves the page. The link over the connections still opens
   their page.
3. With no bucket remembered, the tab for guests opens on a short text about when it is needed,
   and "Set up content hosting for guests" opens the form.
4. The page was called "Hosting and connecting". Nothing about connecting is in it any more, so
   it is "Publishing and hosting". Its address, `#/hosting`, and the names in the code stay.

What follows from them:

1. A tab that is not open is hidden and not taken out, so that what was typed in it stays.
   A sign-in for guests is therefore kept until it is forgotten, or the page is left.
2. `TEST_PLACE` opens the first tab, where the test is.

## Steps

1. `Tabbed` in `app/web/ui/`, with the keys and roles of tabs.
2. `Hosting.tsx`, and `Place.tsx` without `SharePlace`.
3. The text in `SharePlace.tsx`, which no longer opens and closes as a panel.

## Tests

1. The keys, the roles, and that what was typed stays.
2. The link to the test opens its tab, also from the other one.
3. The text shows with no bucket remembered, and not with one.

## Docs and skills

README, `docs/walkthrough.md` with its script, `docs/accessibility.md`, and the ui and app
skills.

## Done when

The page has the two tabs, and `npm run check` passes.

## Result

Built as planned. The tests are in `app/web/ui/Tabbed.test.tsx`, `Hosting.test.tsx` and
`SharePlace.test.tsx`. "Close" went from the hosting of guests, because there is no panel
to close. Each part lost its heading, which would repeat its tab, and takes the focus itself.
