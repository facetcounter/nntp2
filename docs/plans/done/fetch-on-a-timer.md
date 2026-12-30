# Fetch on a timer

## Goal

When "At once" is chosen under "Settings", the app also fetches by itself
every so often while a page is open, so that what other people published
arrives without pressing "Fetch". Someone who chose to publish at once has
said they want the app to keep up for them, and until now it only did so in
one direction. The user chooses two lengths of time: a short one for while
they use the app, and a long one for while they are away from it.

## Design

### The two intervals

1. **Short.** While the user is using the app, it fetches each time this long
   has passed since the last fetch. Reading or writing without touching
   anything still counts as using the app, until the long interval has passed.
2. **Long.** Once this long has passed with no activity, the app fetches only
   each time this long has passed since the last fetch. The same length is
   both how long "no activity" is and how often it then fetches.
3. With short at 1 minute and long at 10: the app fetches every minute. After
   ten minutes in which the user touched nothing, it fetches every ten
   minutes. When they touch something again, it is back to every minute, and
   it fetches straight away if a minute has passed since the last fetch.
4. Activity is a key, a press, a move of the pointer, a scroll or a touch in
   the page, and the page coming back into view. A page that is hidden has no
   activity, so a tab in the background slows down after the long interval
   and goes on fetching.
5. "The last fetch" is the last one that this page started for any reason: by
   the timer, by "Fetch", by pulling the page down, or after a publish. So
   pressing "Fetch" starts the wait again.

### Where it belongs

1. It is part of "At once" and has no switch of its own. With "When I press
   Publish" chosen, nothing fetches by itself, and the two intervals are not
   shown.
2. The intervals are under "Publishing" in "Settings", below "When to
   publish", as two groups of choices:
   1. "While you use the app, fetch every": 1 minute, 2 minutes, 5 minutes.
   2. "When you have not touched it for that long, fetch every": 10 minutes,
      30 minutes, 1 hour.
3. They start at 1 minute and 10 minutes. Every long choice is longer than
   every short one, so no pair needs a check.
4. They are preferences in the private memory, read with `useStored` under
   `fetch-short` and `fetch-long`, as a number of minutes. A value that is
   not one of the choices counts as the one it starts at.

### How it runs

1. The page holds the timer, and a timed fetch is the same `useFetchAll` as
   the button. The server gets nothing new, and with no page open nothing
   fetches. That waits for `desktop-app`.
2. One clock ticks every 15 seconds and compares times of day. It does not
   count ticks: a browser slows the timers of a hidden tab, and a computer
   sleeps.
3. When a turn comes while anything is being fetched or published, or while
   the connections are busy, it is skipped, and the next tick looks again.
4. A timed fetch shows as a fetch after a publish does: "Fetch" says
   "Fetching…", the foot of the left column says how it went, and the dots on
   the tabs say where something arrived. A fetch that fails says so there and
   opens nothing. The next turn tries again, with no longer wait.
5. Two pages that are open each have their own timer. They are not kept in
   step: each fetch is cheap for a host, and git itself keeps two from
   writing at once.
6. A fetch asks each connection's host once. At one minute that is 60
   requests an hour for each connection, which is git over HTTPS and not
   GitHub's API, whose limits are per hour and far lower.

## Steps

1. `app/web/fetchTimer.ts`: a function without React that says, from the time
   now, the last activity, the last fetch and the two intervals, whether a
   fetch is due. The choices and what they start at are constants here.
2. `app/web/useFetchIntervals.ts`: the two preferences, with `useStored`.
3. `app/web/useFetchTimer.ts`: listens for activity, ticks, and calls
   `useFetchAll` when a fetch is due and nothing is busy. It learns of the
   fetches of this page from the mutation cache. `App.tsx` calls it once.
4. `FetchIntervals` in `app/web/WhenToPublish.tsx`, shown while "At once" is
   chosen.
5. `AT_ONCE_MEANS` says that the app also fetches by itself.

## Tests

1. `fetchTimer.test.ts`: due after the short interval while active, not
   before; after the long interval with no activity, only on the long one;
   activity after that makes it due at once when the short one has passed; a
   first fetch is due when nothing was fetched yet.
2. `useFetchTimer.test.tsx`, with fake timers: fetches when due with "At
   once" on, never with it off, and skips while a fetch runs.
3. `WhenToPublish.test.tsx`: the intervals show only with "At once", start
   at 1 and 10 minutes, and a choice is stored.

## Docs and skills

1. README, the paragraph on "Publish what you write at once": takes out
   "Nothing is published or fetched by a timer", and says what fetches and
   when. Nothing is published by a timer still.
2. `app` skill, rule 5 under the same subject: "Nothing may publish on a
   timer. Only `useFetchTimer` fetches on one."
3. `private-memory` or `front-end` skill, only if either lists the
   preferences.

## Done when

With "At once" chosen and the page left open, "Fetched … ago" never grows
past the short interval while the user works, and after the long interval
without a touch it grows up to the long one. With "When I press Publish"
chosen, it only changes when "Fetch" is pressed. `npm run check` passes.

## Result

Built as planned. `app/web/fetchTimer.ts` says when a fetch is due,
`app/web/useFetchTimer.ts` runs the clock, `app/web/useFetchIntervals.ts` keeps
the two choices, and `FetchIntervals` in `app/web/WhenToPublish.tsx` shows them.
`app/web/activity.ts` says what counts as activity. `useFetchStarts` in
`app/web/queries.ts` reports each fetch, because the mutation cache forgets one
after five minutes.

What differs from the plan, or was not in it:

1. A `scroll` event is no activity: one also comes when a fetch brings something
   in above what is on the screen. The wheel, a finger, a key and a press are.
2. A timed fetch asks more hosts than point 6 of "How it runs" says. As "Fetch"
   does, it reads the people in groups and votes whom the user does not follow. It
   also looks for a new version of nntp2, but at most once in each long interval.
   The user decided that. "Fetch" by hand always looks.
3. A fetch is due when the clock of the computer was set back since the last one.
4. The dialog that updates nntp2 keeps to the version it was opened on, so that a
   check on the side cannot change what "Update now" installs.
5. What arrives on the open page while nobody is there is marked as seen only at
   the next activity.
6. Removing a connection, or reading one at another address, can be pressed while
   a fetch runs, and waits for it.
7. A fetch takes the place of the one before it in the list at the foot of the left
   column, so that fetches do not push off how something else came out.
8. The number beside a connection's ghost counts since the last fetch that brought
   something from that person, and not since the last fetch, which a timer would
   make a minute ago. The user decided that. `update` in `src/git.ts` moves
   `refs/nntp2/before-fetch` on only then.
9. Two pages that fetch at the same moment can make each other fail, though point 5
   of "How it runs" says that git keeps them apart. The user decided that the
   second waits for the first, as work of its own:
   [two-fetches-at-once](../../issues/open/two-fetches-at-once.md).
10. "Not now", on the votes that wait and on the people who moved, lasts for a day,
    or until something new is there, whichever comes first. It lasted until the next
    fetch, which is a minute with a timer. The user decided that.
    `app/web/useNotNow.ts` does it for both.
11. Whoever makes their first profile starts with "At once", and so with the timer.
    The user decided that. `identity set` turns it on, with `startAtOnce` in
    `src/own/choice.ts`, and the text beside the button says so, because nothing
    asks later. No setting still means "When I press Publish": someone from before
    this who chose that has no setting either, and publishing cannot be undone.
    From now on both choices are kept.
12. There is a switch, though point 1 of "Where it belongs" says that there is none.
    The user asked for it: "Never fetch on a timer", above the two lengths of time, which
    hide while it is on. "At once" stays on, and the fetch after a publish too. It is
    `fetch-never` in the private memory, and the timer waits until that is read.

It was tested with fake timers, and not in a real browser or with real connections.
