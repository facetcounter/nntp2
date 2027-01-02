# Reactions to messages

After: tolerant-messages

Someone in a chat adds an emoji to a message, as to a post, and everyone in the chat
sees it under the message, and nobody else learns of it. Today `reaction create`
refuses a message: "a message cannot be answered". The user asked on 2027-01-01 for
emoji on messages, and chose the same day to have only the emoji picker at the box for
now: [emoji-in-the-box](../ready/emoji-in-the-box.md). This is a stub with a design
written out, which waits for the open questions.

## Open questions

Each has the answer that the design below uses. None is agreed yet.

1. Whether it is a private reaction to the people of the group, with a `ref` to the
   message and the `member` headers of a message. Proposed: yes. Nothing new would be
   sealed or signed, and the format would need no new version.
2. What a reader at version 1.0.0 or 1.0.1 shows for one. It has to be nothing.
   Proposed: the builder proves that against a copy at version 1.0.1 before anything
   else.
3. Whether a reaction raises the mark on the Messages tab. Proposed: no, and it does
   not move a chat up the list.
4. Whether a reply to a message comes with it, or stays refused. Proposed: it stays
   refused.
5. Which scenario of the walkthrough it gets. This plan once named 56, which
   [mentions](../ready/mentions.md) has.

## Design

"Reactions" in the [format](../../../docs/format.md#reactions) says what a reaction is:
an item with one `ref` and a body of one emoji. A reaction to a private post is private
to the same readers. Today `sameReaders` in `src/verbs/readers.ts` refuses one to a
message.

### What the design assumes

1. **A reaction to a message is a private reaction to the people of its group**, with a
   `ref` to the message and `member` headers as a message has, so that a reader knows
   the group without having the message. Nothing new is sealed or signed.
2. **It is the one thing that answers a message.** A reply to a message is still
   refused.
3. **No new version of the format.** An older reader has a private reaction whose `ref`
   names something it shows nowhere as an item, and shows nothing of it. The builder
   proves that against a copy at version 1.0.1 before anything else, and stops and says
   so if a reaction shows up there as something wrong.
4. **A reaction raises no mark** on the Messages tab and does not move a chat up the
   list. Only a message does.
5. **Taking one back** is removing the item, as for any reaction.

### The format

1. "Reactions": a reaction may name a message. It is then private, its readers are the
   people of the group, and it has the `member` headers of a message.
2. "Messages": a message answers nothing, and a reaction may answer a message. A
   reader counts a reaction only from someone who is in the group of the message.
3. "Private items", rule 5, already says that a response to a private item is private
   to the same readers.

### In the code

1. `sameReaders` gives the people of the group for a message when it is asked by
   `reaction create`, and goes on refusing for `reply create`.
2. Where `src/feed.ts` takes messages out of what it shows, reactions to them go to the
   groups. `messageView` in `src/groups.ts` gives `reactions`, as `itemView` does.
3. `Group.tsx` shows them under each message and has the row of emoji and the picker,
   the pieces that a post's card uses. In a narrow window they open from the message,
   as [two-arrangements](two-arrangements.md) has it for a post.
4. `reaction create` and `reaction remove` take a message. `message list` prints the
   reactions.

### Left out

1. A reply to a message.
2. A reaction by someone who is not in the group.

## Steps

1. The check against version 1.0.1, "What the design assumes" 3.
2. The format and the README, with this plan.
3. `sameReaders` and the two commands.
4. `messageView`, and reactions out of the feed.
5. `Group.tsx`.
6. A scenario of the walkthrough: Phil adds an emoji to Brian's message in a chat of
   three, and facetcounter-test sees it.

## Tests

1. `reaction create` on a message writes a private item to the people of the group,
   with nothing of the `ref` or the emoji in the file.
2. Each person of the group sees it under the message. Someone outside cannot open it.
3. A reaction to a message by someone who is not in its group counts for nobody.
4. The same emoji twice counts once, and removing it takes it away.
5. `reply create` on a message is still refused.
6. It raises no mark and does not reorder the chats.
7. A message with reactions, and the picker open, go through axe.

## Docs and skills

1. `docs/format.md`, "Reactions" and "Messages".
2. README, "Messages" and the commands.
3. The [content skill](../../../.claude/skills/content/SKILL.md) and the
   [app skill](../../../.claude/skills/app/SKILL.md).
4. `docs/walkthrough.md`, the new scenario.

## Done when

Phil adds an emoji to Brian's message and Brian sees it after a fetch. `npm run check`
passes.
