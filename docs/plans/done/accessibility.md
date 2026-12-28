# Accessibility and hooks for automation

## Goal

Everyone can use the whole app: with the keyboard alone, with a screen
reader, with larger text and with weak sight. The standard is
[WCAG 2.2](https://www.w3.org/TR/WCAG22/), level AA. Tests check what a
machine can check, and a short list says what a person checks.

## Design

The rules are under "Accessibility and hooks for automation" in the
[front-end skill](../../../.claude/skills/front-end/SKILL.md). This is the work
to make `app/web/` follow them, and what AA asks beyond them.

### Names

1. Give a label to each box that has only a `placeholder`: "Title" and "Text"
   in an edit, "Reply" in a reply, and "Description of the image" in
   `Chosen`. Use `aria-label`, as `Compose` does, because the box's place
   already says this to someone who sees it. Keep the placeholders.
2. The "+" button gets `aria-label="Add a reaction"` in place of `title`.
3. A reaction's button gets `aria-pressed`, true when it is the user's own,
   and an `aria-label` with the emoji, the count and who: "👍 2, Brian and
   Phil". The names are joined with `Intl.ListFormat`. The label starts with
   what is seen, so that someone who speaks to their computer can say it.
   Keep the `title`.
4. Each emoji in the picker gets a label, "React with 👍".
5. In a thread, "Edit", "Remove" and "Reply" keep their short names. Each
   thread is an `li` with `data-testid="thread"`, and the lists already say
   which one the reader is in.

### Panels and focus

1. Confirm a removal in `Dialog` from `app/web/common.tsx`, titled "Remove
   this post?" or "Remove this reply?", with the words the panel has now and
   "Cancel" first. It closes when the user answers, and `ErrorText` above the
   feed shows a failure.
2. The emoji picker becomes a `popover`, opened with `popoverTarget` and an
   id from `useId()`. Place it as `#unpublished` is placed in
   `app/web/style.css`: anchored inside `@supports`, with a plain place for a
   browser that cannot. Close it when a reaction has been added.
3. "Edit" and "Reply" put the focus in the text box they open. Saving,
   sending and "Cancel" put it back on the button that opened it.
4. After a removal that button may be gone. Put the focus on the heading
   "Feed", which gets `tabIndex={-1}`.
5. A button, "Skip to the content", is the first thing in the page and shows
   only when it has the focus. It moves the focus to the `main` that is
   showing, past the header and the connections. It is not a link, because
   the part of the address after `#` names the page and a link would change
   it.

### Messages

The notice above the feed is put in the page together with its
`role="status"`, and a screen reader may then say nothing. Keep the element
with the role in the page, empty, and change only what is in it, as
`Filtered` does. Do the same for the notice in `Connections.tsx` and the one
in "Add connection".

### Colour and size

1. Add `--field`, the edge of a thing the user can type in or press, and use
   it in place of `--line` for `input`, `textarea`, `.git-mode fieldset` and
   `button.reaction`. `--line` is 1.9 to 1 against the page, and AA asks for
   3 to 1. `--line` stays for lines that only divide. The value is `#7f849c`,
   which is Catppuccin Mocha's `overlay1`, at 4.7 and 4.4 to 1.
2. Every button is at least 24 by 24 CSS pixels: `min-height` and `min-width`
   of `1.5rem` on `button`. `.link` and `.reaction` are smaller now. It is a
   minimum and not a height, so larger text still fits.
3. Change each `font-size` in pixels to `rem`, so that it grows with the
   browser's text size.
4. Nothing is lost or cut off at 320 pixels wide, or with text at 200%.

### How it is checked

1. **axe.** Add `axe-core` as a development dependency, at the version that
   `eslint-plugin-jsx-a11y` already brings. `app/web/testing.tsx` gets
   `expectAccessible(container)`, which runs the rules tagged `wcag2a`,
   `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` and fails with the rule
   and the element. Turn off `color-contrast` there: jsdom draws nothing, so
   it cannot be measured.
2. **Names.** axe accepts a `placeholder` as a name, so it does not find the
   first fault under "Names". A test finds each box by its label.
3. **Contrast.** `test/contrast.test.ts` reads the colours from
   `app/web/style.css` and measures the pairs the page uses. The measuring is
   in `src/contrast.ts`, with no Node modules, because
   [themes](themes.md) uses it too.

   | Colour | On | At least |
   |--------|----|----------|
   | `--ink` | `--bg`, `--card`, `--warn-bg`, and 20% `--accent` on `--bg` and on `--card` | 4.5 |
   | `--muted`, `--accent`, `--public` | `--bg`, `--card` | 4.5 |
   | `--warn` | `--bg`, `--card`, `--warn-bg` | 4.5 |
   | `--err` | `--bg`, `--card`, `--err-bg` | 4.5 |
   | `--on-accent` | `--accent` | 4.5 |
   | `--field` | `--bg`, `--card` | 3 |

4. **By hand.** A list in `docs/accessibility.md`, for a change to what the
   page shows: go through setup, a post, a reply, a reaction, an edit, a
   removal, adding a connection and a publish, once with the keyboard alone
   and once with VoiceOver in Safari; then look at 320 pixels wide and at
   200% text.

### Hooks for automation

`scripts/walkthrough.ts` finds most of the feed by CSS class. Find each of
these by `data-testid="thread"`, by label or by role, and then no class is
named in it.

## Steps

1. `--field`, the sizes, `src/contrast.ts` and `test/contrast.test.ts`.
2. `axe-core` and `expectAccessible`. Run it on every screen named under
   "Tests" and write down what it finds. Fix that in the steps below.
3. The names, and `data-testid="thread"`.
4. The notices.
5. The removal in a `Dialog`, then the picker as a `popover`.
6. The focus after each panel, and "Skip to the content".
7. `scripts/walkthrough.ts`.
8. `docs/accessibility.md`, and go through its list once. Fix what it finds,
   or add a stub for what is too large.

## Tests

Beside the code in `app/web/`, unless another place is named.

1. `expectAccessible` passes for each setup step, the feed with a post, a
   reply, a reaction, an image and a placeholder, an open edit and reply, the
   profile, each dialog, and the connections with a warning.
2. `getByRole("textbox", { name })` finds each box under "Names". Take a label
   away and see it fail, though axe still passes.
3. A reaction's button has the name and the `aria-pressed` described, with
   no names, one and two.
4. "Remove" opens a dialog, "Cancel" removes nothing, and "Remove" removes
   every version. A failure shows above the feed.
5. The focus is in the box after "Edit" and "Reply", on the button after
   "Cancel", saving and sending, and on "Feed" after a removal.
6. The element with `role="status"` is the same one before and after a notice.
7. `test/contrast.test.ts` passes, and tests `src/contrast.ts` on pairs with a
   known answer: black on white is 21, and a colour on itself is 1.
8. In a browser, because jsdom has no `popover` and no focus in a `dialog`:
   the picker closes with Escape and gives the focus back.
   `npm run walkthrough` passes. It publishes to a branch on GitHub, so ask
   the user first.

## Docs and skills

1. Front-end skill: the standard, `expectAccessible`, `--field` and
   `docs/accessibility.md`. A rule that a `placeholder` passes axe and is not
   a label. "Not built yet" loses its line about accessibility.
2. Web-platform skill: "Not built yet" loses the line about the removal and
   the picker, and rule 3 under "Motion, colour and size" gets the smallest
   size of a button.
3. README: `docs/accessibility.md` and `src/contrast.ts` in the file list.

## Not in this plan

1. The size of images in a post, so that the feed does not jump:
   [image-sizes](../todo/image-sizes.md). It needs the server to read each
   image.
2. The site. It has its own stylesheet and tests.

## Done when

Every task in `docs/accessibility.md` can be done with the keyboard alone and
with VoiceOver, `scripts/walkthrough.ts` names no CSS class, and
`npm run check` passes.

## Result

Built as planned, but for the part with VoiceOver, below. `src/contrast.ts`,
`app/web/focus.ts` and `docs/accessibility.md` are new. axe found nothing on
any screen before the work began, so all that the plan lists under "Design" is
what axe does not see.

Going through the app with the keyboard, at 320 pixels wide and with text at
200%, found these, which are fixed:

1. The size of text was on `:root`, which made `1rem` 15 pixels and a button
   of `1.5rem` too small. It is on `body` now.
2. The column at the side and the widths at which the layout changes were in
   pixels, so large text broke the word "Connections" in two.
3. The example in an empty box had the browser's own grey and not a colour of
   the theme.
4. A control could get the focus while it was under the bar at the top.
5. An edit changed the key that React knows a thread by, so the thread was
   taken out and put in again and the focus was lost. `threadKey` has no
   version now.
6. The focus was also lost after a setup step, after "Back to the feed",
   after a disconnect, after an upgrade of the format, and around the form for
   the profile.

`scripts/walkthrough.ts` names no CSS class. It passed with three users
whose repositories were on the same disk, so nothing was published to GitHub.

The rules that this plan links to in the front-end skill are now a skill of
their own, [accessibility](../../../.claude/skills/accessibility/SKILL.md), because
that one had grown too long.

What is left: nobody has gone through the list with VoiceOver, which takes a
person.
