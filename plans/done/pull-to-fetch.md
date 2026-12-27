# Pull down to fetch

Pulling the page down when it is already at its top fetches from your
connections, as it does in most apps on a phone. The first time, the app asks
whether you want the gesture, and the answer can be changed under "Settings".

## Goal

The user said, while reviewing the app on 2026-12-26: "fetch on a pull down
when at the top, a drag down using touch or a scroll content past its top.
Popup a dialogue to fetch with a yes use this gesture / no don't / and a
don't show again, give it a spot in settings."

## Design

1. **The gesture.** The page is at its top, and the user pulls it further
   down: a drag down with a finger, or a scroll up with a wheel or a trackpad
   that goes past the top.
2. **Not by accident.** It counts only when the pull starts with the page at
   its top already, so a scroll that only arrives at the top does nothing. It
   has to go a set distance. It does not count while a dialog is open, while
   a fetch runs, or when it starts in something that scrolls by itself and is
   not at its own top, such as the list of connections or the row of tabs.
3. **The browser's own pull.** A phone's browser reloads the page on a pull
   down. Stop that with `overscroll-behavior`, so the two do not both happen.
4. **The question.** A pull opens a dialog that says what a fetch does, with
   "Yes, fetch", "No" and "Don't show this again". Without the tick, the
   answer is for this pull only. With it, the answer is kept: from then on a
   pull fetches at once, or does nothing.
5. **The setting.** "Settings" has the choice, with three values: ask each
   time, which is how it starts, fetch, and do nothing. It is for this
   browser alone, as the other questions are. Use `useAskFirst` and
   `Questions` in `app/web/AskFirst.tsx` if a kept "No" fits them, and say so
   in the report if it does not.
6. **The fetch** is the one that "Fetch" starts: the same mutation, the same
   words in the same place, and "Fetch" says "Fetching…" meanwhile.
7. **Nothing is lost.** "Fetch" stays where it is, so the gesture is never
   the only way. A keyboard and a screen reader need nothing new.
8. **Only once set up.** Before the setup steps are done there is nothing to
   fetch, and a pull does nothing.

## Steps

1. A hook in `app/web/` that reports a pull, with the rules of 1 and 2.
2. The dialog and the kept answer.
3. The choice under "Settings".
4. The style rule for 3.
5. Tests, docs and skills.

## Tests

1. A pull at the top opens the question, and "Yes, fetch" fetches.
2. "No" fetches nothing, and the next pull asks again.
3. With "Don't show this again" and "Yes, fetch", the next pull fetches with
   no question. With it and "No", the next pull does nothing.
4. The choice under "Settings" shows what was kept, and changing it changes
   what a pull does.
5. No question for a pull that starts below the top, one that is too short,
   one while a dialog is open, one while a fetch runs, and one that starts in
   a list that is not at its own top.
6. `app/web/accessibility.test.tsx` draws the dialog.

## Docs and skills

1. `README.md`: fetching in the section on the app, and the list for
   "Settings".
2. `docs/accessibility.md`, if it lists what needs a pointer.
3. `.claude/skills/front-end/SKILL.md`, if a kept "No" changes what it says
   about questions.

## Done when

At `http://localhost:4010`, in a window of a phone's size with touch turned
on in the browser's tools, a drag down at the top asks, and with a trackpad a
scroll past the top asks too. The answers and the setting do what the design
says. `npm run check` passes.

## Result

Built as designed. `usePull` in `app/web/usePull.ts` reports a pull,
`useOnPull` in `app/web/useOnPull.ts` keeps what one does, and
`app/web/PullToFetch.tsx` has the question and the choice under "Settings".
`overscroll-behavior-y: contain` on `:root` stops the browser's own pull.

What the plan left open:

1. `useAskFirst` and `Questions` keep only that the user is not asked, so a kept
   "No" does not fit them. The choice is three radio buttons under "Questions".
2. A finger has to go 80 pixels, and counts when it leaves. A wheel or a
   trackpad has to go 300 pixels past the top, and counts at once.
3. A scroll has ended when nothing comes for a quarter of a second. What a
   trackpad sends after the fingers left it belongs to the same scroll, so one
   that arrives at the top never counts.
4. Closing the question with Escape is no answer, and keeps nothing.
5. A pull is also none while another change to the connections runs, as "Fetch"
   cannot be pressed then, and none that starts in a popover or in something
   that is dragged itself.
