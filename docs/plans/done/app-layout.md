# App layout

## Goal

The page is arranged around the feed. The user is at the top, their
connections are in a column at the left, and the main column starts with a
bar that fetches and publishes, then the box for a post. Pressing a connection shows only the
threads that person is part of. The user's profile, and the steps that set
them up, have a page of their own. The app looks like the site.

## Design

What each part shows and does is in "The local app" in the
[README](../../../README.md). This plan adds what it leaves open.

1. **Publish.** "Publish" opens a `dialog` with the files and the warning,
   because the app skill says to show both before publishing. The words
   beside it, such as "2 changes not published", open a `popover` with the
   same list. "Fetch and publish" asks first and then does both, so there
   is one thing to press and one question. The dialog closes on yes, and
   the box at the foot of the left column says how it goes. Both start at
   once: with the fetch first, something written while it ran would be
   published without being in the list the user saw.
2. **Order.** `buildFeed` sorts by the latest activity in a thread, counting
   a reaction and an edit. Times are what authors claim, so someone you
   follow can keep a thread on top with a date in the future. You can
   disconnect from them.
3. **The filter** runs in the page. `ReactionView` gives the public keys of
   those who reacted, so that the page can tell who took part. Missing
   content counts for its author.
4. **The choice of connections** is `useState` in `Ready`, the parent of the
   column and the feed. It is not saved, and posting clears it, since the
   new post would otherwise not show.
5. **Pages** are in the address after the `#`: `#/` and `#/profile`. The
   feed stays in the page while the profile is open, so a post being written
   is not lost.
6. **Setup.** At any stage before `ready`, the app goes to the profile page.
   Without a key or a profile there is nothing to show on the other.
7. **The look** is the site's: dark, in the colours of Catppuccin Mocha. The
   light colours go.
8. **The question before a publish** can be turned off, and the choice is in
   `localStorage` by public key and branch. It is not content, and the
   server does not need it. The API still wants `confirm: true`.
9. **The box at the foot of the left column** gets what it shows from the
   mutation cache, so every change reports there without the component that
   started it, which may be gone by then.

## Steps

1. Sort the feed by activity, and add `people` to `ReactionView`.
2. Build [front-end-state](front-end-state.md), which rewrites the same
   components.
3. Write the top, the column, the dialogs and the filter.
4. Write the profile page.
5. Take the site's colours and fonts.
6. Change the walkthrough, and add a scenario for the filter and the order.

## Tests

1. `test/feed.test.ts`: a reply at any depth, a reaction and an edit each
   bring a thread to the top.
2. `test/involves.test.ts`: who counts as part of a thread, and that several
   people chosen means any of them.
3. `test/fetches.test.ts`: the time of the last fetch, and that its
   warnings stay.
4. `npm run walkthrough`, with scenario 18 for the filter and the order and
   19 for fetching and publishing at once.

## Docs and skills

The README's "The local app", the walkthrough, and the app, front-end and
web-platform skills.

## Done when

The walkthrough and `npm run check` pass, and an app with no key opens on
the profile page.

## Result

Built as planned.

1. `app/web/`: `App.tsx` is the layout. `Profile.tsx` is the profile page
   and the setup steps, `Publish.tsx` the bar, `Connections.tsx` the column,
   and `Dialog` is in `common.tsx`. `usePage.ts`, `useConnectionFilter.ts`
   and `involves.ts` are new.
2. A connection's key, location, bio and "Disconnect" are in a dialog behind
   "⋯", since the column has room for a name and its warnings only.
3. The walkthrough ran against local repositories, through
   `NNTP2_SIM_DIR`, `NNTP2_EXPERIMENTS_DIR` and `NNTP2_ME_DIR`, so it
   published nothing to GitHub.
4. Only the reply to a fetch says that someone could not be reached, and a
   publish reads the connections again. `withFetchWarnings` in
   `app/web/fetches.ts` keeps those warnings until that person is fetched.
5. `refreshConnections` puts the time of the last fetch back when a fetch
   fails. Git changes it either way, and "Last fetched" would be wrong.
6. `dark-mode-toggle` went back to `todo/`: it was planned around the light
   colours that this removed. It is now part of [themes](themes.md).
