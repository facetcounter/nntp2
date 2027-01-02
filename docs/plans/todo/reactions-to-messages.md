# Reactions to messages

Someone in a chat adds an emoji to a message, as to a post, and everyone in the chat
sees it under the message. Today `reaction create` refuses a message: "a message cannot
be answered". The user chose on 2027-01-01 to have only the emoji picker at the box for
now: [emoji-in-the-box](../ready/emoji-in-the-box.md).

## Open questions

1. Whether it is a private reaction to the people of the group, with a `ref` to the
   message and the `member` headers of a message. Nothing new would be sealed or
   signed, and the format would need no new version.
2. What a reader at version 1.0.0 or 1.0.1 shows for one. It has to be nothing.
3. Whether a reaction raises the mark on the Messages tab. Probably not.
4. Whether a reply to a message comes with it, or stays refused.
