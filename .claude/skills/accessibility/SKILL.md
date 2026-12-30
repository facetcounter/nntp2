---
name: accessibility
description: Read this when you add or change anything a person sees, presses or types in in `app/web/`: labels, focus, messages that are read out, contrast, and the test ids that scripts find elements by.
---

# Accessibility and hooks for automation

The standard is [WCAG 2.2](https://www.w3.org/TR/WCAG22/), level AA. When a
change shows something new, go through
[docs/accessibility.md](../../../docs/accessibility.md), which lists what only a
person can check.

## What everyone needs

1. Use the element that means what the thing is: `button` for an action,
   `a` for a link, a heading for a heading, `ul` for a list. A screen
   reader and a keyboard get their behaviour from the element.
2. Give every input a `label`, or an `aria-label` where its place already
   says what it is to someone who sees it. A `placeholder` is a hint, and it is
   gone once the user types. axe accepts one as a name, so test each box with
   `getByRole("textbox", { name })`.
3. Give a button that shows only a symbol, such as an emoji, an
   `aria-label` that says what it does. When the button shows words or a
   number too, start the label with them: someone who speaks to their computer
   says what they see.
4. Show an error with `ErrorText` from `app/web/ui/`, which has
   `role="alert"`, and a notice with `Notice` beside it, so that each is read
   out when it appears. Keep `Notice` in the page when there is nothing to
   say: a screen reader may say nothing about a `role="status"` that arrives
   together with its words.
   Announce nothing for a mark on a tab: `NewMark` puts ", new" in its name, and
   the foot of the left column says how the fetch went. Hide such text with the
   class `unseen`, so that it stays part of the name.
   An alert of the computer's own says nothing that the page does not say too:
   someone can have alerts off, or have a browser with none.
5. Everything works with the keyboard alone. When a panel opens in the page
   the focus goes into it, and when it closes the focus goes back to the button
   that opened it: `usePanelFocus` in `app/web/focus.ts`. When that button is
   gone, use `moveFocus` to give the focus to the heading above. It leaves
   alone someone who has gone on to something else. A button that was pressed
   keeps the focus while its change runs: pass `busy` to `Button` or `Act`, as
   "Fetch" does, with the words to show meanwhile as `waiting`. It then drops a
   second press too. Never set `disabled` from the button's own change, because
   that takes the focus away. One that waits for another change, or for a form
   to be filled in, can be `disabled`. When a button goes away as it is pressed
   and nothing near it stays, give the focus to the first heading of the page
   with `moveFocusToTop`, or `thenToTop` around its `onClick`. When it goes only
   once the saved change is drawn, use `useFocusAfter`. A button that is
   `disabled` after its change, because the form is empty again, has to give the
   focus away too.
6. Always have an option that works well for people. Where the user can choose,
   such as between themes, not every choice has to meet every guideline, but
   at least one must, and it must be easy to find. For themes those are the
   default light one and the default dark one, and `test/contrast.test.ts`
   measures only them. Someone may like a theme with weaker contrast, and nobody
   may be left with only such themes.

## Finding elements in tests and scripts

1. A test or a script finds an element the way a person does: by its role
   and name, or by its label. An element found that way is also one a
   screen reader can find, so the test checks both.
2. Add `data-testid` only where role and name cannot tell elements apart
   or will not stay the same, such as one thread in the feed, one
   connection's row, or the publish bar's summary. Name it for what the
   thing is, in lowercase with hyphens: `thread`, `connection-row`. Do not
   put one on every element. Each is a promise to keep.
3. Do not find an element by a CSS class. A class is for looks and changes
   with them.
4. Draw each new screen, panel and dialog in `app/web/accessibility.test.tsx`
   and pass it to `expectAccessible`, which runs axe on it. It finds only what
   a machine can, so test labels, focus and what is read out beside the
   component.

## Not built yet

1. Nobody has gone through the app with a screen reader.
