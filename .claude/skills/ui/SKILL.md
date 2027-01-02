---
name: ui
description: Read this when you lay out or style anything in `app/web/`: a page, a list, a button or link, a message, a distance or size of text, what a colour means, or a rule in `app/web/style.css`.
---

# How the app looks

Every page of the app is compact and looks like a terminal or a page of
classified ads. What the user came to read is the plainest thing on the
screen, and one thing at most asks to be pressed. How components and themes
are built is in the [front-end skill](../front-end/SKILL.md), and labels, focus
and what is read out are in the
[accessibility skill](../accessibility/SKILL.md). The pages in `site/` share the
colours and none of these rules.

## Controls

1. Make a control look like a link in square brackets, `[Reply]`, unless it is
   the one main thing on its screen. A post has many controls, and a row of
   filled buttons under each would hide what the post says. It is still a
   `button` when it does something and an `a` when it goes somewhere.
   An emoji is the exception: give `Act` `bare` for a reaction, for an emoji
   to react with and for the 🙂 of `EmojiToBox`, which draws no brackets.
   Write a reaction with no space
   before its count, as "👍2 🎉1": with a space, a row of them does not say
   which count goes with which emoji.
2. Put one filled button at most on a screen, for the thing that writes:
   "Post", "Send", "Publish", "Find", "Save and publish". With two, neither
   stands out. A dialog has one of its own, and so has a form that opens in the
   page. Disable the button of a form while there is nothing to send, which dims
   it, so that an empty form does not ask to be pressed.
3. Draw the brackets in the style sheet, with `::before` and `::after`, and
   give them an empty alternative text, `content: "[" / ""`, so that a screen
   reader does not say them. Write `content: "["` on the line before it, for a
   browser that does not know the second form and would draw nothing. Write the
   words in the markup as they are read, with no brackets. `innerText` leaves
   out what the style sheet draws, so the tests and `scripts/walkthrough.ts`
   find a control by its words, and the words stay whole for a translation.
4. Do not use `text-transform`. `innerText` follows it, so a script would no
   longer find the words that are in the markup.
5. Show what is chosen with `--raised` behind it and bold text, everywhere in
   the same way. Everything in it is in `--ink`: `--muted` on `--raised` is too
   weak in a third of the themes.

## Layout

1. Divide with lines and indents, and not with boxes. A list is rows with a
   line between them. A reply is indented under what it answers, with a line at
   its left. Only a text box, a dialog and a popover have an edge all round. A
   box inside a box takes room and says nothing.
2. Use `--field` for the edge of a thing the user can type in, and `--line`
   only for a line that divides. `--line` is too weak to find a control by.
3. Use monospace, `--mono`, for what the app says about a thing: who and when,
   a label, a control, a key, an address. Use the body font for what a person
   wrote and for a sentence of help. The reader can then tell the two apart
   without reading them. Use no serif font.
4. Show each kind of state in one place. When you last fetched is over the
   connections, in `FetchBar`, and what is not published is over the tabs, in
   `PublishBar`. What the app is doing, and how the
   last things came out, is at the foot of the left column. A warning about one
   thing is beside that thing.

## The scale

The scale is on `:root` in `app/web/style.css`.

| Property                              | What it is for                          |
|---------------------------------------|-----------------------------------------|
| `--s1`, `--s2`, `--s3`, `--s4`, `--s6` | Every distance: 4, 8, 12, 16 and 24 pixels at the browser's own size of text |
| `--text`                              | The size of what a person wrote         |
| `--meta`                              | The size of what the app says about it  |
| `--title`                             | The title of a post, an offer, an event or a vote, and who wrote a message |
| `--byline`                            | Who wrote a thing with a title, and when, and when a message was written |
| `--emoji`                             | A message of one, two or three emoji and nothing else, three times `--text` |
| `--radius`                            | A corner, where one is not square       |

1. Take every distance, corner and size of text from the scale. When a rule
   seems to need another value, change the rule and not the scale. Values that
   nearly match make a page look untidy, and nobody can say which is right.
2. Make lines of text 1.45 high. Give a control `min-height: 1.5rem`, which is
   24 pixels, the smallest that a control may be.

## What a colour means

A colour means one thing everywhere.

| Property   | Meaning                                | Sign |
|------------|----------------------------------------|------|
| `--accent` | You can press this                     |      |
| `--public` | Public, or done                        | `✓`  |
| `--warn`   | This waits for you                     | `!`  |
| `--err`    | This failed                            | `×`  |
| `--ghost`  | A ghost                                |      |
| `--muted`  | About the thing, and not the thing     |      |

1. Show the sign with the colour, so that nothing depends on seeing the
   colour.
2. Do not use `--accent` for what cannot be pressed. When it is on headings and
   edges too, the user cannot tell what a press would do something to.

## The pieces

Build a page from the components in `app/web/ui/`, each in a file of its own
with its test beside it.

| Piece                | What it is                                               |
|----------------------|----------------------------------------------------------|
| `Section`            | A label with a line after it, and its actions at the end of the line. The label is a heading, of the `level` that its place in the page asks for. `under` is what is said about the label, straight under it |
| `Rows`, `Row`        | A list with a line between rows. A row has a start, an end, and what is under it. `ordered` is for a list whose order says something |
| `Meta`               | One line in monospace: who, when, and what else is true  |
| `Actions`            | A line of controls, which wraps                          |
| `Act`                | One control in brackets: a `button`, or an `a` when given `href` |
| `Button`             | The filled button. `danger` is for one that cannot be taken back |
| `Status`             | A sign, a stripe in its colour, a sentence, and the control that settles it |
| `ErrorText`, `Notice` | A `Status` that is read out when it appears             |
| `Fold`               | What opens and closes a thing in a list, and is its title, with what is said about it in a line under it |
| `Tabbed`             | Parts of a page under a row of tabs, one shown at a time, as in "Publishing and hosting". The pages themselves are links, in `Tabs` |
| `Field`              | A label, its control, a hint under it and its error      |
| `Choices`, `Choice`  | A `fieldset` of checkboxes, or of radio buttons with `one`. With `line` it goes in an `Actions`. Give a `Choice` that saves at once `waits` while it does |
| `Hint`               | A sentence of help. At the end of an `Actions` it says what a press would do |
| `KeyValue`, `Pair`   | A `dl` in two columns                                    |
| `Table`              | A table that scrolls by itself when it is too wide       |
| `Tag`                | A word in a thin edge                                    |
| `Time`               | A moment, shown short, with the whole of it on hover. For less than a day ago it is the time alone |
| `Dialog`             | A question that must be answered before going on         |
| `NewMark`            | A dot after the name of a page where a fetch brought something, in the colour of the name. It is a dot and never a count, and only a link to a page has one |
| `EmojiToBox`         | The 🙂 in the `Actions` under a box to write in, which puts an emoji in the text at the cursor. It is in `app/web/`, and not in `ui/`. Give it the `box`, and a `label` that says what the text is |
| `PublicKey`          | The start and end of a public key                        |

1. A piece takes no `className`. When a page needs one to look different,
   change the piece, so that it changes everywhere.
2. `Act` and `Button` send no form unless you give them `type="submit"`. A
   control that sends one by accident publishes what is not finished.
3. Give a `Status` no `role` in a list that is itself read out, such as the
   operations. A screen reader would otherwise say it twice.
4. The classes of the pieces begin with `ui-`, and only `app/web/ui/` uses
   them.
5. Draw a new piece in `app/web/accessibility.test.tsx`, with the others.

## The top of the page

1. Keep the header one row: the wordmark, the search box, which takes the room
   that is left, "Tags", the user's name and the gear. What acts on the connections
   goes at the top of their column, and what acts on what the user wrote goes
   over the tabs. In a narrow window the end of the user's name is cut off.
2. Mark the open page with `aria-current="page"`. In the header that makes it
   bold and underlined. The links there and the tabs have no brackets: they are
   where you are, and not something to do to a thing on the page.
   The user's name and the gear are buttons, and each opens a `popover`: the name
   "Copy connection string" and nothing else, and the gear the links to the
   profile, the hosting and the settings. `YourMenu` has both. The gear has no
   words, and is named by its `aria-label` and `title`. A picture cannot be
   underlined, so a line is drawn under it while one of its pages is open.
3. Draw the open tab with a line at its top and its sides, in bold `--ink`, and
   leave out the line under it, which joins it to the page. The others have only
   the line under them. A tab has a little more than `--radius` at its top corners. The tab of
   the photos looks as the others do until it is open. Then it has the colours of
   its page, with the edges and the corners of the theme, which `.tabs` hands it as `--tabs-line` and `--tabs-radius`.
   Keep the tabs in one row, right above the page: a row
   that wraps would leave the open one joined to other tabs. With no room for
   all, the row scrolls by itself, and `Tabs` brings the open one into view.
   Write the tabs in `--text` and the lines about fetching and publishing in
   `--meta`: the tabs say where you are, and must not look smaller than a
   control beside them.
   The profile, the hosting, the connections and the settings are not among these
   pages: `ASIDE` in `app/web/usePage.ts` lists them. While one is open,
   `ClosePage` is in the place of the tabs, and goes back to the last page that
   was none of them. A page that is added there gets its words in `CLOSES`.
   Inside a page, `Tabbed` draws its tabs in the same way, below `ClosePage`. Give a part
   under one no heading with the same words: the tab has them.
4. Put what sticks under the header at `var(--header)`, and what sticks under
   the tabs as well at `calc(var(--header) + var(--bar))`. `useHeight` in
   `app/web/useHeight.ts` keeps each at the height of what it is named for, which
   changes with the window, the size of text and what there is to say.
5. In a narrow window let only the header stick. Publishing and the tabs take
   several lines there, and would cover what is read.
6. Show "Publish" and "Fetch and publish" only while something can be
   published. When a press takes its own button away, give the focus to what
   stays, as `PublishBar` does with the summary.

## What was found or opened

1. Mark the words that a search matched with `mark`, and with nothing else. It
   looks as what is chosen does.
2. Give the item that a link or a search opened `aria-current="true"`, which draws
   a line in `--ink` at its left. Not `--raised` behind it, because an item
   has text in `--muted`.

## An item in a thread

1. Give each item its title with who and when at the end of the same line, its
   text, and one `Actions` line, and no other line that is always there. A title
   too long for that wraps at two thirds of the width. With no title, who and when
   are a `Meta` line over the text. What else is true of an item with a title,
   such as that it is private, is a `Meta` line under the title. A feed has many items, and a line more in
   each is a screen more to scroll. A new control for an item goes in that line.
2. Put what a press led to in a `Notice` in that line. The style sheet shows it
   under the controls, so that none of them moves.
3. Put the emoji that nobody gave behind "React". Only those that somebody gave
   say something about the item.
4. Put what a choice opens under the line that has the choice, as `Compose` does
   with whom a private post is for. Above it, the choice would move away from
   under the pointer.
