# UI revamp

## Goal

Every page of the app is compact, looks like a terminal or a page of
classified ads, and is built from one small set of shared pieces. On each
screen what you came to read is the plainest thing there, one thing at most
asks to be pressed, and a colour always means the same thing. A feed that
takes two screens today takes one.

## Design

Nothing the app does changes: no route, no query, no word that the user
reads. This plan changes how the page is laid out and what it is built from.
"The front end" in the [app skill](../../../.claude/skills/app/SKILL.md) still
says what the page must show and must never do.

### What is wrong today

1. The feed is inside three boxes: the frame of the tabs, a card, and a box
   for each thread. Each has a border, a radius and padding.
2. `app/web/style.css` has no scale. It uses about twelve distances from 2 to
   24 pixels, five radii and seven sizes of text.
3. The markup says what is small and what is faint by hand: `small` 194 times
   and `muted` 89 times.
4. A post of two lines has up to twelve controls under it, and so has every
   reply.
5. The accent colour is on links, on the edge of every button, on what is
   chosen and on the name of the app, so nothing stands out.
6. "Posts", "Votes" and "Messages" are tabs. "Connections", "Preferences" and
   the profile are buttons in the header that open in the same frame with no
   tab chosen, and a link "Back to the feed".
7. A notice, a warning, an error, the result of a test and the result of an
   operation each look different.
8. There are eight kinds of button and three ways to show what is chosen.

### The rules

These go in a new skill, `ui`, and every later change to the page keeps them.

1. **A link is the usual control.** Something that can be pressed and is not
   the one main thing on its screen looks like a link in square brackets:
   `[Reply]`. It is still a `button` when it does something and an `a` when
   it goes somewhere, as the
   [accessibility skill](../../../.claude/skills/accessibility/SKILL.md) says.
2. **One filled button on a screen.** It is for the thing that writes: "Post",
   "Send", "Publish", "Find", "Save and publish". A dialog has one too.
3. **Lines and indents, and no boxes.** A list is rows with a line between
   them. A reply is indented under what it answers, with a line at its left.
   Only a text box, a dialog and a popover have an edge all round. A corner
   has a radius of 2 pixels or none.
4. **One scale.** Every distance is one of five steps, and text has two
   sizes. A rule that needs another value is wrong.
5. **Monospace for what the app says about a thing, and the body font for
   what a person wrote.** Who and when, a label, a control, a key and an
   address are monospace. A post, a title, a message and a sentence of help
   are not. There are no serif headings in the app. The site keeps its own.
6. **A colour means one thing.** `--accent`: you can press this. `--public`:
   public, or done. `--warn`: this waits for you. `--err`: this failed.
   `--ghost`: a ghost. `--muted`: about the thing, and not the thing. Each of
   the middle three comes with a sign, `✓`, `!` or `×`, so that nothing
   depends on the colour.
7. **The words stay as they are in the markup.** The brackets are drawn by
   the style sheet, with `::before` and `::after`. Nothing uses
   `text-transform`. `innerText` leaves out the first and follows the second,
   and the tests and `scripts/walkthrough.ts` find a control by its words. The
   words also stay whole for a translation.
8. **State has one place each.** What is fetched and what is published is in
   the status line under the header. What the app is doing and how the last
   things came out is at the foot of the left column. A warning about one
   thing is beside that thing.

### The scale

On `:root` in `app/web/style.css`, beside the colours:

```
--s1: 0.25rem;  --s2: 0.5rem;  --s3: 0.75rem;  --s4: 1rem;  --s6: 1.5rem;
--text: 0.875rem;   /* what a person wrote */
--meta: 0.8125rem;  /* what the app says about it, in --mono */
--radius: 2px;
```

Lines of text are 1.45 high, and a line of controls is 1.7, which at `--meta`
is 22 pixels. A control in such a line gets `min-height: 1.5rem`, so that it
is still 24 pixels tall.

### The pieces

Each is a component in `app/web/ui/`, in a file of its own with its test.
`Dialog`, `Notice`, `ErrorText` and `PublicKey` move there from
`app/web/common.tsx`.

| Piece | What it is | What it replaces |
|---|---|---|
| `Section` | A label with a line after it, and its actions at the right end of the line. The label is an `h2` or an `h3`. | `.card`, a heading, `.row.spread` |
| `Rows` | A list with a line between rows. A row has a start, an end, and what is under it. | `.connections`, `.groups`, `.changes`, `.found`, `.checks`, `.strays`, `.ghost-list` |
| `Meta` | One line in monospace: who, when, and what else is true, such as "Private, for you". | `.small`, `.muted`, `.private` in a thread |
| `Actions` | A line of controls in brackets, with a gap of `--s3`. It wraps. | `.respond .row`, `.acknowledgements .row`, `.actions` |
| `Act` | One control in brackets: a `button`, or an `a` when given `href`. | `button.link`, `button.summary`, `button.secondary`, `button.small` |
| `Button` | The filled button. `danger` makes it `--err`, for one that cannot be taken back. | plain `button` |
| `Status` | A sign, a stripe at the left in its colour, a sentence, and the control that settles it. `kind` is `done`, `waits`, `failed` or `note`. `Notice` and `ErrorText` draw one. | `.warning`, `.notice`, `.error`, `.moved`, `.checks li`, `.operations li` |
| `Field` | A label, its control, a hint under it and its error. | `label` with `input`, by hand |
| `Choices` | A `fieldset` of radio buttons or checkboxes, each with a line under it if it has one. | `.look`, `.readers fieldset`, `.questions`, `.motion fieldset` |
| `KeyValue` | A `dl` in two columns, with the names in monospace. | `dl`, by hand |
| `Table` | A table with a line under the head and between rows, that scrolls by itself when it is too wide. | `.your-connections` |
| `Tag` | A word in a thin edge. | `.type`, `.branch` |
| `Chosen` | Not a component: one rule. What is chosen has `--raised` behind it and is bold. | the three ways there are now |

`.small`, `.muted`, `.row`, `.spread`, `.end`, `.card` and `.secondary` go.
When a page moves to the pieces, the rules it no longer uses leave
`app/web/style.css` in the same commit.

### The page

1. **The header** is one line: "nntp2", then the pages "Posts", "Votes",
   "Messages" and "Connections" as links, and at the right the user's handle
   with the start of their key, which leads to the profile, and
   "Preferences". The open page is bold and underlined, and has
   `aria-current="page"`. The tabs, their frame and "Back to the feed" go.
2. **The status line** is under it, and both stay in view. It replaces
   `SyncBar`'s row and holds, in this order: the branch, when it is not the
   default one; "Fetched" and when, with `[Fetch]`; then what is published.
   With nothing waiting that is "✓ Everything is published", in `--public`.
   With something waiting it is "! 2 changes not published" in `--warn`,
   which opens the list as now, and the filled "Publish" button, and "Fetch
   and publish" as an `Act`. That button is the only filled thing in the two
   lines, and it is there only when pressing it would do something. Last is
   "Publish what you write at once", as the checkbox it is now. A fetch that
   failed is not here: it is at the foot of the left column.
3. **The left column** has the connections as `Rows` under a `Section` whose
   action is `[Add]`. At its foot, in view while the feed scrolls, are the
   operations, each a `Status`, the newest at the top, and under them the
   version and the update, in `--muted` with no sign, since an update does
   not wait for anyone.
4. **A thread** is a row. It has a `Meta` line, the title in bold at `--text`,
   the text, and one `Actions` line. Replies are indented by `--s3` with a
   line at the left, down to the depth there is now.
5. **Reactions.** The `Actions` line starts with each reaction that someone
   gave and how many, such as "👍 2". Pressing one gives or takes back yours,
   as now. `[React]` opens a popover with the six of `app/web/Respond.tsx` and
   the way to all the others. Six emoji under every post and every reply go.
6. **Compose** is a `Section` "New post" with the text box, and one line under
   it: "Post", who can read it, `[Add image]`, and at the right what pressing
   "Post" does. The title keeps its own box, one line tall, above the text.
7. **Times** are shown short: the time alone for today, and the day and the
   time without seconds before that. The whole moment is in `title` and in
   `dateTime` on a `time` element. One function in `app/web/ui/` does it, with
   `Intl`, as the [timestamps skill](../../../.claude/skills/timestamps/SKILL.md)
   says for the page.

### Colours

`--ink` on `--raised` is new, for what is chosen. Add it to `PAIRS` in
`src/contrast.ts`. Everything in what is chosen is in `--ink`: `--muted` on
`--raised` is under 4.5 to 1 in 8 of the 24 themes, and leaving those out would
take away a theme that somebody uses. `--card` stays, for a
dialog and a popover. `--warn-bg` and `--err-bg` are no longer used once
`Status` has a stripe: take them from `:root`, from the rule in
`scripts/themes.ts` and from `PAIRS` in the last step, and run
`npm run themes`.

### What this plan leaves out

1. The pages in `site/`. They share the colours and nothing else:
   `site-look`, a stub.
2. A list of everything the app did: `session-log`, a stub. When that is
   built, its link goes beside the operations.

## Steps

Each step leaves the app working and `npm run check` passing, and can be a
pull request of its own on this branch's name with a number, or a commit.

1. **The scale and the skill.** Add the properties above to `:root`. Write
   `.claude/skills/ui/SKILL.md` with the rules, the scale and the table of
   pieces, following the `writing-skills` skill, and add it to
   `.claude/skills/README.md`. Point "Words and looks" in the front-end skill
   at it.
2. **The pieces.** Write each component in `app/web/ui/` with its test and
   its rules in `app/web/style.css`. Move `Dialog`, `Notice`, `ErrorText` and
   `PublicKey`. Draw each in `app/web/accessibility.test.tsx`. No page uses
   them yet.
3. **The shell.** `app/web/App.tsx`, `Publish.tsx`, `Connections.tsx`,
   `Operations.tsx`, `Update.tsx`: the header, the status line, the left
   column and its foot. Set `--header` and `scroll-padding-top` to the new
   heights.
4. **The feed.** `Feed.tsx`, `Thread.tsx`, `Respond.tsx`, `Compose.tsx`,
   `Own.tsx`, `Trustmarks.tsx`, `Acknowledgements.tsx`, `StandIn.tsx`,
   `CheckGhosts.tsx`, `Ghost.tsx`, `Images.tsx`, `Motion.tsx`,
   `StartVote.tsx`. Votes are threads, so they are here.
5. **The other pages.** `Messages.tsx`, `Group.tsx`, `Readers.tsx`,
   `ConnectionsPage.tsx`, `FindConnection.tsx`, `Follow.tsx`, `Place.tsx`,
   `Troubleshoot.tsx`, `Profile.tsx`, `Preferences.tsx`, `Look.tsx`,
   `WhenToPublish.tsx`, `GhostPage.tsx`, `AskFirst.tsx` and the dialogs in
   `Publish.tsx`.
6. **What is left over.** Take out every rule and property that nothing
   uses, `common.tsx` if it is empty, and the two colours named above.
   `grep -c 'className="[^"]*\b\(small\|muted\|row\|card\)\b' app/web/*.tsx`
   finds none.
7. In steps 3 to 5, change `scripts/walkthrough.ts` and
   `docs/walkthrough.md` where a control moved or a reaction now takes two
   presses, and run `npm run walkthrough` at the end of each.

## Tests

1. Each piece: what it draws for each `kind`, that `Act` is a `button`
   without `href` and an `a` with one, that `Status` has `role="status"` or
   `role="alert"` as `Notice` and `ErrorText` have now, and that a `Field`'s
   input is found by its label.
2. `app/web/accessibility.test.tsx` draws every piece and every changed
   screen, and axe finds nothing.
3. The tests that there are still pass with the words they look for
   unchanged. A test that finds something by a class is changed to find it by
   role and name, as the accessibility skill says.
4. `Thread`: a reaction that was given shows with its number, one that was
   not given does not show, and `[React]` opens the six.
5. The short time: today, another day, another year, and that `title` holds
   the whole moment.
6. `test/contrast.test.ts` passes with the new pair. It measures the default
   light and dark themes, and no other.
7. `npm run walkthrough` passes.

## Docs and skills

1. A new skill, `ui`, and its line in `.claude/skills/README.md`.
2. The front-end skill: "Words and looks" rule 3, on `--field` and `--line`,
   moves to `ui`. Rule 5 under "State" names `Operations`, which stays.
3. The app skill: "The front end" rules 3 to 5 name `SyncBar`. Change the
   name if the component's changes, and "above the feed and the profile" to
   "under the header".
4. The accessibility skill: `ErrorText` is in `app/web/ui/`.
5. The README, "The page has three parts": the top, the left column and the
   main column, and the paragraph on the three tabs, in the step that changes
   each.
6. `docs/walkthrough.md`, as step 7 says.

## Done when

1. The posts page, with the box for a new post and three threads of the
   demo content with their four replies, fits in a window 1280 by 800 with
   no scrolling.
2. No component outside `app/web/ui/` has a `className` that only sets a
   size, a colour or a gap.
3. `app/web/style.css` uses no distance, radius or size of text that is not
   a property on `:root`.
4. `npm run check` and `npm run walkthrough` pass.

## Result

Built as planned, in six pull requests, one for each of steps 1 to 6. Each page
of the app is built from the pieces in `app/web/ui/`, and `app/web/style.css`
takes every distance, corner and size of text from the scale. Widths and heights
of columns, pictures and lists that scroll are not distances, and have values of
their own.

In a window 1280 by 800, the third thread of the demo content ends 730 pixels
down. Those three threads have three replies today. With a fourth, the third
thread ends at 797, which still fits.

These things differ from the plan:

1. There are three more pieces: `Hint`, a sentence of help, `Time`, a moment
   shown short, and `Dialog`, which moved.
2. `Choices` can go in a line of controls, `Rows` can be an ordered list, and
   `Section` can be an `h4`, where the heading over it is an `h3`.
3. A control is 24 pixels tall by its own height, and not in a line of 1.7.
4. `common.tsx` stays, with `when` and `day`. A sentence that says when
   something happened uses them.
5. `Upgrade.tsx`, `Encryption.tsx`, `ConnectionDetails.tsx` and `Trust.tsx`
   were not in the steps, and moved with the other pages.
6. The contrast test measures only the two default themes. The user wants the
   other themes to be there for whoever likes them, whatever their contrast.
7. The contrast check no longer mixes the accent into the background of what is
   chosen, because `--raised` is behind that now.
8. Without `--err-bg`, GitHub Light Default and Kanagawa Dragon show errors in
   the plain red of their scheme.
9. The notice that the code of nntp2 changed is under the status line, and
   stays in view.
