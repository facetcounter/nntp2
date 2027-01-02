# Show a message that has something a reader does not know

Let a reader show anything that looks like a message, and leave out only the part that
it cannot use. Today a message with a title, a `ref` or a file is missing to every
reader, so the day a message gains one of them, such as an image in a chat, everyone
who has not updated loses the whole message and is told nothing. The user said on
2027-01-01 that showing it would have been the better default. Only readers released
after this change behave so, which is why it is worth doing before it is needed.

## Open questions

1. Whether anything is lost by it. No reason for dropping such a message is written
   down: [group-messages](../done/group-messages.md) says only that a message answers
   nothing. A `ref` that is ignored shows a reply as if it answered nothing, and a file
   that is ignored shows words without their picture.
2. Whether the reader says that part of a message is not shown, and asks to update.
3. Which of the other rules under "Messages" in the format stay strict. Those about
   `to` and `member` decide who is in the group, and cannot be guessed.
4. Whether the same holds for other kinds of item that are dropped for a header they
   may not have.
