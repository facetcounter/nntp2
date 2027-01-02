# Show a message that has something a reader does not know

## Goal

A reader shows anything that looks like a message, and leaves out only the part that it
cannot use. The day a message gains a title, a `ref` or a file, such as an image in a
chat, someone who has not updated still reads the words and is told to update.

## Design

Today `checkMessage` in `src/message.ts` refuses a message with a title, a `ref` or a
file, and a message that is refused is missing: it shows nowhere, and nothing says so.
No reason for that is written down. [group-messages](../done/group-messages.md) says
only that a message answers nothing.

### What was decided

1. The user said on 2027-01-01 that showing such a message would have been the better
   default, and agreed to these.
2. **A reader shows the message and ignores what it cannot use**: a `title`, a `ref` and
   a `file`. It does so already for a `tag`, and for every header it does not know.
3. **It says so.** Under the text: "Part of this message needs a newer nntp2." A `ref`
   that is ignored would otherwise show a reply as if it answered nothing, and a file
   that is ignored shows words without their picture.
4. **Who is in the group stays strict.** The rules about `to` and `member` decide who
   reads and who is shown, and cannot be guessed. A body that is not UTF-8 is still
   refused.
5. **Messages only.** Other kinds of item that are dropped for a header they may not
   have are a later question.
6. **It helps only from the release that has it.** Versions 1.0.0 and 1.0.1 go on
   dropping such a message. So nothing that puts a title, a `ref` or a file on a
   message is built before a release with this plan has been out for a while.
7. **No new version of the format.** No file changes.

### The format

Under "Messages", rule 3 of what makes a message missing goes. In its place, a rule for
readers: a `title`, a `ref` and a `file` on a message are ignored, and a reader may say
that part of the message is not shown. Nothing says yet that a tool writes none of
them, so that becomes a rule for tools.

### In the code

1. `checkMessage` no longer throws for a title, a `ref` or a file. `message create` and
   `item edit` still refuse to write one.
2. `messageView` in `src/groups.ts` gives `partly: true` for such a message, and
   `Group.tsx` shows the line with `Hint`.
3. `group list` prints the line too.

## Steps

1. The format, with this plan.
2. `checkMessage`, `messageView` and its type.
3. `Group.tsx` and the command.

## Tests

1. A message with a `title`, with a `ref` and with a `file`, each signed by hand in a
   test, is in its group with `partly`, and its words show. Put the check back and see
   the test fail.
2. A message with a wrong `member`, with no `to`, and with a body that is not UTF-8 is
   still missing.
3. `message create` still writes none of the three.
4. The line under such a message goes through axe.

## Docs and skills

1. `docs/format.md`, "Messages" and "What a reader must tolerate".
2. The [content skill](../../../.claude/skills/content/SKILL.md): a reader shows what it
   can of an item rather than dropping it, and when a new header needs a release first.

## Done when

A message that was signed with a `file` header shows its words in the chat, with the
line under it. `npm run check` passes.

## Result

Built as planned, with no new version of the format. What it touched:

1. `docs/format.md`, "Messages" and "What a reader must tolerate".
2. `src/message.ts`: `checkMessage` no longer looks at the three, and
   `NOT_ON_A_MESSAGE` and `PARTLY_NOTE` are new.
3. `src/item.ts`: `partly` on an `Item`. `writeItem` refuses each of the three.
4. `src/groups.ts` and `src/views.ts`: `partly` on a `MessageView`. `src/cli.ts`
   prints the line.
5. `src/own/items.ts`: `editOwnItem` refuses a message with such a part, and
   `removeOwnFile` and `src/own/publish.ts` say why a file is kept.
6. The app: `Group.tsx` and `style.css`.
7. README, the content skill, and tests in those of messages, groups, the page of
   messages and accessibility.

What the plan had wrong about the code, which is put right above:

1. It said "`message list` prints the line too". There is no such command. `group list`
   prints the messages.
2. It said "Rule 1 for writers stays: a tool writes none of them". The format had no such
   rule. Only the one for readers said so. It is now rule 4 for tools.

What the plan did not say:

1. The three are ignored whatever they say: a `ref` of an unknown shape and a second
   `title`, which make any other item invalid, do not make a message so.
2. While you have such a message, no sealed file of yours is called unused, whatever the
   message says: `spareFiles` in `src/tree.ts`. It can name files in a way that this
   version does not know, and they could otherwise be deleted, which could not happen
   while the message was refused. One that nothing known uses still stops a publish, as
   before, and the reason says to update.
3. An edit of such a message of your own is refused, and the page has no "Edit" on it.
   The new version would lose the part for everyone.
4. A change of the title of a group with such a part shows the line too.

What was tried with the released versions: the code of the tags `v1.0.0` and `v1.0.1`
read messages signed with this one. Both refuse a message with a `title`, a `ref` or a
`file`, and read one with a `tag` or a header that they do not know.

Left for later: the other kinds of item, in [tolerant-items](../todo/tolerant-items.md).
