# An error can quote a line of an opened private post

Level: low
Confirmed: yes

## Where

`parseContent` in `src/signed.ts`, which throws `bad header line` with the
line, and `src/item.ts`, which throws `bad ref` with the value, when they run
on the text of a private item that was opened.

## What happens

Rule 9 of "Encryption" in the
[keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md)
says never to write opened text to an error message. These two messages do.
When the inner item of a private post has a malformed header line or a bad
`ref`, the message holds that line or that value. `readTree` puts the message
in the problems of the tree, `nntp2 verify` prints them, and the views carry
them.

What limits it:

1. Only the author can cause it, with an inner item that is malformed.
2. Only someone who can open the post gets the message, and they could read
   that line anyway.
3. It is one header line or one `ref`, and never the body, or a line of a post
   that is well formed.
4. No write to a file was found. `src/verbs/feed.ts`, where a stand-in takes a
   problem's text, was not read for this.

The harm is that a line of a private post is in a terminal, and in whatever
the user copies from it to ask for help.

## How to see it

1. Seal an inner item with a header line that has no colon, such as
   `the launch code is 1234`, as its author, to a reader.
2. Read it as that reader. The error is
   `bad header line "the launch code is 1234"`.

The third session of the
[first pass](../../reviews/crypto/2026-12-28-private-posts-first-pass.md) of the
review of private posts found this, as its finding 13, and the fourth saw it
again.

## What should happen

An error about the inside of an opened item says what is wrong and where, and
does not quote it. Rule 9 stays as it is. A test seals such an item and checks
that the message holds none of its text.
