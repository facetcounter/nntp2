---
name: front-end
description: Read this when you write, change or test a React component, a hook or a style in `app/web/`, or decide where the front end holds a piece of state.
---

# Front end code

What the front end shows and what it must never do is under "The front end"
in the [app skill](../app/SKILL.md). This skill says how its code is built.
Which browser features to use is in the [web-platform skill](../web-platform/SKILL.md),
how everyone can use the page, and a script can find things in it, is in the
[accessibility skill](../accessibility/SKILL.md), and how the page looks is in
the [ui skill](../ui/SKILL.md).

## Components

1. Write every component as a function. Queries and state reach a component
   through hooks, and hooks work only in a function.
2. Read data in the component that shows it, with a query hook. Two
   components that use the same hook share one copy, so there is no need to
   read it in a parent and pass it down through components that do not use
   it.
3. Keep a component mostly markup. When the logic in one grows past about
   half a screen, some 25 lines, or a second component needs it, move it to
   a hook in its own file, named for what it does, such as `useCompose`.
   Markup is easy to read when little else is around it, and a hook can be
   tested without drawing anything.
4. A hook returns values and functions and no markup. Logic that needs no
   React, such as a check on a line of text, is a plain function instead.
5. Do not pass a callback up so that a parent can tell another component to
   read again. Invalidate the query instead. A callback chain breaks without
   a sound when a component moves.

## State

There are three places for state. Choose by where the state comes from.

1. Data from the API belongs to TanStack Query (`@tanstack/react-query`).
   Read each `GET` in `app/web/api.ts` with `useQuery` and send each `POST`
   with `useMutation`. Almost all state is this kind, because the app shows
   what is on disk. Use `useChange` in `app/web/queries.ts` for a `POST` that
   changes something, and `useQuestion` for one that only finds out.
2. Never copy data from a query into `useState` or an atom. The copy goes
   stale when the query reads again, and "Reload must always show the truth
   on disk" in the [app skill](../app/SKILL.md) stops holding.
3. Keep the query keys and the query and mutation hooks in
   `app/web/queries.ts`. A key spelled in two files can differ, and then an
   invalidation misses.
4. A route that changes something returns the new state. Put it in the
   cache with `setQueryData`, then invalidate every other query. A change to
   the profile changes the feed and the publish bar too, and a `GET` reads
   only from disk, so reading again is cheap and a missed invalidation is
   not. Leave out the state of nntp2's own code, which no such change touches
   and which takes git many questions to read.
5. Take "working" and the error from the query or the mutation. Do not keep
   flags of your own for them. Give each change its words in
   `app/web/queries.ts`. `Operations`, at the foot of the left column, shows
   them while it runs and says how it came out, so a dialog can close as
   soon as the user has answered. Keep one open only when they may have to
   correct what they typed, as in "Add connection". Where a page has several
   sets of changes, show the error and the notice of `lastOutcome` in
   `lastError.ts`: with `??` between them, an old error hides a newer one.
6. Use `useState` for state that belongs to one component and can be lost
   when it goes away: the text in a box, whether a panel is open, "Copied".
7. Use Jotai for state that does not come from the API and that components
   far apart share. Add Jotai when the first such state appears, not
   before. With none, an atom would only hold what a query or `useState`
   should.
8. Keep a choice about how the app behaves with `useStored`, which reads and
   changes the preferences in the user's private memory. A change shows in every
   component before it is saved, and goes back when saving fails. Another
   window shows it when the user comes back to it. Give each choice a hook of
   its own, such as `useTheme`, and have it ask, or do the harmless thing, for
   null: that is what `useStored` gives until the memory is read.
   The browser keeps only what `app/web/useKept.ts` says: a copy of the look,
   what is chosen before the user is set up, and through `useKept` a note that is
   about this computer alone, as in `useNotNow`. A choice that can be made before
   the user is set up has its name in `useKept.ts` too, or it is never sent
   to the memory. Do not use `localStorage` directly: it throws when the
   browser blocks site storage.
9. Keep the open page in the address, after the `#`, with `usePage` and
   `PAGES` in `app/web/usePage.ts`. A page is then a plain link, and the
   back button and reload work. Hide a page that the user can type in, and do
   not take it out when another opens, or a post being written is lost:
   `useVisited` says which were open. An address that asks for something to
   happen, such as `testConnection`, is taken out of the address once it has,
   with `takeAsked`. A reload would otherwise do it again.
10. Text that the user typed must stay until they send it or remove it. While a
   form that empties or closes after its save is being saved, freeze that form
   alone, as `Compose`, `Respond` and `Own` do with `saving`. Make its text
   boxes `readOnly` and not `disabled`, which would take the focus away, and
   disable its other controls. Give the button that was pressed `busy` and not
   `disabled`: see rule 5 under "What everyone needs" in the accessibility skill. For a change that can run while the user types,
   read the text when it ends with `useLatest` in `app/web/useLatest.ts`: the
   function that started it still has the old values.
11. Compute what follows from data that the page holds, such as the results of
   a search, from the queries with `useMemo`, and add no route for it. The
   function goes in `src/`, with no Node code, when a command does the same.
12. Listen for a new address only through the hooks in `app/web/usePage.ts`,
   which share one listener. React draws after each listener of the browser's
   own, so with two a part of the page would show the new address before the rest.
   `useSearchBox` has one of its own, only to drop what was typed.
13. Do not fetch in `useEffect`, except for what the address asks for, as in
   rule 9. Use it for things outside React, such as
   the object URL of a chosen image in `app/web/Images.tsx`.

## Marks on the tabs

What a dot on a tab means is under "The local app" in the
[README](../../../README.md#the-local-app).

1. `markedPages` in `app/web/marks.ts` is the one place that decides which pages
   are marked, from what the page has read. Draw a mark with `NewMark`, from
   `useMarks`.
2. The time of what shows on each page of the feed is in `newest` of the `Feed`,
   which `buildThreads` in `src/feed.ts` fills in as it builds each page. Note
   a new kind of content there, or it marks nothing. A page of its own goes in
   `FeedPage` and in `IN_FEED` in `marks.ts` too.
3. `useSeen` keeps that a marked page was opened, as the time of the last fetch
   that brought something, and not the time of day: what a fetch that runs at
   that moment brings has to be marked, and so does what another computer with
   another clock fetched.
4. A fetch on a timer brings things while nobody is there. `useSeen` therefore
   waits for the next activity, as `onActivity` in `app/web/activity.ts` reports it,
   when the page is hidden or was not touched for a minute.
5. That change is `Quiet` in `app/web/operations.ts`: it says nothing unless it
   fails, because the user did not ask for it. Do not use it for a change that
   they did ask for.
5. `useTabTitle` counts the marks in the title of the browser's tab, from
   `useMarks`, so that the two agree. Set `document.title` nowhere else.

## Questions

1. A question that the user may tire of, such as a warning before something
   that cannot be taken back, asks every time and has a "Don't show this
   again" box. Never stop asking because the user said yes once.
2. Add it to `QUESTIONS` in `app/web/useAskFirst.ts`, start it with
   `useAskFirst`, and show it with `AskFirst` in `app/web/AskFirst.tsx`.
   "Settings" then has a box that turns it back on, with no more code.
3. "Publish" asks about two sections in one dialog, so it has its own boxes
   and `useAskBeforePublishing`. It works the same way for the user.
4. A question whose "No" can be kept too, as the one after a pull at the top of
   the page, does not fit `QUESTIONS`, which keeps only that the user is not
   asked. Give it a hook that keeps one of three answers, as `useOnPull` does,
   and radio buttons under "Settings", as `WhenPulled` does. Closing it with
   Escape is no answer: keep nothing.

## Gestures

1. A gesture is only a second way to do what a button does, so that a keyboard
   and a screen reader need nothing new.
2. `usePull` in `app/web/usePull.ts` reports a pull at the top of the page. It
   leaves alone what scrolls by itself, what floats over the page, and what has
   `touch-action: none`. Give that to anything new that a finger drags.

## Words and looks

How a page is laid out, its sizes, what each colour means and which shared
pieces to build it from are in the [ui skill](../ui/SKILL.md). These rules are
about themes and words.

1. Take every colour, and anything else a theme could change, from a custom
   property on `:root` in `app/web/style.css`. Do not write a colour in a
   rule or in a `style` attribute. A theme is another set of values for
   those properties, so a colour written anywhere else stays behind when
   the theme changes. Those on `:root` are Catppuccin Mocha, the dark
   default, with the same values as `site/style.css`. Change both together.
   The other themes are in `app/web/themes/themes.css`, which `npm run themes`
   writes from terminal colour schemes, by the rule in `scripts/themes.ts`.
   Add a new colour on `:root` and to that rule together.
2. To add a theme, add it to `SOURCES` in `scripts/themes.ts`, run
   `npm run themes`, and add its project, copyright line and licence to
   `app/web/themes/NOTICE.md`. Never change a published colour: it is the
   work of whoever made the scheme. The contrast test measures only the default
   light and dark themes, the first of each in `SOURCES`, and both have to
   pass. Why the others need not is rule 6 under "What everyone needs" in the
   [accessibility skill](../accessibility/SKILL.md). Add only a theme whose licence
   is known and is one that `NOTICE.md` already has. Each of those may be used
   in code under this repository's licence, which "Licence" in the
   [README](../../../README.md#licence) names. Another one has to be checked
   against it first.
3. When the page puts a colour on another that it was not on before, add the
   pair to `PAIRS` in `src/contrast.ts`. The test then measures it in the
   default light and dark themes.
4. A page that looks the same in every theme, as the page of photos does,
   gives the same custom properties other values on its own element, in one
   block of `app/web/style.css`, as `.photos-page` does. Nothing inside it
   then needs a rule of its own for a colour, and every piece from
   `app/web/ui/` follows. Set every colour that a theme sets, or one comes
   through from the theme. `test/contrast.test.ts` checks that, and measures
   the block as it measures a theme.
5. Write text that the user reads so that it can be translated: whole
   sentences in one piece, never built by joining parts, and with the
   number passed in, never tested by hand for "s". Word order and plurals
   differ between languages. A count of several kinds, such as
   "2 new messages and 1 reply", is the exception: make one part for each kind,
   with whole words for one and for many, and join the parts with
   `Intl.ListFormat`, as `app/web/alertText.ts` does. A sentence for each mix
   of kinds would be too many to write, and a list is joined by the rules of
   its language.
6. Format dates and numbers with `Intl` or `toLocaleString`, as `when` in
   `app/web/common.tsx` does. The page is the only place that applies a time
   zone: see the [timestamps skill](../timestamps/SKILL.md).
7. Never translate or restyle what someone else wrote: a post, a handle, an
   alias. It is theirs, and it is signed.
8. Take the words for each step of `trust` from `src/trust.ts`, which the
   command line uses too. The file holds only the number, so the words can
   change, but a new word must not change what a number means: people signed
   them.

## Tests and tools

1. Test every hook and every plain function in `app/web/`: each thing it
   returns, each error, and what it does while a request runs. A test file
   sits beside the code as `<name>.test.ts`, or `.test.tsx` when it draws
   something, and Vitest runs it in a stand-in for a page. The tests of
   `involves.ts`, `lastError.ts`, `fetches.ts`,
   `itemKey.ts` and `operations.ts` are in `test/`: they need no page, and
   Node's own runner is faster.
2. Test a component for what its markup decides: what shows in each state,
   and that roles, labels and test ids are there. Leave the logic to the
   hook's tests.
3. A test never reaches the real server. Write `vi.mock("./api.ts")` in each
   test file. `app/web/testing.tsx` refuses to load without it. Only
   `api.test.ts` tests `api.ts` itself, and it replaces `fetch`.
4. Take the page from `app/web/testing.tsx`: `show` draws a component and
   `run` runs a hook, each with an empty cache, and `serve` says what each
   `GET` returns. It also makes the people, posts and connections to show,
   and `feedActions` stands in for what a thread can do.
   Every `QueryClient` reports to one list in `app/web/operations.ts`, which
   is not emptied between tests, so test what that list says in one test.
5. The stand-in page, jsdom, has no layout, `dialog`, `popover`,
   `matchMedia` or canvas. `app/web/testing.tsx` stands in for what the tests
   need of them. A dialog there takes the focus and gives it back, and closes
   an open popover, as in a browser. It also fails a test that sends a form
   with no `preventDefault`, which would load the page again in a browser, and
   a test in which a pressed button becomes `disabled` while it has the focus,
   or goes away and leaves the focus nowhere. Draw what is tested in a `main`
   with `tabIndex={-1}` when the focus goes to the top of the page.
   `npm run walkthrough` and a look in a browser show the rest.
6. After writing a test, break the code it is for and see it fail. A test that
   looks before an answer arrives passes whatever the answer does.
7. Code passes `npm run lint` and is formatted by `npm run format` before
   it is done. `eslint.config.js` holds the rules. Do not turn a lint rule
   off in a line without a comment that says why.

## Not built yet

1. All text is English, written in the markup:
   [localization](../../../docs/plans/todo/localization.md).
