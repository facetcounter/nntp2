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
2. **The button** is in the row under the box, before "Send", with the same icon as
   the one for a reaction, and the name "Add an emoji to your message".
3. **Picking** puts the emoji at the cursor, or in the place of what is selected,
   closes the popover, and gives the box the focus with the cursor after the emoji.
   The text goes in with `setRangeText`, and the box is told as if it were typed, so
   that a draft is kept and undo works as far as the browser allows.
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
2. The message that is sent has it, and the draft that is kept has it.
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
