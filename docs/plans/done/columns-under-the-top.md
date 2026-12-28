# The columns come up under the top row

The top of the app is one row, and the two columns start straight under it.
Each column has its own controls at its top: fetching above your connections,
and publishing above what you read and write. The tabs sit right above the
content they change.

## Goal

The user said, while reviewing the app on 2026-12-26: "the top row stays where
it is with nntp2 - search - your handle - gear. Bring the top columns up under
it. Put fetch controls at the top of the connections column and publish
controls at the top of the content column. Put posts votes messages photos
under that right above the feed content itself and give them a hint of a tab
treatment keeping the overall ascii vibe."

## Design

Today the header has two lines, the wordmark, the search box, your handle and
the gear, and under them the tabs. `SyncBar` in `app/web/Publish.tsx` is a
line across the whole page under that, and the columns in `Ready` in
`app/web/App.tsx` start under both.

1. **The top row** keeps the wordmark, the search box, your handle and the
   gear, in that order, and stays in view while the page scrolls. It has
   nothing else.
2. **The columns** start under that row: `.side` with the connections, and
   `.column` with the pages.
3. **Fetching** is at the top of the connections column: "Fetch", and what
   the app says about a fetch.
4. **Publishing** is at the top of the content column: the summary of what
   waits, "Publish", "Fetch and publish", and what the app says about a
   publish. "Fetch and publish" does both, and goes with publishing because
   it shows only while something can be published.
5. **The tabs** are under the publishing controls and right above the page.
   All seven move together and keep their order: "Posts", "Votes",
   "Messages", "Photos", "Offers", "Events" and "Connections". The user named
   the first four. They are still one `nav`, still links, and the open one
   still has `aria-current="page"`.
6. **The look of a tab** is a hint and no more: the open tab is joined to the
   page under it and the others are not, drawn with the lines, the mono font
   and the colours that the app has already. No rounded corners, no filled
   pills and no shadow. The `ui` skill says the links at the top have no
   brackets, and that still holds.
7. On a page that no tab names, such as the profile, the settings, a search
   or one item, the tabs show with none of them open, as now.
8. In a narrow window the columns are one under the other, as now. Every
   control must still be reachable, and nothing that sticks may cover what is
   read.
9. Whatever sticks keeps doing so, each at the top of its own column. What is
   placed under it goes by `var(--header)`, as the `ui` skill says, and by
   another variable if the two columns need different heights.

## Steps

1. Split `SyncBar` into the fetch controls and the publish controls, keeping
   one place that owns each mutation, the words it says and where the focus
   goes when a press takes its own button away.
2. Move the `nav` out of the header and into the content column.
3. Change `app/web/style.css`: the top row, the two columns, what sticks, the
   narrow window, and the look of a tab.
4. Change the tests that find these by where they are.
5. Change the docs and skills below.

## Tests

1. The header holds the wordmark, the search box, your handle and "Settings",
   and no tab.
2. "Fetch" is inside the connections column, and "Publish" is inside the
   content column while something waits.
3. The tabs are one `nav` in the content column, in order, with the open one
   marked, and none marked on the settings page.
4. After "Publish" takes its own button away, the focus is on what stays.
5. `app/web/accessibility.test.tsx` passes for every page it draws.

## Docs and skills

1. `README.md`: "The top" in the section on the app, and anything that says
   where "Fetch" or "Publish" is.
2. `docs/walkthrough.md` and `docs/accessibility.md`, where a step says "at
   the top of the page" for something that moved.
3. `.claude/skills/ui/SKILL.md`, "The top of the page".
4. `.claude/skills/app/SKILL.md`, where it places `SyncBar`.
5. `docs/plans/todo/two-arrangements.md`, if this makes a line of it wrong.

## Done when

At `http://localhost:4010`, the columns start under the one top row, "Fetch"
is above the connections, "Publish" is above the content when something
waits, the tabs are right above the feed with the open one joined to it, and
the same holds in a window 360 pixels wide. `npm run check` passes.

## Result

Built as designed. `SyncBar` is now `FetchBar` in `app/web/Fetch.tsx`, inside
`ConnectionsBar`, and `PublishBar` in `app/web/Publish.tsx`. The tabs are
`Tabs` in `app/web/Tabs.tsx`. `useFetching` in `app/web/queries.ts` says that a
fetch runs, whichever of the two started it. `--bar` is the height of
publishing and the tabs, beside `--header`.

What the plan left open:

1. In a narrow window only the top row sticks, and it is one line, with a long
   handle cut off at its end.
2. The tabs stay in one row, which scrolls sideways when they do not all fit. A
   row that wraps could not join the open tab to the page.
3. The branch and "Publish what you write at once" went with publishing.
4. The notice that the code of nntp2 has changed is still under the top row, on
   every page, and only when there is something to say.
