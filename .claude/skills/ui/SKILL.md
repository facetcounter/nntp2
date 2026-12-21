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
2. Put one filled button at most on a screen, for the thing that writes:
   "Post", "Send", "Publish", "Find", "Save and publish". A dialog has one too.
   With two, neither stands out.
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
   the same way.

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
4. Show each kind of state in one place. What is fetched and what is published
   is in the status line under the header. What the app is doing, and how the
   last things came out, is at the foot of the left column. A warning about one
   thing is beside that thing.

## The scale

The scale is on `:root` in `app/web/style.css`.

| Property                              | What it is for                          |
|---------------------------------------|-----------------------------------------|
| `--s1`, `--s2`, `--s3`, `--s4`, `--s6` | Every distance: 4, 8, 12, 16 and 24 pixels at the browser's own size of text |
| `--text`                              | The size of what a person wrote         |
| `--meta`                              | The size of what the app says about it  |
| `--radius`                            | A corner, where one is not square       |

1. Take every distance, corner and size of text from the scale. When a rule
   seems to need another value, change the rule and not the scale. Values that
   nearly match make a page look untidy, and nobody can say which is right.
2. Make lines of text 1.45 high and a line of controls 1.7 high. Give a control
   in such a line `min-height: 1.5rem`: 1.7 of `--meta` is 22 pixels, and the
   smallest control is 24.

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

## Not built yet

The [ui-revamp](../../../plans/ready/ui-revamp.md) plan moves the app to these
rules one page at a time.

1. The pages still have the older look: cards, buttons with an edge, and sizes
   that are not in the scale. Write new markup by the rules above, and do not
   add to `.small`, `.muted`, `.row`, `.spread`, `.end`, `.card` or
   `.secondary`, which go.
2. The shared pieces are to be in `app/web/ui/`:

   | Piece      | What it is                                               |
   |------------|----------------------------------------------------------|
   | `Section`  | A label with a line after it, and its actions at the end of the line |
   | `Rows`     | A list with a line between rows                          |
   | `Meta`     | One line in monospace: who, when, and what else is true  |
   | `Actions`  | A line of controls in brackets, which wraps              |
   | `Act`      | One control in brackets: a `button`, or an `a` when given `href` |
   | `Button`   | The filled button. `danger` is for one that cannot be taken back |
   | `Status`   | A sign, a stripe in its colour, a sentence, and the control that settles it |
   | `Field`    | A label, its control, a hint under it and its error      |
   | `Choices`  | A `fieldset` of radio buttons or checkboxes              |
   | `KeyValue` | A `dl` in two columns                                    |
   | `Table`    | A table that scrolls by itself when it is too wide       |
   | `Tag`      | A word in a thin edge                                    |
