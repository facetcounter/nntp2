# Busy buttons

## Goal

A button that was pressed keeps the keyboard focus while its change runs, and
a second press does nothing, on every page and without each page having to
remember it. Today each page decides by hand what its button does meanwhile.
Most set `disabled`, which drops the focus to the page, and some send their
change twice when a slow page is pressed twice.

## Design

Rule 5 of "What everyone needs" in the
[accessibility skill](../../../.claude/skills/accessibility/SKILL.md) already
says what a pressed button does. `Fetch.tsx`, `useCompose.ts`,
`useRespond.ts` and `Upgrade.tsx` each do it by hand since #214 and #216, and
about 45 other files in `app/web/` still set `disabled` from a pending change.
This plan puts the rule into the two button components and into the tests.

### The components

`Button` in `app/web/ui/Button.tsx`, and `Act` in `app/web/ui/Act.tsx` when
it is a button, take two new properties:

1. `busy`: whether the change that this button starts is running.
2. `waiting`: the words to show meanwhile, such as "Fetching…". The page that
   gives the button its verb gives its waiting words too. Without `waiting`
   the words stay as they are.

While `busy`, the component:

1. Sets `aria-disabled="true"` and never `disabled`, so the focus stays.
2. Shows `waiting` in place of its children, when it has one.
3. Does not call `onClick`, and does not let a press send a form. That holds
   for Return in a field of the form too.

A second press that comes before the page is drawn again is dropped as well,
whatever `busy` says by then: `isPending` is as old as the last drawing. A
press whose handler changes nothing must not leave the button dead. How the
component knows that a press is over is for the builder to choose and report.
`useCompose.ts` has one way, with a ref and a layout effect.

`disabled` stays for a button that waits for something else: a change that
another button started, or a form that is not filled in.

### A button that goes away

Some buttons go away when they are pressed, such as "Hide ghosts" and
"Remove image". When the button that had the focus leaves the page, the focus
goes to the top of the content panel: the first heading in `content()` of
`app/web/focus.ts`, or `content()` itself when it has none. `moveFocus`
already leaves alone someone who has gone on to something else. A page that
knows a nearer place, such as the heading "New post" after a post, keeps
giving the focus to it.

### The tests

`app/web/testing.tsx` fails a test in which a form is sent with no
`preventDefault`. It gets two more checks of the same kind, which fail a test
in which:

1. A button that was pressed becomes `disabled`.
2. The focus falls to the page after the button that had it was pressed and
   went away.

No list of exceptions. Both checks go in with the step that moves the last
page.

## Steps

Two pull requests. The first is small, and the second touches nearly every
page, so it merges `origin/main` often and is built when the app halves of
private-images and private-memory are merged or close to it.

First pull request, branch `busy-buttons`:

1. Add `busy` and `waiting` to `Button` and `Act`, with tests of the
   components by themselves.
2. Add the fallback for a button that goes away, to `app/web/focus.ts`.
3. Move the four places that do it by hand to the components: `Fetch.tsx`,
   `Compose.tsx` with `useCompose.ts`, `Respond.tsx` with `useRespond.ts`,
   and `Upgrade.tsx`. Take out the code they no longer need. "Reply" gets
   the guard against a second press that "Post" has.
4. Change the skills, as below.

Second pull request, branch `busy-buttons-pages`:

5. Move every other button in `app/web/` that is `disabled` while its own
   change runs. Change its tests, which #217 wrote to say `disabled`.
6. Give "Hide ghosts" and "Remove image" the fallback.
7. Add the two checks to `app/web/testing.tsx`.

## Tests

1. A busy `Button` and a busy `Act` keep the focus, say `aria-disabled`, show
   `waiting`, and call nothing when pressed.
2. Two presses with no drawing between them call the handler once.
3. A press whose handler changes nothing leaves the button working.
4. A busy submit button does not send its form, by a press or by Return.
5. When the button with the focus goes away, the first heading of the content
   panel has the focus. When the user has moved on, they keep their place.
6. Each new check in `testing.tsx` fails a test written to break it.
7. The tests of "Fetch", "Post", "Reply", reactions and "Upgrade" pass
   unchanged in what they ask, after step 3.

## Docs and skills

1. Accessibility skill, rule 5: pass `busy` to `Button` or `Act`, and never
   set `disabled` from the button's own change. Say where the focus goes when
   a button goes away.
2. Front-end skill: rule 10 points to `busy`, and rule 5 under "Tests and
   tools" names the two new checks.
3. The README does not change.

## Done when

1. No button in `app/web/` sets `disabled` from its own pending change, and
   the two checks in `testing.tsx` are on with no exceptions.
2. With the keyboard, in the app: after "Publish", "Save" of an edit and
   "Hide ghosts", the focus is on something, and not on the page.
3. `npm run check` and `npm run walkthrough` pass.

## Result

Built in two pull requests, as planned. The first, #225, made `busy` and
`waiting` in `app/web/ui/PressButton.tsx`, which `Button` and `Act` draw, and
`moveFocusToTop` in `app/web/focus.ts`. The second moved the buttons of about
35 files in `app/web/` to them, and put the two checks in
`app/web/testing.tsx`, with their own tests in `app/web/testing.test.tsx`.

With the checks on, the tests found more places that lost the focus than
"Hide ghosts" and "Remove image", and each now gives it to something that
stays. `focus.ts` got two helpers for them: `thenToTop`, for a button that
goes as it is pressed, and `useFocusAfter`, for one that goes when the saved
change is drawn.

What differs from the plan:

1. The first check fails a test only when the button still has the focus as it
   becomes `disabled`. "Post" and "Send" are rightly `disabled` after their
   change, because the form is empty then, and the page has moved the focus.
2. The dialog that `testing.tsx` stands in with now takes the focus, gives it
   back, and closes an open popover, as in a browser. The second check could
   not tell a lost focus from a kept one without it.
3. "Yes" in a dialog that closes as it is pressed stays `disabled` while
   another change runs. It never waits for its own.
4. `scripts/walkthrough.ts` also looks at `aria-disabled` before it presses a
   button.

"Post", "Save", "Publish" and "Hide ghosts" were tried with the keyboard in
Chrome, and each left the focus on something. The ghost was made up in the
page. `npm run check` and the walkthrough were not run as part of this work.
