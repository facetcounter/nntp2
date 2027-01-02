# Emoji in the box of a message

## Goal

Under the box of a chat is a button that opens the emoji picker, and what is picked
goes into the text where the cursor is. Someone at a desk, with no emoji keyboard, can
put one in a message.

## Design

The user asked for this on 2027-01-01: an icon like the one that adds a reaction, which
puts the emoji into the text. It changes nothing that is written or read: an emoji in a
message is text already.

1. **The picker is the one for reactions**, `AllEmoji` in `app/web/AllEmoji.tsx`, in a
   popover, as `Respond.tsx` opens it. It is loaded only when it is opened.
2. **The button** is in the row under the box, before "Send". It is 🙂, with the
   name "Add an emoji to your message".
3. **Picking** puts the emoji at the cursor, or in the place of what is selected,
   closes the popover, and gives the box the focus with the cursor after the emoji.
   The text goes in with `document.execCommand("insertText")`, or with `setRangeText`
   where a browser has no such command, and the box is told as if it were typed, so
   that the page keeps it as it keeps what is typed, and undo works as far as the
   browser allows.
4. **Escape** closes the popover and gives the focus back to the button.
5. **One piece**, `EmojiToBox`, that takes the box. Only the chat uses it now.

### Left out

1. The same button at the boxes of a post, a reply, an offer and an event. The piece
   is made so that each can take it.
2. A reaction to a message: [reactions-to-messages](../todo/reactions-to-messages.md).
3. Typing `:name:` to find an emoji.

## Steps

1. `EmojiToBox`, and its place in `Group.tsx`.
2. `docs/walkthrough.md` and `scripts/walkthrough.ts`: in a scenario that sends a
   message, one is sent with an emoji from the picker. No new scenario.

## Tests

1. Picking puts the emoji at the cursor, in the middle of a text, and in the place of a
   selection, and the cursor is after it.
2. The message that is sent has it, and so has the box after a look at another group.
3. The popover closes on a pick and on Escape, and the focus goes where the design
   says.
4. The button and the open picker go through axe in
   `app/web/accessibility.test.tsx`.

## Docs and skills

1. README, "Messages".
2. The [ui skill](../../../.claude/skills/ui/SKILL.md), if the piece is one that other
   pages should use.

## Done when

In a chat, a click on the button and on an emoji puts it in the box, and Send sends
it. `npm run check` passes.

## Result

Built as planned. What it touched:

1. `app/web/EmojiToBox.tsx`, new, with its test. It takes the `box`, a `label`, and
   `disabled` for while what is in the box is being saved. Nothing goes in then: the box
   is emptied once the message is sent.
2. `app/web/Group.tsx`, and the tests of the page of messages and of accessibility.
3. `docs/walkthrough.md` and `scripts/walkthrough.ts`: in scenario 31 Brian's answer is
   "I will bring 🍞", with the emoji from the picker.
4. README, `docs/accessibility.md`, and the ui and app skills.

What the plan had wrong about the code, which is put right above:

1. It said "with the same icon as the one for a reaction". That one has no icon: it is the
   word "React". The button is 🙂.
2. It said "so that a draft is kept" and "the draft that is kept has it". nntp2 saves no
   draft of a message. What is typed in a chat stays while the page is open, also while
   another chat shows, and the emoji stays with it.

What was tried in Chrome, with the mouse and with the keyboard alone: an emoji in the
place of a selection and at the cursor, Escape in the search of the picker, a window 380
pixels wide, and sending. The page asked nothing of another server. One undo takes the
emoji out again and puts back what was selected, and the next takes out what was typed
before.

What the user changed on 2027-01-01, after the first build:

1. The emoji goes in with `document.execCommand("insertText")`. The design had only
   `setRangeText`, after which Chrome undoes nothing, not even what was typed before. The
   command is deprecated, so `setRangeText` is still there for a browser that lacks it
   or refuses, and there undo may not work. The link finder sets its link with
   `setRangeText` alone.
2. A message in a chat that is one, two or three emoji and nothing else, white space
   aside, shows them at three times the size. Only how it is shown changes. An emoji
   counts as a person sees it, so a flag, a family or a hand with a skin tone is one. A
   change of a group's title stays a line. It is `onlyEmoji` in `app/web/onlyEmoji.ts`,
   with its test, and `--emoji` in the scale of `app/web/style.css`.
